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
  ensureInspectorOn,
  ensureInspectorOff,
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
  remoteRuntimeUrl,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteRuntimeUrl,
  svelteUrl,
  vanillaHmrHost,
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
  wsUrlForHost
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);

await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.searchParams.set("remote", ${JSON.stringify(remoteRuntimeUrl)});
  url.searchParams.set("widget", ${JSON.stringify(widgetRuntimeUrl)});
  url.searchParams.set("vanilla", ${JSON.stringify(vanillaRuntimeBaseUrl)});
  url.searchParams.set("vue", ${JSON.stringify(vueRuntimeUrl)});
  url.searchParams.set("svelte", ${JSON.stringify(svelteRuntimeUrl)});
  location.href = url.toString();
})()`);

await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 15000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
await page.waitFor(`document.querySelector("#mf-widget-direct-worker-policy")?.innerText === ${JSON.stringify(currentWidgetCopy.directWorkerPolicy)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-script-status")?.innerText === ${JSON.stringify(currentWidgetCopy.workerScriptStatus)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(currentWidgetCopy.lazyMetric)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(currentVanillaCopy.backend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === ${JSON.stringify(currentVueCopy.backend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText === ${JSON.stringify(currentVueCopy.shadowAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(currentVueCopy.shadowBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === ${JSON.stringify(currentSvelteCopy.backend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowBackend)}`, 20000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(() => ({
  url: location.href,
  title: document.title,
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
  widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
  widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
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
  hostBackendDirect: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendDirect: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendDirect: document.querySelector("#mf-widget-backend-profile")?.innerText,
  vanillaBackendDirect: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vueBackendDirect: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  svelteBackendDirect: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
  bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable")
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
        url: event.params.response.url
      };
    }
    return {
      method: event.method,
      type: event.params.type,
      errorText: event.params.errorText,
      requestId: event.params.requestId
    };
  });

if (!runtime.overlayPresent || runtime.bodyHasDevServerStatus) {
  throw new Error(`Bad dynamic remote baseline: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteScriptSrc !== `${remoteRuntimeUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic remote script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetScriptSrc !== `${widgetRuntimeUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic widget script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vanillaScriptSrc !== `${vanillaRuntimeBaseUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic vanilla script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vueScriptSrc !== `${vueRuntimeUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic vue script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.svelteScriptSrc !== `${svelteRuntimeUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic svelte script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.widgetDirectWorkerPolicy !== currentWidgetCopy.directWorkerPolicy ||
  runtime.widgetWorkerScriptStatus !== currentWidgetCopy.workerScriptStatus
) {
  throw new Error(`Dynamic widget direct worker policy mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetWorkerResult !== currentWidgetCopy.workerResult || runtime.widgetLazyMetric !== currentWidgetCopy.lazyMetric) {
  throw new Error(`Dynamic widget worker/lazy mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetShadowAction !== currentWidgetCopy.shadowAction || runtime.widgetShadowBackend !== currentWidgetCopy.shadowBackend) {
  throw new Error(`Dynamic widget shadow mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vanillaAction !== currentVanillaCopy.action ||
  runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  runtime.vanillaShadowAction !== currentVanillaCopy.shadowAction ||
  runtime.vanillaShadowBackend !== currentVanillaCopy.shadowBackend
) {
  throw new Error(`Dynamic vanilla mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vueAction !== currentVueCopy.action ||
  runtime.vueBackendProfile !== currentVueCopy.backend ||
  runtime.vueShadowAction !== currentVueCopy.shadowAction ||
  runtime.vueShadowBackend !== currentVueCopy.shadowBackend
) {
  throw new Error(`Dynamic vue mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.svelteAction !== currentSvelteCopy.action ||
  runtime.svelteBackendProfile !== currentSvelteCopy.backend ||
  runtime.svelteShadowAction !== currentSvelteCopy.shadowAction ||
  runtime.svelteShadowBackend !== currentSvelteCopy.shadowBackend
) {
  throw new Error(`Dynamic svelte mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${widgetRuntimeUrl}/`)) {
  throw new Error(`Dynamic widget asset did not load from runtime widget origin: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Dynamic host same-origin app WebSocket mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.vanillaLoads.some((load) => load.status === "loaded" && load.url === `${vanillaRuntimeBaseUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic vanilla load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.vueLoads.some((load) => load.status === "loaded" && load.url === `${vueRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic vue load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.svelteLoads.some((load) => load.status === "loaded" && load.url === `${svelteRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic svelte load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe runtime remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe runtime widget remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${vanillaRuntimeBaseUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe runtime vanilla remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${vueRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe runtime vue remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${svelteRuntimeUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe runtime svelte remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${vanillaRuntimeBaseUrl}/`) &&
      event.url.includes("VanillaIsland")
  )
) {
  throw new Error(`Did not observe runtime vanilla federated chunk from prefixed path: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${vueRuntimeUrl}/`) &&
      event.url.includes("VueIsland")
  )
) {
  throw new Error(`Did not observe runtime vue federated chunk: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${svelteRuntimeUrl}/`) &&
      event.url.includes("SvelteIsland")
  )
) {
  throw new Error(`Did not observe runtime svelte federated chunk: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${widgetRuntimeUrl}/`) &&
      event.url.includes("widget-lazy-metric")
  )
) {
  throw new Error(`Did not observe runtime widget lazy chunk: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${widgetRuntimeUrl}/`) &&
      event.url.includes("widget-worker")
  )
) {
  throw new Error(`Did not observe runtime widget worker script fetch: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(`${widgetRuntimeUrl}/`) &&
      event.url.includes("widget-badge.svg")
  )
) {
  throw new Error(`Did not observe runtime widget asset: ${JSON.stringify(network, null, 2)}`);
}
const remoteHmrUrls = hmrSocketUrls({ url: remoteUrl, loopbackUrl: remoteLoopbackUrl, configuredHost: remoteHmrHost, port: remotePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct loopback remote HMR socket: ${JSON.stringify(network, null, 2)}`);
}
const widgetHmrUrls = hmrSocketUrls({ url: widgetUrl, loopbackUrl: widgetLoopbackUrl, configuredHost: widgetHmrHost, port: widgetPort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct loopback widget HMR socket: ${JSON.stringify(network, null, 2)}`);
}
const vanillaHmrUrls = hmrSocketUrls({ url: vanillaUrl, loopbackUrl: vanillaLoopbackUrl, configuredHost: vanillaHmrHost, port: vanillaPort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && vanillaHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct loopback vanilla HMR socket: ${JSON.stringify(network, null, 2)}`);
}
const vueHmrUrls = hmrSocketUrls({ url: vueUrl, loopbackUrl: vueLoopbackUrl, configuredHost: vueHmrHost, port: vuePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && vueHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct loopback vue HMR socket: ${JSON.stringify(network, null, 2)}`);
}
const svelteHmrUrls = hmrSocketUrls({ url: svelteUrl, loopbackUrl: svelteLoopbackUrl, configuredHost: svelteHmrHost, port: sveltePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && svelteHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct loopback svelte HMR socket: ${JSON.stringify(network, null, 2)}`);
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
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic remote: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic widget: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-worker`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic widget worker: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-shadow`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic widget shadow: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vanilla-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic vanilla: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vanilla-shadow`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic vanilla shadow: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vue-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic vue: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vue-shadow`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic vue shadow: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/svelte-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic svelte: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/svelte-shadow`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic svelte shadow: ${JSON.stringify(network, null, 2)}`);
}

await startFreshOverlaySession(page, { name: "dynamic" });
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const remoteSelection = await selectAndAssertFresh(page, {
  selector: "#mf-remote-action",
  expectedText: currentRemoteCopy.action
});
const widgetSelection = await selectAndAssertFresh(page, {
  selector: "#mf-widget-action",
  expectedText: currentWidgetCopy.action
});
const widgetWorkerSelection = await selectAndAssertFresh(page, {
  selector: "#mf-widget-worker-result",
  expectedText: currentWidgetCopy.workerResult
});
const widgetDirectWorkerSelection = await selectAndAssertFresh(page, {
  selector: "#mf-widget-direct-worker-policy",
  expectedText: currentWidgetCopy.directWorkerPolicy
});
const widgetShadowSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-widget-shadow-host",
  selector: "#mf-widget-shadow-action",
  expectedText: currentWidgetCopy.shadowAction
});
const vanillaSelection = await selectAndAssertFresh(page, {
  selector: "#mf-vanilla-action",
  expectedText: currentVanillaCopy.action
});
const vanillaShadowSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-vanilla-shadow-host",
  selector: "#mf-vanilla-shadow-action",
  expectedText: currentVanillaCopy.shadowAction
});
const vueSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
  expectedText: currentVueCopy.action
});
const vueShadowSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-shadow-action",
  expectedText: currentVueCopy.shadowAction
});
const svelteSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
  expectedText: currentSvelteCopy.action
});
const svelteShadowSelection = await selectShadowAndAssertFresh(page, {
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-shadow-action",
  expectedText: currentSvelteCopy.shadowAction
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(currentRemoteCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.workerResult) ||
  !store.allXml.includes(currentWidgetCopy.directWorkerPolicy) ||
  !store.allXml.includes(currentWidgetCopy.shadowAction) ||
  !store.allXml.includes(currentVanillaCopy.action) ||
  !store.allXml.includes(currentVanillaCopy.shadowAction) ||
  !store.allXml.includes(currentVueCopy.action) ||
  !store.allXml.includes(currentVueCopy.shadowAction) ||
  !store.allXml.includes(currentSvelteCopy.action) ||
  !store.allXml.includes(currentSvelteCopy.shadowAction)
) {
  throw new Error(
    `Dynamic remote selected XML missed remote/widget action: ${JSON.stringify(
      {
        remoteSelection,
        widgetSelection,
        widgetWorkerSelection,
        widgetDirectWorkerSelection,
        widgetShadowSelection,
        vanillaSelection,
        vanillaShadowSelection,
        vueSelection,
        vueShadowSelection,
        svelteSelection,
        svelteShadowSelection,
        store,
      },
      null,
      2
    )}`
  );
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Dynamic remote selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}

await ensureInspectorOff(page);
page.close();
console.log(
  JSON.stringify(
    {
      runtime,
      remoteRuntimeUrl,
      widgetRuntimeUrl,
      vanillaRuntimeBaseUrl,
      vueRuntimeUrl,
      svelteRuntimeUrl,
      selected: currentRemoteCopy.action,
      widget: currentWidgetCopy.action,
      vanilla: currentVanillaCopy.action,
      vue: currentVueCopy.action,
      svelte: currentSvelteCopy.action,
    },
    null,
    2
  )
);
