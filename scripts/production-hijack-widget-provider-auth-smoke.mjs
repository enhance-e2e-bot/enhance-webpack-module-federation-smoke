import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendUrl,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  browserPort,
  CdpClient,
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextWidgetCopy,
  overlayButtonRect,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
  widgetPort,
  widgetProviderFrameClientSecret,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const expectedProductionHijackCoep = process.env.PRODUCTION_HIJACK_COEP ?? "";
const expectPopupOpenerBoundary = process.env.WIDGET_PROVIDER_POPUP_EXPECT_OPENER_NULL === "1" || Boolean(expectedProductionHijackCoep);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");
const originalWidgetStyles = readFileSync(widgetStylesPath, "utf8");
const runtimeSecrets = [
  backendHostSecret,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  hostSourceMapSecret,
  remoteSourceMapSecret,
  widgetProviderFrameClientSecret,
  widgetSourceMapSecret,
];

if (expectedProductionHijackCoep && !["credentialless", "require-corp"].includes(expectedProductionHijackCoep)) {
  throw new Error("PRODUCTION_HIJACK_COEP must be credentialless or require-corp");
}

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function redactUrl(value) {
  if (!value) return value;
  return value
    .replaceAll(widgetProviderFrameClientSecret, "[redacted]")
    .replaceAll(backendProviderFrameSecret, "[redacted]")
    .replaceAll(backendProviderPopupSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
}

function responseHeader(response, name) {
  const expected = name.toLowerCase();
  for (const [key, value] of Object.entries(response.headers || {})) {
    if (key.toLowerCase() === expected) return String(value);
  }
  return "";
}

function latestResponse(events, predicate) {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.method === "Network.responseReceived" && predicate(event)) return event;
  }
  return null;
}

function responseAssertionSummary(event) {
  if (!event) return null;
  return {
    coep: responseHeader(event.params.response, "Cross-Origin-Embedder-Policy"),
    coop: responseHeader(event.params.response, "Cross-Origin-Opener-Policy"),
    corp: responseHeader(event.params.response, "Cross-Origin-Resource-Policy"),
    status: event.params.response.status,
    type: event.params.type,
    url: redactUrl(event.params.response.url),
  };
}

function assertIsolationHeaders(events) {
  if (!expectedProductionHijackCoep) return {};

  const documentResponse = latestResponse(events, (event) => {
    const responseUrl = new URL(event.params.response.url);
    return event.params.type === "Document" && responseUrl.origin === hostUrl && responseUrl.pathname === "/";
  });
  if (!documentResponse) {
    throw new Error(`Widget provider production-hijack isolation document response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Opener-Policy") !== "same-origin") {
    throw new Error(`Widget provider production-hijack document missed COOP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Widget provider production-hijack document missed COEP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }

  const widgetEntryResponse = latestResponse(events, (event) => event.params.response.url.includes(`:${widgetPort}/remoteEntry.js`));
  if (!widgetEntryResponse) {
    throw new Error(`Widget provider production-hijack widget remoteEntry response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(widgetEntryResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Widget provider production-hijack widget remoteEntry missed CORP: ${JSON.stringify(responseAssertionSummary(widgetEntryResponse), null, 2)}`);
  }
  if (responseHeader(widgetEntryResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Widget provider production-hijack widget remoteEntry missed COEP: ${JSON.stringify(responseAssertionSummary(widgetEntryResponse), null, 2)}`);
  }

  const widgetHotUpdateResponse = latestResponse(
    events,
    (event) => event.params.response.url.includes(`:${widgetPort}`) && event.params.response.url.includes("hot-update")
  );
  if (!widgetHotUpdateResponse) {
    throw new Error(`Widget provider production-hijack widget hot-update response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(widgetHotUpdateResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Widget provider production-hijack widget hot-update missed CORP: ${JSON.stringify(responseAssertionSummary(widgetHotUpdateResponse), null, 2)}`);
  }
  if (responseHeader(widgetHotUpdateResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Widget provider production-hijack widget hot-update missed COEP: ${JSON.stringify(responseAssertionSummary(widgetHotUpdateResponse), null, 2)}`);
  }

  const providerFrameResponse = latestResponse(events, (event) => event.params.response.url.startsWith(`${backendUrl}/oauth/provider-frame`));
  if (!providerFrameResponse) {
    throw new Error(`Widget provider production-hijack provider iframe response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Widget provider production-hijack provider iframe missed CORP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Widget provider production-hijack provider iframe missed COEP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }

  return {
    document: responseAssertionSummary(documentResponse),
    providerFrame: responseAssertionSummary(providerFrameResponse),
    widgetEntry: responseAssertionSummary(widgetEntryResponse),
    widgetHotUpdate: responseAssertionSummary(widgetHotUpdateResponse),
  };
}

function assertBackendIsolationHeaders(response, label) {
  if (!expectedProductionHijackCoep) return {};
  const coep = response.headers.get("cross-origin-embedder-policy") ?? "";
  const corp = response.headers.get("cross-origin-resource-policy") ?? "";
  if (coep !== expectedProductionHijackCoep || corp !== "cross-origin") {
    throw new Error(
      `Widget provider production-hijack ${label} missed backend isolation headers: ${JSON.stringify(
        { coep, corp, status: response.status, url: redactUrl(response.url) },
        null,
        2
      )}`
    );
  }
  return { coep, corp };
}

async function rawProductionControl(label) {
  const htmlResponse = await fetch(`${hostUrl}/?raw-widget-provider-hijack=${Date.now()}`, { cache: "no-store" });
  const html = await htmlResponse.text();
  const scriptSources = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g)).map((match) => new URL(match[1], hostUrl).toString());
  const scripts = [];
  for (const scriptUrl of scriptSources) {
    const scriptResponse = await fetch(scriptUrl, { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: sha256(body),
      hasUpdatedWidgetProvider:
        body.includes(nextWidgetCopy.providerAction) || body.includes(nextWidgetCopy.providerPopupOpen),
      status: scriptResponse.status,
      url: scriptUrl,
    });
  }
  if (scripts.length === 0) {
    throw new Error(`Raw production host had no scripts during ${label}: ${html.slice(0, 500)}`);
  }
  return {
    htmlHash: sha256(html),
    htmlHasUpdatedWidgetProvider:
      html.includes(nextWidgetCopy.providerAction) || html.includes(nextWidgetCopy.providerPopupOpen),
    htmlStatus: htmlResponse.status,
    scripts,
    url: htmlResponse.url,
  };
}

function assertRawProductionStable(before, current, label) {
  const beforeScriptHashes = before.scripts.map((script) => script.hash).sort();
  const currentScriptHashes = current.scripts.map((script) => script.hash).sort();
  if (
    before.htmlHash !== current.htmlHash ||
    JSON.stringify(beforeScriptHashes) !== JSON.stringify(currentScriptHashes) ||
    current.htmlHasUpdatedWidgetProvider ||
    current.scripts.some((script) => script.hasUpdatedWidgetProvider)
  ) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ before, current }, null, 2)}`);
  }
}

function writeUpdatedWidgetProviderSource() {
  let copy = originalWidgetCopy;
  copy = replaceRequired(copy, currentWidgetCopy.providerAction, nextWidgetCopy.providerAction, "widget provider action");
  copy = replaceRequired(copy, currentWidgetCopy.providerPopupOpen, nextWidgetCopy.providerPopupOpen, "widget provider popup open");
  const styles = replaceRequired(originalWidgetStyles, "#71586f", "#5f6e84", "widget provider panel border");
  writeFileSync(widgetCopyPath, copy);
  writeFileSync(widgetStylesPath, styles);
}

function restoreSources() {
  writeFileSync(widgetCopyPath, originalWidgetCopy);
  writeFileSync(widgetStylesPath, originalWidgetStyles);
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return true;
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return true;
      }
      if (event.method === "Network.loadingFailed") return true;
      return false;
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: redactUrl(event.params.url) };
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
        type: event.params.type,
        url: redactUrl(requestUrls.get(event.params.requestId) || ""),
      };
    })
    .filter((event) => {
      const url = event.url || "";
      return (
        url.includes("desktop.enhancelabs.ai") ||
        url.includes(`:${browserPort}`) ||
        url.includes(`:${hostPort}`) ||
        url.includes(`:${remotePort}`) ||
        url.includes(`:${widgetPort}`) ||
        url.includes(`:${backendPort}`)
      );
    });
}

async function connectPopupTarget() {
  const popupPrefix = `${backendUrl}/oauth/provider-popup`;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    const targets = await (await fetch(`http://127.0.0.1:${previewCdpPort}/json/list`)).json();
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
  throw new Error(`Widget provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page, widgetCopy) {
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-provider-action")?.innerText === ${JSON.stringify(widgetCopy.providerAction)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-widget-provider-popup-open")?.innerText === ${JSON.stringify(widgetCopy.providerPopupOpen)}`,
    30000
  );
  await page.waitFor(`document.querySelector("#mf-widget-provider-frame-status")?.innerText === "real backend federation provider iframe"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const providerFrame = document.querySelector("#mf-widget-provider-frame");
    const providerPanel = document.querySelector("#mf-widget-provider-panel");
    return {
      bodyText,
      cspViolations: window.__mfCspViolations || [],
      crossOriginIsolated: window.crossOriginIsolated,
      frameMessages: window.__mfWidgetProviderFrameMessages || 0,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hmrMarker: window.__mfWidgetProviderNoReloadMarker || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      performanceTimeOrigin: performance.timeOrigin,
      popupMessages: window.__mfWidgetProviderPopupMessages || 0,
      providerAction: document.querySelector("#mf-widget-provider-action")?.innerText || "",
      providerFrameLabel: providerFrame?.getAttribute("aria-label") || "",
      providerFrameSrc: providerFrame?.src || "",
      providerFrameSrcHasClientSecret: providerFrame?.src?.includes(${JSON.stringify(widgetProviderFrameClientSecret)}) === true,
      providerFrameStatus: document.querySelector("#mf-widget-provider-frame-status")?.innerText || "",
      providerPanelBorder: providerPanel ? getComputedStyle(providerPanel).borderTopColor : "",
      providerPopupOpen: document.querySelector("#mf-widget-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#mf-widget-provider-popup-status")?.innerText || "",
      remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
      sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
      url: location.href,
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
      widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || "",
    };
  })()`);
}

function assertRuntime(runtime, label, widgetCopy, { expectPopupComplete }) {
  if (!runtime.url.startsWith(hostUrl) || runtime.url.startsWith(hostDevUrl)) {
    throw new Error(`Widget provider production-hijack escaped browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAction !== currentHostCopy.action ||
    runtime.remoteAction !== currentRemoteCopy.action ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.providerAction !== widgetCopy.providerAction ||
    runtime.providerPopupOpen !== widgetCopy.providerPopupOpen ||
    runtime.providerFrameLabel !== currentWidgetCopy.providerFrameLabel ||
    runtime.providerPanelBorder !== widgetCopy.providerPanelBorder
  ) {
    throw new Error(`Widget provider production-hijack copy/style mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    !runtime.widgetWorkerResult.includes("real backend federation widget worker") ||
    runtime.providerFrameStatus !== "real backend federation provider iframe" ||
    runtime.frameMessages < 1
  ) {
    throw new Error(`Widget provider production-hijack backend state mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && (runtime.providerPopupStatus !== "real backend federation provider popup" || runtime.popupMessages < 1)) {
    throw new Error(`Widget provider production-hijack popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.providerFrameSrcHasClientSecret) {
    throw new Error(`Widget provider production-hijack iframe src missed credential-shaped param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Widget provider production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectedProductionHijackCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`Widget provider production-hijack isolation runtime was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const secret of runtimeSecrets) {
    if (runtime.bodyText.includes(secret)) {
      throw new Error(`Widget provider production-hijack leaked ${secret} into DOM during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

async function assertProviderFrameBackendDocument(providerFrameSrc) {
  const response = await fetch(providerFrameSrc);
  if (!response.ok) throw new Error(`Widget provider iframe backend document was not reachable: ${response.status} ${providerFrameSrc}`);
  const isolationHeaders = assertBackendIsolationHeaders(response, "provider iframe");
  const body = await response.text();
  if (!body.includes(backendProviderFrameSecret) || !body.includes(widgetProviderFrameClientSecret)) {
    throw new Error("Widget provider iframe backend document did not contain expected sentinels");
  }
  return { isolationHeaders, length: body.length, status: response.status, url: redactUrl(response.url) };
}

async function openAndCompleteProviderPopup(page) {
  await ensureInspectorOff(page);
  const openButton = await targetRect(page, "#mf-widget-provider-popup-open");
  if (!openButton) throw new Error("Widget provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#mf-widget-provider-popup-status")?.innerText === "widget provider popup opened"`, 5000);

  const popup = await connectPopupTarget();
  await popup.waitFor(`document.querySelector("#mf-provider-popup-complete")?.innerText === "Complete provider popup"`, 10000);
  const popupRuntime = await popup.evaluate(`(() => ({
    bodyHasProviderPopupSecret: document.body.innerText.includes(${JSON.stringify(backendProviderPopupSecret)}),
    completeText: document.querySelector("#mf-provider-popup-complete")?.innerText || "",
    crossOriginIsolated: window.crossOriginIsolated,
    openerPresent: Boolean(window.opener),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
    title: document.title,
    url: location.href
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent || !popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`)) {
    throw new Error(`Widget provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (expectPopupOpenerBoundary && popupRuntime.openerPresent) {
    throw new Error(`Widget provider popup opener was not severed under isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (!expectPopupOpenerBoundary && !popupRuntime.openerPresent) {
    throw new Error(`Widget provider popup opener was unexpectedly missing outside isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  const popupDocumentResponse = await fetch(popupRuntime.url);
  if (!popupDocumentResponse.ok) {
    throw new Error(`Widget provider popup backend document was not reachable: ${popupDocumentResponse.status} ${popupRuntime.url}`);
  }
  const popupDocumentIsolationHeaders = assertBackendIsolationHeaders(popupDocumentResponse, "provider popup");
  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("Widget provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  const popupAfterClick = await popup.evaluate(`(() => ({
    completed: window.__mfProviderPopupCompleted === true,
    completionBoundary: window.__mfProviderPopupCompletionBoundary || "",
    openerPresent: Boolean(window.opener)
  }))()`);
  if (expectPopupOpenerBoundary) {
    if (!popupAfterClick.completed || popupAfterClick.completionBoundary !== "opener unavailable" || popupAfterClick.openerPresent) {
      throw new Error(`Widget provider popup opener boundary did not execute as expected: ${JSON.stringify({ popupAfterClick, popupRuntime }, null, 2)}`);
    }
    await page.waitFor(`document.querySelector("#mf-widget-provider-popup-status")?.innerText === "widget provider popup opened"`, 10000);
  } else {
    await page.waitFor(`document.querySelector("#mf-widget-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  }
  await popup.send("Page.close").catch(() => {});
  const popupNetwork = summarizeNetwork(popup.events);
  popup.close();
  return { popupAfterClick, popupDocumentIsolationHeaders, popupNetwork, popupRuntime };
}

async function prepareInspectorForSelection(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await ensureInspectorOn(page);
    await minimizeOverlayChat(page);
    const startedAt = Date.now();
    while (Date.now() - startedAt < 2000) {
      const disableInspector = await overlayButtonRect(page, ["Disable inspector"]);
      const minimize = await overlayButtonRect(page, ["Minimize"]);
      if (disableInspector && !minimize) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Widget provider production-hijack inspector did not arm before selection");
}

function assertNetwork(network) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Widget provider production-hijack host HMR was not bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://127.0.0.1:${widgetPort}/ws`)) {
    throw new Error(`Widget provider production-hijack widget HMR did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(redactUrl(`${backendUrl}/oauth/provider-frame`)))) {
    throw new Error(`Widget provider production-hijack backend iframe request was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url === `${backendUrl}/events` && event.type === "EventSource")) {
    throw new Error(`Widget provider production-hijack backend EventSource was not observed as direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${widgetPort}`) && event.url.includes("hot-update"))) {
    throw new Error(`Widget provider production-hijack widget hot-update assets were not observed: ${JSON.stringify(network, null, 2)}`);
  }
  const failed = network.filter(
    (event) =>
      event.method === "Network.loadingFailed" &&
      !(
        event.errorText === "net::ERR_ABORTED" &&
        (event.url.includes("/workspace/overlay-layout") ||
          event.url.includes("/opencode-proxy/event") ||
          (event.type === "EventSource" && event.url === `${backendUrl}/events`))
      )
  );
  if (failed.length > 0) {
    throw new Error(`Widget provider production-hijack had failed network events: ${JSON.stringify(failed, null, 2)}`);
  }
}

const page = await connectPreview(previewCdpPort);
try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const rawBefore = await rawProductionControl("before edits");
  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?mf-production-hijack-widget-provider=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page, currentWidgetCopy);
  await startFreshOverlaySession(page, { name: "webpack-mf-production-hijack-widget-provider" });
  await waitForReady(page, currentWidgetCopy);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial", currentWidgetCopy, { expectPopupComplete: false });
  const marker = "widget-provider-hmr-marker-2026-06-06";
  const initialTimeOrigin = await page.evaluate(`(() => {
    window.__mfWidgetProviderNoReloadMarker = ${JSON.stringify(marker)};
    return performance.timeOrigin;
  })()`);

  writeUpdatedWidgetProviderSource();
  await waitForReady(page, nextWidgetCopy);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after widget provider HMR", nextWidgetCopy, { expectPopupComplete: false });
  if (runtime.hmrMarker !== marker || runtime.performanceTimeOrigin !== initialTimeOrigin) {
    throw new Error(`Widget provider HMR reloaded the page: ${JSON.stringify({ initialTimeOrigin, runtime }, null, 2)}`);
  }
  assertRawProductionStable(rawBefore, await rawProductionControl("widget provider edit"), "widget provider edit");

  const providerFrameBackendDocument = await assertProviderFrameBackendDocument(runtime.providerFrameSrc);
  const popupResult = await openAndCompleteProviderPopup(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after widget provider popup", nextWidgetCopy, { expectPopupComplete: !expectPopupOpenerBoundary });
  if (expectPopupOpenerBoundary && (runtime.providerPopupStatus !== "widget provider popup opened" || runtime.popupMessages !== 0)) {
    throw new Error(`Widget provider production-hijack popup opener boundary leaked into host state: ${JSON.stringify({ popupResult, runtime }, null, 2)}`);
  }

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.providerAction, selector: "#mf-widget-provider-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#mf-widget-provider-frame-status" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, {
    expectedText: expectPopupOpenerBoundary ? "widget provider popup opened" : "real backend federation provider popup",
    selector: "#mf-widget-provider-popup-status",
  });
  await prepareInspectorForSelection(page);
  const frameSelection = await selectAndAssertFresh(page, {
    expectedText: currentWidgetCopy.providerFrameLabel,
    selector: "#mf-widget-provider-frame",
  });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0 || runtimeSecrets.some((secret) => store.allXml.includes(secret))) {
    throw new Error(`Widget provider production-hijack selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
  }
  if (
    store.allXml.includes("Provider iframe action 2026-06-05") ||
    store.allXml.includes("Remote provider popup") ||
    store.allXml.includes("mf-provider-frame-secret") ||
    store.allXml.includes("mf-provider-popup-secret")
  ) {
    throw new Error(`Widget provider production-hijack selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
  }
  if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
    throw new Error(`Widget provider production-hijack selected XML did not redact iframe src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
  }
  const expectedPopupText = expectPopupOpenerBoundary ? "widget provider popup opened" : "real backend federation provider popup";
  if (!store.allXml.includes(nextWidgetCopy.providerAction) || !store.allXml.includes(expectedPopupText)) {
    throw new Error(`Widget provider production-hijack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  const isolationHeaders = assertIsolationHeaders(page.events);
  assertNetwork(network);
  assertRawProductionStable(rawBefore, await rawProductionControl("after selection"), "after selection");

  console.log(
    JSON.stringify(
      {
        backendUrl,
        browserPort,
        frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
        hostDevUrl,
        hostHmrPath,
        hmrMarker: runtime.hmrMarker,
        isolationHeaders,
        network,
        popupResult,
        providerFrameBackendDocument,
        rawBefore,
        runtime,
        store: { contextPills: store.contextPills.length },
        widgetPort,
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
  page.close();
}
