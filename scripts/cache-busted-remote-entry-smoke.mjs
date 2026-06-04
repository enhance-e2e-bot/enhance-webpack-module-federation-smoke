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
  vanillaLoopbackBaseUrl,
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
const cacheToken = `entry-cache-${Date.now()}`;
const entryUrls = {
  remote: `${remoteLoopbackUrl}/remoteEntry.js?cache=${cacheToken}-remote`,
  widget: `${widgetLoopbackUrl}/remoteEntry.js?cache=${cacheToken}-widget`,
  vanilla: `${vanillaLoopbackBaseUrl}/remoteEntry.js?cache=${cacheToken}-vanilla`,
  vue: `${vueLoopbackUrl}/remoteEntry.js?cache=${cacheToken}-vue`,
  svelte: `${svelteLoopbackUrl}/remoteEntry.js?cache=${cacheToken}-svelte`,
};

const page = await connectPreview(port);

await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.searchParams.set("remote", ${JSON.stringify(entryUrls.remote)});
  url.searchParams.set("widget", ${JSON.stringify(entryUrls.widget)});
  url.searchParams.set("vanilla", ${JSON.stringify(entryUrls.vanilla)});
  url.searchParams.set("vue", ${JSON.stringify(entryUrls.vue)});
  url.searchParams.set("svelte", ${JSON.stringify(entryUrls.svelte)});
  location.href = url.toString();
})()`);

await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 15000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(currentVueCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowBackend)}`, 20000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(() => ({
  url: location.href,
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
  widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
  vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
  vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
  vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
  vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
  vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
  vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText,
  vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText,
  svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
  svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
  svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
  svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText,
  svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText,
  widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
  widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
  widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
  hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
  hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
  overlayPresent: Boolean(document.querySelector("enhance-overlay")),
  remoteLoads: window.__mfRemoteLoads || [],
  widgetLoads: window.__mfWidgetLoads || [],
  vanillaLoads: window.__mfVanillaLoads || [],
  vueLoads: window.__mfVueLoads || [],
  svelteLoads: window.__mfSvelteLoads || [],
  remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
  widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
  vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
  vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
  svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
  bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
  bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
  bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation")
}))()`);

const network = page.events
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
    if (event.method === "Network.requestWillBeSent") return { method: event.method, type: event.params.type, url: event.params.request.url };
    if (event.method === "Network.responseReceived") {
      return {
        method: event.method,
        type: event.params.type,
        status: event.params.response.status,
        url: event.params.response.url,
      };
    }
    return {
      method: event.method,
      type: event.params.type,
      errorText: event.params.errorText,
      requestId: event.params.requestId,
    };
  });

if (!runtime.overlayPresent || runtime.bodyHasDevServerStatus || runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
  throw new Error(`Bad cache-busted runtime: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteScriptSrc !== entryUrls.remote) throw new Error(`Cache-busted remote script mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetScriptSrc !== entryUrls.widget) throw new Error(`Cache-busted widget script mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.vanillaScriptSrc !== entryUrls.vanilla) throw new Error(`Cache-busted vanilla script mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.vueScriptSrc !== entryUrls.vue) throw new Error(`Cache-busted vue script mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.svelteScriptSrc !== entryUrls.svelte) throw new Error(`Cache-busted svelte script mismatch: ${JSON.stringify(runtime, null, 2)}`);

for (const [name, url] of Object.entries(entryUrls)) {
  const loads = runtime[`${name}Loads`];
  if (!loads.some((load) => load.status === "loaded" && load.url === url)) {
    throw new Error(`Cache-busted ${name} load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url)) {
    throw new Error(`Cache-busted ${name} remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
}

const chunkAssertions = [
  { label: "remote", origin: `${remoteLoopbackUrl}/`, includes: "RemotePanel" },
  { label: "widget", origin: `${widgetLoopbackUrl}/`, includes: "WidgetBadge" },
  { label: "widget lazy", origin: `${widgetLoopbackUrl}/`, includes: "widget-lazy-metric" },
  { label: "widget worker", origin: `${widgetLoopbackUrl}/`, includes: "widget-worker" },
  { label: "widget asset", origin: `${widgetLoopbackUrl}/`, includes: "widget-badge.svg" },
  { label: "vanilla", origin: `${vanillaLoopbackBaseUrl}/`, includes: "VanillaIsland" },
  { label: "vue", origin: `${vueLoopbackUrl}/`, includes: "VueIsland" },
  { label: "svelte", origin: `${svelteLoopbackUrl}/`, includes: "SvelteIsland" },
];
for (const assertion of chunkAssertions) {
  const matches = network.filter(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(assertion.origin) &&
      event.url.includes(assertion.includes)
  );
  if (matches.length === 0) {
    throw new Error(`Did not observe cache-busted ${assertion.label} asset/chunk: ${JSON.stringify(network, null, 2)}`);
  }
  if (matches.some((event) => event.url.includes(cacheToken))) {
    throw new Error(`Cache token leaked into ${assertion.label} chunk URL: ${JSON.stringify(matches, null, 2)}`);
  }
}

if (runtime.remoteAction !== currentRemoteCopy.action) throw new Error(`Remote content mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetAction !== currentWidgetCopy.action) throw new Error(`Widget content mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetWorkerResult !== currentWidgetCopy.workerResult) throw new Error(`Widget worker mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetShadowAction !== currentWidgetCopy.shadowAction || runtime.widgetShadowBackend !== currentWidgetCopy.shadowBackend) {
  throw new Error(`Widget shadow mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vanillaAction !== currentVanillaCopy.action ||
  runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  runtime.vanillaShadowAction !== currentVanillaCopy.shadowAction ||
  runtime.vanillaShadowBackend !== currentVanillaCopy.shadowBackend
) {
  throw new Error(`Vanilla content mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vueAction !== currentVueCopy.action ||
  runtime.vueBackendProfile !== currentVueCopy.backend ||
  runtime.vueShadowAction !== currentVueCopy.shadowAction ||
  runtime.vueShadowBackend !== currentVueCopy.shadowBackend
) {
  throw new Error(`Vue content mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.svelteAction !== currentSvelteCopy.action ||
  runtime.svelteBackendProfile !== currentSvelteCopy.backend ||
  runtime.svelteShadowAction !== currentSvelteCopy.shadowAction ||
  runtime.svelteShadowBackend !== currentSvelteCopy.shadowBackend
) {
  throw new Error(`Svelte content mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${widgetLoopbackUrl}/`)) {
  throw new Error(`Widget asset mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetBackendProfile !== "real backend federation widget profile") throw new Error(`Widget backend mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.hostBackendSocket !== "real backend federation websocket") throw new Error(`Host socket mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Host same-origin app WebSocket mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteBackendSocket !== "real backend federation websocket") throw new Error(`Remote socket mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetBackendSocket !== "real backend federation websocket") throw new Error(`Widget socket mismatch: ${JSON.stringify(runtime, null, 2)}`);

const hmrSocketGroups = [
  hmrSocketUrls({ url: remoteUrl, loopbackUrl: remoteLoopbackUrl, configuredHost: remoteHmrHost, port: remotePort }),
  hmrSocketUrls({ url: widgetUrl, loopbackUrl: widgetLoopbackUrl, configuredHost: widgetHmrHost, port: widgetPort }),
  hmrSocketUrls({ url: vanillaUrl, loopbackUrl: vanillaLoopbackUrl, configuredHost: vanillaHmrHost, port: vanillaPort }),
  hmrSocketUrls({ url: vueUrl, loopbackUrl: vueLoopbackUrl, configuredHost: vueHmrHost, port: vuePort }),
  hmrSocketUrls({ url: svelteUrl, loopbackUrl: svelteLoopbackUrl, configuredHost: svelteHmrHost, port: sveltePort }),
];
for (const sockets of hmrSocketGroups) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && sockets.includes(event.url))) {
    throw new Error(`Did not observe direct cache-busted HMR socket from ${JSON.stringify(sockets)}: ${JSON.stringify(network, null, 2)}`);
  }
}
const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
if (
  !network.some(
    (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
  )
) {
  throw new Error(`Did not observe bridged host HMR socket: ${JSON.stringify(network, null, 2)}`);
}
const directHostHmrUrls = [
  `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`,
  `ws://127.0.0.1:${hostPort}${hostHmrPath}`,
  wsUrlForHost("::1", hostPort, hostHmrPath),
  ...(hostHmrHost ? [wsUrlForHost(hostHmrHost, hostPort, hostHmrPath)] : []),
];
if (network.some((event) => event.method === "Network.webSocketCreated" && directHostHmrUrls.includes(event.url))) {
  throw new Error(`Host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
}
if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.includes("/dev-server/ws"))) {
  throw new Error(`A non-HMR /ws socket was bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
  throw new Error(`Did not observe direct host same-origin app WebSocket: ${JSON.stringify(network, null, 2)}`);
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

await startFreshOverlaySession(page, { name: "cache-busted" });
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: currentRemoteCopy.action });
await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: currentWidgetCopy.workerResult });
await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: currentVanillaCopy.action });
await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
  expectedText: currentVueCopy.action,
});
await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
  expectedText: currentSvelteCopy.action,
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(currentRemoteCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.workerResult) ||
  !store.allXml.includes(currentVanillaCopy.action) ||
  !store.allXml.includes(currentVueCopy.action) ||
  !store.allXml.includes(currentSvelteCopy.action)
) {
  throw new Error(`Cache-busted selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Cache-busted selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(JSON.stringify({ entryUrls, runtime, cacheToken }, null, 2));
