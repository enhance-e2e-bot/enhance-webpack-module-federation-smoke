import {
  backendRemoteSecret,
  backendWidgetSecret,
  connectPreview,
  currentVanillaCopy,
  currentVueCopy,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  remoteSourceMapSecret,
  widgetSourceMapSecret
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-remote-portal-action")?.innerText === ${JSON.stringify(nextRemoteCopy.portalAction)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(nextWidgetCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-portal-action")?.innerText === ${JSON.stringify(nextWidgetCopy.portalAction)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-direct-worker-policy")?.innerText === ${JSON.stringify(nextWidgetCopy.directWorkerPolicy)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-worker-script-status")?.innerText === ${JSON.stringify(nextWidgetCopy.workerScriptStatus)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(nextWidgetCopy.workerResult)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(nextWidgetCopy.lazyMetric)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(nextWidgetCopy.shadowAction)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(nextWidgetCopy.shadowBackend)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowAction)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText === ${JSON.stringify(currentVueCopy.shadowAction)}`, 10000);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  remoteDuplicateTexts: [...document.querySelectorAll("[data-testid='mf-remote-duplicate-action']")].map((node) => node.innerText),
  remotePortalAction: document.querySelector("#mf-remote-portal-action")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  widgetDuplicateTexts: [...document.querySelectorAll("[data-testid='mf-widget-duplicate-action']")].map((node) => node.innerText),
  widgetPortalAction: document.querySelector("#mf-widget-portal-action")?.innerText,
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
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
  remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
  widgetPanelBorder: getComputedStyle(document.querySelector(".widget-panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
  bodyHasWidgetBackendSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetSecret)}),
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)}),
  bodyHasWidgetSourceMapSecret: document.body.innerText.includes(${JSON.stringify(widgetSourceMapSecret)})
})`);

if (runtime.remoteAction !== nextRemoteCopy.action) throw new Error(`Remote action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteDuplicateTexts[1] !== nextRemoteCopy.duplicateSecond) throw new Error(`Remote duplicate did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remotePortalAction !== nextRemoteCopy.portalAction) throw new Error(`Remote portal did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remotePanelBorder !== nextRemoteCopy.remotePanelBorder) throw new Error(`Remote CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetAction !== nextWidgetCopy.action) throw new Error(`Widget action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetDuplicateTexts[1] !== nextWidgetCopy.duplicateSecond) throw new Error(`Widget duplicate did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetPortalAction !== nextWidgetCopy.portalAction) throw new Error(`Widget portal did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetDirectWorkerPolicy !== nextWidgetCopy.directWorkerPolicy) throw new Error(`Widget direct worker policy changed after HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerScriptStatus !== nextWidgetCopy.workerScriptStatus) throw new Error(`Widget worker script status changed after HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerResult !== nextWidgetCopy.workerResult) throw new Error(`Widget worker did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetLazyMetric !== nextWidgetCopy.lazyMetric) throw new Error(`Widget lazy metric did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetShadowAction !== nextWidgetCopy.shadowAction) throw new Error(`Widget shadow action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetShadowBackend !== nextWidgetCopy.shadowBackend) throw new Error(`Widget shadow backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetPanelBorder !== nextWidgetCopy.widgetPanelBorder) throw new Error(`Widget CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaAction !== currentVanillaCopy.action) throw new Error(`Vanilla action changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaBackendProfile !== currentVanillaCopy.backend) throw new Error(`Vanilla backend changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowAction !== currentVanillaCopy.shadowAction) throw new Error(`Vanilla shadow changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowBackend !== currentVanillaCopy.shadowBackend) throw new Error(`Vanilla shadow backend changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueAction !== currentVueCopy.action) throw new Error(`Vue action changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueBackendProfile !== currentVueCopy.backend) throw new Error(`Vue backend changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowAction !== currentVueCopy.shadowAction) throw new Error(`Vue shadow changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowBackend !== currentVueCopy.shadowBackend) throw new Error(`Vue shadow backend changed during remote/widget HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend HTTP not live: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendSocket !== "real backend federation websocket") throw new Error(`Remote backend socket not live: ${JSON.stringify(runtime)}`);
if (runtime.widgetBackendProfile !== "real backend federation widget profile") throw new Error(`Widget backend HTTP not live: ${JSON.stringify(runtime)}`);
if (runtime.widgetBackendSocket !== "real backend federation websocket") throw new Error(`Widget backend socket not live: ${JSON.stringify(runtime)}`);
if (
  runtime.bodyHasBackendSecret ||
  runtime.bodyHasWidgetBackendSecret ||
  runtime.bodyHasSourceMapSecret ||
  runtime.bodyHasWidgetSourceMapSecret
) throw new Error(`Remote/widget sentinel leaked after HMR: ${JSON.stringify(runtime)}`);

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
