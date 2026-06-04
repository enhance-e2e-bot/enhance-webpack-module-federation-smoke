import {
  backendUrl,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOn,
  ensureInspectorOff,
  minimizeOverlayChat,
  remoteLoopbackUrl,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  widgetLoopbackUrl
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);

await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
  url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
  location.href = url.toString();
})()`);

await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(() => ({
  url: location.href,
  title: document.title,
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
  overlayPresent: Boolean(document.querySelector("enhance-overlay")),
  remoteLoads: window.__mfRemoteLoads || [],
  widgetLoads: window.__mfWidgetLoads || [],
  remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
  widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
  hostBackendDirect: document.querySelector("#mf-host-backend-profile")?.innerText,
  remoteBackendDirect: document.querySelector("#mf-remote-backend-profile")?.innerText,
  widgetBackendDirect: document.querySelector("#mf-widget-backend-profile")?.innerText,
  bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable")
}))()`);

const network = page.events
  .filter((event) =>
    event.method === "Network.webSocketCreated" ||
    event.method === "Network.requestWillBeSent" ||
    event.method === "Network.responseReceived" ||
    event.method === "Network.loadingFailed"
  )
  .map((event) => {
    if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
    if (event.method === "Network.requestWillBeSent") return { method: event.method, type: event.params.type, url: event.params.request.url };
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

if (!runtime.overlayPresent || runtime.bodyHasDevServerStatus) {
  throw new Error(`Bad dynamic remote baseline: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteScriptSrc !== `${remoteLoopbackUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic remote script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetScriptSrc !== `${widgetLoopbackUrl}/remoteEntry.js`) {
  throw new Error(`Dynamic widget script URL mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
  throw new Error(`Dynamic widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe loopback remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
  throw new Error(`Did not observe loopback widget remoteEntry response: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${remoteLoopbackUrl.replace("http://", "ws://")}/ws`)) {
  throw new Error(`Did not observe direct loopback remote HMR socket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${widgetLoopbackUrl.replace("http://", "ws://")}/ws`)) {
  throw new Error(`Did not observe direct loopback widget HMR socket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith("/dev-server/ws"))) {
  throw new Error(`Did not observe bridged host HMR socket: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic remote: ${JSON.stringify(network, null, 2)}`);
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
  throw new Error(`Did not observe direct backend HTTP from dynamic widget: ${JSON.stringify(network, null, 2)}`);
}

await startFreshOverlaySession(page, { name: "dynamic" });
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const remoteSelection = await selectAndAssertFresh(page, {
  selector: "#mf-remote-action",
  expectedText: currentRemoteCopy.action
});
const widgetSelection = await selectAndAssertFresh(page, {
  selector: "#mf-widget-action",
  expectedText: currentWidgetCopy.action
});
const store = await storeSummary(page);
if (!store.allXml.includes(currentRemoteCopy.action) || !store.allXml.includes(currentWidgetCopy.action)) {
  throw new Error(
    `Dynamic remote selected XML missed remote/widget action: ${JSON.stringify(
      { remoteSelection, widgetSelection, store },
      null,
      2
    )}`
  );
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Dynamic remote selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}

await ensureInspectorOff(page);
page.close();
console.log(JSON.stringify({ runtime, selected: currentRemoteCopy.action, widget: currentWidgetCopy.action }, null, 2));
