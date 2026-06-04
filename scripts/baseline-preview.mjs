import {
  backendHostSecret,
  backendRemoteSecret,
  backendUrl,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  hostSourceMapSecret,
  remoteSourceMapSecret,
  remoteLoopbackUrl,
  remoteUrl
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.send("Page.reload", { ignoreCache: true });
await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 10000);
await new Promise((resolve) => setTimeout(resolve, 1500));

const runtime = await page.evaluate(`(() => {
  const overlay = document.querySelector("enhance-overlay");
  const root = overlay?.shadowRoot;
  return {
    title: document.title,
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    hostAction: document.querySelector("#mf-host-action")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remotePortalAction: document.querySelector("#mf-remote-portal-action")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    rootBackground: getComputedStyle(document.documentElement).backgroundColor,
    hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
    remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
    overlayPresent: Boolean(overlay),
    overlayButtons: root ? [...root.querySelectorAll("button")].length : 0,
    bodyHasBackendHostSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
    bodyHasBackendRemoteSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
    bodyHasHostSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)}),
    bodyHasRemoteSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)})
  };
})()`);

const network = page.events
  .filter((event) => event.method === "Network.webSocketCreated" || event.method === "Network.responseReceived" || event.method === "Network.loadingFailed")
  .filter((event) => {
    const url = event.params.url || event.params.response?.url || "";
    return !url.startsWith("data:image/");
  })
  .map((event) => {
    if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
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

if (runtime.title !== "enhance-local-mode-smoke.GybPPb — Module Federation Host Smoke") {
  throw new Error(`Unexpected title: ${runtime.title}`);
}
if (!runtime.overlayPresent) throw new Error("Overlay is missing");
if (
  runtime.bodyHasBackendHostSecret ||
  runtime.bodyHasBackendRemoteSecret ||
  runtime.bodyHasHostSourceMapSecret ||
  runtime.bodyHasRemoteSourceMapSecret
) {
  throw new Error(`Secret sentinel leaked into body text: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.rootBackground !== currentHostCopy.rootBackground || runtime.hostPanelBorder !== currentHostCopy.hostPanelBorder) {
  throw new Error(`Host CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePanelBorder !== currentRemoteCopy.remotePanelBorder) {
  throw new Error(`Remote CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith("/dev-server/ws"))) {
  throw new Error(`Did not observe bridged host HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
}
const remoteEntryUrls = [`${remoteUrl}/remoteEntry.js`, `${remoteLoopbackUrl}/remoteEntry.js`];
if (!network.some((event) => event.method === "Network.responseReceived" && remoteEntryUrls.includes(event.url))) {
  throw new Error(`Did not observe remoteEntry.js load: ${JSON.stringify(network, null, 2)}`);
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

page.close();
console.log(JSON.stringify({ runtime, network }, null, 2));
