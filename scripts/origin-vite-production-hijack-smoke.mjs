import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendUrl,
  browserPort,
  CdpClient,
  clearComposer,
  clearOverlaySessionStores,
  clickAt,
  connectPreview,
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const expectedOriginViteCoep =
  process.env.ORIGIN_VITE_PRODUCTION_HIJACK_COEP ?? process.env.ORIGIN_VITE_COEP ?? process.env.PRODUCTION_HIJACK_COEP ?? "";
const expectPopupOpenerBoundary = process.env.ORIGIN_VITE_PROVIDER_POPUP_EXPECT_OPENER_NULL === "1" || Boolean(expectedOriginViteCoep);
const hostDistPath = new URL("../origin-vite-host/dist/assets/", import.meta.url);
const hostCopyPath = new URL("../origin-vite-host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../origin-vite-host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const steadyHostAction = "Steady OriginJS Vite federation host action 2026-06-05";
const steadyHostHeading = "steady originjs vite federation host heading 2026-06-05";
const steadyRemoteAction = "Steady OriginJS Vite federation remote action 2026-06-05";
const steadyRemoteHeading = "steady originjs vite federation remote heading 2026-06-05";
const updatedHostAction = "Updated OriginJS Vite production-hijack host action 2026-06-06";
const updatedHostHeading = "updated originjs vite production-hijack host heading 2026-06-06";
const providerAction = "Steady OriginJS Vite federation provider action 2026-06-05";
const providerFrameLabel = "OriginJS Vite federation provider iframe";
const providerPopupOpen = "Steady OriginJS Vite federation provider popup open 2026-06-05";
const hostSourceMapSecret = "origin-vite-host-source-map-secret-durable";
const remoteSourceMapSecret = "origin-vite-remote-source-map-secret-durable";
const originProviderFrameClientSecret = `origin-vite-provider-frame-client-secret-${backendPort}`;
const updatedBodyBackground = "rgb(246, 242, 236)";
const updatedPanelBorder = "rgb(96, 117, 126)";

if (expectedOriginViteCoep && !["credentialless", "require-corp"].includes(expectedOriginViteCoep)) {
  throw new Error("ORIGIN_VITE_PRODUCTION_HIJACK_COEP must be credentialless or require-corp");
}

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`OriginJS Vite fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostSource() {
  writeFileSync(
    hostCopyPath,
    replaceRequired(
      replaceRequired(originalHostCopy, steadyHostHeading, updatedHostHeading, "host heading"),
      steadyHostAction,
      updatedHostAction,
      "host action"
    )
  );
  writeFileSync(
    hostStylesPath,
    replaceRequired(
      replaceRequired(originalHostStyles, "#f4f7fb", "#f6f2ec", "host background"),
      "#315b87",
      "#60757e",
      "host panel border"
    )
  );
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
}

function redactUrl(value) {
  return String(value || "")
    .replaceAll(originProviderFrameClientSecret, "[redacted]")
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
  if (!expectedOriginViteCoep) return {};

  const documentResponse = latestResponse(events, (event) => {
    const responseUrl = new URL(event.params.response.url);
    return event.params.type === "Document" && responseUrl.origin === hostUrl && responseUrl.pathname === "/";
  });
  if (!documentResponse) {
    throw new Error(`OriginJS production-hijack isolation document response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Opener-Policy") !== "same-origin") {
    throw new Error(`OriginJS production-hijack document missed COOP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedOriginViteCoep) {
    throw new Error(`OriginJS production-hijack document missed COEP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }

  const remoteEntryResponse = latestResponse(
    events,
    (event) => event.params.response.url === `http://127.0.0.1:${remotePort}/assets/remoteEntry.js`
  );
  if (!remoteEntryResponse) {
    throw new Error(`OriginJS production-hijack remoteEntry response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteEntryResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`OriginJS production-hijack remoteEntry missed CORP: ${JSON.stringify(responseAssertionSummary(remoteEntryResponse), null, 2)}`);
  }
  if (responseHeader(remoteEntryResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedOriginViteCoep) {
    throw new Error(`OriginJS production-hijack remoteEntry missed COEP: ${JSON.stringify(responseAssertionSummary(remoteEntryResponse), null, 2)}`);
  }

  const providerFrameResponse = latestResponse(events, (event) => event.params.response.url.startsWith(`${backendUrl}/oauth/provider-frame`));
  if (!providerFrameResponse) {
    throw new Error(`OriginJS production-hijack provider iframe response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`OriginJS production-hijack provider iframe missed CORP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedOriginViteCoep) {
    throw new Error(`OriginJS production-hijack provider iframe missed COEP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }

  return {
    document: responseAssertionSummary(documentResponse),
    providerFrame: responseAssertionSummary(providerFrameResponse),
    remoteEntry: responseAssertionSummary(remoteEntryResponse),
  };
}

function scriptSourcesFromHtml(html) {
  return [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map((match) => match[1]);
}

function assetSourcesFromHtml(html) {
  return [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)].map((match) => match[1]);
}

async function readRawProductionControl(label) {
  const htmlResponse = await fetch(`${hostUrl}/?origin-vite-raw-control=${Date.now()}`, { cache: "no-store" });
  const rawHostCsp = htmlResponse.headers.get("content-security-policy") ?? "";
  const rawHostCoep = htmlResponse.headers.get("cross-origin-embedder-policy") ?? "";
  const rawHostCoop = htmlResponse.headers.get("cross-origin-opener-policy") ?? "";
  const html = await htmlResponse.text();
  if (!rawHostCsp || rawHostCsp.includes("overlay.localhost") || rawHostCsp.includes("desktop.enhancelabs.ai")) {
    throw new Error(`Raw OriginJS production host CSP was not restrictive during ${label}: ${rawHostCsp}`);
  }
  if (expectedOriginViteCoep && (rawHostCoep !== expectedOriginViteCoep || rawHostCoop !== "same-origin")) {
    throw new Error(
      `Raw OriginJS production host isolation headers were wrong during ${label}: ${JSON.stringify(
        { rawHostCoep, rawHostCoop, status: htmlResponse.status, url: htmlResponse.url },
        null,
        2
      )}`
    );
  }
  const htmlAssetSources = assetSourcesFromHtml(html);
  const distAssets = readdirSync(hostDistPath)
    .filter((name) => name.endsWith(".js") || name.endsWith(".css"))
    .map((name) => `/assets/${name}`);
  const assetSources = [...new Set([...htmlAssetSources, ...distAssets])];
  if (scriptSourcesFromHtml(html).length === 0 || assetSources.length === 0) {
    throw new Error(`Raw OriginJS production host had no asset sources during ${label}: ${html.slice(0, 500)}`);
  }
  const assets = await Promise.all(
    assetSources.map(async (src) => {
      const url = new URL(src, hostUrl).toString();
      const response = await fetch(url, { cache: "no-store" });
      return { body: await response.text(), status: response.status, url };
    })
  );
  if (assets.some((asset) => asset.status !== 200)) {
    throw new Error(
      `Raw OriginJS production asset fetch failed during ${label}: ${JSON.stringify(
        assets.map(({ status, url }) => ({ status, url })),
        null,
        2
      )}`
    );
  }
  const combined = [html, ...assets.map((asset) => asset.body)].join("\n");
  if (!combined.includes(steadyHostHeading) || !combined.includes(steadyHostAction)) {
    throw new Error(`Raw OriginJS production bundle missed steady host copy during ${label}`);
  }
  if (combined.includes(updatedHostHeading) || combined.includes(updatedHostAction)) {
    throw new Error(`Raw OriginJS production bundle reflected editable host source during ${label}`);
  }
  return {
    assetHashes: Object.fromEntries(assets.map((asset) => [asset.url, sha256(asset.body)])),
    htmlHash: sha256(html),
    htmlStatus: htmlResponse.status,
    htmlUrl: htmlResponse.url,
    rawHostCoep,
    rawHostCoop,
    rawHostCsp,
  };
}

function assertRawProductionUnchanged(before, current, label) {
  if (before.htmlHash !== current.htmlHash || JSON.stringify(before.assetHashes) !== JSON.stringify(current.assetHashes)) {
    throw new Error(`OriginJS raw production host changed during ${label}: ${JSON.stringify({ before, current }, null, 2)}`);
  }
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.requestWillBeSent" && event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") {
        return false;
      }
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return url.includes(`:${browserPort}`) || url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`) || url.includes(`:${backendPort}`);
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return {
          method: event.method,
          type: event.params.type,
          url: redactUrl(event.params.request.url),
        };
      }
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
        url: redactUrl(event.params.response.url),
      };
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
  throw new Error(`OriginJS Vite production-hijack provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page, expected = {}) {
  const hostAction = expected.hostAction ?? steadyHostAction;
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  await page.waitFor(`document.querySelector("#origin-vite-host-heading")?.innerText === ${JSON.stringify(hostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-action")?.innerText === ${JSON.stringify(hostAction)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-action")?.innerText === ${JSON.stringify(steadyRemoteAction)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-action")?.innerText === ${JSON.stringify(providerAction)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-open")?.innerText === ${JSON.stringify(providerPopupOpen)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const frame = document.querySelector("#origin-vite-remote-provider-frame");
    const panel = document.querySelector(".panel");
    return {
      bodyHasBackendHostSecret: bodyText.includes(${JSON.stringify(backendHostSecret)}),
      bodyHasBackendProviderFrameSecret: bodyText.includes(${JSON.stringify(backendProviderFrameSecret)}),
      bodyHasBackendProviderPopupSecret: bodyText.includes(${JSON.stringify(backendProviderPopupSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasProviderFrameClientSecret: bodyText.includes(${JSON.stringify(originProviderFrameClientSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      crossOriginIsolated: window.crossOriginIsolated,
      frameLabel: frame?.getAttribute("aria-label") || "",
      frameSrc: frame?.src || "",
      frameSrcHasClientSecret: frame?.src?.includes(${JSON.stringify(originProviderFrameClientSecret)}) === true,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#origin-vite-host-action")?.innerText || "",
      hostBackend: document.querySelector("#origin-vite-host-backend")?.innerText || "",
      hostHeading: document.querySelector("#origin-vite-host-heading")?.innerText || "",
      hostSocket: document.querySelector("#origin-vite-host-socket")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      panelBorder: panel ? getComputedStyle(panel).borderTopColor : "",
      providerAction: document.querySelector("#origin-vite-remote-provider-action")?.innerText || "",
      providerFrameStatus: document.querySelector("#origin-vite-remote-provider-frame-status")?.innerText || "",
      providerPopupOpen: document.querySelector("#origin-vite-remote-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText || "",
      remoteAction: document.querySelector("#origin-vite-remote-action")?.innerText || "",
      remoteBackend: document.querySelector("#origin-vite-remote-backend")?.innerText || "",
      remoteHeading: document.querySelector("#origin-vite-remote-heading")?.innerText || "",
      rootBackground: getComputedStyle(document.body).backgroundColor,
      sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
      title: document.title,
      url: location.href
    };
  })()`);
}

function assertRuntime(runtime, label, expected = {}) {
  const hostAction = expected.hostAction ?? steadyHostAction;
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  if (!runtime.url.startsWith(hostUrl) || runtime.url.startsWith(hostDevUrl)) {
    throw new Error(`OriginJS production-hijack preview escaped split browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.title.endsWith("OriginJS Vite Federation Host Smoke")) {
    throw new Error(`Unexpected OriginJS production-hijack title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAction !== hostAction ||
    runtime.hostHeading !== hostHeading ||
    runtime.remoteHeading !== steadyRemoteHeading ||
    runtime.remoteAction !== steadyRemoteAction ||
    runtime.providerAction !== providerAction ||
    runtime.providerPopupOpen !== providerPopupOpen ||
    runtime.frameLabel !== providerFrameLabel ||
    runtime.providerFrameStatus !== "real backend federation provider iframe" ||
    runtime.hostBackend !== "real backend federation host profile" ||
    runtime.remoteBackend !== "real backend federation remote profile" ||
    runtime.hostSocket !== "real backend federation websocket"
  ) {
    throw new Error(`OriginJS production-hijack runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.frameSrcHasClientSecret) {
    throw new Error(`OriginJS production-hijack provider iframe src missing credential-shaped param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendHostSecret ||
    runtime.bodyHasBackendProviderFrameSecret ||
    runtime.bodyHasBackendProviderPopupSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasProviderFrameClientSecret ||
    runtime.bodyHasRemoteSourceMapSecret
  ) {
    throw new Error(`OriginJS production-hijack leaked backend/source-map/provider sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`OriginJS production-hijack overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectedOriginViteCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`OriginJS production-hijack isolation runtime was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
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
    throw new Error(`OriginJS production-hijack host HMR socket was not bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes(`:${hostPort}`) &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`OriginJS production-hijack host HMR socket bypassed the bridge: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}`))) {
    throw new Error(`OriginJS production-hijack built/static remote unexpectedly opened HMR: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=origin-vite-host`)) {
    throw new Error(`OriginJS production-hijack backend WebSocket was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `http://127.0.0.1:${remotePort}/assets/remoteEntry.js` && event.status === 200)) {
    throw new Error(`OriginJS production-hijack remoteEntry.js did not load from built remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url?.startsWith(`${backendUrl}/oauth/provider-frame`) && event.status === 200)) {
    throw new Error(`OriginJS production-hijack provider iframe request missing or not direct: ${JSON.stringify(network, null, 2)}`);
  }
}

async function openAndCompleteProviderPopup(page) {
  const openButton = await targetRect(page, "#origin-vite-remote-provider-popup-open");
  if (!openButton) throw new Error("OriginJS production-hijack provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText === "originjs vite provider popup opened"`, 5000);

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
    url: location.href,
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent) {
    throw new Error(`OriginJS production-hijack provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (expectPopupOpenerBoundary && popupRuntime.openerPresent) {
    throw new Error(`OriginJS production-hijack provider popup opener was not severed under isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (!expectPopupOpenerBoundary && !popupRuntime.openerPresent) {
    throw new Error(`OriginJS production-hijack provider popup opener was unexpectedly missing outside isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("OriginJS production-hijack provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  const popupAfterClick = await popup.evaluate(`(() => ({
    completed: window.__mfProviderPopupCompleted === true,
    completionBoundary: window.__mfProviderPopupCompletionBoundary || "",
    openerPresent: Boolean(window.opener)
  }))()`);
  if (expectPopupOpenerBoundary) {
    if (!popupAfterClick.completed || popupAfterClick.completionBoundary !== "opener unavailable" || popupAfterClick.openerPresent) {
      throw new Error(`OriginJS production-hijack provider popup opener boundary did not execute as expected: ${JSON.stringify({ popupAfterClick, popupRuntime }, null, 2)}`);
    }
    await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText === "originjs vite provider popup opened"`, 10000);
  } else {
    await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  }
  await popup.send("Page.close").catch(() => {});
  popup.close();
  return { popupAfterClick, popupRuntime, popupNetwork: summarizeNetwork(popup.events) };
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
  throw new Error(
    `OriginJS production-hijack inspector did not arm before selection: ${JSON.stringify(
      {
        disableInspector: await overlayButtonRect(page, ["Disable inspector"]),
        inspectElement: await overlayButtonRect(page, ["Inspect Element", "Enable inspector"]),
        minimize: await overlayButtonRect(page, ["Minimize"]),
      },
      null,
      2
    )}`
  );
}

const page = await connectPreview(previewCdpPort);
try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const directBeforeEdit = await readRawProductionControl("before source edits");

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?origin-vite-production-hijack=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await clearOverlaySessionStores(page);
  await startFreshOverlaySession(page, { name: "origin-vite-production-hijack" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  writeUpdatedHostSource();
  await waitForReady(page, { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after host source edit", { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  if (runtime.rootBackground !== updatedBodyBackground || runtime.panelBorder !== updatedPanelBorder) {
    throw new Error(`OriginJS production-hijack host CSS did not update: ${JSON.stringify(runtime, null, 2)}`);
  }

  const directAfterEdit = await readRawProductionControl("after source edits");
  assertRawProductionUnchanged(directBeforeEdit, directAfterEdit, "after source edits");

  const popupResult = await openAndCompleteProviderPopup(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after provider popup", { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  if (!expectPopupOpenerBoundary && runtime.providerPopupStatus !== "real backend federation provider popup") {
    throw new Error(`OriginJS production-hijack provider popup status did not complete: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupOpenerBoundary && runtime.providerPopupStatus !== "originjs vite provider popup opened") {
    throw new Error(`OriginJS production-hijack provider popup opener boundary leaked into host state: ${JSON.stringify({ popupResult, runtime }, null, 2)}`);
  }

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedHostHeading, selector: "#origin-vite-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: providerAction, selector: "#origin-vite-remote-provider-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#origin-vite-remote-provider-frame-status" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, {
    expectedText: expectPopupOpenerBoundary ? "originjs vite provider popup opened" : "real backend federation provider popup",
    selector: "#origin-vite-remote-provider-popup-status",
  });
  await prepareInspectorForSelection(page);
  const frameSelection = await selectAndAssertFresh(page, { expectedText: providerFrameLabel, selector: "#origin-vite-remote-provider-frame" });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0) {
    throw new Error(`OriginJS production-hijack selected XML leaked known secrets: ${JSON.stringify(store, null, 2)}`);
  }
  if (
    store.allXml.includes("Provider iframe action 2026-06-05") ||
    store.allXml.includes("mf-provider-frame-secret") ||
    store.allXml.includes("mf-provider-popup-secret") ||
    store.allXml.includes(originProviderFrameClientSecret)
  ) {
    throw new Error(`OriginJS production-hijack selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
  }
  if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
    throw new Error(`OriginJS production-hijack selected XML did not redact credential-shaped iframe src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
  }
  if (!store.allXml.includes(updatedHostHeading) || !store.allXml.includes(providerAction)) {
    throw new Error(`OriginJS production-hijack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  assertNetwork(network);
  const isolationHeaders = assertIsolationHeaders(page.events);

  restoreHostSource();
  await waitForReady(page);
  const directAfterRestore = await readRawProductionControl("after source restore");
  assertRawProductionUnchanged(directBeforeEdit, directAfterRestore, "after source restore");

  page.close();
  console.log(
    JSON.stringify(
      {
        backendUrl,
        directAfterEdit,
        directBeforeEdit,
        frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
        hostPort,
        isolationHeaders,
        network,
        popupResult,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
      },
      null,
      2
    )
  );
} finally {
  restoreHostSource();
}
