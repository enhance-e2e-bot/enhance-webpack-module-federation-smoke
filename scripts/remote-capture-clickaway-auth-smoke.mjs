import {
  backendRemoteAuthSecret,
  backendRemoteCaptureAuthSecret,
  backendRemoteSecret,
  backendUrl,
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
        url === `${backendUrl}/api/remote-capture-auth-session` ||
        url.startsWith(`${backendUrl}/api/remote-capture-auth-session?`)
      );
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          status: event.params.response.status,
          type: event.params.type,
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

async function waitForFederationReady(page) {
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-remote-capture-auth-open")?.innerText === ${JSON.stringify(expectedRemote.captureAuthOpen)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 20000);
}

async function readAuthState(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const menu = document.querySelector("#mf-remote-capture-auth-menu");
    return {
      authAction: document.querySelector("#mf-remote-capture-auth-action")?.innerText || "",
      authBackend: document.querySelector("#mf-remote-capture-auth-backend")?.innerText || "",
      authBorder: menu ? getComputedStyle(menu).borderTopColor : "",
      authOpen: document.querySelector("#mf-remote-capture-auth-open")?.innerText || "",
      bodyHasBackendRemoteAuthSecret: bodyText.includes(${JSON.stringify(backendRemoteAuthSecret)}),
      bodyHasBackendRemoteCaptureAuthSecret: bodyText.includes(${JSON.stringify(backendRemoteCaptureAuthSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      dismissals: window.__mfRemoteCaptureAuthDismissals || 0,
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      menuOpen: Boolean(menu),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    };
  })()`);
}

async function assertAuthOpen(page, label) {
  const state = await readAuthState(page);
  if (!state.menuOpen) throw new Error(`Remote capture auth menu closed during ${label}: ${JSON.stringify(state, null, 2)}`);
  if (state.authOpen !== expectedRemote.captureAuthOpen || state.authAction !== expectedRemote.captureAuthAction) {
    throw new Error(`Remote capture auth copy mismatch during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  if (state.authBackend !== "real backend federation remote capture auth session") {
    throw new Error(`Remote capture auth backend data missing during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  if (state.authBorder !== expectedRemote.remoteCaptureAuthBorder) {
    throw new Error(`Remote capture auth HMR CSS mismatch during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  if (state.widgetHeading !== expectedWidget.heading || state.widgetAction !== expectedWidget.action) {
    throw new Error(`Nested widget mismatch during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  if (
    state.bodyHasBackendRemoteAuthSecret ||
    state.bodyHasBackendRemoteCaptureAuthSecret ||
    state.bodyHasBackendRemoteSecret ||
    state.bodyHasHostSourceMapSecret ||
    state.bodyHasRemoteSourceMapSecret ||
    state.bodyHasWidgetSourceMapSecret
  ) {
    throw new Error(`Remote capture auth body leaked backend/source-map secrets during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  if (!state.overlayPresent || state.hasEnhanceStatusPage || state.cspViolations.length > 0) {
    throw new Error(`Remote capture auth overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(state, null, 2)}`);
  }
  return state;
}

async function openAuthPanel(page) {
  const openButton = await targetRect(page, "#mf-remote-capture-auth-open");
  if (!openButton) throw new Error("Remote capture auth open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`Boolean(document.querySelector("#mf-remote-capture-auth-menu"))`, 10000);
  await page.waitFor(
    `document.querySelector("#mf-remote-capture-auth-backend")?.innerText === "real backend federation remote capture auth session"`,
    15000
  );
  return await assertAuthOpen(page, "open");
}

async function assertOverlayDoesNotDismiss(page) {
  const before = await assertAuthOpen(page, "before overlay controls");
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const afterOverlayControls = await assertAuthOpen(page, "overlay controls");
  if (afterOverlayControls.dismissals !== before.dismissals) {
    throw new Error(
      `Remote capture auth click-away fired while interacting with overlay controls: ${JSON.stringify(
        { before, afterOverlayControls },
        null,
        2
      )}`
    );
  }

  await selectAndAssertFresh(page, { expectedText: expectedRemote.captureAuthAction, selector: "#mf-remote-capture-auth-action" });
  await selectAndAssertFresh(page, {
    expectedText: "real backend federation remote capture auth session",
    selector: "#mf-remote-capture-auth-backend",
  });
  const afterSelections = await assertAuthOpen(page, "inspector selections");
  if (afterSelections.dismissals !== before.dismissals) {
    throw new Error(
      `Remote capture auth click-away fired while selecting auth panel targets: ${JSON.stringify({ before, afterSelections }, null, 2)}`
    );
  }

  await ensureInspectorOff(page);
  const afterInspectorOff = await assertAuthOpen(page, "disable inspector");
  if (afterInspectorOff.dismissals !== before.dismissals) {
    throw new Error(
      `Remote capture auth click-away fired while disabling inspector: ${JSON.stringify({ before, afterInspectorOff }, null, 2)}`
    );
  }

  return afterInspectorOff;
}

async function assertAppOutsideClickDismisses(page, beforeDismissals) {
  const outside = await targetRect(page, "#mf-host-action");
  if (!outside) throw new Error("Host outside-click target missing");
  await clickAt(page, outside.center.x, outside.center.y);
  await page.waitFor(`!document.querySelector("#mf-remote-capture-auth-menu")`, 5000);
  const after = await readAuthState(page);
  if (after.dismissals <= beforeDismissals) {
    throw new Error(`Remote capture auth app outside-click did not dismiss: ${JSON.stringify({ beforeDismissals, after }, null, 2)}`);
  }
  return after;
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

if (mode === "reload") {
  await page.send("Page.navigate", { url: hostUrl });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForFederationReady(page);
  await startFreshOverlaySession(page, { name: `remote-capture-auth-${state}` });
  await waitForFederationReady(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);
}

await waitForFederationReady(page);
if (mode === "preserve" && !expectedMarker) {
  await startFreshOverlaySession(page, { name: `remote-capture-auth-${state}-recovery` });
  await waitForFederationReady(page);
}
await clearComposer(page);
if (expectedMarker) {
  await page.waitFor(`window.__remoteCaptureAuthNoReloadMarker === ${JSON.stringify(expectedMarker)}`, 1000);
}

let authState = await readAuthState(page);
if (!authState.menuOpen) {
  if (expectedMarker) throw new Error(`Remote capture auth menu did not survive HMR: ${JSON.stringify(authState, null, 2)}`);
  authState = await openAuthPanel(page);
} else {
  await page.waitFor(
    `document.querySelector("#mf-remote-capture-auth-action")?.innerText === ${JSON.stringify(expectedRemote.captureAuthAction)}`,
    10000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-capture-auth-backend")?.innerText === "real backend federation remote capture auth session"`,
    10000
  );
  authState = await assertAuthOpen(page, "preserve");
}

const afterOverlay = await assertOverlayDoesNotDismiss(page);
const afterAppDismiss = await assertAppOutsideClickDismisses(page, afterOverlay.dismissals);
const reopened = await openAuthPanel(page);
const network = summarizeNetwork(page.events);

if (mode === "reload") {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket during remote capture auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct remote HMR socket during remote capture auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const widgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct widget HMR socket during remote capture auth smoke: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.requestWillBeSent" && event.url === `${backendUrl}/api/remote-capture-auth-session`)) {
    throw new Error(`Did not observe direct backend capture auth session request: ${JSON.stringify(network, null, 2)}`);
  }
}

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0) {
  throw new Error(`Remote capture auth selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes(expectedRemote.captureAuthAction) || !store.allXml.includes("real backend federation remote capture auth session")) {
  throw new Error(`Remote capture auth selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      afterAppDismiss,
      afterOverlay,
      authState,
      mode,
      network,
      reopened,
      state,
      store: { contextPills: store.contextPills.length },
    },
    null,
    2
  )
);
