import {
  backendHostSecret,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  hostSourceMapSecret,
  nextHostCopy
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-direct-worker-policy")?.innerText === ${JSON.stringify(currentWidgetCopy.directWorkerPolicy)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-worker-script-status")?.innerText === ${JSON.stringify(currentWidgetCopy.workerScriptStatus)}`, 10000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 10000);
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
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  rootBackground: getComputedStyle(document.documentElement).backgroundColor,
  hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)})
})`);

if (runtime.hostAction !== nextHostCopy.action) throw new Error(`Host action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostDuplicateTexts[1] !== nextHostCopy.duplicateSecond) throw new Error(`Host duplicate did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostGeneratedAction !== nextHostCopy.generatedAction) throw new Error(`Host generated action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.rootBackground !== nextHostCopy.rootBackground) throw new Error(`Host root CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostPanelBorder !== nextHostCopy.hostPanelBorder) throw new Error(`Host border CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetDirectWorkerPolicy !== currentWidgetCopy.directWorkerPolicy) throw new Error(`Widget direct worker policy changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerScriptStatus !== currentWidgetCopy.workerScriptStatus) throw new Error(`Widget worker script status changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetWorkerResult !== currentWidgetCopy.workerResult) throw new Error(`Widget worker changed during host HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend HTTP not live: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendEvent !== "real backend federation event stream") throw new Error(`Host backend EventSource not live: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendSocket !== "real backend federation websocket") throw new Error(`Host backend socket not live: ${JSON.stringify(runtime)}`);
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) throw new Error(`Host sentinel leaked after HMR: ${JSON.stringify(runtime)}`);

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
