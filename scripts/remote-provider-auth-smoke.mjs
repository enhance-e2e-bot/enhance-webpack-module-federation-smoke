import {
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendUrl,
  CdpClient,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hmrSocketUrls,
  hostHmrPath,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextRemoteCopy,
  providerFrameClientSecret,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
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
const expectedRemote = state === "next" ? nextRemoteCopy : state === "current" ? currentRemoteCopy : null;
const expectedWidget = currentWidgetCopy;

if (!expectedRemote) {
  throw new Error(`State must be current or next, received ${state}`);
}
if (!["preserve", "reload"].includes(mode)) {
  throw new Error(`Mode must be reload or preserve, received ${mode}`);
}

function redactUrl(value) {
  if (!value) return value;
  return value
    .replaceAll(providerFrameClientSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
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
      return (
        event.method === "Network.webSocketCreated" ||
        url.startsWith(`${backendUrl}/oauth/provider-frame`) ||
        url.startsWith(`${backendUrl}/oauth/provider-popup`)
      );
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: redactUrl(event.params.request.url) };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          status: event.params.response.status,
          type: event.params.type,
          url: redactUrl(event.params.response.url),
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

async function connectPopupTarget() {
  const popupPrefix = `${backendUrl}/oauth/provider-popup`;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = targets.find((item) => item.type === "page" && item.url.startsWith(popupPrefix));
    if (target) {
      const client = new CdpClient(target.webSocketDebuggerUrl);
      await client.connect();
      await client.send("Runtime.enable");
      await client.send("Network.enable").catch(() => {});
      await client.send("Page.enable").catch(() => {});
      return client;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Provider popup target not found at ${popupPrefix}`);
}

async function waitForProviderReady(page) {
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-remote-provider-action")?.innerText === ${JSON.stringify(expectedRemote.providerAction)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 20000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const providerFrame = document.querySelector("#mf-remote-provider-frame");
    const providerPanel = document.querySelector("#mf-remote-provider-panel");
    return {
      bodyHasBackendProviderFrameSecret: bodyText.includes(${JSON.stringify(backendProviderFrameSecret)}),
      bodyHasBackendProviderPopupSecret: bodyText.includes(${JSON.stringify(backendProviderPopupSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasProviderFrameClientSecret: bodyText.includes(${JSON.stringify(providerFrameClientSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      frameMessages: window.__mfRemoteProviderFrameMessages || 0,
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      popupMessages: window.__mfRemoteProviderPopupMessages || 0,
      providerAction: document.querySelector("#mf-remote-provider-action")?.innerText || "",
      providerFrameLabel: providerFrame?.getAttribute("aria-label") || "",
      providerFrameSrc: providerFrame?.src || "",
      providerFrameSrcHasClientSecret: providerFrame?.src?.includes(${JSON.stringify(providerFrameClientSecret)}) === true,
      providerFrameStatus: document.querySelector("#mf-remote-provider-frame-status")?.innerText || "",
      providerPanelBorder: providerPanel ? getComputedStyle(providerPanel).borderTopColor : "",
      providerPopupOpen: document.querySelector("#mf-remote-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#mf-remote-provider-popup-status")?.innerText || "",
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    };
  })()`);
}

async function assertRuntime(page, label, { expectPopupComplete }) {
  const runtime = await readRuntime(page);
  if (runtime.providerAction !== expectedRemote.providerAction || runtime.providerPopupOpen !== expectedRemote.providerPopupOpen) {
    throw new Error(`Provider copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerFrameLabel !== expectedRemote.providerFrameLabel) {
    throw new Error(`Provider iframe label mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerFrameStatus !== "real backend federation provider iframe" || runtime.frameMessages < 1) {
    throw new Error(`Provider iframe did not deliver backend status during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && (runtime.providerPopupStatus !== "real backend federation provider popup" || runtime.popupMessages < 1)) {
    throw new Error(`Provider popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerPanelBorder !== expectedRemote.providerPanelBorder) {
    throw new Error(`Provider panel CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.providerFrameSrcHasClientSecret) {
    throw new Error(`Provider iframe src did not carry the credential-shaped test param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteBackendProfile !== "real backend federation remote profile") {
    throw new Error(`Remote backend data missing during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetHeading !== expectedWidget.heading || runtime.widgetAction !== expectedWidget.action) {
    throw new Error(`Nested widget mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendProviderFrameSecret ||
    runtime.bodyHasBackendProviderPopupSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasProviderFrameClientSecret ||
    runtime.bodyHasRemoteSourceMapSecret ||
    runtime.bodyHasWidgetSourceMapSecret
  ) {
    throw new Error(`Provider auth body leaked backend/source-map secrets during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Provider auth overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  return runtime;
}

async function openAndCompleteProviderPopup(page) {
  const openButton = await targetRect(page, "#mf-remote-provider-popup-open");
  if (!openButton) throw new Error("Provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "remote provider popup opened"`, 5000);

  const popup = await connectPopupTarget();
  await popup.waitFor(`document.querySelector("#mf-provider-popup-complete")?.innerText === "Complete provider popup"`, 10000);
  const popupRuntime = await popup.evaluate(`(() => ({
    bodyHasProviderPopupSecret: document.body.innerText.includes(${JSON.stringify(backendProviderPopupSecret)}),
    completeText: document.querySelector("#mf-provider-popup-complete")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    title: document.title,
    url: location.href,
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent) {
    throw new Error(`Provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("Provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  await popup.send("Page.close").catch(() => {});
  popup.close();
  return { popupRuntime, popupNetwork: summarizeNetwork(popup.events) };
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

if (mode === "reload") {
  await page.send("Page.navigate", { url: hostUrl });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForProviderReady(page);
  await startFreshOverlaySession(page, { name: `remote-provider-auth-${state}` });
  await waitForProviderReady(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);
}

await waitForProviderReady(page);
let marker = null;
if (expectedMarker) {
  marker = await page.evaluate(`(() => ({
    marker: window.__remoteProviderAuthNoReloadMarker || null,
    timeOrigin: performance.timeOrigin
  }))()`);
  if (marker.marker !== expectedMarker) {
    throw new Error(`Remote provider HMR marker was not preserved: ${JSON.stringify(marker)}`);
  }
  await startFreshOverlaySession(page, { name: `remote-provider-auth-${state}-marker` });
  await waitForProviderReady(page);
  await clearComposer(page);
} else if (mode === "preserve") {
  await startFreshOverlaySession(page, { name: `remote-provider-auth-${state}-recovery` });
  await waitForProviderReady(page);
  await clearComposer(page);
}

let runtime = await assertRuntime(page, "before popup", { expectPopupComplete: false });
let popupResult = null;
if (runtime.providerPopupStatus !== "real backend federation provider popup") {
  popupResult = await openAndCompleteProviderPopup(page);
}
runtime = await assertRuntime(page, "after popup", { expectPopupComplete: true });
const network = summarizeNetwork(page.events);

if (mode === "reload") {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket during provider auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct remote HMR socket during provider auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const widgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct widget HMR socket during provider auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${backendUrl}/oauth/provider-frame`))) {
    throw new Error(`Did not observe backend provider iframe request: ${JSON.stringify(network, null, 2)}`);
  }
}

await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: expectedRemote.providerAction, selector: "#mf-remote-provider-action" });
await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#mf-remote-provider-frame-status" });
await selectAndAssertFresh(page, { expectedText: "real backend federation provider popup", selector: "#mf-remote-provider-popup-status" });
const frameSelection = await selectAndAssertFresh(page, {
  expectedText: expectedRemote.providerFrameLabel,
  selector: "#mf-remote-provider-frame",
});
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0) {
  throw new Error(`Provider auth selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (
  store.allXml.includes("Provider iframe action 2026-06-05") ||
  store.allXml.includes("mf-provider-frame-secret") ||
  store.allXml.includes("mf-provider-popup-secret")
) {
  throw new Error(`Provider auth selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
}
if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
  throw new Error(`Provider iframe selected XML did not redact credential-shaped src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
      marker,
      mode,
      network,
      popupResult,
      runtime,
      state,
      store: { contextPills: store.contextPills.length },
    },
    null,
    2
  )
);
