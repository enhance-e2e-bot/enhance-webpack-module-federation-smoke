import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  asyncRuntimeConfigSecret,
  backendHostSecret,
  backendIframeSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendUrl,
  backendVanillaSecret,
  backendVueSecret,
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hmrSocketUrls,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostHmrPath,
  browserPort,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  iframeSourceMapSecret,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  svelteSourceMapSecret,
  targetRect,
  vanillaLoopbackBaseUrl,
  vanillaLoopbackUrl,
  vanillaSourceMapSecret,
  vueLoopbackUrl,
  vueSourceMapSecret,
  widgetLoopbackUrl,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "fail";
const productionHijackMultiFailure = process.env.PRODUCTION_HIJACK_MULTI_FAILURE === "1";
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const remoteEntryUrl = `${remoteLoopbackUrl}/remoteEntry.js?multi-failure=wrong-export`;
const brokenEntries = {
  svelte: `${svelteLoopbackUrl}/missing/remoteEntry.js?multi-failure=svelte`,
  vanilla: `${vanillaLoopbackBaseUrl}/missing/remoteEntry.js?multi-failure=vanilla`,
  vue: `${vueLoopbackUrl}/missing/remoteEntry.js?multi-failure=vue`,
};
const healthyEntries = {
  remote: remoteLoopbackUrl,
  svelte: svelteLoopbackUrl,
  vanilla: vanillaLoopbackBaseUrl,
  vue: vueLoopbackUrl,
  widget: widgetLoopbackUrl,
};
const secretSentinels = [
  asyncRuntimeConfigSecret,
  backendHostSecret,
  backendIframeSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendVanillaSecret,
  backendVueSecret,
  hostSourceMapSecret,
  iframeSourceMapSecret,
  remoteSourceMapSecret,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  svelteSourceMapSecret,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
  widgetSourceMapSecret,
].filter(Boolean);

if (productionHijackMultiFailure) {
  process.on("exit", () => {
    restoreHostSource();
    restoreRemoteSource();
  });
}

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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-multi-failure-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-multi-failure-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasUpdatedHostHeading: body.includes(nextHostCopy.heading),
      status: scriptResponse.status,
      url: src,
    });
  }

  return { htmlHash: hash(html), scripts, status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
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

function matchingCopy(options, heading) {
  return options.find((copy) => copy.heading === heading);
}

function assertProductionHostHmr(network, label) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Host HMR socket was not bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && (event.url.includes(`:${browserPort}`) || event.url.includes(`:${hostPort}`)))) {
    throw new Error(`Host hot-update request was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertProductionRemoteHmr(network, label) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Remote HMR socket was not direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote hot-update request was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote HMR socket was incorrectly bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function summarizeNetwork(events) {
  return events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, requestId: event.params.requestId, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          requestId: event.params.requestId,
          status: event.params.response.status,
          type: event.params.type,
          url: event.params.response.url,
        };
      }
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
        url: "",
      };
    })
    .filter((event) => {
      const url = event.url || "";
      return !url.startsWith("data:image/");
    });
}

async function navigateToMultiFailure(page) {
  await page.send("Page.navigate", {
    url:
      `${hostUrl}/?` +
      new URLSearchParams({
        remote: remoteEntryUrl,
        svelte: brokenEntries.svelte,
        vanilla: brokenEntries.vanilla,
        vue: brokenEntries.vue,
        widget: healthyEntries.widget,
      }).toString(),
  });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
}

async function setHealthyParamsAndReloadWithPageControl(page) {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    url.searchParams.set("remote", ${JSON.stringify(healthyEntries.remote)});
    url.searchParams.set("widget", ${JSON.stringify(healthyEntries.widget)});
    url.searchParams.set("vanilla", ${JSON.stringify(healthyEntries.vanilla)});
    url.searchParams.set("vue", ${JSON.stringify(healthyEntries.vue)});
    url.searchParams.set("svelte", ${JSON.stringify(healthyEntries.svelte)});
    history.replaceState(null, "", url.toString());
  })()`);
  const action = await targetRect(page, "#mf-remote-error-action");
  if (action) await clickAt(page, action.center.x, action.center.y);
  else await page.send("Page.reload", { ignoreCache: true });
}

async function waitForHostSurfaces(page, { expectedHost = currentHostCopy } = {}) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-event")?.innerText === "real backend federation event stream"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(currentHostCopy.iframeBackend)}`,
    20000
  );
}

async function waitForFailureSurfaces(page, { expectedHost = currentHostCopy } = {}) {
  await waitForHostSurfaces(page, { expectedHost });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 25000);
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 25000);
}

async function waitForRecoveredSurfaces(page, { expectedHost = currentHostCopy, expectedRemote = currentRemoteCopy } = {}) {
  await waitForHostSurfaces(page, { expectedHost });
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`,
    25000
  );
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const secrets = ${JSON.stringify(secretSentinels)};
    return {
      bodyLeakedSecrets: secrets.filter((secret) => bodyText.includes(secret)),
      bodyHasDevServerStatus: bodyText.includes("Dev server is not running") || bodyText.includes("Dev server is not reachable"),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText || "",
      hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText || "",
      hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText || "",
      hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
      iframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText || "",
      remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText || "",
      remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText || "",
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      remoteLoads: window.__mfRemoteLoads || [],
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
      svelteErrorAction: document.querySelector("#mf-svelte-error-action")?.innerText || "",
      svelteErrorDetail: document.querySelector("#mf-svelte-error-detail")?.innerText || "",
      svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText || "",
      svelteLoads: window.__mfSvelteLoads || [],
      sveltePanelPresent: Boolean(document.querySelector("#mf-svelte-shadow-host")),
      vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
      vanillaErrorAction: document.querySelector("#mf-vanilla-error-action")?.innerText || "",
      vanillaErrorDetail: document.querySelector("#mf-vanilla-error-detail")?.innerText || "",
      vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
      vanillaLoads: window.__mfVanillaLoads || [],
      vanillaPanelPresent: Boolean(document.querySelector("#mf-vanilla-panel")),
      vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
      vueErrorAction: document.querySelector("#mf-vue-error-action")?.innerText || "",
      vueErrorDetail: document.querySelector("#mf-vue-error-detail")?.innerText || "",
      vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
      vueLoads: window.__mfVueLoads || [],
      vuePanelPresent: Boolean(document.querySelector("#mf-vue-shadow-host")),
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
      widgetLoads: window.__mfWidgetLoads || [],
      widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || "",
      wrongExportModuleLoaded: Boolean(window.__mfWrongExportModuleLoaded),
    };
  })()`);
}

function assertSharedRuntime(runtime, label, { expectedHostCopies = [currentHostCopy] } = {}) {
  const expectedHost = matchingCopy(expectedHostCopies, runtime.hostHeading);
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus || runtime.cspViolations.length > 0) {
    throw new Error(`Multi-failure ${label} overlay/status/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyLeakedSecrets.length > 0) {
    throw new Error(`Multi-failure ${label} leaked sentinels into body text: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !expectedHost ||
    runtime.hostAction !== expectedHost.action ||
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendEvent !== "real backend federation event stream" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin ||
    runtime.iframeBackend !== currentHostCopy.iframeBackend
  ) {
    throw new Error(`Multi-failure ${label} did not preserve the host/backend surfaces: ${JSON.stringify(runtime, null, 2)}`);
  }
  return expectedHost;
}

function assertHmrAndBackendNetwork(network, label) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Multi-failure ${label} did not observe bridged host HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Multi-failure ${label} did not observe direct React remote HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  for (const url of [`${backendUrl}/api/host-profile`, `${backendUrl}/api/iframe-profile`]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url)) {
      throw new Error(`Multi-failure ${label} did not observe direct backend request ${url}: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

function assertFailureRuntime(runtime, network, options = {}) {
  assertSharedRuntime(runtime, "failure", options);
  assertHmrAndBackendNetwork(network, "failure");
  if (runtime.remotePanelPresent || runtime.widgetPanelPresent || runtime.vanillaPanelPresent || runtime.vuePanelPresent || runtime.sveltePanelPresent) {
    throw new Error(`Multi-failure rendered a broken remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteErrorAction !== "Reload remote" ||
    runtime.vanillaErrorAction !== "Reload vanilla" ||
    runtime.vueErrorAction !== "Reload vue" ||
    runtime.svelteErrorAction !== "Reload svelte"
  ) {
    throw new Error(`Multi-failure did not render every scoped error action: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.wrongExportModuleLoaded || !/(default|lazy|element type|undefined|module|resolved|promise)/i.test(runtime.remoteErrorDetail)) {
    throw new Error(`Multi-failure did not execute and surface the wrong-export React remote: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [name, url] of Object.entries(brokenEntries)) {
    const loads = runtime[`${name}Loads`];
    if (!loads.some((load) => load.status === "error" && load.url === url)) {
      throw new Error(`Multi-failure did not record ${name} as a failed remoteEntry load: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!runtime[`${name}ErrorDetail`].includes(url)) {
      throw new Error(`Multi-failure ${name} error did not name the failed URL: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === remoteEntryUrl)) {
    throw new Error(`Multi-failure did not record the wrong-export remoteEntry as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === remoteEntryUrl)) {
    throw new Error(`Multi-failure did not observe wrong-export remoteEntry 200: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertRecoveredRuntime(runtime, network, { expectedHostCopies = [currentHostCopy], expectedRemoteCopies = [currentRemoteCopy] } = {}) {
  assertSharedRuntime(runtime, "recovery", { expectedHostCopies });
  assertHmrAndBackendNetwork(network, "recovery");
  const expectedRemote = matchingCopy(expectedRemoteCopies, runtime.remoteHeading);
  if (
    runtime.remoteErrorAction ||
    runtime.vanillaErrorAction ||
    runtime.vueErrorAction ||
    runtime.svelteErrorAction ||
    !runtime.remotePanelPresent ||
    !runtime.widgetPanelPresent ||
    !runtime.vanillaPanelPresent ||
    !runtime.vuePanelPresent ||
    !runtime.sveltePanelPresent
  ) {
    throw new Error(`Multi-failure did not recover every remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !expectedRemote ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    runtime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
    runtime.vanillaHeading !== currentVanillaCopy.heading ||
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
    runtime.vueHeading !== currentVueCopy.heading ||
    runtime.vueBackendProfile !== currentVueCopy.backend ||
    runtime.svelteHeading !== currentSvelteCopy.heading ||
    runtime.svelteBackendProfile !== currentSvelteCopy.backend
  ) {
    throw new Error(`Multi-failure recovery content/backend mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [name, url] of Object.entries(healthyEntries)) {
    const loads = runtime[`${name}Loads`];
    if (!loads || !loads.some((load) => load.status === "loaded" && (load.url === url || load.url === `${url}/remoteEntry.js`))) {
      throw new Error(`Multi-failure recovery did not record ${name} as loaded: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  return { expectedRemote };
}

async function selectFailureTargets(page, runtime, { expectedHost = currentHostCopy } = {}) {
  await startFreshOverlaySession(page, { name: "mf-multi-failure" });
  await waitForFailureSurfaces(page, { expectedHost });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-app-socket-message", expectedText: hostAppSocketMessage }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: "Element type is invalid" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-error-detail", expectedText: "vanilla remoteEntry load failed" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vue-error-detail", expectedText: "vue remoteEntry load failed" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-svelte-error-detail", expectedText: "svelte remoteEntry load failed" }));
  await ensureInspectorOff(page);
  const store = await storeSummary(page);
  return { remoteErrorDetail: runtime.remoteErrorDetail, selections: selections.length, store };
}

async function selectRecoveredTargets(page, { expectedRemote = currentRemoteCopy } = {}) {
  await startFreshOverlaySession(page, { name: "mf-multi-recovery" });
  await waitForRecoveredSurfaces(page, { expectedRemote });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expectedRemote.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: currentWidgetCopy.workerResult }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: currentVanillaCopy.action }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
      expectedText: currentVueCopy.action,
    })
  );
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
      expectedText: currentSvelteCopy.action,
    })
  );
  await ensureInspectorOff(page);
  const store = await storeSummary(page);
  return { selections: selections.length, store };
}

const page = await connectPreview(port);
page.events.length = 0;

if (mode === "fail") {
  const rawHostBefore = productionHijackMultiFailure ? await fetchRawProductionHostControl() : null;
  await navigateToMultiFailure(page);
  await waitForFailureSurfaces(page);
  await new Promise((resolve) => setTimeout(resolve, 500));
  let runtime = await readRuntime(page);
  let network = summarizeNetwork(page.events);
  assertFailureRuntime(runtime, network);
  if (productionHijackMultiFailure) {
    writeUpdatedHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(nextHostCopy.action)}`, 30000);
    const rawHostAfterEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, "multi-failure host edit");
    runtime = await readRuntime(page);
    network = summarizeNetwork(page.events);
    assertFailureRuntime(runtime, network, { expectedHostCopies: [nextHostCopy] });
    assertProductionHostHmr(network, "multi-failure host edit");
  }
  const selected = await selectFailureTargets(page, runtime, { expectedHost: productionHijackMultiFailure ? nextHostCopy : currentHostCopy });
  if (productionHijackMultiFailure) {
    restoreHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "multi-failure host restore");
  }
  page.close();
  console.log(JSON.stringify({ browserPort, hostPort, mode, networkEvents: network.length, productionHijackMultiFailure, runtime, selected: selected.selections }, null, 2));
} else if (mode === "recover") {
  const rawHostBefore = productionHijackMultiFailure ? await fetchRawProductionHostControl() : null;
  await setHealthyParamsAndReloadWithPageControl(page);
  await waitForRecoveredSurfaces(page);
  await new Promise((resolve) => setTimeout(resolve, 500));
  let runtime = await readRuntime(page);
  let network = summarizeNetwork(page.events);
  let recovered = assertRecoveredRuntime(runtime, network);
  if (productionHijackMultiFailure) {
    writeUpdatedRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(nextRemoteCopy.action)}`, 30000);
    const rawHostAfterRemoteEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRemoteEdit, "multi-failure recovery remote edit");
    runtime = await readRuntime(page);
    network = summarizeNetwork(page.events);
    recovered = assertRecoveredRuntime(runtime, network, { expectedRemoteCopies: [nextRemoteCopy] });
    assertProductionRemoteHmr(network, "multi-failure recovery remote edit");
  }
  const selected = await selectRecoveredTargets(page, { expectedRemote: recovered.expectedRemote });
  if (productionHijackMultiFailure) {
    restoreRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "multi-failure recovery remote restore");
  }
  page.close();
  console.log(JSON.stringify({ browserPort, hostPort, mode, networkEvents: network.length, productionHijackMultiFailure, runtime, selected: selected.selections }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown multi-failure mode ${mode}`);
}
