import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendUrl,
  browserPort,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextRemoteCopy,
  nextWidgetCopy,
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
const mode = process.argv[3] ?? process.env.WIDGET_SKEW_MODE ?? "skew";
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");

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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-widget-shared-version-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve the host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-widget-shared-version-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({ hash: hash(body), status: scriptResponse.status, url: src });
  }

  return { htmlHash: hash(html), scripts, status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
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

function writeUpdatedWidgetSource() {
  let next = originalWidgetCopy;
  next = replaceRequired(next, currentWidgetCopy.heading, nextWidgetCopy.heading, "widget heading");
  next = replaceRequired(next, currentWidgetCopy.action, nextWidgetCopy.action, "widget action");
  next = replaceRequired(next, currentWidgetCopy.shadowAction, nextWidgetCopy.shadowAction, "widget shadow action");
  next = replaceRequired(
    next,
    currentWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    nextWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    "widget worker result"
  );
  writeFileSync(widgetCopyPath, next);
}

function restoreWidgetSource() {
  writeFileSync(widgetCopyPath, originalWidgetCopy);
}

function managedPreviewUrl() {
  const url = new URL(`${hostUrl}/`);
  url.searchParams.set("remote", remoteLoopbackUrl);
  url.searchParams.set("widget", widgetLoopbackUrl);
  url.searchParams.set("vanilla", vanillaLoopbackBaseUrl);
  url.searchParams.set("vue", vueLoopbackUrl);
  url.searchParams.set("svelte", svelteLoopbackUrl);
  url.searchParams.set("widget-shared-version-production-hijack", String(Date.now()));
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

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText || "",
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
    title: document.title,
    url: location.href,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetErrorAction: document.querySelector("#mf-widget-error-action")?.innerText || "",
    widgetErrorDetail: document.querySelector("#mf-widget-error-detail")?.innerText || "",
    widgetErrorHeading: document.querySelector("#mf-widget-error-heading")?.innerText || "",
    widgetErrorPanelPresent: Boolean(document.querySelector("#mf-widget-error-panel")),
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

function assertCommonRuntime(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Widget shared-version production-hijack escaped browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Widget shared-version production-hijack was treated like a host outage during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
    throw new Error(`Widget shared-version production-hijack leaked sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remotePanelPresent || runtime.remoteBackendProfile !== "real backend federation remote profile") {
    throw new Error(`Parent React remote did not survive during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostBackendProfile !== "real backend federation host profile" || runtime.hostBackendSocket !== "real backend federation websocket") {
    throw new Error(`Host backend did not stay real during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertWidgetSkewRuntime(runtime, network) {
  assertCommonRuntime(runtime, "skew");
  const errorText = `${runtime.widgetErrorHeading}\n${runtime.widgetErrorDetail}`;
  if (runtime.widgetPanelPresent || !runtime.widgetErrorPanelPresent || runtime.widgetErrorAction !== "Reload widget") {
    throw new Error(`Widget shared-version failure was not scoped to widget panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!/(react|shared|singleton|strict|version|unsatisfied|required)/i.test(errorText)) {
    throw new Error(`Widget shared-version detail did not describe share init: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Skewed widget remoteEntry was not recorded as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Skewed widget remoteEntry 200 response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertWidgetRecoveredRuntime(runtime, network) {
  assertCommonRuntime(runtime, "recover");
  if (runtime.widgetErrorPanelPresent || !runtime.widgetPanelPresent) {
    throw new Error(`Widget shared-version recovery did not render widget: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetBackendProfile !== "real backend federation widget profile") {
    throw new Error(`Recovered widget did not hit real backend: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered widget remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
    throw new Error(`Recovered widget backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertRemoteHmrNetwork(network) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Remote HMR socket was not direct during widget skew: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote hot-update request was missing during widget skew: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Host HMR bridge was not present during widget skew: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertWidgetHmrNetwork(network) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${widgetPort}/ws`))) {
    throw new Error(`Widget HMR socket was not direct during recovery: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${widgetPort}`))) {
    throw new Error(`Widget hot-update request was missing during recovery: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${widgetPort}`))) {
    throw new Error(`Widget HMR socket was incorrectly bridged: ${JSON.stringify(network, null, 2)}`);
  }
}

async function prepareInspectorForSelection(page) {
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
}

async function clickReloadWidget(page) {
  const action = await targetRect(page, "#mf-widget-error-action");
  if (!action) {
    await page.evaluate(`location.href = ${JSON.stringify(managedPreviewUrl())}`);
    return;
  }
  await clickAt(page, action.center.x, action.center.y);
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
    await page.waitFor(`document.querySelector("#mf-widget-error-action")?.innerText === "Reload widget"`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
    await startFreshOverlaySession(page, { name: "production-hijack-widget-shared-version-skew" });
    await page.waitFor(`document.querySelector("#mf-widget-error-action")?.innerText === "Reload widget"`, 30000);

    writeUpdatedRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(nextRemoteCopy.action)}`, 30000);
    const rawHostAfterRemoteEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRemoteEdit, "remote source edit");

    const runtime = await readRuntime(page);
    const network = summarizeNetwork(page.events);
    assertWidgetSkewRuntime(runtime, network);
    assertRemoteHmrNetwork(network);

    await clearComposer(page);
    await prepareInspectorForSelection(page);
    const selections = [];
    selections.push(await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.action, selector: "#mf-remote-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: runtime.widgetErrorDetail, selector: "#mf-widget-error-detail" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: "Reload widget", selector: "#mf-widget-error-action" }));
    await ensureInspectorOff(page);

    const store = await storeSummary(page);
    if (store.allXml.includes(hostSourceMapSecret) || store.allXml.includes(remoteSourceMapSecret) || store.allXml.includes(widgetSourceMapSecret)) {
      throw new Error(`Selected XML leaked source-map sentinels during widget skew: ${JSON.stringify(store, null, 2)}`);
    }

    restoreRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "remote source restore");

    console.log(JSON.stringify({ browserPort, hostPort, mode, network, rawHostAfterRestore, runtime, selections: selections.length }, null, 2));
  } else if (mode === "recover") {
    await clickReloadWidget(page);
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
    await startFreshOverlaySession(page, { name: "production-hijack-widget-shared-version-recover" });
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);

    writeUpdatedWidgetSource();
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(nextWidgetCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(nextWidgetCopy.action)}`, 30000);
    await page.waitFor(
      `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(
        nextWidgetCopy.shadowAction
      )}`,
      30000
    );
    const rawHostAfterWidgetEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterWidgetEdit, "widget source edit");

    const runtime = await readRuntime(page);
    const network = summarizeNetwork(page.events);
    assertWidgetRecoveredRuntime(runtime, network);
    assertWidgetHmrNetwork(network);

    await clearComposer(page);
    await prepareInspectorForSelection(page);
    const selections = [];
    selections.push(await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.action, selector: "#mf-widget-action" }));
    selections.push(await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.workerResult, selector: "#mf-widget-worker-result" }));
    selections.push(
      await selectShadowAndAssertFresh(page, {
        expectedText: nextWidgetCopy.shadowAction,
        hostSelector: "#mf-widget-shadow-host",
        selector: "#mf-widget-shadow-action",
      })
    );
    await ensureInspectorOff(page);

    const store = await storeSummary(page);
    if (store.allXml.includes(hostSourceMapSecret) || store.allXml.includes(remoteSourceMapSecret) || store.allXml.includes(widgetSourceMapSecret)) {
      throw new Error(`Selected XML leaked source-map sentinels during widget recovery: ${JSON.stringify(store, null, 2)}`);
    }

    restoreWidgetSource();
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "widget source restore");

    console.log(JSON.stringify({ browserPort, hostPort, mode, network, rawHostAfterRestore, runtime, selections: selections.length }, null, 2));
  } else {
    throw new Error(`Unknown production-hijack widget shared-version mode ${mode}`);
  }
} finally {
  page?.close();
  restoreRemoteSource();
  restoreWidgetSource();
}
