import {
  backendHostSecret,
  backendRemoteSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendWidgetSecret,
  backendWidgetWorkerSecret,
  browserPort,
  connectPreview,
  currentRemoteCopy,
  currentVanillaCopy,
  currentVanillaHostCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hmrSocketUrls,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  minimizeOverlayChat,
  nextRemoteCopy,
  nextVanillaCopy,
  nextVanillaHostCopy,
  nextWidgetCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  vanillaHostSourceMapSecret,
  vanillaHmrHost,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaSourceMapSecret,
  vanillaUrl,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
  widgetUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const state = process.argv[3] ?? "current";
const mode = process.argv[4] ?? "reload";
const expectedMarker = process.argv[5] ?? "";
const expectedHost = state === "next" ? nextVanillaHostCopy : state === "current" ? currentVanillaHostCopy : null;
const expectedRemote = state === "next" ? nextRemoteCopy : state === "current" ? currentRemoteCopy : null;
const expectedWidget = state === "next" ? nextWidgetCopy : state === "current" ? currentWidgetCopy : null;
const expectedVanilla = state === "next" ? nextVanillaCopy : state === "current" ? currentVanillaCopy : null;

if (!expectedHost || !expectedRemote || !expectedWidget || !expectedVanilla) {
  throw new Error(`State must be current or next, received ${state}`);
}
if (!["preserve", "reload"].includes(mode)) {
  throw new Error(`Mode must be reload or preserve, received ${mode}`);
}

function summarizeNetwork(events) {
  return events
    .filter(
      (event) =>
        event.method === "Network.webSocketCreated" ||
        event.method === "Network.requestWillBeSent" ||
        event.method === "Network.responseReceived" ||
        event.method === "Network.loadingFailed"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          type: event.params.type,
          status: event.params.response.status,
          url: event.params.response.url,
        };
      }
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
      };
    });
}

async function waitForExpected(page) {
  await page.waitFor(
    `document.querySelector("#mf-vanilla-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-host-backend-profile")?.innerText === "real backend federation host profile"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-host-backend-event")?.innerText === "real backend federation event stream"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-host-backend-socket")?.innerText === "real backend federation websocket"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-host-app-socket")?.innerText === "real vanilla host same-origin websocket"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(expectedWidget.workerResult)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(expectedVanilla.heading)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(
      expectedVanilla.shadowAction
    )}`,
    25000
  );
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;
if (mode === "reload") {
  await page.send("Page.reload", { ignoreCache: true });
}
await waitForExpected(page);
if (expectedMarker) {
  await page.waitFor(`window.__vanillaHostNoReloadMarker === ${JSON.stringify(expectedMarker)}`, 1000);
}
await minimizeOverlayChat(page);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`(() => {
  const remotePortalRoots = document.querySelectorAll("#mf-remote-portal-root").length;
  const widgetPortalRoots = document.querySelectorAll("#mf-widget-portal-root").length;
  return {
    bodyHasBackendHostSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
    bodyHasBackendRemoteSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
    bodyHasBackendVanillaSecret: document.body.innerText.includes(${JSON.stringify(backendVanillaSecret)}),
    bodyHasBackendVanillaShadowSecret: document.body.innerText.includes(${JSON.stringify(backendVanillaShadowSecret)}),
    bodyHasBackendWidgetSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetSecret)}),
    bodyHasBackendWidgetWorkerSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetWorkerSecret)}),
    bodyHasHostSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)}),
    bodyHasRemoteSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)}),
    bodyHasVanillaHostSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vanillaHostSourceMapSecret)}),
    bodyHasVanillaSourceMapSecret: document.body.innerText.includes(${JSON.stringify(vanillaSourceMapSecret)}),
    bodyHasWidgetSourceMapSecret: document.body.innerText.includes(${JSON.stringify(widgetSourceMapSecret)}),
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: document.body.innerText.includes("Dev server is not running"),
    hostAction: document.querySelector("#mf-vanilla-host-action")?.innerText,
    hostGeneratedAction: document.querySelector("#mf-vanilla-host-generated-action")?.innerText,
    hostHeading: document.querySelector("#mf-vanilla-host-heading")?.innerText,
    hostPanelBorder: getComputedStyle(document.querySelector("#mf-vanilla-host-panel")).borderTopColor,
    hostReactAdapterAction: document.querySelector("#mf-vanilla-host-react-adapter-action")?.innerText,
    hostVanillaAdapterAction: document.querySelector("#mf-vanilla-host-vanilla-adapter-action")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remotePanelBorder: getComputedStyle(document.querySelector("#mf-remote-panel")).borderTopColor,
    remotePortalRoots,
    rootBackground: getComputedStyle(document.documentElement).backgroundColor,
    title: document.title,
    url: location.href,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vanillaPanelBorder: getComputedStyle(document.querySelector("#mf-vanilla-panel")).borderTopColor,
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
    vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetPanelBorder: getComputedStyle(document.querySelector("#mf-widget-panel")).borderTopColor,
    widgetPortalRoots,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  };
})()`);
const network = summarizeNetwork(page.events);

const expectedTitlePortText = browserPort === hostPort ? String(hostPort) : `${browserPort}->${hostPort}`;
if (!runtime.title.includes(expectedTitlePortText) || !runtime.title.includes("Vanilla Module Federation Host Smoke")) {
  throw new Error(`Unexpected vanilla host title: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.hostHeading !== expectedHost.heading) throw new Error(`Vanilla host heading mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.hostAction !== expectedHost.action) throw new Error(`Vanilla host action mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.hostGeneratedAction !== expectedHost.generatedAction) {
  throw new Error(`Vanilla host generated action mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.hostReactAdapterAction !== expectedHost.reactAdapterAction) {
  throw new Error(`Vanilla host React adapter action mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.hostVanillaAdapterAction !== expectedHost.vanillaAdapterAction) {
  throw new Error(`Vanilla host vanilla adapter action mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.rootBackground !== expectedHost.rootBackground || runtime.hostPanelBorder !== expectedHost.panelBorder) {
  throw new Error(`Vanilla host CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteHeading !== expectedRemote.heading || runtime.remoteAction !== expectedRemote.action) {
  throw new Error(`React remote did not render expected copy in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePanelBorder !== expectedRemote.remotePanelBorder) {
  throw new Error(`React remote CSS did not apply in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetHeading !== expectedWidget.heading || runtime.widgetAction !== expectedWidget.action) {
  throw new Error(`Nested widget remote did not render expected copy in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetPanelBorder !== expectedWidget.widgetPanelBorder || runtime.widgetWorkerResult !== expectedWidget.workerResult) {
  throw new Error(`Nested widget remote did not update in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vanillaHeading !== expectedVanilla.heading || runtime.vanillaAction !== expectedVanilla.action) {
  throw new Error(`Vanilla remote did not render expected copy in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.vanillaPanelBorder !== expectedVanilla.panelBorder || runtime.vanillaShadowAction !== expectedVanilla.shadowAction) {
  throw new Error(`Vanilla remote CSS/shadow copy did not apply in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.remoteBackendProfile !== "real backend federation remote profile" ||
  runtime.remoteBackendSocket !== "real backend federation websocket" ||
  runtime.widgetBackendProfile !== "real backend federation widget profile" ||
  runtime.widgetBackendSocket !== "real backend federation websocket" ||
  runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
  runtime.vanillaShadowBackend !== "real backend federation vanilla shadow"
) {
  throw new Error(`Federated backend data was not real in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
  throw new Error(`Overlay/status/CSP invariant failed in vanilla host: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePortalRoots > 1 || runtime.widgetPortalRoots > 1) {
  throw new Error(`Vanilla host leaked federated portal roots: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.bodyHasBackendHostSecret ||
  runtime.bodyHasBackendRemoteSecret ||
  runtime.bodyHasBackendVanillaSecret ||
  runtime.bodyHasBackendVanillaShadowSecret ||
  runtime.bodyHasBackendWidgetSecret ||
  runtime.bodyHasBackendWidgetWorkerSecret ||
  runtime.bodyHasHostSourceMapSecret ||
  runtime.bodyHasRemoteSourceMapSecret ||
  runtime.bodyHasVanillaHostSourceMapSecret ||
  runtime.bodyHasVanillaSourceMapSecret ||
  runtime.bodyHasWidgetSourceMapSecret
) {
  throw new Error(`Vanilla host leaked backend/source-map sentinels: ${JSON.stringify(runtime, null, 2)}`);
}

const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
if (mode === "reload") {
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged vanilla-host HMR socket: ${JSON.stringify(network, null, 2)}`);
  }

  const directRemoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  const directWidgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  const directVanillaHmrUrls = hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, port: vanillaPort, url: vanillaUrl });
  for (const [label, urls] of [
    ["React remote", directRemoteHmrUrls],
    ["nested widget remote", directWidgetHmrUrls],
    ["vanilla remote", directVanillaHmrUrls],
  ]) {
    if (!network.some((event) => event.method === "Network.webSocketCreated" && urls.includes(event.url))) {
      throw new Error(`Did not observe direct ${label} HMR socket in vanilla host: ${JSON.stringify({ network, urls }, null, 2)}`);
    }
  }
}

await startFreshOverlaySession(page, { name: `vanilla-host-${state}` });
await ensureInspectorOn(page);
await selectAndAssertFresh(page, { expectedText: expectedHost.action, selector: "#mf-vanilla-host-action" });
await selectAndAssertFresh(page, { expectedText: expectedHost.generatedAction, selector: "#mf-vanilla-host-generated-action" });
await selectAndAssertFresh(page, { expectedText: expectedRemote.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: expectedWidget.workerResult, selector: "#mf-widget-worker-result" });
await selectShadowAndAssertFresh(page, {
  expectedText: expectedVanilla.shadowAction,
  hostSelector: "#mf-vanilla-shadow-host",
  selector: "#mf-vanilla-shadow-action",
});
await ensureInspectorOff(page);

const store = await storeSummary(page);
for (const expectedText of [
  expectedHost.action,
  expectedHost.generatedAction,
  expectedRemote.action,
  expectedWidget.workerResult,
  expectedVanilla.shadowAction,
]) {
  if (!store.allXml.includes(expectedText)) {
    throw new Error(`Vanilla host selected XML missed ${expectedText}: ${JSON.stringify(store, null, 2)}`);
  }
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Vanilla host selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(JSON.stringify({ mode, network, runtime, state }, null, 2));
