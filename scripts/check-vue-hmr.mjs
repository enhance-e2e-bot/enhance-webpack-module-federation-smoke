import {
  backendVueSecret,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentVanillaCopy,
  currentWidgetCopy,
  nextHostCopy,
  nextRemoteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  vueSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
const hostCopies = [currentHostCopy, nextHostCopy];
const remoteCopies = [currentRemoteCopy, nextRemoteCopy];
const widgetCopies = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopies = [currentVanillaCopy, nextVanillaCopy];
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
await page.waitFor(
  `${JSON.stringify(vanillaCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-vanilla-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(nextVueCopy.heading)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(nextVueCopy.action)}`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText === ${JSON.stringify(nextVueCopy.shadowAction)}`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(nextVueCopy.shadowBackend)}`,
  10000
);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
  vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
  vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
  vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText,
  vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText,
  vuePanelBorder: getComputedStyle(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector(".vue-remote-panel")).borderTopColor,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendVueSecret)}),
  shadowHasBackendSecret: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendVueSecret)}) === true,
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vueSourceMapSecret)})
})`);

const expectedHostCopy = hostCopies.find((copy) => copy.heading === runtime.hostHeading);
if (!expectedHostCopy) throw new Error(`Unexpected host state during vue HMR: ${JSON.stringify(runtime)}`);
const expectedRemoteCopy = remoteCopies.find((copy) => copy.heading === runtime.remoteHeading);
if (!expectedRemoteCopy) throw new Error(`Unexpected remote state during vue HMR: ${JSON.stringify(runtime)}`);
const expectedWidgetCopy = widgetCopies.find((copy) => copy.heading === runtime.widgetHeading);
if (!expectedWidgetCopy) throw new Error(`Unexpected widget state during vue HMR: ${JSON.stringify(runtime)}`);
const expectedVanillaCopy = vanillaCopies.find((copy) => copy.heading === runtime.vanillaHeading);
if (!expectedVanillaCopy) throw new Error(`Unexpected vanilla state during vue HMR: ${JSON.stringify(runtime)}`);

if (runtime.vueAction !== nextVueCopy.action) throw new Error(`Vue action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueBackendProfile !== nextVueCopy.backend) throw new Error(`Vue backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowAction !== nextVueCopy.shadowAction) throw new Error(`Vue shadow action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueShadowBackend !== nextVueCopy.shadowBackend) throw new Error(`Vue shadow backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.vuePanelBorder !== nextVueCopy.panelBorder) throw new Error(`Vue CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend changed during vue HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend changed during vue HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetBackendProfile !== "real backend federation widget profile") throw new Error(`Widget backend changed during vue HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaBackendProfile !== "real backend federation vanilla profile") throw new Error(`Vanilla backend changed during vue HMR: ${JSON.stringify(runtime)}`);
if (runtime.bodyHasBackendSecret || runtime.shadowHasBackendSecret || runtime.bodyHasSourceMapSecret) {
  throw new Error(`Vue sentinel leaked after HMR: ${JSON.stringify(runtime)}`);
}

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
