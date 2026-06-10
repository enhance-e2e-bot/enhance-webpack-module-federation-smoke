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
  hostDevUrl,
  hostHmrHost,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteRuntimeUrl,
  remoteUrl,
  runtimeConfigFailureSecret,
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
const shouldEditHostSource = process.env.RUNTIME_CONFIG_MUTATION_EDIT_HOST === "1";
const hostState = process.argv[3] ?? (shouldEditHostSource ? "next" : "current");
const expectedHost = hostState === "next" ? nextHostCopy : hostState === "current" ? currentHostCopy : null;
const runtimeConfigControlUrl = process.env.RUNTIME_CONFIG_CONTROL_URL ?? hostDevUrl;
const page = await connectPreview(port);
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
let hostSourceEdited = false;

if (!expectedHost) {
  page.close();
  throw new Error(`Expected host state must be current or next, received ${hostState}`);
}
if (shouldEditHostSource && hostState !== "next") {
  page.close();
  throw new Error("RUNTIME_CONFIG_MUTATION_EDIT_HOST requires expected host state next");
}
if (process.env.RUNTIME_CONFIG_DELIVERY !== "async-json") {
  page.close();
  throw new Error("runtime config mutation smoke requires RUNTIME_CONFIG_DELIVERY=async-json");
}

const defaultEntryUrls = {
  remoteFederation: `${remoteRuntimeUrl}/remoteEntry.js`,
  svelteFederation: `${svelteRuntimeUrl}/remoteEntry.js`,
  vanillaFederation: `${vanillaRuntimeBaseUrl}/remoteEntry.js`,
  vueFederation: `${vueRuntimeUrl}/remoteEntry.js`,
  widgetFederation: `${widgetRuntimeUrl}/remoteEntry.js`,
};
const cacheBustedEntryUrls = {
  remoteFederation: `${remoteRuntimeUrl}/remoteEntry.js?runtime-config=changed-remote`,
  svelteFederation: `${svelteRuntimeUrl}/remoteEntry.js?runtime-config=changed-svelte`,
  vanillaFederation: `${vanillaRuntimeBaseUrl}/remoteEntry.js?runtime-config=changed-vanilla`,
  vueFederation: `${vueRuntimeUrl}/remoteEntry.js?runtime-config=changed-vue`,
  widgetFederation: `${widgetRuntimeUrl}/remoteEntry.js?runtime-config=changed-widget`,
};
const missingWidgetEntryUrls = {
  ...defaultEntryUrls,
  widgetFederation: `${widgetRuntimeUrl}/missing/remoteEntry.js?runtime-config=missing-widget`,
};
const missingRemoteEntryUrls = {
  remoteFederation: `${remoteRuntimeUrl}/missing/remoteEntry.js?runtime-config=missing-remote`,
  svelteFederation: `${svelteRuntimeUrl}/missing/remoteEntry.js?runtime-config=missing-svelte`,
  vanillaFederation: `${vanillaRuntimeBaseUrl}/missing/remoteEntry.js?runtime-config=missing-vanilla`,
  vueFederation: `${vueRuntimeUrl}/missing/remoteEntry.js?runtime-config=missing-vue`,
  widgetFederation: `${widgetRuntimeUrl}/remoteEntry.js?runtime-config=unused-widget`,
};
const expectedGoodCopy = {
  remote: currentRemoteCopy,
  svelte: currentSvelteCopy,
  vanilla: currentVanillaCopy,
  vue: currentVueCopy,
  widget: currentWidgetCopy,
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

function summarizeNetwork(events) {
  return events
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

async function setRuntimeConfigVariant(variant) {
  const response = await fetch(`${runtimeConfigControlUrl}/mf-runtime-config-control?variant=${encodeURIComponent(variant)}`, {
    method: "POST",
  });
  if (!response.ok) throw new Error(`Failed to set runtime config variant ${variant}: ${response.status}`);
  const payload = await response.json();
  if (payload.variant !== variant) {
    throw new Error(`Runtime config control returned wrong variant: ${JSON.stringify(payload)}`);
  }
  return payload;
}

async function reloadRoot() {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    for (const key of ["remote", "widget", "vanilla", "vue", "svelte"]) url.searchParams.delete(key);
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
}

async function waitForGoodSurfaces() {
  await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.remotes`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expectedGoodCopy.remote.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(expectedGoodCopy.widget.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(expectedGoodCopy.widget.workerResult)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(expectedGoodCopy.vanilla.action)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(expectedGoodCopy.vue.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(expectedGoodCopy.svelte.action)}`,
    25000
  );
}

async function waitForHostCopy(hostCopy) {
  await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.remotes`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(hostCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(hostCopy.action)}`, 20000);
  await page.waitFor(`getComputedStyle(document.documentElement).backgroundColor === ${JSON.stringify(hostCopy.rootBackground)}`, 20000);
  await page.waitFor(`getComputedStyle(document.querySelector(".host-panel")).borderTopColor === ${JSON.stringify(hostCopy.hostPanelBorder)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText === ${JSON.stringify(
      hostCopy.iframeAction
    )}`,
    20000
  );
}

async function waitForMissingWidget() {
  await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.source === "host-runtime-config-json-missing-widget"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expectedGoodCopy.remote.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-error-action")?.innerText === "Reload widget"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(expectedGoodCopy.vanilla.action)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(expectedGoodCopy.vue.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(expectedGoodCopy.svelte.action)}`,
    25000
  );
}

async function waitForMissingRemotes() {
  await page.waitFor(`window.__MF_RUNTIME_CONFIG__?.source === "host-runtime-config-json-missing-remotes"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 25000);
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 25000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 20000);
}

async function readRuntime() {
  return await page.evaluate(`(() => {
    const scriptCount = (scope) => document.querySelectorAll("script[data-dynamic-federation-remote='" + scope + "']").length;
    const scriptSrc = (scope) => document.querySelector("script[data-dynamic-federation-remote='" + scope + "']")?.src || "";
    const sameOriginFrameDocument = document.querySelector("#mf-same-origin-frame")?.contentDocument;
    return {
      bodyHasAsyncRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(asyncRuntimeConfigSecret)}),
      bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
      bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
      bodyHasRuntimeConfigFailureSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigFailureSecret)}),
      bodyHasRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigSecret)}),
      bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText,
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
      hostHeading: document.querySelector("#mf-host-heading")?.innerText,
      hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((key) => new URL(location.href).searchParams.has(key)),
      remoteAction: document.querySelector("#mf-remote-action")?.innerText,
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
      remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText,
      remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText,
      remoteLoads: window.__mfRemoteLoads || [],
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      remoteScriptCount: scriptCount("remoteFederation"),
      remoteScriptSrc: scriptSrc("remoteFederation"),
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
      runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
      runtimeConfigResolvedAt: window.__MF_RUNTIME_CONFIG_RESOLVED_AT__ || null,
      sameOriginIframeBackend: sameOriginFrameDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
      svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
      svelteErrorAction: document.querySelector("#mf-svelte-error-action")?.innerText,
      svelteErrorDetail: document.querySelector("#mf-svelte-error-detail")?.innerText,
      svelteLoads: window.__mfSvelteLoads || [],
      svelteScriptCount: scriptCount("svelteFederation"),
      svelteScriptSrc: scriptSrc("svelteFederation"),
      title: document.title,
      url: location.href,
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
      vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
      vanillaErrorAction: document.querySelector("#mf-vanilla-error-action")?.innerText,
      vanillaErrorDetail: document.querySelector("#mf-vanilla-error-detail")?.innerText,
      vanillaLoads: window.__mfVanillaLoads || [],
      vanillaScriptCount: scriptCount("vanillaFederation"),
      vanillaScriptSrc: scriptSrc("vanillaFederation"),
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
      vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
      vueErrorAction: document.querySelector("#mf-vue-error-action")?.innerText,
      vueErrorDetail: document.querySelector("#mf-vue-error-detail")?.innerText,
      vueLoads: window.__mfVueLoads || [],
      vueScriptCount: scriptCount("vueFederation"),
      vueScriptSrc: scriptSrc("vueFederation"),
      widgetAction: document.querySelector("#mf-widget-action")?.innerText,
      widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
      widgetErrorAction: document.querySelector("#mf-widget-error-action")?.innerText,
      widgetErrorDetail: document.querySelector("#mf-widget-error-detail")?.innerText,
      widgetLoads: window.__mfWidgetLoads || [],
      widgetScriptCount: scriptCount("widgetFederation"),
      widgetScriptSrc: scriptSrc("widgetFederation"),
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText
    };
  })()`);
}

function assertSharedRuntime(runtime, label) {
  if (!runtime.title.includes(String(hostPort)) || !runtime.title.endsWith("Module Federation Host Smoke")) {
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
    throw new Error(`Sentinel leaked into page text during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during ${label}: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
  }
  if (runtime.queryRemoteParams.length > 0) {
    throw new Error(`Runtime config mutation smoke used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostHeading !== expectedHost.heading || runtime.hostAction !== expectedHost.action) {
    throw new Error(`Host copy mismatch during ${label}: ${JSON.stringify({ expectedHost, runtime }, null, 2)}`);
  }
  if (runtime.rootBackground !== expectedHost.rootBackground || runtime.hostPanelBorder !== expectedHost.hostPanelBorder) {
    throw new Error(`Host CSS mismatch during ${label}: ${JSON.stringify({ expectedHost, runtime }, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.sameOriginIframeBackend !== "real backend federation iframe profile"
  ) {
    throw new Error(`Host/backend/iframe state mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertRuntimeConfig(runtime, expectedEntryUrls, expectedSource, label) {
  if (runtime.runtimeConfig?.source !== expectedSource) {
    throw new Error(`Runtime config source mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.secretSentinel !== runtimeConfigSecret) {
    throw new Error(`Runtime config sentinel mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.asyncSecretSentinel !== asyncRuntimeConfigSecret) {
    throw new Error(`Async runtime config sentinel mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfigEndpoint !== "/mf-runtime-config.json" || !Number.isFinite(runtime.runtimeConfigResolvedAt)) {
    throw new Error(`Runtime config endpoint/resolution mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [scope, url] of Object.entries(expectedEntryUrls)) {
    if (runtime.runtimeConfig?.remotes?.[scope]?.entry !== url) {
      throw new Error(`Runtime config ${scope} entry mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

function assertNetworkBoundaries(network, label) {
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
  const appSocketUrl = `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === appSocketUrl)) {
    throw new Error(`Host app WebSocket did not stay direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/host-profile`)) {
    throw new Error(`Host backend profile request was not observed during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertDirectRemoteHmr(network, label) {
  const socketGroups = [
    hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, path: "/ws", port: remotePort, url: remoteUrl }),
    hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, path: "/ws", port: widgetPort, url: widgetUrl }),
    hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, path: "/ws", port: vanillaPort, url: vanillaUrl }),
    hmrSocketUrls({ configuredHost: vueHmrHost, loopbackUrl: vueLoopbackUrl, path: "/ws", port: vuePort, url: vueUrl }),
    hmrSocketUrls({ configuredHost: svelteHmrHost, loopbackUrl: svelteLoopbackUrl, path: "/ws", port: sveltePort, url: svelteUrl }),
  ];
  for (const socketUrls of socketGroups) {
    if (!network.some((event) => event.method === "Network.webSocketCreated" && socketUrls.includes(event.url))) {
      throw new Error(`A remote HMR socket was not direct during ${label}: ${JSON.stringify({ socketUrls, network }, null, 2)}`);
    }
  }
}

function assertGoodRuntime(runtime, network, expectedEntryUrls, expectedSource, label) {
  assertSharedRuntime(runtime, label);
  assertRuntimeConfig(runtime, expectedEntryUrls, expectedSource, label);
  assertNetworkBoundaries(network, label);
  assertDirectRemoteHmr(network, label);
  const checks = [
    ["remoteFederation", "remote", runtime.remoteAction, expectedGoodCopy.remote.action, runtime.remoteScriptSrc, runtime.remoteScriptCount, runtime.remoteLoads],
    ["widgetFederation", "widget", runtime.widgetAction, expectedGoodCopy.widget.action, runtime.widgetScriptSrc, runtime.widgetScriptCount, runtime.widgetLoads],
    ["vanillaFederation", "vanilla", runtime.vanillaAction, expectedGoodCopy.vanilla.action, runtime.vanillaScriptSrc, runtime.vanillaScriptCount, runtime.vanillaLoads],
    ["vueFederation", "vue", runtime.vueAction, expectedGoodCopy.vue.action, runtime.vueScriptSrc, runtime.vueScriptCount, runtime.vueLoads],
    ["svelteFederation", "svelte", runtime.svelteAction, expectedGoodCopy.svelte.action, runtime.svelteScriptSrc, runtime.svelteScriptCount, runtime.svelteLoads],
  ];
  for (const [scope, name, actualAction, expectedAction, scriptSrc, scriptCount, loads] of checks) {
    const expectedUrl = expectedEntryUrls[scope];
    if (actualAction !== expectedAction || scriptSrc !== expectedUrl || scriptCount !== 1) {
      throw new Error(`Good ${name} runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!loads.some((load) => load.status === "loaded" && load.url === expectedUrl && load.at >= runtime.runtimeConfigResolvedAt)) {
      throw new Error(`Good ${name} load missing or stale during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedUrl)) {
      throw new Error(`Good ${name} remoteEntry response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
    }
  }
  if (
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
    runtime.vueBackendProfile !== "real backend federation vue profile" ||
    runtime.svelteBackendProfile !== "real backend federation svelte profile" ||
    runtime.widgetWorkerResult !== expectedGoodCopy.widget.workerResult
  ) {
    throw new Error(`Good runtime backend mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const event of network) {
    if (!event.url?.includes("runtime-config=changed")) continue;
    if (!/remoteEntry\.js\?runtime-config=changed-/.test(event.url)) {
      throw new Error(`Runtime config cache token leaked into a non-entry request during ${label}: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

function assertMissingWidgetRuntime(runtime, network) {
  const label = "missing widget";
  assertSharedRuntime(runtime, label);
  assertRuntimeConfig(runtime, missingWidgetEntryUrls, "host-runtime-config-json-missing-widget", label);
  assertNetworkBoundaries(network, label);
  if (runtime.remoteAction !== expectedGoodCopy.remote.action || !runtime.remotePanelPresent) {
    throw new Error(`React remote did not stay usable during missing widget config: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetAction || runtime.widgetBackendProfile || runtime.widgetWorkerResult) {
    throw new Error(`Widget rendered despite missing widget entry: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetErrorAction || !runtime.widgetErrorDetail?.includes("runtime-config=missing-widget")) {
    throw new Error(`Widget error did not stay scoped to the widget panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.vanillaAction !== expectedGoodCopy.vanilla.action || runtime.vueAction !== expectedGoodCopy.vue.action || runtime.svelteAction !== expectedGoodCopy.svelte.action) {
    throw new Error(`Unrelated remotes did not stay usable during missing widget config: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetScriptSrc !== missingWidgetEntryUrls.widgetFederation || runtime.widgetScriptCount !== 1) {
    throw new Error(`Missing widget script mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => ["error", "missing-container"].includes(load.status) && load.url === missingWidgetEntryUrls.widgetFederation)) {
    throw new Error(`Missing widget load was not recorded as a widget failure: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.url === missingWidgetEntryUrls.widgetFederation)) {
    throw new Error(`Missing widget entry request was not observed: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertMissingRemotesRuntime(runtime, network) {
  const label = "missing remotes";
  assertSharedRuntime(runtime, label);
  assertRuntimeConfig(runtime, missingRemoteEntryUrls, "host-runtime-config-json-missing-remotes", label);
  assertNetworkBoundaries(network, label);
  const errors = [
    ["remoteFederation", "remote", runtime.remoteErrorAction, runtime.remoteErrorDetail, runtime.remoteScriptSrc, runtime.remoteScriptCount, runtime.remoteLoads],
    ["vanillaFederation", "vanilla", runtime.vanillaErrorAction, runtime.vanillaErrorDetail, runtime.vanillaScriptSrc, runtime.vanillaScriptCount, runtime.vanillaLoads],
    ["vueFederation", "vue", runtime.vueErrorAction, runtime.vueErrorDetail, runtime.vueScriptSrc, runtime.vueScriptCount, runtime.vueLoads],
    ["svelteFederation", "svelte", runtime.svelteErrorAction, runtime.svelteErrorDetail, runtime.svelteScriptSrc, runtime.svelteScriptCount, runtime.svelteLoads],
  ];
  for (const [scope, name, action, detail, scriptSrc, scriptCount, loads] of errors) {
    const expectedUrl = missingRemoteEntryUrls[scope];
    if (!action?.startsWith("Reload") || !detail?.includes(`runtime-config=missing-${name}`)) {
      throw new Error(`${name} error panel mismatch during missing remotes: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (scriptSrc !== expectedUrl || scriptCount !== 1) {
      throw new Error(`${name} missing script mismatch: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!loads.some((load) => ["error", "missing-container"].includes(load.status) && load.url === expectedUrl)) {
      throw new Error(`${name} missing load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!network.some((event) => event.url === expectedUrl)) {
      throw new Error(`${name} missing entry request was not observed: ${JSON.stringify(network, null, 2)}`);
    }
  }
  if (runtime.remotePanelPresent || runtime.remoteAction || runtime.widgetAction) {
    throw new Error(`Remote/widget UI rendered during missing remotes config: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function loadVariant(variant, waitFor, assert, label) {
  await setRuntimeConfigVariant(variant);
  const cursor = page.events.length;
  await reloadRoot();
  await waitFor();
  await new Promise((resolve) => setTimeout(resolve, 750));
  const runtime = await readRuntime();
  const network = summarizeNetwork(page.events.slice(cursor));
  assert(runtime, network);
  return { label, networkEvents: network.length, runtime, variant };
}

async function applyHostHmrEditIfRequested() {
  if (!shouldEditHostSource) return null;

  await reloadRoot();
  await waitForHostCopy(currentHostCopy);
  const timeOrigin = await page.evaluate("performance.timeOrigin");
  const cursor = page.events.length;
  writeUpdatedHostSource();
  await waitForHostCopy(nextHostCopy);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const actualTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (actualTimeOrigin !== timeOrigin) {
    throw new Error(
      `Unexpected reload during runtime config mutation host edit: ${JSON.stringify({ actualTimeOrigin, timeOrigin }, null, 2)}`
    );
  }
  const network = summarizeNetwork(page.events.slice(cursor));
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url?.includes("hot-update"))) {
    throw new Error(`Host hot-update response missing before runtime config mutation: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostUrl}/`))) {
    throw new Error(`Host hot-update did not use browser URL ${hostUrl}: ${JSON.stringify(network, null, 2)}`);
  }
  if (hostUrl !== hostDevUrl && network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostDevUrl}/`))) {
    throw new Error(`Production-hijack host hot-update escaped to editable dev URL ${hostDevUrl}: ${JSON.stringify(network, null, 2)}`);
  }
  return {
    hostAction: nextHostCopy.action,
    networkEvents: network.length,
    timeOrigin,
  };
}

try {
  await setRuntimeConfigVariant("default");
  const hostHmrEditResult = await applyHostHmrEditIfRequested();
  const defaultResult = await loadVariant(
    "default",
    waitForGoodSurfaces,
    (runtime, network) => assertGoodRuntime(runtime, network, defaultEntryUrls, "host-runtime-config-json", "default"),
    "default"
  );

  const session = await startFreshOverlaySession(page, { name: "runtime-config-mutation" });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const defaultSelections = [
    await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }),
    await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expectedGoodCopy.remote.action }),
    await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: expectedGoodCopy.widget.action }),
  ];

  const cacheBustedResult = await loadVariant(
    "cache-busted",
    waitForGoodSurfaces,
    (runtime, network) =>
      assertGoodRuntime(runtime, network, cacheBustedEntryUrls, "host-runtime-config-json-cache-busted", "cache-busted"),
    "cache-busted"
  );
  await clearComposer(page);
  await ensureInspectorOn(page);
  const cacheBustedSelections = [
    await selectAndAssertFresh(page, { selector: "#mf-remote-portal-action", expectedText: expectedGoodCopy.remote.portalAction }),
    await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: expectedGoodCopy.widget.workerResult }),
    await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: expectedGoodCopy.vanilla.action }),
    await selectShadowAndAssertFresh(page, {
      expectedText: expectedGoodCopy.vue.action,
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
    }),
    await selectShadowAndAssertFresh(page, {
      expectedText: expectedGoodCopy.svelte.action,
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
    }),
  ];

  const missingWidgetResult = await loadVariant("missing-widget", waitForMissingWidget, assertMissingWidgetRuntime, "missing-widget");
  await clearComposer(page);
  await ensureInspectorOn(page);
  const missingWidgetSelections = [
    await selectAndAssertFresh(page, {
      index: 0,
      selector: ".mf-remote-duplicate-action",
      expectedText: expectedGoodCopy.remote.duplicateFirst,
    }),
    await selectAndAssertFresh(page, { selector: "#mf-widget-error-detail", expectedText: "runtime-config=missing-widget" }),
    await selectAndAssertFresh(page, { selector: "#mf-widget-error-action", expectedText: "Reload widget" }),
    await selectAndAssertFresh(page, { selector: "#mf-vanilla-backend-profile", expectedText: expectedGoodCopy.vanilla.backend }),
  ];

  const missingRemotesResult = await loadVariant("missing-remotes", waitForMissingRemotes, assertMissingRemotesRuntime, "missing-remotes");
  await clearComposer(page);
  await ensureInspectorOn(page);
  const missingRemoteSelections = [
    await selectAndAssertFresh(page, { selector: "#mf-host-generated-action", expectedText: expectedHost.generatedAction }),
    await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: "runtime-config=missing-remote" }),
    await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }),
    await selectAndAssertFresh(page, { selector: "#mf-vanilla-error-detail", expectedText: "runtime-config=missing-vanilla" }),
    await selectAndAssertFresh(page, { selector: "#mf-vue-error-detail", expectedText: "runtime-config=missing-vue" }),
    await selectAndAssertFresh(page, { selector: "#mf-svelte-error-detail", expectedText: "runtime-config=missing-svelte" }),
  ];

  await setRuntimeConfigVariant("cache-busted");
  await ensureInspectorOff(page);
  const recoveryCursor = page.events.length;
  const reloadButton = await targetRect(page, "#mf-remote-error-action");
  if (!reloadButton) throw new Error("Missing remote reload action before runtime config recovery");
  await clickAt(page, reloadButton.center.x, reloadButton.center.y);
  await waitForGoodSurfaces();
  await new Promise((resolve) => setTimeout(resolve, 750));
  const recoveryRuntime = await readRuntime();
  const recoveryNetwork = summarizeNetwork(page.events.slice(recoveryCursor));
  assertGoodRuntime(
    recoveryRuntime,
    recoveryNetwork,
    cacheBustedEntryUrls,
    "host-runtime-config-json-cache-busted",
    "cache-busted recovery"
  );
  await clearComposer(page);
  await ensureInspectorOn(page);
  const recoverySelections = [
    await selectAndAssertFresh(page, {
      index: 1,
      selector: ".mf-remote-duplicate-action",
      expectedText: expectedGoodCopy.remote.duplicateSecond,
    }),
    await selectAndAssertFresh(page, { selector: "#mf-widget-portal-action", expectedText: expectedGoodCopy.widget.portalAction }),
    await selectShadowAndAssertFresh(page, {
      expectedText: expectedGoodCopy.vue.backend,
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-backend-profile",
    }),
  ];
  const finalStore = await storeSummary(page);
  if (finalStore.leakedSecrets.length > 0) {
    throw new Error(`Selected XML leaked secrets during runtime config mutation smoke: ${JSON.stringify(finalStore, null, 2)}`);
  }

  await ensureInspectorOff(page);
  await setRuntimeConfigVariant("default");
  restoreHostSource();
  page.close();
  console.log(
    JSON.stringify(
      {
        cacheBustedResult,
        cacheBustedSelections: cacheBustedSelections.length,
        defaultResult,
        defaultSelections: defaultSelections.length,
        hostHmrEditResult,
        hostState,
        missingRemotesResult,
        missingRemoteSelections: missingRemoteSelections.length,
        missingWidgetResult,
        missingWidgetSelections: missingWidgetSelections.length,
        recoveryRuntime,
        recoverySelections: recoverySelections.length,
        session,
      },
      null,
      2
    )
  );
} catch (error) {
  await setRuntimeConfigVariant("default").catch(() => {});
  restoreHostSource();
  page.close();
  throw error;
}
