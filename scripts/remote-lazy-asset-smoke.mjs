import {
  backendRemoteLazyAssetSecret,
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
  remoteRuntimeUrl,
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
const allowedRemoteHeadings = [currentRemoteCopy.heading, nextRemoteCopy.heading];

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
        url.startsWith(remoteRuntimeUrl) ||
        url.startsWith(backendUrl)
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

async function waitForBase(page) {
  await page.waitFor(
    `${JSON.stringify(allowedRemoteHeadings)}.includes(document.querySelector("#mf-remote-heading")?.innerText)`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 20000);
}

async function openLazyAsset(page) {
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-load")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetLoad)}`,
    20000
  );
  const alreadyOpen = await page.evaluate(`Boolean(document.querySelector("#mf-remote-lazy-asset-panel"))`);
  if (!alreadyOpen) {
    const loadButton = await targetRect(page, "#mf-remote-lazy-asset-load");
    if (!loadButton) throw new Error("Remote lazy asset load button missing");
    await clickAt(page, loadButton.center.x, loadButton.center.y);
  }
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-action")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetAction)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-backend")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetBackend)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-caption")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetCaption)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-image")?.complete === true && document.querySelector("#mf-remote-lazy-asset-image")?.naturalWidth > 0`,
    20000
  );
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const image = document.querySelector("#mf-remote-lazy-asset-image");
    const panel = document.querySelector("#mf-remote-lazy-asset-panel");
    return {
      action: document.querySelector("#mf-remote-lazy-asset-action")?.innerText || "",
      backend: document.querySelector("#mf-remote-lazy-asset-backend")?.innerText || "",
      bodyHasBackendRemoteLazyAssetSecret: bodyText.includes(${JSON.stringify(backendRemoteLazyAssetSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      caption: document.querySelector("#mf-remote-lazy-asset-caption")?.innerText || "",
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      imageAlt: image?.alt || "",
      imageComplete: image?.complete === true,
      imageNaturalWidth: image?.naturalWidth || 0,
      imageSrc: image?.src || "",
      load: document.querySelector("#mf-remote-lazy-asset-load")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      panelBorder: panel ? getComputedStyle(panel).borderTopColor : "",
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    };
  })()`);
}

async function assertRuntime(page, label) {
  const runtime = await readRuntime(page);
  if (
    !allowedRemoteHeadings.includes(runtime.remoteHeading) ||
    runtime.widgetHeading !== expectedWidget.heading ||
    runtime.load !== expectedRemote.lazyAssetLoad ||
    runtime.action !== expectedRemote.lazyAssetAction ||
    runtime.backend !== expectedRemote.lazyAssetBackend ||
    runtime.caption !== expectedRemote.lazyAssetCaption
  ) {
    throw new Error(`Remote lazy asset copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.imageAlt !== expectedRemote.lazyAssetAlt ||
    !runtime.imageComplete ||
    runtime.imageNaturalWidth <= 0 ||
    runtime.imageSrc !== `${remoteRuntimeUrl}/assets/remote-lazy-asset.svg`
  ) {
    throw new Error(`Remote lazy asset image invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.panelBorder !== expectedRemote.lazyAssetPanelBorder) {
    throw new Error(`Remote lazy asset CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendRemoteLazyAssetSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasRemoteSourceMapSecret ||
    runtime.bodyHasWidgetSourceMapSecret
  ) {
    throw new Error(`Remote lazy asset body leaked backend/source-map secrets during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Remote lazy asset overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  return runtime;
}

function assertNetwork(network, { requireFreshLazyRequests }) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket during remote lazy asset smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct remote HMR socket during remote lazy asset smoke: ${JSON.stringify(network, null, 2)}`);
  }
  const widgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct widget HMR socket during remote lazy asset smoke: ${JSON.stringify(network, null, 2)}`);
  }
  if (!requireFreshLazyRequests) return;
  if (
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.status === 200 &&
        event.url === `${remoteRuntimeUrl}/remote-lazy-asset-panel.remote-bundle.js`
    )
  ) {
    throw new Error(`Did not observe remote lazy asset chunk from runtime remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteRuntimeUrl}/assets/remote-lazy-asset.svg`
    )
  ) {
    throw new Error(`Did not observe remote lazy asset image from runtime remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}/api/remote-lazy-asset`)) {
    throw new Error(`Did not observe direct backend HTTP for remote lazy asset panel: ${JSON.stringify(network, null, 2)}`);
  }
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

if (mode === "reload") {
  await page.send("Page.navigate", { url: hostUrl });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForBase(page);
  await startFreshOverlaySession(page, { name: `remote-lazy-asset-${state}` });
  await waitForBase(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);
}

await waitForBase(page);
if (expectedMarker) {
  await page.waitFor(`window.__remoteLazyAssetNoReloadMarker === ${JSON.stringify(expectedMarker)}`, 1000);
} else if (mode === "preserve") {
  await startFreshOverlaySession(page, { name: `remote-lazy-asset-${state}-recovery` });
  await waitForBase(page);
  await clearComposer(page);
}

await openLazyAsset(page);
const runtime = await assertRuntime(page, "active panel");
const network = summarizeNetwork(page.events);
if (mode === "reload" || !expectedMarker) {
  assertNetwork(network, { requireFreshLazyRequests: true });
}

await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const loadSelection = await selectAndAssertFresh(page, {
  expectedText: expectedRemote.lazyAssetLoad,
  selector: "#mf-remote-lazy-asset-load",
});
const actionSelection = await selectAndAssertFresh(page, {
  expectedText: expectedRemote.lazyAssetAction,
  selector: "#mf-remote-lazy-asset-action",
});
const backendSelection = await selectAndAssertFresh(page, {
  expectedText: expectedRemote.lazyAssetBackend,
  selector: "#mf-remote-lazy-asset-backend",
});
const captionSelection = await selectAndAssertFresh(page, {
  expectedText: expectedRemote.lazyAssetCaption,
  selector: "#mf-remote-lazy-asset-caption",
});
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0 || store.allXml.includes(backendRemoteLazyAssetSecret)) {
  throw new Error(`Remote lazy asset selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (
  !store.allXml.includes(expectedRemote.lazyAssetLoad) ||
  !store.allXml.includes(expectedRemote.lazyAssetAction) ||
  !store.allXml.includes(expectedRemote.lazyAssetBackend) ||
  !store.allXml.includes(expectedRemote.lazyAssetCaption)
) {
  throw new Error(
    `Remote lazy asset selected XML missed expected targets: ${JSON.stringify(
      { actionSelection, backendSelection, captionSelection, loadSelection, store },
      null,
      2
    )}`
  );
}

page.close();
console.log(
  JSON.stringify(
    {
      mode,
      network,
      runtime,
      selected: {
        action: actionSelection.selectedPill.label,
        backend: backendSelection.selectedPill.label,
        caption: captionSelection.selectedPill.label,
        load: loadSelection.selectedPill.label,
      },
      state,
      store: { contextPills: store.contextPills.length },
    },
    null,
    2
  )
);
