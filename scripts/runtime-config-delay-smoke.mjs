import { readFileSync, writeFileSync } from "node:fs";
import {
  asyncRuntimeConfigSecret,
  backendUrl,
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
  hostDevUrl,
  hostAppSocketMessage,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  remoteRuntimeUrl,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  selectAndAssertFresh,
  selectIframeAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  svelteRuntimeUrl,
  vanillaRuntimeBaseUrl,
  vueRuntimeUrl,
  widgetRuntimeUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const runtimeConfigDelayMs = Number(process.env.RUNTIME_CONFIG_JSON_DELAY_MS ?? "0");
const page = await connectPreview(port);
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
let hostSourceEdited = false;
const expectedRuntimeConfigJsonUrl = `${hostUrl}/mf-runtime-config.json`;
const expectedEntryUrls = {
  remoteFederation: `${remoteRuntimeUrl}/remoteEntry.js`,
  svelteFederation: `${svelteRuntimeUrl}/remoteEntry.js`,
  vanillaFederation: `${vanillaRuntimeBaseUrl}/remoteEntry.js`,
  vueFederation: `${vueRuntimeUrl}/remoteEntry.js`,
  widgetFederation: `${widgetRuntimeUrl}/remoteEntry.js`,
};
const hostCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "generatedAction",
  "iframeAction",
  "crossOriginFrameLabel",
  "callbackAction",
  "routeHeading",
  "routeAction",
];

if (runtimeConfigDelayMs <= 0) {
  page.close();
  throw new Error("runtime config delay smoke requires RUNTIME_CONFIG_JSON_DELAY_MS > 0");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostSource() {
  let nextCopy = originalHostCopy;
  for (const key of hostCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentHostCopy[key], nextHostCopy[key], `host copy ${key}`);
  }
  let nextStyles = originalHostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");

  hostSourceEdited = true;
  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function restoreHostSource() {
  if (!hostSourceEdited) return;
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  hostSourceEdited = false;
}

process.on("exit", restoreHostSource);

function summarizeNetwork(events) {
  return events
    .filter((event) =>
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed" ||
      event.method === "Network.webSocketCreated"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          type: event.params.type,
          status: event.params.response.status,
          url: event.params.response.url,
        };
      }
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
      };
    });
}

async function navigateToDelayedRoute() {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    for (const key of ["remote", "widget", "vanilla", "vue", "svelte"]) url.searchParams.delete(key);
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
}

async function waitForPendingSurfaces() {
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 15000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 15000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    15000
  );
  await page.waitFor(`document.querySelector("#mf-remote-fallback")?.innerText === "loading remote federation panel"`, 15000);
  await page.waitFor(`document.querySelector("#mf-vanilla-fallback")?.innerText === "loading vanilla federation panel"`, 15000);
  await page.waitFor(`document.querySelector("#mf-vue-fallback")?.innerText === "loading vue federation panel"`, 15000);
  await page.waitFor(`document.querySelector("#mf-svelte-fallback")?.innerText === "loading svelte federation panel"`, 15000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === "real backend federation iframe profile"`,
    15000
  );
}

async function waitForResolvedSurfaces() {
  await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.source === "host-runtime-config-json"`, runtimeConfigDelayMs + 15000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
    20000
  );
}

async function waitForHostCopy(expectedHost) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText === ${JSON.stringify(expectedHost.iframeAction)}`,
    20000
  );
  await page.waitFor(
    `getComputedStyle(document.documentElement).backgroundColor === ${JSON.stringify(expectedHost.rootBackground)}`,
    20000
  );
  await page.waitFor(
    `getComputedStyle(document.querySelector(".host-panel")).borderTopColor === ${JSON.stringify(expectedHost.hostPanelBorder)}`,
    20000
  );
}

async function readRuntime() {
  return await page.evaluate(`(() => {
    const scriptCount = (scope) => document.querySelectorAll("script[data-dynamic-federation-remote='" + scope + "']").length;
    const sameOriginFrameDocument = document.querySelector("#mf-same-origin-frame")?.contentDocument;
    const hostPanel = document.querySelector(".host-panel");
    return {
      bodyHasAsyncRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(asyncRuntimeConfigSecret)}),
      bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
      bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
      bodyHasRuntimeConfigFailureSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigFailureSecret)}),
      bodyHasRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigSecret)}),
      bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText,
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
      hostHeading: document.querySelector("#mf-host-heading")?.innerText,
      hostPanelBorder: hostPanel ? getComputedStyle(hostPanel).borderTopColor : "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      performanceTimeOrigin: performance.timeOrigin,
      queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((key) => new URL(location.href).searchParams.has(key)),
      reloadMarker: window.__enhanceRuntimeConfigDelayHmrMarker || null,
      remoteAction: document.querySelector("#mf-remote-action")?.innerText,
      remoteFallback: document.querySelector("#mf-remote-fallback")?.innerText,
      remoteLoads: window.__mfRemoteLoads || [],
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      remoteScriptCount: scriptCount("remoteFederation"),
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
      runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
      runtimeConfigResolvedAt: window.__MF_RUNTIME_CONFIG_RESOLVED_AT__ || null,
      sameOriginIframeAction: sameOriginFrameDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText,
      sameOriginIframeBackend: sameOriginFrameDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
      svelteFallback: document.querySelector("#mf-svelte-fallback")?.innerText,
      svelteLoads: window.__mfSvelteLoads || [],
      svelteScriptCount: scriptCount("svelteFederation"),
      svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
      title: document.title,
      url: location.href,
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
      vanillaFallback: document.querySelector("#mf-vanilla-fallback")?.innerText,
      vanillaLoads: window.__mfVanillaLoads || [],
      vanillaScriptCount: scriptCount("vanillaFederation"),
      vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
      vueFallback: document.querySelector("#mf-vue-fallback")?.innerText,
      vueLoads: window.__mfVueLoads || [],
      vueScriptCount: scriptCount("vueFederation"),
      vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText,
      widgetLoads: window.__mfWidgetLoads || [],
      widgetScriptCount: scriptCount("widgetFederation"),
      widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || ""
    };
  })()`);
}

function assertSharedRuntime(runtime, label, expectedHost = currentHostCopy, options = {}) {
  const checkCss = options.checkCss !== false;
  const checkIframeAction = options.checkIframeAction !== false;
  if (
    !runtime.title.includes(String(hostPort)) ||
    !runtime.title.endsWith("Module Federation Host Smoke")
  ) {
    throw new Error(`Unexpected title during ${label}: ${runtime.title}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendSecret ||
    runtime.bodyHasSourceMapSecret ||
    runtime.bodyHasRuntimeConfigSecret ||
    runtime.bodyHasAsyncRuntimeConfigSecret ||
    runtime.bodyHasRuntimeConfigFailureSecret
  ) {
    throw new Error(`Sentinel leaked into delayed runtime config page during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.queryRemoteParams.length > 0) {
    throw new Error(`Delayed runtime config smoke used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAction !== expectedHost.action ||
    runtime.hostHeading !== expectedHost.heading ||
    runtime.hostBackendProfile !== "real backend federation host profile"
  ) {
    throw new Error(`Host did not stay usable during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (checkCss && (runtime.rootBackground !== expectedHost.rootBackground || runtime.hostPanelBorder !== expectedHost.hostPanelBorder)) {
    throw new Error(`Host CSS did not match expected state during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostBackendSocket !== "real backend federation websocket" || runtime.hostAppSocketMessage !== hostAppSocketMessage) {
    throw new Error(`Host sockets did not stay usable during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    (checkIframeAction && runtime.sameOriginIframeAction !== expectedHost.iframeAction) ||
    runtime.sameOriginIframeBackend !== expectedHost.iframeBackend
  ) {
    throw new Error(`Same-origin iframe backend did not stay usable during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertPendingRuntime(runtime, network) {
  assertSharedRuntime(runtime, "pending", currentHostCopy, { checkCss: false, checkIframeAction: false });
  if (runtime.runtimeConfig?.source !== "host-runtime-config-endpoint" || runtime.runtimeConfig?.pending !== true) {
    throw new Error(`Runtime config endpoint marker missing while pending: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfigEndpoint !== "/mf-runtime-config.json" || runtime.runtimeConfigResolvedAt !== null) {
    throw new Error(`Runtime config resolution state mismatch while pending: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteFallback !== "loading remote federation panel" ||
    runtime.vanillaFallback !== "loading vanilla federation panel" ||
    runtime.vueFallback !== "loading vue federation panel" ||
    runtime.svelteFallback !== "loading svelte federation panel"
  ) {
    throw new Error(`Fallback state mismatch while runtime config pending: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remotePanelPresent || runtime.remoteScriptCount || runtime.vanillaScriptCount || runtime.vueScriptCount || runtime.svelteScriptCount) {
    throw new Error(`Remote scripts or panels appeared before runtime config resolved: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.requestWillBeSent" && event.url === expectedRuntimeConfigJsonUrl)) {
    throw new Error(`Runtime config JSON request missing while pending: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.responseReceived" && event.url === expectedRuntimeConfigJsonUrl)) {
    throw new Error(`Runtime config JSON responded before pending assertions: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => /remoteEntry\.js/.test(event.url || ""))) {
    throw new Error(`remoteEntry.js request appeared before runtime config resolved: ${JSON.stringify(network, null, 2)}`);
  }
  assertSocketBoundaries(network, "pending");
}

function assertResolvedState(runtime, label, expectedHost = currentHostCopy) {
  assertSharedRuntime(runtime, label, expectedHost);
  if (runtime.runtimeConfig?.source !== "host-runtime-config-json") {
    throw new Error(`Runtime config JSON did not resolve: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.asyncSecretSentinel !== asyncRuntimeConfigSecret || !Number.isFinite(runtime.runtimeConfigResolvedAt)) {
    throw new Error(`Async runtime config sentinel/resolution mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [scope, url] of Object.entries(expectedEntryUrls)) {
    const remote = runtime.runtimeConfig?.remotes?.[scope];
    if (remote?.entry !== url) {
      throw new Error(`Runtime config ${scope} URL mismatch after delay: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  const loadedRemotes = [
    ["remoteFederation", "remote", runtime.remoteAction, currentRemoteCopy.action, runtime.remoteLoads, runtime.remoteScriptSrc, runtime.remoteScriptCount],
    ["widgetFederation", "widget", runtime.widgetAction, currentWidgetCopy.action, runtime.widgetLoads, runtime.widgetScriptSrc, runtime.widgetScriptCount],
    ["vanillaFederation", "vanilla", runtime.vanillaAction, currentVanillaCopy.action, runtime.vanillaLoads, runtime.vanillaScriptSrc, runtime.vanillaScriptCount],
    ["vueFederation", "vue", runtime.vueAction, currentVueCopy.action, runtime.vueLoads, runtime.vueScriptSrc, runtime.vueScriptCount],
    ["svelteFederation", "svelte", runtime.svelteAction, currentSvelteCopy.action, runtime.svelteLoads, runtime.svelteScriptSrc, runtime.svelteScriptCount],
  ];
  for (const [scope, name, actualText, expectedText, loads, scriptSrc, scriptCount] of loadedRemotes) {
    const expectedUrl = expectedEntryUrls[scope];
    if (actualText !== expectedText || scriptSrc !== expectedUrl || scriptCount !== 1) {
      throw new Error(`Delayed runtime config ${name} render/script mismatch: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!loads.some((load) => load.status === "loaded" && load.url === expectedUrl && load.at >= runtime.runtimeConfigResolvedAt)) {
      throw new Error(`Delayed runtime config ${name} load missing or predated config resolution: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

function assertResolvedRuntime(runtime, network) {
  assertResolvedState(runtime, "resolved");
  for (const [scope, url] of Object.entries(expectedEntryUrls)) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url)) {
      throw new Error(`Delayed runtime config ${scope} remoteEntry response missing: ${JSON.stringify(network, null, 2)}`);
    }
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedRuntimeConfigJsonUrl)) {
    throw new Error(`Runtime config JSON 200 response missing after delay: ${JSON.stringify(network, null, 2)}`);
  }
  assertSocketBoundaries(network, "resolved");
}

function assertHostHotUpdateNetwork(network, label) {
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url?.includes("hot-update"))) {
    throw new Error(`Host hot-update response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostUrl}/`))) {
    throw new Error(`Host hot-update did not use browser URL ${hostUrl} during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (hostUrl !== hostDevUrl && network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostDevUrl}/`))) {
    throw new Error(`Production-hijack host hot-update escaped to editable dev URL ${hostDevUrl} during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertSocketBoundaries(network, label) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath))) {
    throw new Error(`Host HMR was not bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`)) {
    throw new Error(`Host HMR socket stayed direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const appSocketUrl = `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === appSocketUrl)) {
    throw new Error(`Host app WebSocket did not stay direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/host-profile`)) {
    throw new Error(`Host backend profile request was not observed during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

async function selectPendingSurfaces() {
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: currentHostCopy.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-backend-profile", expectedText: "real backend federation host profile" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-fallback", expectedText: "loading remote federation panel" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-fallback", expectedText: "loading vanilla federation panel" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vue-fallback", expectedText: "loading vue federation panel" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-svelte-fallback", expectedText: "loading svelte federation panel" }));
  return selections;
}

async function selectResolvedSurfaces() {
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: currentRemoteCopy.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: currentWidgetCopy.action }));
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
  return selections;
}

async function applyHostHmrEditAndRestore() {
  await ensureInspectorOff(page);
  const markerToken = `runtime-config-delay-hmr-${Date.now()}`;
  await page.evaluate(`window.__enhanceRuntimeConfigDelayHmrMarker = {
    token: ${JSON.stringify(markerToken)},
    timeOrigin: performance.timeOrigin
  }`);
  const timeOrigin = await page.evaluate("performance.timeOrigin");

  const editCursor = page.events.length;
  writeUpdatedHostSource();
  await waitForHostCopy(nextHostCopy);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const editRuntime = await readRuntime();
  const editNetwork = summarizeNetwork(page.events.slice(editCursor));
  assertResolvedState(editRuntime, "host HMR edit", nextHostCopy);
  assertHostHotUpdateNetwork(editNetwork, "host HMR edit");
  if (editRuntime.performanceTimeOrigin !== timeOrigin || editRuntime.reloadMarker?.token !== markerToken) {
    throw new Error(`Unexpected reload during delayed runtime config host edit: ${JSON.stringify({ editRuntime, timeOrigin, markerToken }, null, 2)}`);
  }

  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const editSelections = [
    await selectAndAssertFresh(page, { selector: "#mf-host-heading", expectedText: nextHostCopy.heading }),
    await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: nextHostCopy.action }),
    await selectIframeAndAssertFresh(page, {
      frameSelector: "#mf-same-origin-frame",
      selector: "#mf-same-origin-iframe-action",
      expectedText: nextHostCopy.iframeAction,
    }),
  ];
  await ensureInspectorOff(page);

  const restoreCursor = page.events.length;
  restoreHostSource();
  await waitForHostCopy(currentHostCopy);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const restoreRuntime = await readRuntime();
  const restoreNetwork = summarizeNetwork(page.events.slice(restoreCursor));
  assertResolvedState(restoreRuntime, "host HMR restore", currentHostCopy);
  assertHostHotUpdateNetwork(restoreNetwork, "host HMR restore");
  if (restoreRuntime.performanceTimeOrigin !== timeOrigin || restoreRuntime.reloadMarker?.token !== markerToken) {
    throw new Error(
      `Unexpected reload during delayed runtime config host restore: ${JSON.stringify({ restoreRuntime, timeOrigin, markerToken }, null, 2)}`
    );
  }

  return {
    editNetworkEvents: editNetwork.length,
    editRuntime,
    editSelections: editSelections.length,
    markerToken,
    restoreNetworkEvents: restoreNetwork.length,
    restoreRuntime,
    timeOrigin,
  };
}

try {
  await navigateToDelayedRoute();
  const eventCursor = page.events.length;
  const session = await startFreshOverlaySession(page, { name: "runtime-config-delay" });
  await waitForPendingSurfaces();
  await new Promise((resolve) => setTimeout(resolve, 250));
  const pendingRuntime = await readRuntime();
  const pendingNetwork = summarizeNetwork(page.events.slice(eventCursor));
  assertPendingRuntime(pendingRuntime, pendingNetwork);
  const pendingSelections = await selectPendingSurfaces();

  await waitForResolvedSurfaces();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const resolvedRuntime = await readRuntime();
  const resolvedNetwork = summarizeNetwork(page.events.slice(eventCursor));
  assertResolvedRuntime(resolvedRuntime, resolvedNetwork);
  const resolvedSelections = await selectResolvedSurfaces();
  const hostHmr = await applyHostHmrEditAndRestore();

  page.close();
  console.log(
    JSON.stringify(
      {
        expectedEntryUrls,
        hostHmr,
        pendingNetworkEvents: pendingNetwork.length,
        pendingRuntime,
        pendingSelections: pendingSelections.length,
        resolvedNetworkEvents: resolvedNetwork.length,
        resolvedRuntime,
        resolvedSelections: resolvedSelections.length,
        runtimeConfigDelayMs,
        session,
      },
      null,
      2
    )
  );
} finally {
  restoreHostSource();
  page.close();
}
