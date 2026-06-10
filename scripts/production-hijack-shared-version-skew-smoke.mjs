import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendUrl,
  browserPort,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  targetRect,
  vanillaLoopbackBaseUrl,
  vueLoopbackUrl,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const mode = process.argv[3] ?? process.env.SKEW_MODE ?? "skew";
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
  ],
});

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
}

function scriptSources(html) {
  const sources = [];
  const scriptPattern = /<script\b[^>]*\bsrc=(["'])(.*?)\1/gi;
  for (const match of html.matchAll(scriptPattern)) {
    sources.push(new URL(match[2], hostUrl).toString());
  }
  return sources;
}

async function fetchRawProductionHostControl() {
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-shared-version-skew-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve the host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-shared-version-skew-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasSteadyHostHeading: body.includes(currentHostCopy.heading),
      hasUpdatedHostHeading: body.includes(nextHostCopy.heading),
      status: scriptResponse.status,
      url: src,
    });
  }

  return {
    htmlHash: hash(html),
    scripts,
    status: response.status,
    url: response.url,
  };
}

function assertRawHostUnchanged(before, after, label) {
  if (before.htmlHash !== after.htmlHash) {
    throw new Error(`Raw production host HTML changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host script hashes changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostHeading)) {
    throw new Error(`Raw production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function writeUpdatedHostSource() {
  let next = originalHostCopy;
  next = replaceRequired(next, currentHostCopy.heading, nextHostCopy.heading, "host heading");
  next = replaceRequired(next, currentHostCopy.action, nextHostCopy.action, "host action");
  writeFileSync(hostCopyPath, next);
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
}

function writeUpdatedRemoteSource() {
  let next = originalRemoteCopy;
  next = replaceRequired(next, currentRemoteCopy.heading, nextRemoteCopy.heading, "remote heading");
  next = replaceRequired(next, currentRemoteCopy.action, nextRemoteCopy.action, "remote action");
  writeFileSync(remoteCopyPath, next);
}

function restoreRemoteSource() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
}

function managedPreviewUrl() {
  const url = new URL(`${hostUrl}/`);
  url.searchParams.set("remote", remoteLoopbackUrl);
  url.searchParams.set("widget", widgetLoopbackUrl);
  url.searchParams.set("vanilla", vanillaLoopbackBaseUrl);
  url.searchParams.set("vue", vueLoopbackUrl);
  url.searchParams.set("svelte", svelteLoopbackUrl);
  url.searchParams.set("shared-version-production-hijack", String(Date.now()));
  return url.toString();
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  const shouldIncludeUrl = (url) =>
    url.includes("desktop.enhancelabs.ai") ||
    url.includes(`:${browserPort}`) ||
    url.includes(`:${hostPort}`) ||
    url.includes(`:${remotePort}`) ||
    url.includes(`:${widgetPort}`) ||
    url.includes(new URL(backendUrl).host);

  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return shouldIncludeUrl(event.params.request.url);
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return shouldIncludeUrl(event.params.response.url);
      }
      if (event.method === "Network.loadingFailed") return shouldIncludeUrl(requestUrls.get(event.params.requestId) || "");
      return false;
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, requestId: event.params.requestId, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.loadingFailed") {
        return {
          errorText: event.params.errorText,
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: requestUrls.get(event.params.requestId) || "",
        };
      }
      return {
        method: event.method,
        requestId: event.params.requestId,
        status: event.params.response.status,
        type: event.params.type,
        url: event.params.response.url,
      };
    });
}

async function waitForSurvivingSurfaces(page) {
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(currentVanillaCopy.backend)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === ${JSON.stringify(
      currentVueCopy.backend
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === ${JSON.stringify(
      currentSvelteCopy.backend
    )}`,
    30000
  );
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#mf-host-action")?.innerText || "",
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
    hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText || "",
    remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText || "",
    remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText || "",
    remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText || "",
    remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remoteLoads: window.__mfRemoteLoads || [],
    remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
    title: document.title,
    url: location.href,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

function assertCommonRuntime(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Shared-version production-hijack preview escaped the browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Shared-version production-hijack was treated like a host outage during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
    throw new Error(`Shared-version production-hijack leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostBackendProfile !== "real backend federation host profile" || runtime.hostBackendSocket !== "real backend federation websocket") {
    throw new Error(`Host backend did not stay real during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.vanillaBackendProfile !== currentVanillaCopy.backend) {
    throw new Error(`Vanilla remote did not survive during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.vueBackendProfile !== currentVueCopy.backend) {
    throw new Error(`Vue remote did not survive during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertSkewRuntime(runtime, network) {
  assertCommonRuntime(runtime, "skew");
  const errorText = `${runtime.remoteErrorHeading}\n${runtime.remoteErrorDetail}`;
  if (runtime.remotePanelPresent || !runtime.remoteErrorPanelPresent || runtime.remoteErrorAction !== "Reload remote") {
    throw new Error(`Shared-version production-hijack error was not scoped to the remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!/(react|shared|singleton|strict|version|unsatisfied|required)/i.test(errorText)) {
    throw new Error(`Shared-version production-hijack error detail did not describe share init: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Skewed remoteEntry was not recorded as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Skewed remoteEntry 200 response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (runtime.widgetPanelPresent) {
    throw new Error(`Nested widget UI rendered while parent React remote failed share init: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertRecoveredRuntime(runtime, network) {
  assertCommonRuntime(runtime, "recover");
  if (runtime.remoteErrorPanelPresent || !runtime.remotePanelPresent) {
    throw new Error(`Shared-version production-hijack did not recover to the React remote: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteBackendProfile !== "real backend federation remote profile" || runtime.remoteBackendSocket !== "real backend federation websocket") {
    throw new Error(`Recovered remote did not hit real backend: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetBackendProfile !== "real backend federation widget profile" || runtime.widgetWorkerResult !== currentWidgetCopy.workerResult) {
    throw new Error(`Recovered widget did not hit real backend/worker: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
    throw new Error(`Recovered remote backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertNetworkForSkew(network) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Host HMR socket was not bridged during shared-version production-hijack: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && (event.url.includes(`:${browserPort}`) || event.url.includes(`:${hostPort}`)))) {
    throw new Error(`Host hot-update request was missing during shared-version production-hijack: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertNetworkForRecover(network) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Remote HMR socket was not direct during shared-version production-hijack recovery: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote hot-update request was missing during shared-version production-hijack recovery: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote HMR socket was incorrectly bridged during recovery: ${JSON.stringify(network, null, 2)}`);
  }
}

async function prepareInspectorForSelection(page) {
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
}

async function clickReloadRemote(page) {
  const action = await targetRect(page, "#mf-remote-error-action");
  if (!action) {
    await page.evaluate(`location.href = ${JSON.stringify(managedPreviewUrl())}`);
    return;
  }
  await page.send("Input.dispatchMouseEvent", { button: "none", type: "mouseMoved", x: action.center.x, y: action.center.y });
  await page.send("Input.dispatchMouseEvent", {
    button: "left",
    buttons: 1,
    clickCount: 1,
    type: "mousePressed",
    x: action.center.x,
    y: action.center.y,
  });
  await page.send("Input.dispatchMouseEvent", {
    button: "left",
    buttons: 0,
    clickCount: 1,
    type: "mouseReleased",
    x: action.center.x,
    y: action.center.y,
  });
}

let page;

try {
  const rawHostBefore = await fetchRawProductionHostControl();
  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  if (mode === "skew") {
    await page.evaluate(`location.href = ${JSON.stringify(managedPreviewUrl())}`);
    await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 30000);
    await waitForSurvivingSurfaces(page);
    await startFreshOverlaySession(page, { name: "production-hijack-shared-version-skew" });
    await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 30000);
    await waitForSurvivingSurfaces(page);

    writeUpdatedHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(nextHostCopy.action)}`, 30000);
    const rawHostAfterEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, "host source edit");

    const runtime = await readRuntime(page);
    const network = summarizeNetwork(page.events);
    assertSkewRuntime(runtime, network);
    assertNetworkForSkew(network);

    await clearComposer(page);
    await prepareInspectorForSelection(page);
    const selections = [];
    selections.push(await selectAndAssertFresh(page, { expectedText: nextHostCopy.action, selector: "#mf-host-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: runtime.remoteErrorDetail, selector: "#mf-remote-error-detail" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: "Reload remote", selector: "#mf-remote-error-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: currentVanillaCopy.action, selector: "#mf-vanilla-action" }));
    selections.push(
      await selectShadowAndAssertFresh(page, {
        expectedText: currentVueCopy.action,
        hostSelector: "#mf-vue-shadow-host",
        selector: "#mf-vue-action",
      })
    );
    await ensureInspectorOff(page);

    const store = await storeSummary(page);
    if (store.allXml.includes(hostSourceMapSecret) || store.allXml.includes(remoteSourceMapSecret) || store.allXml.includes(widgetSourceMapSecret)) {
      throw new Error(`Selected XML leaked source-map sentinels during shared-version production-hijack: ${JSON.stringify(store, null, 2)}`);
    }

    restoreHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "host source restore");

    console.log(JSON.stringify({ browserPort, hostPort, mode, network, rawHostBefore, rawHostAfterRestore, runtime, selections: selections.length }, null, 2));
  } else if (mode === "recover") {
    await clickReloadRemote(page);
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
    await waitForSurvivingSurfaces(page);
    await startFreshOverlaySession(page, { name: "production-hijack-shared-version-recover" });
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await waitForSurvivingSurfaces(page);

    writeUpdatedRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(nextRemoteCopy.action)}`, 30000);
    const rawHostAfterRemoteEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRemoteEdit, "remote source edit");

    const runtime = await readRuntime(page);
    const network = summarizeNetwork(page.events);
    assertRecoveredRuntime(runtime, network);
    assertNetworkForRecover(network);

    await clearComposer(page);
    await prepareInspectorForSelection(page);
    const selections = [];
    selections.push(await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.action, selector: "#mf-remote-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.action, selector: "#mf-widget-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.workerResult, selector: "#mf-widget-worker-result" }));
    selections.push(
      await selectShadowAndAssertFresh(page, {
        expectedText: currentWidgetCopy.shadowAction,
        hostSelector: "#mf-widget-shadow-host",
        selector: "#mf-widget-shadow-action",
      })
    );
    await ensureInspectorOff(page);

    const store = await storeSummary(page);
    if (store.allXml.includes(hostSourceMapSecret) || store.allXml.includes(remoteSourceMapSecret) || store.allXml.includes(widgetSourceMapSecret)) {
      throw new Error(`Selected XML leaked source-map sentinels during shared-version recovery: ${JSON.stringify(store, null, 2)}`);
    }

    restoreRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "remote source restore");

    console.log(JSON.stringify({ browserPort, hostPort, mode, network, rawHostAfterRestore, runtime, selections: selections.length }, null, 2));
  } else {
    throw new Error(`Unknown production-hijack shared-version mode ${mode}`);
  }
} finally {
  page?.close();
  restoreHostSource();
  restoreRemoteSource();
}
