import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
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
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  overlayButtonRect,
  providerFrameClientSecret,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  sveltePort,
  svelteSourceMapSecret,
  targetRect,
  vanillaPort,
  vanillaSourceMapSecret,
  vuePort,
  vueSourceMapSecret,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const expectedProductionHijackCoep = process.env.PRODUCTION_HIJACK_COEP ?? "";
const expectPopupOpenerBoundary = process.env.PROVIDER_POPUP_EXPECT_OPENER_NULL === "1" || Boolean(expectedProductionHijackCoep);
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
const runtimeSecrets = [
  backendHostSecret,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  hostSourceMapSecret,
  providerFrameClientSecret,
  remoteSourceMapSecret,
  svelteSourceMapSecret,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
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
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "VUE_PORT", port: vuePort },
    { name: "SVELTE_PORT", port: sveltePort },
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
    .replaceAll(providerFrameClientSecret, "[redacted]")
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
    throw new Error(`Provider production-hijack isolation document response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Opener-Policy") !== "same-origin") {
    throw new Error(`Provider production-hijack document missed COOP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Provider production-hijack document missed COEP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }

  const remoteEntryResponse = latestResponse(events, (event) => {
    const responseUrl = event.params.response.url;
    return responseUrl.includes(`:${remotePort}/remoteEntry.js`);
  });
  if (!remoteEntryResponse) {
    throw new Error(`Provider production-hijack remoteEntry response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteEntryResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Provider production-hijack remoteEntry missed CORP: ${JSON.stringify(responseAssertionSummary(remoteEntryResponse), null, 2)}`);
  }
  if (responseHeader(remoteEntryResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Provider production-hijack remoteEntry missed COEP: ${JSON.stringify(responseAssertionSummary(remoteEntryResponse), null, 2)}`);
  }

  const remoteHotUpdateResponse = latestResponse(events, (event) => {
    const responseUrl = event.params.response.url;
    return responseUrl.includes(`:${remotePort}`) && responseUrl.includes("hot-update");
  });
  if (!remoteHotUpdateResponse) {
    throw new Error(`Provider production-hijack remote hot-update response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteHotUpdateResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Provider production-hijack remote hot-update missed CORP: ${JSON.stringify(responseAssertionSummary(remoteHotUpdateResponse), null, 2)}`);
  }
  if (responseHeader(remoteHotUpdateResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Provider production-hijack remote hot-update missed COEP: ${JSON.stringify(responseAssertionSummary(remoteHotUpdateResponse), null, 2)}`);
  }

  const providerFrameResponse = latestResponse(events, (event) => event.params.response.url.startsWith(`${backendUrl}/oauth/provider-frame`));
  if (!providerFrameResponse) {
    throw new Error(`Provider production-hijack provider iframe response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Provider production-hijack provider iframe missed CORP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }
  if (responseHeader(providerFrameResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Provider production-hijack provider iframe missed COEP: ${JSON.stringify(responseAssertionSummary(providerFrameResponse), null, 2)}`);
  }

  return {
    document: responseAssertionSummary(documentResponse),
    providerFrame: responseAssertionSummary(providerFrameResponse),
    remoteEntry: responseAssertionSummary(remoteEntryResponse),
    remoteHotUpdate: responseAssertionSummary(remoteHotUpdateResponse),
  };
}

function assertBackendIsolationHeaders(response, label) {
  if (!expectedProductionHijackCoep) return {};
  const coep = response.headers.get("cross-origin-embedder-policy") ?? "";
  const corp = response.headers.get("cross-origin-resource-policy") ?? "";
  if (coep !== expectedProductionHijackCoep || corp !== "cross-origin") {
    throw new Error(`Provider production-hijack ${label} missed backend isolation headers: ${JSON.stringify({ coep, corp, status: response.status, url: redactUrl(response.url) }, null, 2)}`);
  }
  return { coep, corp };
}

async function rawProductionControl(label) {
  const htmlResponse = await fetch(`${hostUrl}/?raw-provider-hijack=${Date.now()}`, { cache: "no-store" });
  const html = await htmlResponse.text();
  const scriptSources = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g)).map((match) => new URL(match[1], hostUrl).toString());
  const scripts = [];
  for (const scriptUrl of scriptSources) {
    const scriptResponse = await fetch(scriptUrl, { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: sha256(body),
      hasUpdatedHost: body.includes(nextHostCopy.heading) || body.includes(nextHostCopy.action),
      hasUpdatedRemote: body.includes(nextRemoteCopy.providerAction) || body.includes(nextRemoteCopy.providerPopupOpen),
      status: scriptResponse.status,
      url: scriptUrl,
    });
  }
  if (scripts.length === 0) {
    throw new Error(`Raw production host had no scripts during ${label}: ${html.slice(0, 500)}`);
  }
  return {
    htmlHash: sha256(html),
    htmlHasUpdatedHost: html.includes(nextHostCopy.heading) || html.includes(nextHostCopy.action),
    htmlHasUpdatedRemote: html.includes(nextRemoteCopy.providerAction) || html.includes(nextRemoteCopy.providerPopupOpen),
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
    current.htmlHasUpdatedHost ||
    current.htmlHasUpdatedRemote ||
    current.scripts.some((script) => script.hasUpdatedHost || script.hasUpdatedRemote)
  ) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ before, current }, null, 2)}`);
  }
}

function writeUpdatedHostSource() {
  let copy = originalHostCopy;
  copy = replaceRequired(copy, currentHostCopy.heading, nextHostCopy.heading, "host heading");
  copy = replaceRequired(copy, currentHostCopy.action, nextHostCopy.action, "host action");
  const styles = replaceRequired(originalHostStyles, "#6f4b42", "#455e65", "host panel border");
  writeFileSync(hostCopyPath, copy);
  writeFileSync(hostStylesPath, styles);
}

function writeUpdatedRemoteProviderSource() {
  let copy = originalRemoteCopy;
  copy = replaceRequired(copy, currentRemoteCopy.providerAction, nextRemoteCopy.providerAction, "remote provider action");
  copy = replaceRequired(copy, currentRemoteCopy.providerPopupOpen, nextRemoteCopy.providerPopupOpen, "remote provider popup open");
  writeFileSync(remoteCopyPath, copy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
}

function restoreSources() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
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
        url.includes(`:${vanillaPort}`) ||
        url.includes(`:${vuePort}`) ||
        url.includes(`:${sveltePort}`) ||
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
  throw new Error(`Provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page, hostCopy, remoteCopy) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(hostCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(hostCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-provider-action")?.innerText === ${JSON.stringify(remoteCopy.providerAction)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-provider-popup-open")?.innerText === ${JSON.stringify(remoteCopy.providerPopupOpen)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
    30000
  );
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const providerFrame = document.querySelector("#mf-remote-provider-frame");
    const providerPanel = document.querySelector("#mf-remote-provider-panel");
    return {
      bodyText,
      cspViolations: window.__mfCspViolations || [],
      frameMessages: window.__mfRemoteProviderFrameMessages || 0,
      crossOriginIsolated: window.crossOriginIsolated,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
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
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
      sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
      title: document.title,
      url: location.href,
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    };
  })()`);
}

function assertRuntime(runtime, label, hostCopy, remoteCopy, { expectPopupComplete }) {
  if (!runtime.url.startsWith(hostUrl) || runtime.url.startsWith(hostDevUrl)) {
    throw new Error(`Provider production-hijack escaped browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== hostCopy.heading ||
    runtime.hostAction !== hostCopy.action ||
    runtime.providerAction !== remoteCopy.providerAction ||
    runtime.providerPopupOpen !== remoteCopy.providerPopupOpen ||
    runtime.providerFrameLabel !== currentRemoteCopy.providerFrameLabel ||
    runtime.providerPanelBorder !== currentRemoteCopy.providerPanelBorder
  ) {
    throw new Error(`Provider production-hijack copy/style mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendEvent !== "real backend federation event stream" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.providerFrameStatus !== "real backend federation provider iframe" ||
    runtime.frameMessages < 1 ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.vanillaAction !== currentVanillaCopy.action ||
    runtime.vueAction !== currentVueCopy.action ||
    runtime.svelteAction !== currentSvelteCopy.action
  ) {
    throw new Error(`Provider production-hijack backend/remote state mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && (runtime.providerPopupStatus !== "real backend federation provider popup" || runtime.popupMessages < 1)) {
    throw new Error(`Provider production-hijack popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.providerFrameSrcHasClientSecret) {
    throw new Error(`Provider production-hijack iframe src missed credential-shaped param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Provider production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectedProductionHijackCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`Provider production-hijack isolation runtime was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const secret of runtimeSecrets) {
    if (runtime.bodyText.includes(secret)) {
      throw new Error(`Provider production-hijack leaked ${secret} into DOM during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

async function assertProviderFrameBackendDocument(providerFrameSrc) {
  const response = await fetch(providerFrameSrc);
  if (!response.ok) throw new Error(`Provider iframe backend document was not reachable: ${response.status} ${providerFrameSrc}`);
  const isolationHeaders = assertBackendIsolationHeaders(response, "provider iframe");
  const body = await response.text();
  if (!body.includes(backendProviderFrameSecret) || !body.includes(providerFrameClientSecret)) {
    throw new Error("Provider iframe backend document did not contain expected sentinels");
  }
  return { isolationHeaders, length: body.length, status: response.status };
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
    crossOriginIsolated: window.crossOriginIsolated,
    openerPresent: Boolean(window.opener),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
    title: document.title,
    url: location.href
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent || !popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`)) {
    throw new Error(`Provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (expectPopupOpenerBoundary && popupRuntime.openerPresent) {
    throw new Error(`Provider popup opener was not severed under isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (!expectPopupOpenerBoundary && !popupRuntime.openerPresent) {
    throw new Error(`Provider popup opener was unexpectedly missing outside isolation: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  const popupDocumentResponse = await fetch(popupRuntime.url);
  if (!popupDocumentResponse.ok) throw new Error(`Provider popup backend document was not reachable: ${popupDocumentResponse.status} ${popupRuntime.url}`);
  const popupDocumentIsolationHeaders = assertBackendIsolationHeaders(popupDocumentResponse, "provider popup");
  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("Provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  const popupAfterClick = await popup.evaluate(`(() => ({
    completed: window.__mfProviderPopupCompleted === true,
    completionBoundary: window.__mfProviderPopupCompletionBoundary || "",
    openerPresent: Boolean(window.opener)
  }))()`);
  if (expectPopupOpenerBoundary) {
    if (!popupAfterClick.completed || popupAfterClick.completionBoundary !== "opener unavailable" || popupAfterClick.openerPresent) {
      throw new Error(`Provider popup opener boundary did not execute as expected: ${JSON.stringify({ popupAfterClick, popupRuntime }, null, 2)}`);
    }
    await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "remote provider popup opened"`, 10000);
  } else {
    await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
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
  throw new Error("Provider production-hijack inspector did not arm before selection");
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
    throw new Error(`Provider production-hijack host HMR was not bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://127.0.0.1:${remotePort}/ws`)) {
    throw new Error(`Provider production-hijack remote HMR did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${backendUrl.replace("http://", "ws://")}/socket?scope=remote`)) {
    throw new Error(`Provider production-hijack remote backend WebSocket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}/events`)) {
    throw new Error(`Provider production-hijack backend EventSource did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(redactUrl(`${backendUrl}/oauth/provider-frame`)))) {
    throw new Error(`Provider production-hijack backend iframe request was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}/remoteEntry.js`) && event.status === 200)) {
    throw new Error(`Provider production-hijack remoteEntry.js did not load from remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}`) && event.url.includes("hot-update"))) {
    throw new Error(`Provider production-hijack remote hot-update assets were not observed: ${JSON.stringify(network, null, 2)}`);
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
    throw new Error(`Provider production-hijack had failed network events: ${JSON.stringify(failed, null, 2)}`);
  }
}

const page = await connectPreview(previewCdpPort);
try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const rawBefore = await rawProductionControl("before edits");
  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?mf-production-hijack-provider=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page, currentHostCopy, currentRemoteCopy);
  await startFreshOverlaySession(page, { name: "webpack-mf-production-hijack-provider" });
  await waitForReady(page, currentHostCopy, currentRemoteCopy);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial", currentHostCopy, currentRemoteCopy, { expectPopupComplete: false });

  writeUpdatedHostSource();
  await waitForReady(page, nextHostCopy, currentRemoteCopy);
  assertRawProductionStable(rawBefore, await rawProductionControl("host edit"), "host edit");

  writeUpdatedRemoteProviderSource();
  await waitForReady(page, nextHostCopy, nextRemoteCopy);
  assertRawProductionStable(rawBefore, await rawProductionControl("remote provider edit"), "remote provider edit");

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after HMR edits", nextHostCopy, nextRemoteCopy, { expectPopupComplete: false });
  const providerFrameBackendDocument = await assertProviderFrameBackendDocument(runtime.providerFrameSrc);
  const popupResult = await openAndCompleteProviderPopup(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after popup", nextHostCopy, nextRemoteCopy, { expectPopupComplete: !expectPopupOpenerBoundary });
  if (expectPopupOpenerBoundary && (runtime.providerPopupStatus !== "remote provider popup opened" || runtime.popupMessages !== 0)) {
    throw new Error(`Provider production-hijack popup opener boundary leaked into host state: ${JSON.stringify({ popupResult, runtime }, null, 2)}`);
  }

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextHostCopy.action, selector: "#mf-host-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.providerAction, selector: "#mf-remote-provider-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#mf-remote-provider-frame-status" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, {
    expectedText: expectPopupOpenerBoundary ? "remote provider popup opened" : "real backend federation provider popup",
    selector: "#mf-remote-provider-popup-status",
  });
  const frameSelection = await selectAndAssertFresh(page, {
    expectedText: currentRemoteCopy.providerFrameLabel,
    selector: "#mf-remote-provider-frame",
  });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0 || runtimeSecrets.some((secret) => store.allXml.includes(secret))) {
    throw new Error(`Provider production-hijack selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
  }
  if (
    store.allXml.includes("Provider iframe action 2026-06-05") ||
    store.allXml.includes("Remote provider popup") ||
    store.allXml.includes("mf-provider-frame-secret") ||
    store.allXml.includes("mf-provider-popup-secret")
  ) {
    throw new Error(`Provider production-hijack selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
  }
  if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
    throw new Error(`Provider production-hijack selected XML did not redact iframe src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
  }
  if (!store.allXml.includes(nextHostCopy.action) || !store.allXml.includes(nextRemoteCopy.providerAction)) {
    throw new Error(`Provider production-hijack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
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
        isolationHeaders,
        network,
        popupResult,
        providerFrameBackendDocument,
        rawBefore,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
  page.close();
}
