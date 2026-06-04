import { backendRemoteSecret, connectPreview, nextHostCopy, nextRemoteCopy, remoteSourceMapSecret } from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-remote-portal-action")?.innerText === ${JSON.stringify(nextRemoteCopy.portalAction)}`, 10000);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`({
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  remoteDuplicateTexts: [...document.querySelectorAll("[data-testid='mf-remote-duplicate-action']")].map((node) => node.innerText),
  remotePortalAction: document.querySelector("#mf-remote-portal-action")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
  bodyHasSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)})
})`);

if (runtime.remoteAction !== nextRemoteCopy.action) throw new Error(`Remote action did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteDuplicateTexts[1] !== nextRemoteCopy.duplicateSecond) throw new Error(`Remote duplicate did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remotePortalAction !== nextRemoteCopy.portalAction) throw new Error(`Remote portal did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remotePanelBorder !== nextRemoteCopy.remotePanelBorder) throw new Error(`Remote CSS did not HMR: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") throw new Error(`Remote backend HTTP not live: ${JSON.stringify(runtime)}`);
if (runtime.remoteBackendSocket !== "real backend federation websocket") throw new Error(`Remote backend socket not live: ${JSON.stringify(runtime)}`);
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) throw new Error(`Remote sentinel leaked after HMR: ${JSON.stringify(runtime)}`);

page.close();
console.log(JSON.stringify({ runtime }, null, 2));
