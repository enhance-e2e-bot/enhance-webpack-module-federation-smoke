import {
  backendVanillaSecret,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  nextHostCopy,
  nextRemoteCopy,
  nextVanillaCopy,
  nextWidgetCopy,
  vanillaSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
const hostCopies = [currentHostCopy, nextHostCopy];
const remoteCopies = [currentRemoteCopy, nextRemoteCopy];
const widgetCopies = [currentWidgetCopy, nextWidgetCopy];
await page.waitFor(
  `${JSON.stringify(hostCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-host-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(remoteCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-remote-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `${JSON.stringify(widgetCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-widget-heading")?.innerText)`,
  10000
);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(nextVanillaCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(nextVanillaCopy.action)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(nextVanillaCopy.shadowAction)}`, 10000);
await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(nextVanillaCopy.shadowBackend)}`, 10000);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
  vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
  vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
  vanillaPanelBorder: getComputedStyle(document.querySelector(".vanilla-remote-panel")).borderTopColor,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendVanillaSecret)}),
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vanillaSourceMapSecret)})
})`);

const expectedHostCopy = hostCopies.find((copy) => copy.heading === runtime.hostHeading);
if (!expectedHostCopy) throw new Error(`Unexpected host state during vanilla HMR: ${JSON.stringify(runtime)}`);
const expectedRemoteCopy = remoteCopies.find((copy) => copy.heading === runtime.remoteHeading);
if (!expectedRemoteCopy) throw new Error(`Unexpected remote state during vanilla HMR: ${JSON.stringify(runtime)}`);
const expectedWidgetCopy = widgetCopies.find((copy) => copy.heading === runtime.widgetHeading);
if (!expectedWidgetCopy) throw new Error(`Unexpected widget state during vanilla HMR: ${JSON.stringify(runtime)}`);

if (runtime.vanillaAction !== nextVanillaCopy.action) throw new Error(`Vanilla action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaBackendProfile !== nextVanillaCopy.backend) throw new Error(`Vanilla backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowAction !== nextVanillaCopy.shadowAction) throw new Error(`Vanilla shadow action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaShadowBackend !== nextVanillaCopy.shadowBackend) throw new Error(`Vanilla shadow backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaPanelBorder !== nextVanillaCopy.panelBorder) throw new Error(`Vanilla CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend changed during vanilla HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend changed during vanilla HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetBackendProfile !== "real backend federation widget profile") throw new Error(`Widget backend changed during vanilla HMR: ${JSON.stringify(runtime)}`);
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) throw new Error(`Vanilla sentinel leaked after HMR: ${JSON.stringify(runtime)}`);

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
