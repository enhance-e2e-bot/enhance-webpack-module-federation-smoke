import {
  backendHostSecret,
  backendIframeSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendWidgetShadowSecret,
  backendWidgetSecret,
  backendWidgetWorkerSecret,
  backendUrl,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  hmrSocketUrls,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostHmrHost,
  hostHmrPath,
  hostUrl,
  hostPort,
  hostSourceMapSecret,
  iframeSourceMapSecret,
  remoteHmrHost,
  remoteSourceMapSecret,
  remoteLoopbackUrl,
  remoteUrl,
  remotePort,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteSourceMapSecret,
  svelteUrl,
  vanillaHmrHost,
  vanillaBaseUrl,
  vanillaLoopbackBaseUrl,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaSourceMapSecret,
  vanillaUrl,
  vueHmrHost,
  vueLoopbackUrl,
  vuePort,
  vueSourceMapSecret,
  vueUrl,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
  widgetUrl,
  wsUrlForHost
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.send("Page.reload", { ignoreCache: true });
await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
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
await page.waitFor(`document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText === ${JSON.stringify(currentHostCopy.iframeAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(currentHostCopy.iframeBackend)}`, 20000);
await page.waitFor(`document.querySelector("#mf-cross-origin-frame")?.getAttribute("aria-label") === ${JSON.stringify(currentHostCopy.crossOriginFrameLabel)}`, 20000);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 10000);
await new Promise((resolve) => setTimeout(resolve, 1500));

const runtime = await page.evaluate(`(() => {
  const overlay = document.querySelector("enhance-overlay");
  const root = overlay?.shadowRoot;
  return {
    title: document.title,
    url: location.href,
    cspViolations: window.__mfCspViolations || [],
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    hostAction: document.querySelector("#mf-host-action")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remotePortalAction: document.querySelector("#mf-remote-portal-action")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetPortalAction: document.querySelector("#mf-widget-portal-action")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    widgetShadowHasBackendSecret: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendWidgetShadowSecret)}) === true,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
    vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
    vanillaShadowHasBackendSecret: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendVanillaShadowSecret)}) === true,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText,
    vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText,
    vueShadowHasBackendSecret: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendVueShadowSecret)}) === true,
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText,
    svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText,
    svelteShadowHasBackendSecret: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendSvelteShadowSecret)}) === true,
    sameOriginIframeAction: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText,
    sameOriginIframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
    sameOriginIframeHasBackendSecret: document.querySelector("#mf-same-origin-frame")?.contentDocument?.body?.innerText?.includes(${JSON.stringify(backendIframeSecret)}) === true,
    sameOriginIframeHasSourceMapSecret: document.querySelector("#mf-same-origin-frame")?.contentDocument?.body?.innerText?.includes(${JSON.stringify(iframeSourceMapSecret)}) === true,
    crossOriginFrameTitle: document.querySelector("#mf-cross-origin-frame")?.title,
    crossOriginFrameAriaLabel: document.querySelector("#mf-cross-origin-frame")?.getAttribute("aria-label"),
    crossOriginFrameSrc: document.querySelector("#mf-cross-origin-frame")?.src || "",
    widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
    widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
    widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
    hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
    hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    rootBackground: getComputedStyle(document.documentElement).backgroundColor,
    hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
    remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
    widgetPanelBorder: getComputedStyle(document.querySelector(".widget-panel")).borderTopColor,
    vanillaPanelBorder: getComputedStyle(document.querySelector(".vanilla-remote-panel")).borderTopColor,
    vuePanelBorder: getComputedStyle(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector(".vue-remote-panel")).borderTopColor,
    sveltePanelBorder: getComputedStyle(document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector(".svelte-remote-panel")).borderTopColor,
    overlayPresent: Boolean(overlay),
    overlayButtons: root ? [...root.querySelectorAll("button")].length : 0,
    bodyHasBackendHostSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
    bodyHasBackendRemoteSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
    bodyHasBackendWidgetSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetSecret)}),
    bodyHasBackendWidgetWorkerSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetWorkerSecret)}),
    bodyHasBackendWidgetShadowSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetShadowSecret)}),
    bodyHasBackendVanillaSecret: document.body.innerText.includes(${JSON.stringify(backendVanillaSecret)}),
    bodyHasBackendVanillaShadowSecret: document.body.innerText.includes(${JSON.stringify(backendVanillaShadowSecret)}),
    bodyHasBackendVueSecret: document.body.innerText.includes(${JSON.stringify(backendVueSecret)}),
    bodyHasBackendVueShadowSecret: document.body.innerText.includes(${JSON.stringify(backendVueShadowSecret)}),
    bodyHasBackendSvelteSecret: document.body.innerText.includes(${JSON.stringify(backendSvelteSecret)}),
    bodyHasBackendSvelteShadowSecret: document.body.innerText.includes(${JSON.stringify(backendSvelteShadowSecret)}),
    bodyHasBackendIframeSecret: document.body.innerText.includes(${JSON.stringify(backendIframeSecret)}),
    bodyHasHostSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)}),
    bodyHasRemoteSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)}),
    bodyHasWidgetSourceMapSecret: document.body.innerText.includes(${JSON.stringify(widgetSourceMapSecret)}),
    bodyHasVanillaSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vanillaSourceMapSecret)}),
    bodyHasVueSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vueSourceMapSecret)}),
    bodyHasSvelteSourceMapSecret: document.body.innerText.includes(${JSON.stringify(svelteSourceMapSecret)}),
    bodyHasIframeSourceMapSecret: document.body.innerText.includes(${JSON.stringify(iframeSourceMapSecret)})
  };
})()`);

const network = page.events
  .filter(
    (event) =>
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
        headers: event.params.response.headers,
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

if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
  throw new Error(`Unexpected title: ${runtime.title}`);
}
if (!runtime.overlayPresent) throw new Error("Overlay is missing");
if (runtime.cspViolations.length > 0) {
  throw new Error(`CSP violations were recorded: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
}
function headerValue(headers, name) {
  const expected = name.toLowerCase();
  const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === expected);
  return entry?.[1] || "";
}
const documentResponse = network.find(
  (event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith(hostUrl)
);
const documentCsp = headerValue(documentResponse?.headers, "Content-Security-Policy");
if (!documentCsp.includes("default-src 'self'") || !documentCsp.includes(remoteUrl) || !documentCsp.includes(backendUrl)) {
  throw new Error(`Host CSP header did not preserve app origins: ${JSON.stringify({ documentCsp, documentResponse }, null, 2)}`);
}
const requiredEnhanceCspOrigins = [
  "overlay.localhost",
  "desktop.enhancelabs.ai",
  "tomato.enhancelabs.ai",
  "cheese.enhancelabs.ai"
];
const missingEnhanceCspOrigins = requiredEnhanceCspOrigins.filter((origin) => !documentCsp.includes(origin));
if (missingEnhanceCspOrigins.length > 0) {
  throw new Error(
    `Host CSP header was not expanded for Enhance origins: ${JSON.stringify({ missingEnhanceCspOrigins, documentCsp, documentResponse }, null, 2)}`
  );
}
if (
  runtime.bodyHasBackendHostSecret ||
  runtime.bodyHasBackendRemoteSecret ||
  runtime.bodyHasBackendWidgetSecret ||
  runtime.bodyHasBackendWidgetWorkerSecret ||
  runtime.bodyHasBackendWidgetShadowSecret ||
  runtime.bodyHasBackendVanillaSecret ||
  runtime.bodyHasBackendVanillaShadowSecret ||
  runtime.bodyHasBackendVueSecret ||
  runtime.bodyHasBackendVueShadowSecret ||
  runtime.bodyHasBackendSvelteSecret ||
  runtime.bodyHasBackendSvelteShadowSecret ||
  runtime.bodyHasBackendIframeSecret ||
  runtime.widgetShadowHasBackendSecret ||
  runtime.vanillaShadowHasBackendSecret ||
  runtime.vueShadowHasBackendSecret ||
  runtime.svelteShadowHasBackendSecret ||
  runtime.sameOriginIframeHasBackendSecret ||
  runtime.sameOriginIframeHasSourceMapSecret ||
  runtime.bodyHasHostSourceMapSecret ||
  runtime.bodyHasRemoteSourceMapSecret ||
  runtime.bodyHasWidgetSourceMapSecret ||
  runtime.bodyHasVanillaSourceMapSecret ||
  runtime.bodyHasVueSourceMapSecret ||
  runtime.bodyHasSvelteSourceMapSecret ||
  runtime.bodyHasIframeSourceMapSecret
) {
  throw new Error(`Secret sentinel leaked into body text: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.rootBackground !== currentHostCopy.rootBackground || runtime.hostPanelBorder !== currentHostCopy.hostPanelBorder) {
  throw new Error(`Host CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePanelBorder !== currentRemoteCopy.remotePanelBorder) {
  throw new Error(`Remote CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetPanelBorder !== currentWidgetCopy.widgetPanelBorder) {
  throw new Error(`Widget CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vanillaPanelBorder !== currentVanillaCopy.panelBorder) {
  throw new Error(`Vanilla CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vuePanelBorder !== currentVueCopy.panelBorder) {
  throw new Error(`Vue CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.sveltePanelBorder !== currentSvelteCopy.panelBorder) {
  throw new Error(`Svelte CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.widgetDirectWorkerPolicy !== currentWidgetCopy.directWorkerPolicy ||
  runtime.widgetWorkerScriptStatus !== currentWidgetCopy.workerScriptStatus
) {
  throw new Error(`Widget direct worker policy mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetWorkerResult !== currentWidgetCopy.workerResult || runtime.widgetLazyMetric !== currentWidgetCopy.lazyMetric) {
  throw new Error(`Widget worker/lazy output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetShadowAction !== currentWidgetCopy.shadowAction || runtime.widgetShadowBackend !== currentWidgetCopy.shadowBackend) {
  throw new Error(`Widget shadow output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vanillaAction !== currentVanillaCopy.action ||
  runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  runtime.vanillaShadowAction !== currentVanillaCopy.shadowAction ||
  runtime.vanillaShadowBackend !== currentVanillaCopy.shadowBackend
) {
  throw new Error(`Vanilla output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.vueAction !== currentVueCopy.action ||
  runtime.vueBackendProfile !== currentVueCopy.backend ||
  runtime.vueShadowAction !== currentVueCopy.shadowAction ||
  runtime.vueShadowBackend !== currentVueCopy.shadowBackend
) {
  throw new Error(`Vue output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.svelteAction !== currentSvelteCopy.action ||
  runtime.svelteBackendProfile !== currentSvelteCopy.backend ||
  runtime.svelteShadowAction !== currentSvelteCopy.shadowAction ||
  runtime.svelteShadowBackend !== currentSvelteCopy.shadowBackend
) {
  throw new Error(`Svelte output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.sameOriginIframeAction !== currentHostCopy.iframeAction || runtime.sameOriginIframeBackend !== currentHostCopy.iframeBackend) {
  throw new Error(`Same-origin iframe output mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.crossOriginFrameTitle !== currentHostCopy.crossOriginFrameLabel ||
  runtime.crossOriginFrameAriaLabel !== currentHostCopy.crossOriginFrameLabel ||
  !runtime.crossOriginFrameSrc.startsWith(`${vanillaLoopbackUrl}/cross-origin-frame.html`)
) {
  throw new Error(`Cross-origin iframe boundary mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0) {
  throw new Error(`Widget asset did not render: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetAssetSrc.startsWith(`${widgetUrl}/`) && !runtime.widgetAssetSrc.startsWith(`${widgetLoopbackUrl}/`)) {
  throw new Error(`Widget asset loaded from wrong origin: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Host same-origin app WebSocket mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
if (
  !network.some(
    (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
  )
) {
  throw new Error(`Did not observe bridged host HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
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
const remoteEntryUrls = [`${remoteUrl}/remoteEntry.js`, `${remoteLoopbackUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && remoteEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
}
const widgetEntryUrls = [`${widgetUrl}/remoteEntry.js`, `${widgetLoopbackUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && widgetEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe widget remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
}
const vanillaEntryUrls = [`${vanillaBaseUrl}/remoteEntry.js`, `${vanillaLoopbackBaseUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && vanillaEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe vanilla remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
}
const vueEntryUrls = [`${vueUrl}/remoteEntry.js`, `${vueLoopbackUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && vueEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe vue remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
}
const svelteEntryUrls = [`${svelteUrl}/remoteEntry.js`, `${svelteLoopbackUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && svelteEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe svelte remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${vanillaBaseUrl}/`) || event.url.startsWith(`${vanillaLoopbackBaseUrl}/`)) &&
      event.url.includes("VanillaIsland")
  )
) {
  throw new Error(`Did not observe vanilla federated chunk from prefixed vanilla path: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${vueUrl}/`) || event.url.startsWith(`${vueLoopbackUrl}/`)) &&
      event.url.includes("VueIsland")
  )
) {
  throw new Error(`Did not observe vue federated chunk from vue origin: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${svelteUrl}/`) || event.url.startsWith(`${svelteLoopbackUrl}/`)) &&
      event.url.includes("SvelteIsland")
  )
) {
  throw new Error(`Did not observe svelte federated chunk from svelte origin: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${widgetUrl}/`) || event.url.startsWith(`${widgetLoopbackUrl}/`)) &&
      event.url.includes("widget-lazy-metric")
  )
) {
  throw new Error(`Did not observe widget lazy chunk from widget origin: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${widgetUrl}/`) || event.url.startsWith(`${widgetLoopbackUrl}/`)) &&
      event.url.includes("widget-worker")
  )
) {
  throw new Error(`Did not observe widget worker script fetch from widget origin: ${JSON.stringify(network, null, 2)}`);
}
if (
  !network.some(
    (event) =>
      event.method === "Network.responseReceived" &&
      (event.url.startsWith(`${widgetUrl}/`) || event.url.startsWith(`${widgetLoopbackUrl}/`)) &&
      event.url.includes("widget-badge.svg")
  )
) {
  throw new Error(`Did not observe widget asset from widget origin: ${JSON.stringify(network, null, 2)}`);
}
const remoteHmrUrls = hmrSocketUrls({ url: remoteUrl, loopbackUrl: remoteLoopbackUrl, configuredHost: remoteHmrHost, port: remotePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct remote HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
const widgetHmrUrls = hmrSocketUrls({ url: widgetUrl, loopbackUrl: widgetLoopbackUrl, configuredHost: widgetHmrHost, port: widgetPort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct widget HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
const vanillaHmrUrls = hmrSocketUrls({ url: vanillaUrl, loopbackUrl: vanillaLoopbackUrl, configuredHost: vanillaHmrHost, port: vanillaPort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && vanillaHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct vanilla HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
const vueHmrUrls = hmrSocketUrls({ url: vueUrl, loopbackUrl: vueLoopbackUrl, configuredHost: vueHmrHost, port: vuePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && vueHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct vue HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
const svelteHmrUrls = hmrSocketUrls({ url: svelteUrl, loopbackUrl: svelteLoopbackUrl, configuredHost: svelteHmrHost, port: sveltePort });
if (!network.some((event) => event.method === "Network.webSocketCreated" && svelteHmrUrls.includes(event.url))) {
  throw new Error(`Did not observe direct svelte HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.startsWith(`${backendUrl.replace("http://", "ws://")}/socket`))) {
  throw new Error(`Did not observe direct backend WebSocket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/host-profile`)) {
  throw new Error(`Did not observe direct backend host HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
  throw new Error(`Did not observe direct backend remote HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
  throw new Error(`Did not observe direct backend widget HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-worker`)) {
  throw new Error(`Did not observe direct backend widget worker HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-shadow`)) {
  throw new Error(`Did not observe direct backend widget shadow HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vanilla-profile`)) {
  throw new Error(`Did not observe direct backend vanilla HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vanilla-shadow`)) {
  throw new Error(`Did not observe direct backend vanilla shadow HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vue-profile`)) {
  throw new Error(`Did not observe direct backend vue HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/vue-shadow`)) {
  throw new Error(`Did not observe direct backend vue shadow HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/svelte-profile`)) {
  throw new Error(`Did not observe direct backend svelte HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/svelte-shadow`)) {
  throw new Error(`Did not observe direct backend svelte shadow HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/iframe-profile`)) {
  throw new Error(`Did not observe direct backend iframe HTTP: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${vanillaLoopbackUrl}/cross-origin-frame.html`))) {
  throw new Error(`Did not observe cross-origin iframe document: ${JSON.stringify(network, null, 2)}`);
}

page.close();
console.log(JSON.stringify({ runtime, network }, null, 2));
