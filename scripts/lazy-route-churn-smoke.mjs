import {
  backendHostSecret,
  backendRemoteSecret,
  backendWidgetSecret,
  backendWidgetWorkerSecret,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostAppSocketMessage,
  hostHmrPath,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  widgetLoopbackUrl,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const state = process.argv[3] ?? "current";
const phase = process.argv[4] ?? "steady";
const expectedMarker = process.argv[5] || "";
const expectedTimeOrigin = process.argv[6] ? Number(process.argv[6]) : null;
const markerName = "__mfLazyRouteChurnNoReloadMarker";
const expectedHost = state === "next" ? nextHostCopy : state === "current" ? currentHostCopy : null;
const expectedRemote = state === "next" ? nextRemoteCopy : state === "current" ? currentRemoteCopy : null;
const expectedWidget = state === "next" ? nextWidgetCopy : state === "current" ? currentWidgetCopy : null;

if (!expectedHost || !expectedRemote || !expectedWidget) {
  throw new Error(`State must be current or next, received ${state}`);
}
if (!["steady", "start", "verify"].includes(phase)) {
  throw new Error(`Phase must be steady, start, or verify, received ${phase}`);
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

async function navigateToRoute(page, { reload }) {
  const target = await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/route-churn";
    if (${JSON.stringify(reload)}) {
      location.href = url.toString();
    } else {
      history.pushState(null, "", url.toString());
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    return url.toString();
  })()`);
  await page.waitFor(`location.href === ${JSON.stringify(target)}`, 20000);
}

async function waitForExpectedRoute(page) {
  await page.waitFor(
    `document.querySelector("#mf-lazy-route-heading")?.innerText === ${JSON.stringify(expectedHost.routeHeading)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-lazy-route-backend-profile")?.innerText === "real backend federation host profile"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-lazy-route-backend-socket")?.innerText === "real backend federation websocket"`,
    20000
  );
  await page.evaluate(`window.__mfLazyRouteForceMounted?.()`);
  await page.waitFor(`document.querySelector("#mf-lazy-route-remote-slot")?.dataset.mounted === "true"`, 10000);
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
    `document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(expectedWidget.lazyMetric)}`,
    25000
  );
}

async function readMarker(page) {
  return await page.evaluate(`(() => ({
    marker: window[${JSON.stringify(markerName)}] || null,
    timeOrigin: performance.timeOrigin
  }))()`);
}

async function writeMarker(page, value) {
  if (!value) return null;
  return await page.evaluate(`(() => {
    window[${JSON.stringify(markerName)}] = ${JSON.stringify(value)};
    return {
      marker: window[${JSON.stringify(markerName)}],
      timeOrigin: performance.timeOrigin
    };
  })()`);
}

async function assertMarkerPreserved(page) {
  if (!expectedMarker) return null;
  const marker = await readMarker(page);
  if (marker.marker !== expectedMarker) {
    throw new Error(`Lazy route HMR marker was not preserved: ${JSON.stringify(marker)}`);
  }
  if (expectedTimeOrigin !== null && marker.timeOrigin !== expectedTimeOrigin) {
    throw new Error(`Lazy route HMR timeOrigin changed: ${JSON.stringify(marker)}`);
  }
  return marker;
}

async function startLongChurn(page) {
  await page.evaluate(`window.__mfLazyRouteStartChurn?.({ durationMs: 45000, intervalMs: 140 })`);
  await page.waitFor(`window.__mfLazyRouteStatus?.cycle >= 4`, 10000);
  await page.waitFor(`window.__mfLazyRouteStatus?.hiddenTransitions >= 2`, 10000);
  await page.waitFor(`window.__mfLazyRouteStatus?.visibleTransitions >= 2`, 10000);
}

async function stopChurn(page) {
  await page.evaluate(`window.__mfLazyRouteStopChurn?.()`);
  await page.waitFor(`window.__mfLazyRouteStatus?.active === false`, 10000);
  await page.waitFor(`document.querySelector("#mf-lazy-route-remote-slot")?.dataset.mounted === "true"`, 10000);
}

async function runShortChurn(page) {
  await page.evaluate(`(() => {
    window.__mfLazyRouteLastShortChurn = null;
    window.__mfLazyRouteStartChurn?.({ durationMs: 2600, intervalMs: 250 });
  })()`);
  await page.waitFor(
    `(() => {
      const status = window.__mfLazyRouteStatus;
      return status?.active === true && status.cycle === 0 && status.hiddenTransitions === 0 && status.visibleTransitions === 1;
    })()`,
    10000
  );
  await page.waitFor(
    `(() => {
      const status = window.__mfLazyRouteStatus;
      return status?.active === true && status.cycle >= 6 && status.hiddenTransitions >= 3 && status.visibleTransitions >= 4;
    })()`,
    10000
  );
  await page.evaluate(`(() => {
    window.__mfLazyRouteLastShortChurn = { ...(window.__mfLazyRouteStatus || {}) };
  })()`);
  await stopChurn(page);
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

await navigateToRoute(page, { reload: phase !== "verify" });
await waitForExpectedRoute(page);
await minimizeOverlayChat(page);

const marker =
  phase === "start" && expectedMarker
    ? await page.evaluate(`(() => {
        window[${JSON.stringify(markerName)}] = ${JSON.stringify(expectedMarker)};
        return {
          marker: window[${JSON.stringify(markerName)}],
          timeOrigin: performance.timeOrigin
        };
      })()`)
    : await assertMarkerPreserved(page);

if (phase === "start") {
  await startLongChurn(page);
  const runtime = await page.evaluate(`(() => ({
    hasStartFunction: typeof window.__mfLazyRouteStartChurn === "function",
    hasStopFunction: typeof window.__mfLazyRouteStopChurn === "function",
    hasEnhanceStatusPage: document.body.innerText.includes("Dev server is not running"),
    lazyRouteHeading: document.querySelector("#mf-lazy-route-heading")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    routeStatus: window.__mfLazyRouteStatus || {},
  }))()`);
  if (runtime.lazyRouteHeading !== expectedHost.routeHeading) {
    throw new Error(`Lazy route heading mismatch before HMR churn: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.hasStartFunction || !runtime.hasStopFunction) {
    throw new Error(`Lazy route churn controls were not exposed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.routeStatus.cycle < 4 || runtime.routeStatus.hiddenTransitions < 2 || runtime.routeStatus.visibleTransitions < 2) {
    throw new Error(`Lazy route did not begin route-owned churn: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage) {
    throw new Error(`Overlay/status invariant failed while starting lazy route churn: ${JSON.stringify(runtime, null, 2)}`);
  }
  page.close();
  console.log(JSON.stringify({ marker, phase, runtime, state }, null, 2));
  process.exit(0);
} else if (phase === "steady") {
  await runShortChurn(page);
} else {
  await stopChurn(page);
  await waitForExpectedRoute(page);
  await runShortChurn(page);
}

await waitForExpectedRoute(page);
const preservedMarker = marker ?? (await assertMarkerPreserved(page));
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await page.evaluate(`(() => {
  const status = window.__mfLazyRouteStatus || {};
  const remotePortalRoots = document.querySelectorAll("#mf-remote-portal-root").length;
  const widgetPortalRoots = document.querySelectorAll("#mf-widget-portal-root").length;
  return {
    bodyHasBackendHostSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)}),
    bodyHasBackendRemoteSecret: document.body.innerText.includes(${JSON.stringify(backendRemoteSecret)}),
    bodyHasBackendWidgetSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetSecret)}),
    bodyHasBackendWidgetWorkerSecret: document.body.innerText.includes(${JSON.stringify(backendWidgetWorkerSecret)}),
    bodyHasHostSourceMapSecret: document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)}),
    bodyHasRemoteSourceMapSecret: document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)}),
    bodyHasWidgetSourceMapSecret: document.body.innerText.includes(${JSON.stringify(widgetSourceMapSecret)}),
    hasEnhanceStatusPage: document.body.innerText.includes("Dev server is not running"),
    hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
    lazyRouteAction: document.querySelector("#mf-lazy-route-action")?.innerText,
    lazyRouteBackendProfile: document.querySelector("#mf-lazy-route-backend-profile")?.innerText,
    lazyRouteBackendSocket: document.querySelector("#mf-lazy-route-backend-socket")?.innerText,
    lazyRouteHeading: document.querySelector("#mf-lazy-route-heading")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remotePortalRoots,
    routeStatus: status,
    routeShortChurnStatus: window.__mfLazyRouteLastShortChurn || {},
    slotMounted: document.querySelector("#mf-lazy-route-remote-slot")?.dataset.mounted,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetPortalRoots,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  };
})()`);
const network = summarizeNetwork(page.events);

if (runtime.lazyRouteHeading !== expectedHost.routeHeading) throw new Error(`Lazy route heading mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.lazyRouteAction !== expectedHost.routeAction) throw new Error(`Lazy route action mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.lazyRouteBackendProfile !== "real backend federation host profile") {
  throw new Error(`Lazy route backend HTTP not live: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.lazyRouteBackendSocket !== "real backend federation websocket") {
  throw new Error(`Lazy route backend socket not live: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteAction !== expectedRemote.action) throw new Error(`Remote action mismatch after route churn: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.remoteBackendProfile !== "real backend federation remote profile") {
  throw new Error(`Remote backend HTTP not live after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteBackendSocket !== "real backend federation websocket") {
  throw new Error(`Remote backend socket not live after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetAction !== expectedWidget.action) throw new Error(`Widget action mismatch after route churn: ${JSON.stringify(runtime, null, 2)}`);
if (runtime.widgetWorkerResult !== expectedWidget.workerResult) {
  throw new Error(`Widget worker result mismatch after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetLazyMetric !== expectedWidget.lazyMetric) {
  throw new Error(`Widget lazy metric mismatch after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetBackendProfile !== "real backend federation widget profile") {
  throw new Error(`Widget backend HTTP not live after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetBackendSocket !== "real backend federation websocket") {
  throw new Error(`Widget backend socket not live after route churn: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePortalRoots > 1 || runtime.widgetPortalRoots > 1) {
  throw new Error(`Route churn leaked portal roots: ${JSON.stringify(runtime, null, 2)}`);
}
const routeChurnStatus =
  runtime.routeShortChurnStatus.hiddenTransitions >= 1 || runtime.routeShortChurnStatus.visibleTransitions >= 1
    ? runtime.routeShortChurnStatus
    : runtime.routeStatus;
if (routeChurnStatus.hiddenTransitions < 1 || routeChurnStatus.visibleTransitions < 1) {
  throw new Error(`Route churn did not mount and unmount remote subtree: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.slotMounted !== "true") throw new Error(`Route remote slot did not recover mounted state: ${JSON.stringify(runtime, null, 2)}`);
if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage) throw new Error(`Overlay/status page invariant failed: ${JSON.stringify(runtime, null, 2)}`);
if (
  runtime.bodyHasBackendHostSecret ||
  runtime.bodyHasBackendRemoteSecret ||
  runtime.bodyHasBackendWidgetSecret ||
  runtime.bodyHasBackendWidgetWorkerSecret ||
  runtime.bodyHasHostSourceMapSecret ||
  runtime.bodyHasRemoteSourceMapSecret ||
  runtime.bodyHasWidgetSourceMapSecret
) {
  throw new Error(`Route churn leaked sentinels: ${JSON.stringify(runtime, null, 2)}`);
}

if (phase !== "verify") {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket on lazy route: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url?.startsWith(remoteLoopbackUrl.replace("http://", "ws://")))) {
    throw new Error(`Did not observe direct remote HMR socket on lazy route: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url?.startsWith(widgetLoopbackUrl.replace("http://", "ws://")))) {
    throw new Error(`Did not observe direct widget HMR socket on lazy route: ${JSON.stringify(network, null, 2)}`);
  }
}
if (runtime.hostAppSocketMessage !== undefined && runtime.hostAppSocketMessage !== hostAppSocketMessage) {
  throw new Error(`Host app socket changed unexpectedly on lazy route: ${JSON.stringify(runtime, null, 2)}`);
}

await startFreshOverlaySession(page, { name: `lazy-route-${state}-${phase}` });
const postSessionMarker = await writeMarker(page, expectedMarker);
await ensureInspectorOn(page);
await selectAndAssertFresh(page, { expectedText: expectedHost.routeAction, selector: "#mf-lazy-route-action" });
await selectAndAssertFresh(page, { expectedText: expectedRemote.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: expectedWidget.workerResult, selector: "#mf-widget-worker-result" });
await selectAndAssertFresh(page, { expectedText: expectedWidget.lazyMetric, selector: "#mf-widget-lazy-metric" });
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (
  !store.allXml.includes(expectedHost.routeAction) ||
  !store.allXml.includes(expectedRemote.action) ||
  !store.allXml.includes(expectedWidget.workerResult) ||
  !store.allXml.includes(expectedWidget.lazyMetric)
) {
  throw new Error(`Lazy route selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0) {
  throw new Error(`Lazy route selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      hmrMarker: preservedMarker,
      network,
      phase,
      postSelectionSessionMarker: postSessionMarker,
      runtime,
      state,
    },
    null,
    2
  )
);
