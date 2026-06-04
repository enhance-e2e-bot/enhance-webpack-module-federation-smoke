import {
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
  nextWidgetCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteUrl,
  vanillaHmrHost,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaUrl,
  vueHmrHost,
  vueLoopbackUrl,
  vuePort,
  vueUrl,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetUrl,
  wsUrlForHost,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const hmrState = process.argv[3] ?? "current";
const expectedHost = hmrState === "next" ? nextHostCopy : hmrState === "current" ? currentHostCopy : null;
const expectedRemote = hmrState === "next" ? nextRemoteCopy : hmrState === "current" ? currentRemoteCopy : null;
const expectedWidget = hmrState === "next" ? nextWidgetCopy : hmrState === "current" ? currentWidgetCopy : null;
const publicPathToken = `public-path-alias-${Date.now()}`;

if (!expectedHost || !expectedRemote || !expectedWidget) {
  throw new Error(`Expected state must be current or next, received ${hmrState}`);
}

function normalizeAliasPath(value, name) {
  const raw = (value || "").trim();
  if (!raw) throw new Error(`${name} must be set for public path alias smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function aliasBaseUrl(origin, aliasPath) {
  return `${origin}${aliasPath}`;
}

function entryUrl(origin, aliasPath, cacheSuffix) {
  return `${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js?public-path=${publicPathToken}-${cacheSuffix}`;
}

const aliases = {
  remote: normalizeAliasPath(process.env.REMOTE_PUBLIC_PATH_ALIAS, "REMOTE_PUBLIC_PATH_ALIAS"),
  svelte: normalizeAliasPath(process.env.SVELTE_PUBLIC_PATH_ALIAS, "SVELTE_PUBLIC_PATH_ALIAS"),
  vanilla: normalizeAliasPath(process.env.VANILLA_PUBLIC_PATH_ALIAS, "VANILLA_PUBLIC_PATH_ALIAS"),
  vue: normalizeAliasPath(process.env.VUE_PUBLIC_PATH_ALIAS, "VUE_PUBLIC_PATH_ALIAS"),
  widget: normalizeAliasPath(process.env.WIDGET_PUBLIC_PATH_ALIAS, "WIDGET_PUBLIC_PATH_ALIAS"),
};
const aliasBases = {
  remote: aliasBaseUrl(remoteLoopbackUrl, aliases.remote),
  svelte: aliasBaseUrl(svelteLoopbackUrl, aliases.svelte),
  vanilla: aliasBaseUrl(vanillaLoopbackUrl, aliases.vanilla),
  vue: aliasBaseUrl(vueLoopbackUrl, aliases.vue),
  widget: aliasBaseUrl(widgetLoopbackUrl, aliases.widget),
};
const entryUrls = {
  remote: entryUrl(remoteLoopbackUrl, aliases.remote, "remote"),
  svelte: entryUrl(svelteLoopbackUrl, aliases.svelte, "svelte"),
  vanilla: entryUrl(vanillaLoopbackUrl, aliases.vanilla, "vanilla"),
  vue: entryUrl(vueLoopbackUrl, aliases.vue, "vue"),
  widget: entryUrl(widgetLoopbackUrl, aliases.widget, "widget"),
};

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

const page = await connectPreview(port);

await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.pathname = "/";
  url.hash = "";
  url.searchParams.set("remote", ${JSON.stringify(entryUrls.remote)});
  url.searchParams.set("widget", ${JSON.stringify(entryUrls.widget)});
  url.searchParams.set("vanilla", ${JSON.stringify(entryUrls.vanilla)});
  url.searchParams.set("vue", ${JSON.stringify(entryUrls.vue)});
  url.searchParams.set("svelte", ${JSON.stringify(entryUrls.svelte)});
  location.href = url.toString();
})()`);

await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 15000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(expectedWidget.workerResult)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(expectedWidget.lazyMetric)}`, 20000);
await page.waitFor(
  `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(expectedWidget.shadowBackend)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 20000);
await page.waitFor(
  `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowBackend)}`,
  20000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`,
  20000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(currentVueCopy.shadowBackend)}`,
  20000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`,
  20000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowBackend)}`,
  20000
);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(() => ({
  bodyHasAsyncRuntimeConfigSecret: document.body.innerText.includes("async-runtime-config-secret-federation-durable"),
  bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
  bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
  bodyHasRuntimeConfigSecret: document.body.innerText.includes("runtime-config-secret-federation-durable"),
  bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
  cspViolations: window.__mfCspViolations || [],
  hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
  hostAction: document.querySelector("#mf-host-action")?.innerText,
  hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
  hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
  hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  overlayPresent: Boolean(document.querySelector("enhance-overlay")),
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  remoteLoads: window.__mfRemoteLoads || [],
  remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
  remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
  rootBackground: getComputedStyle(document.documentElement).backgroundColor,
  svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
  svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
  svelteLoads: window.__mfSvelteLoads || [],
  svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
  title: document.title,
  url: location.href,
  vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vanillaLoads: window.__mfVanillaLoads || [],
  vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
  vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
  vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  vueLoads: window.__mfVueLoads || [],
  vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
  widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
  widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
  widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
  widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
  widgetLoads: window.__mfWidgetLoads || [],
  widgetPanelBorder: getComputedStyle(document.querySelector(".widget-panel")).borderTopColor,
  widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
  widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
  widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
  widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText
}))()`);
const network = summarizeNetwork(page.events);

if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
  throw new Error(`Unexpected title during public path alias smoke: ${runtime.title}`);
}
if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
  throw new Error(`Overlay/status mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.bodyHasBackendSecret ||
  runtime.bodyHasSourceMapSecret ||
  runtime.bodyHasRuntimeConfigSecret ||
  runtime.bodyHasAsyncRuntimeConfigSecret
) {
  throw new Error(`Sentinel leaked into public path alias page text: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.cspViolations.length > 0) {
  throw new Error(`CSP violations during public path alias smoke: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
}
if (runtime.hostHeading !== expectedHost.heading || runtime.hostAction !== expectedHost.action) {
  throw new Error(`Host copy mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteAction !== expectedRemote.action || runtime.remotePanelBorder !== expectedRemote.remotePanelBorder) {
  throw new Error(`Remote copy/style mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.widgetAction !== expectedWidget.action ||
  runtime.widgetWorkerResult !== expectedWidget.workerResult ||
  runtime.widgetLazyMetric !== expectedWidget.lazyMetric ||
  runtime.widgetShadowAction !== expectedWidget.shadowAction ||
  runtime.widgetShadowBackend !== expectedWidget.shadowBackend ||
  runtime.widgetPanelBorder !== expectedWidget.widgetPanelBorder
) {
  throw new Error(`Widget copy/style/worker mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vanillaAction !== currentVanillaCopy.action ||
  runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  runtime.vueAction !== currentVueCopy.action ||
  runtime.vueBackendProfile !== currentVueCopy.backend ||
  runtime.svelteAction !== currentSvelteCopy.action ||
  runtime.svelteBackendProfile !== currentSvelteCopy.backend
) {
  throw new Error(`Unedited remote content mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostBackendProfile !== "real backend federation host profile" ||
  runtime.remoteBackendProfile !== "real backend federation remote profile" ||
  runtime.widgetBackendProfile !== "real backend federation widget profile" ||
  runtime.hostBackendSocket !== "real backend federation websocket" ||
  runtime.remoteBackendSocket !== "real backend federation websocket" ||
  runtime.widgetBackendSocket !== "real backend federation websocket"
) {
  throw new Error(`Backend state mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Host same-origin app WebSocket mismatch during public path alias smoke: ${JSON.stringify(runtime, null, 2)}`);
}

const scriptChecks = [
  ["remote", runtime.remoteScriptSrc, runtime.remoteLoads, entryUrls.remote],
  ["widget", runtime.widgetScriptSrc, runtime.widgetLoads, entryUrls.widget],
  ["vanilla", runtime.vanillaScriptSrc, runtime.vanillaLoads, entryUrls.vanilla],
  ["vue", runtime.vueScriptSrc, runtime.vueLoads, entryUrls.vue],
  ["svelte", runtime.svelteScriptSrc, runtime.svelteLoads, entryUrls.svelte],
];
for (const [name, scriptSrc, loads, expectedUrl] of scriptChecks) {
  if (scriptSrc !== expectedUrl) {
    throw new Error(`${name} script did not use the alias entry URL: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!loads.some((load) => load.status === "loaded" && load.url === expectedUrl)) {
    throw new Error(`${name} alias load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedUrl)) {
    throw new Error(`${name} alias remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
}

const publicPathAssertions = [
  { includes: "RemotePanel", label: "remote exposed chunk", prefix: `${aliasBases.remote}/` },
  { includes: "WidgetBadge", label: "widget exposed chunk", prefix: `${aliasBases.widget}/` },
  { includes: "widget-lazy-metric", label: "widget lazy chunk", prefix: `${aliasBases.widget}/` },
  { includes: "widget-worker", label: "widget worker asset", prefix: `${aliasBases.widget}/` },
  { includes: "widget-badge.svg", label: "widget image asset", prefix: `${aliasBases.widget}/` },
  { includes: "VanillaIsland", label: "vanilla exposed chunk", prefix: `${aliasBases.vanilla}/` },
  { includes: "VueIsland", label: "vue exposed chunk", prefix: `${aliasBases.vue}/` },
  { includes: "SvelteIsland", label: "svelte exposed chunk", prefix: `${aliasBases.svelte}/` },
];
for (const assertion of publicPathAssertions) {
  const matches = network.filter(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(assertion.prefix) &&
      event.url.includes(assertion.includes)
  );
  if (matches.length === 0) {
    throw new Error(`Did not observe ${assertion.label} from alias public path ${assertion.prefix}: ${JSON.stringify(network, null, 2)}`);
  }
  if (matches.some((event) => event.url.includes(publicPathToken))) {
    throw new Error(`Alias entry cache token leaked into ${assertion.label}: ${JSON.stringify(matches, null, 2)}`);
  }
}
if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${aliasBases.widget}/`)) {
  throw new Error(`Widget asset did not render from alias public path: ${JSON.stringify(runtime, null, 2)}`);
}
for (const event of network) {
  if (!event.url?.includes(publicPathToken)) continue;
  if (event.type === "Document" && event.url.startsWith(`${hostUrl}/?`)) continue;
  if (!/remoteEntry\.js\?public-path=/.test(event.url)) {
    throw new Error(`Alias cache token leaked into a non-entry request: ${JSON.stringify(network, null, 2)}`);
  }
}

const hmrSocketGroups = [
  hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, path: "/ws", port: remotePort, url: remoteUrl }),
  hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, path: "/ws", port: widgetPort, url: widgetUrl }),
  hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, path: "/ws", port: vanillaPort, url: vanillaUrl }),
  hmrSocketUrls({ configuredHost: vueHmrHost, loopbackUrl: vueLoopbackUrl, path: "/ws", port: vuePort, url: vueUrl }),
  hmrSocketUrls({ configuredHost: svelteHmrHost, loopbackUrl: svelteLoopbackUrl, path: "/ws", port: sveltePort, url: svelteUrl }),
];
for (const sockets of hmrSocketGroups) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && sockets.includes(event.url))) {
    throw new Error(`Did not observe direct alias remote HMR socket from ${JSON.stringify(sockets)}: ${JSON.stringify(network, null, 2)}`);
  }
}
const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
if (
  !network.some(
    (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
  )
) {
  throw new Error(`Did not observe bridged host HMR socket during public path alias smoke: ${JSON.stringify(network, null, 2)}`);
}
const directHostHmrUrls = [
  `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`,
  `ws://127.0.0.1:${hostPort}${hostHmrPath}`,
  wsUrlForHost("::1", hostPort, hostHmrPath),
  ...(hostHmrHost ? [wsUrlForHost(hostHmrHost, hostPort, hostHmrPath)] : []),
];
if (network.some((event) => event.method === "Network.webSocketCreated" && directHostHmrUrls.includes(event.url))) {
  throw new Error(`Host HMR socket was not bridged during public path alias smoke: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
  throw new Error(`Did not observe direct host app WebSocket during public path alias smoke: ${JSON.stringify(network, null, 2)}`);
}
for (const backendPath of [
  "/api/host-profile",
  "/api/remote-profile",
  "/api/widget-profile",
  "/api/widget-worker",
  "/api/widget-shadow",
  "/api/vanilla-profile",
  "/api/vanilla-shadow",
  "/api/vue-profile",
  "/api/vue-shadow",
  "/api/svelte-profile",
  "/api/svelte-shadow",
]) {
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
    throw new Error(`Did not observe direct backend traffic ${backendPath}: ${JSON.stringify(network, null, 2)}`);
  }
}

await startFreshOverlaySession(page, { name: `public-path-alias-${hmrState}` });
await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expectedRemote.action)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: expectedRemote.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: expectedWidget.workerResult, selector: "#mf-widget-worker-result" });
await selectAndAssertFresh(page, { expectedText: currentVanillaCopy.action, selector: "#mf-vanilla-action" });
await selectShadowAndAssertFresh(page, {
  expectedText: currentVueCopy.action,
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
});
await selectShadowAndAssertFresh(page, {
  expectedText: currentSvelteCopy.action,
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(expectedRemote.action) ||
  !store.allXml.includes(expectedWidget.workerResult) ||
  !store.allXml.includes(currentVanillaCopy.action) ||
  !store.allXml.includes(currentVueCopy.action) ||
  !store.allXml.includes(currentSvelteCopy.action)
) {
  throw new Error(`Public path alias selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Public path alias selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(JSON.stringify({ aliasBases, entryUrls, hmrState, publicPathToken, runtime }, null, 2));
