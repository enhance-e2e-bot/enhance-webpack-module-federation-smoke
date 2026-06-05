import {
  backendHostSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOn,
  hmrSocketUrls,
  hostHmrPath,
  hostSourceMapSecret,
  minimizeOverlayChat,
  nextWidgetCopy,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteSourceMapSecret,
  svelteUrl,
  vanillaHmrHost,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaSourceMapSecret,
  vanillaUrl,
  vueHmrHost,
  vueLoopbackUrl,
  vuePort,
  vueSourceMapSecret,
  vueUrl,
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
const expectedTimeOrigin = process.argv[6] ? Number(process.argv[6]) : null;
const expectedWidget = state === "next" ? nextWidgetCopy : state === "current" ? currentWidgetCopy : null;

if (!expectedWidget) {
  throw new Error(`State must be current or next, received ${state}`);
}
if (!["preserve", "reload"].includes(mode)) {
  throw new Error(`Mode must be reload or preserve, received ${mode}`);
}
if (expectedTimeOrigin !== null && !Number.isFinite(expectedTimeOrigin)) {
  throw new Error(`Expected timeOrigin must be numeric, received ${process.argv[6]}`);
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

async function waitForExpected(page) {
  await page.waitFor(
    `document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`,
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
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(
      expectedWidget.shadowAction
    )}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(
      expectedWidget.shadowBackend
    )}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(
      currentVueCopy.heading
    )}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(
      currentSvelteCopy.heading
    )}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
}

function assertNetwork(network) {
  const hostBridge = network.some(
    (event) => event.method === "Network.webSocketCreated" && event.url?.includes(`/dev-server${hostHmrPath}`)
  );
  if (!hostBridge) {
    throw new Error(`Did not observe bridged host HMR socket: ${JSON.stringify(network, null, 2)}`);
  }

  const directSocketGroups = [
    ["React remote", hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl })],
    ["nested widget", hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl })],
    ["vanilla remote", hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, port: vanillaPort, url: vanillaUrl })],
    ["Vue remote", hmrSocketUrls({ configuredHost: vueHmrHost, loopbackUrl: vueLoopbackUrl, port: vuePort, url: vueUrl })],
    ["Svelte remote", hmrSocketUrls({ configuredHost: svelteHmrHost, loopbackUrl: svelteLoopbackUrl, port: sveltePort, url: svelteUrl })],
  ];

  for (const [label, urls] of directSocketGroups) {
    if (!network.some((event) => event.method === "Network.webSocketCreated" && urls.includes(event.url))) {
      throw new Error(`Did not observe direct ${label} HMR socket: ${JSON.stringify({ urls, network }, null, 2)}`);
    }
  }
}

function assertRuntime(runtime) {
  if (runtime.hostHeading !== currentHostCopy.heading || runtime.hostAction !== currentHostCopy.action) {
    throw new Error(`Host copy changed during widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteHeading !== currentRemoteCopy.heading || runtime.remoteAction !== currentRemoteCopy.action) {
    throw new Error(`Parent React remote copy changed during widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetHeading !== expectedWidget.heading || runtime.widgetAction !== expectedWidget.action) {
    throw new Error(`Nested widget copy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.widgetPortalAction !== expectedWidget.portalAction ||
    runtime.widgetWorkerResult !== expectedWidget.workerResult ||
    runtime.widgetLazyMetric !== expectedWidget.lazyMetric ||
    runtime.widgetShadowAction !== expectedWidget.shadowAction ||
    runtime.widgetPanelBorder !== expectedWidget.widgetPanelBorder
  ) {
    throw new Error(`Nested widget HMR did not update all widget-owned surfaces: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.remoteBackendSocket !== "real backend federation websocket" ||
    runtime.widgetBackendSocket !== "real backend federation websocket"
  ) {
    throw new Error(`Backend traffic was not real after widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.vanillaHeading !== currentVanillaCopy.heading ||
    runtime.vueHeading !== currentVueCopy.heading ||
    runtime.svelteHeading !== currentSvelteCopy.heading
  ) {
    throw new Error(`Unrelated remotes changed during widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !runtime.overlayPresent ||
    runtime.cspViolations.length > 0 ||
    runtime.hasEnhanceStatusPage ||
    runtime.remotePortalRoots > 1 ||
    runtime.widgetPortalRoots > 1
  ) {
    throw new Error(`Overlay/CSP/status/portal invariant failed after widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.leakedSecrets.length > 0) {
    throw new Error(`Secret leaked after widget HMR: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function captureRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const secrets = ${JSON.stringify([
      backendHostSecret,
      backendRemoteSecret,
      backendWidgetSecret,
      backendWidgetWorkerSecret,
      backendWidgetShadowSecret,
      backendVanillaSecret,
      backendVanillaShadowSecret,
      backendVueSecret,
      backendVueShadowSecret,
      backendSvelteSecret,
      backendSvelteShadowSecret,
      hostSourceMapSecret,
      remoteSourceMapSecret,
      widgetSourceMapSecret,
      vanillaSourceMapSecret,
      vueSourceMapSecret,
      svelteSourceMapSecret,
    ])};
    return {
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      hostAction: document.querySelector("#mf-host-action")?.innerText,
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
      hostHeading: document.querySelector("#mf-host-heading")?.innerText,
      leakedSecrets: secrets.filter((secret) => bodyText.includes(secret)),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteAction: document.querySelector("#mf-remote-action")?.innerText,
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
      remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
      remotePortalRoots: document.querySelectorAll("#mf-remote-portal-root").length,
      svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
      title: document.title,
      url: location.href,
      vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
      vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
      widgetAction: document.querySelector("#mf-widget-action")?.innerText,
      widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
      widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
      widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
      widgetPanelBorder: getComputedStyle(document.querySelector("#mf-widget-panel")).borderTopColor,
      widgetPortalAction: document.querySelector("#mf-widget-portal-action")?.innerText,
      widgetPortalRoots: document.querySelectorAll("#mf-widget-portal-root").length,
      widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    };
  })()`);
}

const page = await connectPreview(port);
if (mode === "reload") {
  await page.send("Page.reload", { ignoreCache: true });
}
await waitForExpected(page);
let marker = null;
if (expectedMarker) {
  marker = await page.evaluate(`(() => ({
    marker: window.__nestedWidgetNoReloadMarker || null,
    timeOrigin: performance.timeOrigin
  }))()`);
  if (marker.marker !== expectedMarker) {
    throw new Error(`Nested widget HMR marker was not preserved: ${JSON.stringify(marker)}`);
  }
  if (expectedTimeOrigin !== null && marker.timeOrigin !== expectedTimeOrigin) {
    throw new Error(`Nested widget HMR timeOrigin changed: ${JSON.stringify({ marker, expectedTimeOrigin })}`);
  }
}

page.events.length = 0;
await startFreshOverlaySession(page, { name: `nested-widget-hmr-${state}` });
await waitForExpected(page);
await clearComposer(page);
await minimizeOverlayChat(page);
await ensureInspectorOn(page);
await new Promise((resolve) => setTimeout(resolve, 500));

const runtime = await captureRuntime(page);
assertRuntime(runtime);
const network = summarizeNetwork(page.events);
assertNetwork(network);

const actionSelection = await selectAndAssertFresh(page, { expectedText: expectedWidget.action, selector: "#mf-widget-action" });
const workerSelection = await selectAndAssertFresh(page, {
  expectedText: expectedWidget.workerResult,
  selector: "#mf-widget-worker-result",
});
const portalSelection = await selectAndAssertFresh(page, {
  expectedText: expectedWidget.portalAction,
  selector: "#mf-widget-portal-action",
});
const shadowSelection = await selectShadowAndAssertFresh(page, {
  expectedText: expectedWidget.shadowAction,
  hostSelector: "#mf-widget-shadow-host",
  selector: "#mf-widget-shadow-action",
});

page.close();
console.log(
  JSON.stringify(
    {
      marker,
      mode,
      network,
      runtime,
      selections: {
        action: actionSelection.selectedPill.label,
        portal: portalSelection.selectedPill.label,
        shadow: shadowSelection.selectedPill.label,
        worker: workerSelection.selectedPill.label,
      },
      state,
    },
    null,
    2
  )
);
