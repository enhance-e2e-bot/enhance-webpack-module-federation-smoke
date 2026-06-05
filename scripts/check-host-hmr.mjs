import {
  backendHostSecret,
  backendIframeSecret,
  connectPreview,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostSourceMapSecret,
  iframeSourceMapSecret,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const markerGlobal = process.argv[3] || "";
const expectedMarker = process.argv[4] || "";
if ((markerGlobal && !expectedMarker) || (!markerGlobal && expectedMarker)) {
  throw new Error("Pass both marker global and expected marker, or neither");
}
const page = await connectPreview(port);
const remoteCopies = [currentRemoteCopy, nextRemoteCopy];
const widgetCopies = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopies = [currentVanillaCopy, nextVanillaCopy];
const vueCopies = [currentVueCopy, nextVueCopy];
const svelteCopies = [currentSvelteCopy, nextSvelteCopy];
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 20000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(
  `${JSON.stringify(remoteCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-remote-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(widgetCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-widget-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(widgetCopies.map((copy) => copy.workerResult))}.includes(document.querySelector("#mf-widget-worker-result")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(widgetCopies.map((copy) => copy.shadowAction))}.includes(document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(vanillaCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-vanilla-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(vanillaCopies.map((copy) => copy.shadowAction))}.includes(document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(vueCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(vueCopies.map((copy) => copy.shadowAction))}.includes(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(svelteCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(svelteCopies.map((copy) => copy.shadowAction))}.includes(document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText)`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText === ${JSON.stringify(nextHostCopy.iframeAction)}`,
  20000
);
await page.waitFor(
  `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(nextHostCopy.iframeBackend)}`,
  10000
);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  hostAction: document.querySelector("#mf-host-action")?.innerText,
  hostDuplicateTexts: [...document.querySelectorAll("[data-testid='mf-host-duplicate-action']")].map((node) => node.innerText),
  hostGeneratedAction: document.querySelector("#mf-host-generated-action")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
  widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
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
  sameOriginIframeAction: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText,
  sameOriginIframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
  sameOriginIframeHasBackendSecret: document.querySelector("#mf-same-origin-frame")?.contentDocument?.body?.innerText?.includes(${JSON.stringify(backendIframeSecret)}) === true,
  sameOriginIframeHasSourceMapSecret: document.querySelector("#mf-same-origin-frame")?.contentDocument?.body?.innerText?.includes(${JSON.stringify(iframeSourceMapSecret)}) === true,
  crossOriginFrameAriaLabel: document.querySelector("#mf-cross-origin-frame")?.getAttribute("aria-label"),
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
  hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
  hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
  rootBackground: getComputedStyle(document.documentElement).backgroundColor,
  hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)})
})`);
const expectedWidgetCopy = widgetCopies.find((copy) => copy.heading === runtime.widgetHeading);
if (!expectedWidgetCopy) throw new Error(`Unexpected widget state during host HMR: ${JSON.stringify(runtime)}`);
const expectedRemoteCopy = remoteCopies.find((copy) => copy.heading === runtime.remoteHeading);
if (!expectedRemoteCopy) throw new Error(`Unexpected remote state during host HMR: ${JSON.stringify(runtime)}`);
const expectedVanillaCopy = vanillaCopies.find((copy) => copy.heading === runtime.vanillaHeading);
if (!expectedVanillaCopy) throw new Error(`Unexpected vanilla state during host HMR: ${JSON.stringify(runtime)}`);
const expectedVueCopy = vueCopies.find((copy) => copy.heading === runtime.vueHeading);
if (!expectedVueCopy) throw new Error(`Unexpected vue state during host HMR: ${JSON.stringify(runtime)}`);
const expectedSvelteCopy = svelteCopies.find((copy) => copy.heading === runtime.svelteHeading);
if (!expectedSvelteCopy) throw new Error(`Unexpected svelte state during host HMR: ${JSON.stringify(runtime)}`);

if (runtime.hostAction !== nextHostCopy.action) throw new Error(`Host action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostDuplicateTexts[1] !== nextHostCopy.duplicateSecond) throw new Error(`Host duplicate did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostGeneratedAction !== nextHostCopy.generatedAction) throw new Error(`Host generated action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.sameOriginIframeAction !== nextHostCopy.iframeAction) throw new Error(`Same-origin iframe action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.sameOriginIframeBackend !== nextHostCopy.iframeBackend) throw new Error(`Same-origin iframe backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.crossOriginFrameAriaLabel !== nextHostCopy.crossOriginFrameLabel) throw new Error(`Cross-origin iframe label changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.rootBackground !== nextHostCopy.rootBackground) throw new Error(`Host root CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostPanelBorder !== nextHostCopy.hostPanelBorder) throw new Error(`Host border CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetDirectWorkerPolicy !== expectedWidgetCopy.directWorkerPolicy) throw new Error(`Widget direct worker policy changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerScriptStatus !== expectedWidgetCopy.workerScriptStatus) throw new Error(`Widget worker script status changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerResult !== expectedWidgetCopy.workerResult) throw new Error(`Widget worker changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetShadowAction !== expectedWidgetCopy.shadowAction) throw new Error(`Widget shadow action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetShadowBackend !== expectedWidgetCopy.shadowBackend) throw new Error(`Widget shadow backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteHeading !== expectedRemoteCopy.heading) throw new Error(`Remote state changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaAction !== expectedVanillaCopy.action) throw new Error(`Vanilla action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaBackendProfile !== expectedVanillaCopy.backend) throw new Error(`Vanilla backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowAction !== expectedVanillaCopy.shadowAction) throw new Error(`Vanilla shadow action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowBackend !== expectedVanillaCopy.shadowBackend) throw new Error(`Vanilla shadow backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueAction !== expectedVueCopy.action) throw new Error(`Vue action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueBackendProfile !== expectedVueCopy.backend) throw new Error(`Vue backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowAction !== expectedVueCopy.shadowAction) throw new Error(`Vue shadow action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowBackend !== expectedVueCopy.shadowBackend) throw new Error(`Vue shadow backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteAction !== expectedSvelteCopy.action) throw new Error(`Svelte action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteBackendProfile !== expectedSvelteCopy.backend) throw new Error(`Svelte backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteShadowAction !== expectedSvelteCopy.shadowAction) throw new Error(`Svelte shadow action changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteShadowBackend !== expectedSvelteCopy.shadowBackend) throw new Error(`Svelte shadow backend changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend HTTP not live: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendEvent !== "real backend federation event stream") throw new Error(`Host backend EventSource not live: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendSocket !== "real backend federation websocket") throw new Error(`Host backend socket not live: ${JSON.stringify(runtime)}`);
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Host same-origin app WebSocket not live after HMR: ${JSON.stringify(runtime)}`);
}
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) throw new Error(`Host sentinel leaked after HMR: ${JSON.stringify(runtime)}`);
if (runtime.sameOriginIframeHasBackendSecret || runtime.sameOriginIframeHasSourceMapSecret) {
  throw new Error(`Same-origin iframe sentinel leaked after HMR: ${JSON.stringify(runtime)}`);
}

let marker = null;
if (markerGlobal) {
  marker = await page.evaluate(`(() => ({
    marker: window[${JSON.stringify(markerGlobal)}] || null,
    timeOrigin: performance.timeOrigin
  }))()`);
  if (marker.marker !== expectedMarker) {
    throw new Error(`Host HMR marker was not preserved: ${JSON.stringify(marker)}`);
  }
}

page.close();
console.log(JSON.stringify({ marker, runtime }, null, 2));
