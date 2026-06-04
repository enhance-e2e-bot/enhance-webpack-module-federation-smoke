import {
  backendSvelteSecret,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  svelteSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
const hostCopies = [currentHostCopy, nextHostCopy];
const remoteCopies = [currentRemoteCopy, nextRemoteCopy];
const widgetCopies = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopies = [currentVanillaCopy, nextVanillaCopy];
const vueCopies = [currentVueCopy, nextVueCopy];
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
  `${JSON.stringify(vueCopies.map((copy) => copy.heading))}.includes(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText)`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(nextSvelteCopy.heading)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(nextSvelteCopy.action)}`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText === ${JSON.stringify(nextSvelteCopy.shadowAction)}`,
  10000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(nextSvelteCopy.shadowBackend)}`,
  10000
);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
  vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
  svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
  svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
  svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
  svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText,
  svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText,
  sveltePanelBorder: getComputedStyle(document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector(".svelte-remote-panel")).borderTopColor,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendSvelteSecret)}),
  shadowHasBackendSecret: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.textContent?.includes(${JSON.stringify(backendSvelteSecret)}) === true,
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(svelteSourceMapSecret)})
})`);

const expectedHostCopy = hostCopies.find((copy) => copy.heading === runtime.hostHeading);
if (!expectedHostCopy) throw new Error(`Unexpected host state during svelte HMR: ${JSON.stringify(runtime)}`);
const expectedRemoteCopy = remoteCopies.find((copy) => copy.heading === runtime.remoteHeading);
if (!expectedRemoteCopy) throw new Error(`Unexpected remote state during svelte HMR: ${JSON.stringify(runtime)}`);
const expectedWidgetCopy = widgetCopies.find((copy) => copy.heading === runtime.widgetHeading);
if (!expectedWidgetCopy) throw new Error(`Unexpected widget state during svelte HMR: ${JSON.stringify(runtime)}`);
const expectedVanillaCopy = vanillaCopies.find((copy) => copy.heading === runtime.vanillaHeading);
if (!expectedVanillaCopy) throw new Error(`Unexpected vanilla state during svelte HMR: ${JSON.stringify(runtime)}`);
const expectedVueCopy = vueCopies.find((copy) => copy.heading === runtime.vueHeading);
if (!expectedVueCopy) throw new Error(`Unexpected vue state during svelte HMR: ${JSON.stringify(runtime)}`);

if (runtime.svelteAction !== nextSvelteCopy.action) throw new Error(`Svelte action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteBackendProfile !== nextSvelteCopy.backend) throw new Error(`Svelte backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteShadowAction !== nextSvelteCopy.shadowAction) throw new Error(`Svelte shadow action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.svelteShadowBackend !== nextSvelteCopy.shadowBackend) throw new Error(`Svelte shadow backend not live after HMR: ${JSON.stringify(runtime)}`);
if (runtime.sveltePanelBorder !== nextSvelteCopy.panelBorder) throw new Error(`Svelte CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.hostBackendProfile !== "real backend federation host profile") throw new Error(`Host backend changed during svelte HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend changed during svelte HMR: ${JSON.stringify(runtime)}`);
if (runtime.widgetBackendProfile !== "real backend federation widget profile") throw new Error(`Widget backend changed during svelte HMR: ${JSON.stringify(runtime)}`);
if (runtime.vanillaBackendProfile !== "real backend federation vanilla profile") throw new Error(`Vanilla backend changed during svelte HMR: ${JSON.stringify(runtime)}`);
if (runtime.vueBackendProfile !== "real backend federation vue profile") throw new Error(`Vue backend changed during svelte HMR: ${JSON.stringify(runtime)}`);
if (runtime.bodyHasBackendSecret || runtime.shadowHasBackendSecret || runtime.bodyHasSourceMapSecret) {
  throw new Error(`Svelte sentinel leaked after HMR: ${JSON.stringify(runtime)}`);
}

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
