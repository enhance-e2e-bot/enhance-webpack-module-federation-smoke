import { readFileSync, writeFileSync } from "node:fs";
import {
  asyncRuntimeConfigSecret,
  backendUrl,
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
  hostHmrHost,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteRuntimeUrl,
  remoteUrl,
  runtimeConfigSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteRuntimeUrl,
  svelteUrl,
  targetRect,
  vanillaHmrHost,
  vanillaLoopbackBaseUrl,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaRuntimeBaseUrl,
  vanillaUrl,
  vueHmrHost,
  vueLoopbackUrl,
  vuePort,
  vueRuntimeUrl,
  vueUrl,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetRuntimeUrl,
  widgetUrl,
  wsUrlForHost,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const runtimeConfigDelivery = process.env.RUNTIME_CONFIG_DELIVERY ?? "script";
const expectedRuntimeConfigSource =
  runtimeConfigDelivery === "async-json"
    ? "host-runtime-config-json"
    : runtimeConfigDelivery === "import-map"
      ? "host-runtime-import-map"
      : "host-runtime-config-script";
const expectedEntryUrls = {
  remoteFederation: `${remoteRuntimeUrl}/remoteEntry.js`,
  svelteFederation: `${svelteRuntimeUrl}/remoteEntry.js`,
  vanillaFederation: `${vanillaRuntimeBaseUrl}/remoteEntry.js`,
  vueFederation: `${vueRuntimeUrl}/remoteEntry.js`,
  widgetFederation: `${widgetRuntimeUrl}/remoteEntry.js`,
};
const expectedRuntimeConfigJsonUrl = `${hostUrl}/mf-runtime-config.json`;
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];
const svelteCopyOptions = [currentSvelteCopy, nextSvelteCopy];
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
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
let hostSourceEdited = false;

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let nextSource = source;
  for (const key of keys) {
    nextSource = replaceRequired(nextSource, currentCopy[key], nextCopy[key], `${label} ${key}`);
  }
  return nextSource;
}

function writeUpdatedHostSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentHostCopy,
    keys: hostCopyKeys,
    label: "host copy",
    nextCopy: nextHostCopy,
    source: originalHostCopy,
  });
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

function oneOfCopy(copyOptions, field, value, label) {
  const match = copyOptions.find((copy) => copy[field] === value);
  if (!match) throw new Error(`Unexpected ${label}: ${value}`);
  return match;
}

function networkEvents(page) {
  return page.events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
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
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
      };
    });
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const remoteParamNames = ["remote", "widget", "vanilla", "vue", "svelte"];
    const params = new URLSearchParams(location.search);
    const config = window.__MF_RUNTIME_CONFIG__ || null;
    const scriptCount = (scope) => document.querySelectorAll("script[data-dynamic-federation-remote='" + scope + "']").length;
    return {
      bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
      bodyHasAsyncRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(asyncRuntimeConfigSecret)}),
      bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
      bodyHasRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigSecret)}),
      cspViolations: window.__mfCspViolations || [],
      hostAction: document.querySelector("#mf-host-action")?.innerText,
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
      hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
      hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
      hostHeading: document.querySelector("#mf-host-heading")?.innerText,
      hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
      importMapEntries: (() => {
        const script = document.querySelector("script[type='importmap'][data-mf-runtime-import-map]");
        if (!script) return null;
        return JSON.parse(script.textContent || "{}").imports || {};
      })(),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      queryRemoteParams: remoteParamNames.filter((name) => params.has(name)),
      remoteAction: document.querySelector("#mf-remote-action")?.innerText,
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
      remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
      remoteLoads: window.__mfRemoteLoads || [],
      remoteScriptCount: scriptCount("remoteFederation"),
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      runtimeConfig: config,
      runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
      runtimeConfigResolvedAt: window.__MF_RUNTIME_CONFIG_RESOLVED_AT__ || null,
      sameOriginIframeAction: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText,
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
      svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
      svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
      svelteLoads: window.__mfSvelteLoads || [],
      svelteScriptCount: scriptCount("svelteFederation"),
      svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
      title: document.title,
      url: location.href,
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
      vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
      vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
      vanillaLoads: window.__mfVanillaLoads || [],
      vanillaScriptCount: scriptCount("vanillaFederation"),
      vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
      vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
      vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
      vueLoads: window.__mfVueLoads || [],
      vueScriptCount: scriptCount("vueFederation"),
      vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText,
      widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
      widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
      widgetLoads: window.__mfWidgetLoads || [],
      widgetScriptCount: scriptCount("widgetFederation"),
      widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
      widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText
    };
  })()`);
}

function assertRuntime(runtime, network, label) {
  if (!runtime.title.endsWith(` ${hostPort} — Module Federation Host Smoke`)) {
    throw new Error(`Unexpected title during ${label}: ${runtime.title}`);
  }
  if (!runtime.overlayPresent || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasRuntimeConfigSecret || runtime.bodyHasAsyncRuntimeConfigSecret) {
    throw new Error(`Sentinel leaked into page text during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during ${label}: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
  }
  if (runtime.queryRemoteParams.length > 0) {
    throw new Error(`Runtime config smoke used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.source !== expectedRuntimeConfigSource) {
    throw new Error(`Runtime config object was not loaded during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.secretSentinel !== runtimeConfigSecret) {
    throw new Error(`Runtime config sentinel mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtimeConfigDelivery === "async-json") {
    if (runtime.runtimeConfig?.asyncSecretSentinel !== asyncRuntimeConfigSecret) {
      throw new Error(`Async runtime config sentinel mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (runtime.runtimeConfigEndpoint !== "/mf-runtime-config.json") {
      throw new Error(`Async runtime config endpoint mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!Number.isFinite(runtime.runtimeConfigResolvedAt)) {
      throw new Error(`Async runtime config did not record resolution time during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (runtimeConfigDelivery === "import-map") {
    if (runtime.runtimeConfigEndpoint) {
      throw new Error(`Import-map runtime config unexpectedly exposed a JSON endpoint during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    const expectedImportEntries = {
      "mf:remoteFederation": expectedEntryUrls.remoteFederation,
      "mf:svelteFederation": expectedEntryUrls.svelteFederation,
      "mf:vanillaFederation": expectedEntryUrls.vanillaFederation,
      "mf:vueFederation": expectedEntryUrls.vueFederation,
      "mf:widgetFederation": expectedEntryUrls.widgetFederation,
    };
    for (const [specifier, expectedUrl] of Object.entries(expectedImportEntries)) {
      if (runtime.importMapEntries?.[specifier] !== expectedUrl) {
        throw new Error(`Import map ${specifier} mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
      }
    }
  }
  for (const [scope, url] of Object.entries(expectedEntryUrls)) {
    const remote = runtime.runtimeConfig?.remotes?.[scope];
    if (remote?.entry !== url) {
      throw new Error(`Runtime config ${scope} URL mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  const scriptChecks = [
    ["remote", runtime.remoteScriptSrc, runtime.remoteScriptCount, runtime.remoteLoads, expectedEntryUrls.remoteFederation],
    ["widget", runtime.widgetScriptSrc, runtime.widgetScriptCount, runtime.widgetLoads, expectedEntryUrls.widgetFederation],
    ["vanilla", runtime.vanillaScriptSrc, runtime.vanillaScriptCount, runtime.vanillaLoads, expectedEntryUrls.vanillaFederation],
    ["vue", runtime.vueScriptSrc, runtime.vueScriptCount, runtime.vueLoads, expectedEntryUrls.vueFederation],
    ["svelte", runtime.svelteScriptSrc, runtime.svelteScriptCount, runtime.svelteLoads, expectedEntryUrls.svelteFederation],
  ];
  for (const [name, scriptSrc, scriptCount, loads, expectedUrl] of scriptChecks) {
    if (scriptSrc !== expectedUrl || scriptCount !== 1) {
      throw new Error(`Runtime config ${name} script mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!loads.some((load) => load.status === "loaded" && load.url === expectedUrl)) {
      throw new Error(`Runtime config ${name} load missing during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (
      runtimeConfigDelivery === "async-json" &&
      loads.some((load) => load.url === expectedUrl && load.at < runtime.runtimeConfigResolvedAt)
    ) {
      throw new Error(`Runtime config ${name} loaded before async JSON resolved during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedUrl)) {
      throw new Error(`Runtime config ${name} remoteEntry response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
    }
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${hostUrl}/mf-runtime-config.js`)) {
    throw new Error(`Runtime config script response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    runtimeConfigDelivery === "async-json" &&
    !network.some(
      (event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedRuntimeConfigJsonUrl
    )
  ) {
    throw new Error(`Runtime config JSON response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath))) {
    throw new Error(`Host HMR was not bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const directHostHmrUrls = [
    `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`,
    `ws://127.0.0.1:${hostPort}${hostHmrPath}`,
    wsUrlForHost("::1", hostPort, hostHmrPath),
    ...(hostHmrHost ? [wsUrlForHost(hostHmrHost, hostPort, hostHmrPath)] : []),
  ];
  if (network.some((event) => event.method === "Network.webSocketCreated" && directHostHmrUrls.includes(event.url))) {
    throw new Error(`Host HMR socket stayed direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const directRemoteSocketGroups = [
    hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, path: "/ws", port: remotePort, url: remoteUrl }),
    hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, path: "/ws", port: widgetPort, url: widgetUrl }),
    hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, path: "/ws", port: vanillaPort, url: vanillaUrl }),
    hmrSocketUrls({ configuredHost: vueHmrHost, loopbackUrl: vueLoopbackUrl, path: "/ws", port: vuePort, url: vueUrl }),
    hmrSocketUrls({ configuredHost: svelteHmrHost, loopbackUrl: svelteLoopbackUrl, path: "/ws", port: sveltePort, url: svelteUrl }),
  ];
  for (const socketUrls of directRemoteSocketGroups) {
    if (!network.some((event) => event.method === "Network.webSocketCreated" && socketUrls.includes(event.url))) {
      throw new Error(`A remote HMR socket was not direct during ${label}: ${JSON.stringify({ socketUrls, network }, null, 2)}`);
    }
  }
}

function assertHostRendered(runtime, expectedCopy, label) {
  if (
    runtime.hostHeading !== expectedCopy.heading ||
    runtime.hostAction !== expectedCopy.action ||
    runtime.sameOriginIframeAction !== expectedCopy.iframeAction ||
    runtime.rootBackground !== expectedCopy.rootBackground ||
    runtime.hostPanelBorder !== expectedCopy.hostPanelBorder
  ) {
    throw new Error(`Host rendered copy/style mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertHostHotUpdate(network, label) {
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url.includes("hot-update"))) {
    throw new Error(`Host hot-update response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${hostPort}/`))) {
    throw new Error(`Host hot-update did not target host port ${hostPort} during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

async function assertNoReload(page, expectedTimeOrigin, label) {
  const actualTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (actualTimeOrigin !== expectedTimeOrigin) {
    throw new Error(`Unexpected page reload during ${label}: ${JSON.stringify({ actualTimeOrigin, expectedTimeOrigin }, null, 2)}`);
  }
}

async function waitForHostRendered(page, expectedCopy) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedCopy.action)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText === ${JSON.stringify(
      expectedCopy.iframeAction
    )}`,
    20000
  );
  await page.waitFor(`getComputedStyle(document.documentElement).backgroundColor === ${JSON.stringify(expectedCopy.rootBackground)}`, 20000);
  await page.waitFor(`getComputedStyle(document.querySelector(".host-panel")).borderTopColor === ${JSON.stringify(expectedCopy.hostPanelBorder)}`, 20000);
}

let page;
let importMapHmrRuntime = null;
let importMapRevertedRuntime = null;

try {
  page = await connectPreview(port);
await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.pathname = "/";
  for (const name of ["remote", "widget", "vanilla", "vue", "svelte"]) url.searchParams.delete(name);
  location.href = url.toString();
})()`);

await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.source === ${JSON.stringify(expectedRuntimeConfigSource)}`, 10000);
await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText?.includes("real backend federation widget worker")`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === "real backend federation vanilla profile"`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === "real backend federation vue profile"`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === "real backend federation svelte profile"`, 20000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const firstRuntime = await readRuntime(page);
const firstNetwork = networkEvents(page);
assertRuntime(firstRuntime, firstNetwork, "initial load");
const hostCopy = oneOfCopy(hostCopyOptions, "heading", firstRuntime.hostHeading, "host heading");
assertHostRendered(firstRuntime, hostCopy, "initial load");
const remoteCopy = oneOfCopy(remoteCopyOptions, "heading", firstRuntime.remoteHeading, "remote heading");
const widgetCopy = oneOfCopy(widgetCopyOptions, "heading", firstRuntime.widgetHeading, "widget heading");
const vanillaCopy = oneOfCopy(vanillaCopyOptions, "heading", firstRuntime.vanillaHeading, "vanilla heading");
const vueCopy = oneOfCopy(vueCopyOptions, "heading", firstRuntime.vueHeading, "vue heading");
const svelteCopy = oneOfCopy(svelteCopyOptions, "heading", firstRuntime.svelteHeading, "svelte heading");
if (
  firstRuntime.hostAppSocketStatus !== hostAppSocketStatus ||
  firstRuntime.hostAppSocketMessage !== hostAppSocketMessage ||
  firstRuntime.hostAppSocketOrigin !== hostAppSocketOrigin ||
  firstRuntime.hostBackendProfile !== "real backend federation host profile" ||
  firstRuntime.remoteBackendProfile !== "real backend federation remote profile" ||
  firstRuntime.widgetBackendProfile !== "real backend federation widget profile" ||
  firstRuntime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
  firstRuntime.vueBackendProfile !== "real backend federation vue profile" ||
  firstRuntime.svelteBackendProfile !== "real backend federation svelte profile"
) {
  throw new Error(`Backend/runtime state mismatch on initial load: ${JSON.stringify(firstRuntime, null, 2)}`);
}

if (runtimeConfigDelivery === "import-map") {
  const timeOrigin = await page.evaluate("performance.timeOrigin");
  const editEventIndex = page.events.length;
  writeUpdatedHostSource();
  await waitForHostRendered(page, nextHostCopy);
  await assertNoReload(page, timeOrigin, "import-map host HMR edit");
  importMapHmrRuntime = await readRuntime(page);
  assertRuntime(importMapHmrRuntime, networkEvents(page), "import-map host HMR edit");
  assertHostRendered(importMapHmrRuntime, nextHostCopy, "import-map host HMR edit");
  assertHostHotUpdate(networkEvents({ events: page.events.slice(editEventIndex) }), "import-map host HMR edit");

  const restoreEventIndex = page.events.length;
  restoreHostSource();
  await waitForHostRendered(page, currentHostCopy);
  await assertNoReload(page, timeOrigin, "import-map host HMR restore");
  importMapRevertedRuntime = await readRuntime(page);
  assertRuntime(importMapRevertedRuntime, networkEvents(page), "import-map host HMR restore");
  assertHostRendered(importMapRevertedRuntime, currentHostCopy, "import-map host HMR restore");
  assertHostHotUpdate(networkEvents({ events: page.events.slice(restoreEventIndex) }), "import-map host HMR restore");
}

await startFreshOverlaySession(page, { name: "runtime-config" });
await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.source === ${JSON.stringify(expectedRuntimeConfigSource)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(remoteCopy.action)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(widgetCopy.action)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);

const initialRemoteSelection = await selectAndAssertFresh(page, {
  expectedText: remoteCopy.action,
  selector: "#mf-remote-action",
});
const initialWidgetSelection = await selectAndAssertFresh(page, {
  expectedText: widgetCopy.action,
  selector: "#mf-widget-action",
});
const initialWidgetShadowSelection = await selectShadowAndAssertFresh(page, {
  expectedText: widgetCopy.shadowAction,
  hostSelector: "#mf-widget-shadow-host",
  selector: "#mf-widget-shadow-action",
});

await ensureInspectorOff(page);
const oauthLink = await targetRect(page, "a[href*='/oauth/start']");
if (!oauthLink) throw new Error("OAuth link target missing");
await clickAt(page, oauthLink.center.x, oauthLink.center.y);
await page.waitFor(`location.pathname === "/callback" && new URLSearchParams(location.search).has("code")`, 15000);
await page.waitFor(`document.querySelector("#mf-oauth-query")?.innerText.includes("plain=kept")`, 10000);
await page.waitFor(`document.querySelector("#mf-oauth-hash")?.innerText.includes("plainHash=kept")`, 10000);
await ensureInspectorOn(page);
const callbackQuerySelection = await selectAndAssertFresh(page, {
  expectedText: "plain=kept",
  selector: "#mf-oauth-query",
});
const callbackHashSelection = await selectAndAssertFresh(page, {
  expectedText: "plainHash=kept",
  selector: "#mf-oauth-hash",
});
const callbackStore = await storeSummary(page);
if (!callbackStore.includesPlain || !callbackStore.includesPlainHash) {
  throw new Error(`OAuth ordinary params were not preserved: ${JSON.stringify(callbackStore, null, 2)}`);
}
if (callbackStore.allXml.includes(runtimeConfigSecret) || callbackStore.allXml.includes(asyncRuntimeConfigSecret)) {
  throw new Error(`Runtime config sentinel leaked into callback selected XML: ${JSON.stringify(callbackStore, null, 2)}`);
}

await ensureInspectorOff(page);
const homeButton = await targetRect(page, "nav button", 0);
if (!homeButton) throw new Error("Home button target missing");
await clickAt(page, homeButton.center.x, homeButton.center.y);
await page.waitFor(`location.pathname === "/"`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(remoteCopy.action)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(widgetCopy.workerResult)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(vanillaCopy.action)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(vueCopy.action)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(svelteCopy.action)}`, 20000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const remountRuntime = await readRuntime(page);
const remountNetwork = networkEvents(page);
assertRuntime(remountRuntime, remountNetwork, "OAuth return remount");
await clearComposer(page);
await ensureInspectorOn(page);
const remountedRemotePortalSelection = await selectAndAssertFresh(page, {
  expectedText: remoteCopy.portalAction,
  selector: "#mf-remote-portal-action",
});
const remountedVanillaSelection = await selectAndAssertFresh(page, {
  expectedText: vanillaCopy.action,
  selector: "#mf-vanilla-action",
});
const remountedVueSelection = await selectShadowAndAssertFresh(page, {
  expectedText: vueCopy.action,
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
});
const remountedSvelteSelection = await selectShadowAndAssertFresh(page, {
  expectedText: svelteCopy.action,
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
});
const finalStore = await storeSummary(page);
if (finalStore.allXml.includes(runtimeConfigSecret) || finalStore.allXml.includes(asyncRuntimeConfigSecret)) {
  throw new Error(`Runtime config sentinel leaked into remounted selected XML: ${JSON.stringify(finalStore, null, 2)}`);
}
if (finalStore.leakedSecrets.length > 0) {
  throw new Error(`Selected XML leaked secrets after remount: ${JSON.stringify(finalStore, null, 2)}`);
}

await ensureInspectorOff(page);
page.close();
console.log(
  JSON.stringify(
    {
      callbackHashSelection,
      callbackQuerySelection,
      expectedEntryUrls,
      expectedRuntimeConfigSource,
      firstRuntime,
      importMapHmrRuntime,
      importMapRevertedRuntime,
      initialRemoteSelection,
      initialWidgetSelection,
      initialWidgetShadowSelection,
      remountRuntime,
      remountedRemotePortalSelection,
      remountedSvelteSelection,
      remountedVanillaSelection,
      remountedVueSelection,
    },
    null,
    2
  )
);
} finally {
  restoreHostSource();
  page?.close();
}
