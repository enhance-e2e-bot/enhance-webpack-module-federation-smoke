import {
  backendHostSecret,
  backendPort,
  backendRemoteSecret,
  backendUrl,
  clearComposer,
  connectPreview,
  ensureInspectorOff,
  ensureInspectorOn,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const steadyHostHeading = "steady rspack host heading 2026-06-05";
const steadyRemoteHeading = "steady rspack remote heading 2026-06-05";
const hostSourceMapSecret = "rspack-host-source-map-secret-durable";
const remoteSourceMapSecret = "rspack-remote-source-map-secret-durable";

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") return false;
      const url = event.params.response?.url || "";
      return url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`) || url.includes(`:${backendPort}`);
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.loadingFailed") {
        return {
          errorText: event.params.errorText,
          method: event.method,
          type: event.params.type,
        };
      }
      return {
        method: event.method,
        status: event.params.response.status,
        type: event.params.type,
        url: event.params.response.url,
      };
    });
}

function isProductionBundleWebSocket(event) {
  if (event.method !== "Network.webSocketCreated") return false;
  const url = new URL(event.url);
  return Number(url.port) === hostPort || Number(url.port) === remotePort;
}

async function waitForReady(page) {
  await page.waitFor(`document.querySelector("#rspack-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#rspack-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#rspack-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#rspack-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#rspack-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostBackend: document.querySelector("#rspack-host-backend")?.innerText || "",
    hostHeading: document.querySelector("#rspack-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#rspack-host-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteBackend: document.querySelector("#rspack-remote-backend")?.innerText || "",
    remoteHeading: document.querySelector("#rspack-remote-heading")?.innerText || "",
    title: document.title,
    url: location.href
  }))()`);
}

function assertRuntime(runtime) {
  if (!runtime.title.endsWith("Rspack Module Federation Host Smoke")) {
    throw new Error(`Unexpected Rspack production title: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Rspack production overlay/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyText.includes(backendHostSecret) ||
    runtime.bodyText.includes(backendRemoteSecret) ||
    runtime.bodyText.includes(hostSourceMapSecret) ||
    runtime.bodyText.includes(remoteSourceMapSecret)
  ) {
    throw new Error(`Rspack production leaked backend/source-map sentinels: ${JSON.stringify(runtime, null, 2)}`);
  }
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?rspack-production=${Date.now()}`)}`);
await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
await waitForReady(page);
await startFreshOverlaySession(page, { name: "rspack-production-mf" });
await waitForReady(page);

const runtime = await readRuntime(page);
assertRuntime(runtime);

const network = summarizeNetwork(page.events);
if (network.some((event) => isProductionBundleWebSocket(event))) {
  throw new Error(`Rspack production opened an HMR websocket: ${JSON.stringify(network, null, 2)}`);
}
if (network.some((event) => event.method === "Network.webSocketCreated" && String(event.url).includes("desktop.enhancelabs.ai"))) {
  throw new Error(`Rspack production opened an Enhance dev-server websocket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=rspack-host`)) {
  throw new Error(`Rspack production backend WebSocket did not stay direct on backend port ${backendPort}: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `http://127.0.0.1:${remotePort}/remoteEntry.js` && event.status === 200)) {
  throw new Error(`Rspack production remoteEntry.js did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
}

await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#rspack-host-heading" });
await selectAndAssertFresh(page, { expectedText: "Steady rspack remote action 2026-06-05", selector: "#rspack-remote-action" });
await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#rspack-remote-backend" });
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (
  store.allXml.includes(backendHostSecret) ||
  store.allXml.includes(backendRemoteSecret) ||
  store.allXml.includes(hostSourceMapSecret) ||
  store.allXml.includes(remoteSourceMapSecret)
) {
  throw new Error(`Rspack production selected XML leaked backend/source-map sentinels: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes(steadyHostHeading) || !store.allXml.includes("Steady rspack remote action 2026-06-05")) {
  throw new Error(`Rspack production selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      backendUrl,
      hostPort,
      network,
      remotePort,
      runtime,
      store: { contextPills: store.contextPills.length },
    },
    null,
    2
  )
);
