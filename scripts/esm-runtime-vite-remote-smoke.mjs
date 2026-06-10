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
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  providerFrameClientSecret,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const productionHijack = process.env.ESM_RUNTIME_PRODUCTION_HIJACK === "1";
const hostCopyPath = new URL("../esm-runtime-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../vite-remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady ESM runtime federation host heading 2026-06-05";
const steadyRemoteHeading = "steady vite federation remote heading 2026-06-05";
const updatedHostHeading = "updated ESM runtime federation host heading 2026-06-05";
const updatedRemoteHeading = "updated ESM runtime Vite remote heading 2026-06-05";
const providerAction = "Steady Vite federation provider action 2026-06-05";
const providerFrameLabel = "Vite federation provider iframe";
const providerPopupOpen = "Steady Vite federation provider popup open 2026-06-05";
const esmRuntimeHostSourceMapSecret = "source-map-only-esm-runtime-federation-host-secret-durable";
const viteRemoteSourceMapSecret = "vite-remote-source-map-secret-durable";
const hostHmrPath = "/esm-runtime-vite-host-hmr";

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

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
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: redactUrl(event.params.url) };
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

function redactUrl(value) {
  return String(value || "")
    .replaceAll(providerFrameClientSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
}

function scriptSources(html) {
  const sources = [];
  const scriptPattern = /<script\b[^>]*\bsrc=(["'])(.*?)\1/gi;
  for (const match of html.matchAll(scriptPattern)) {
    sources.push(new URL(match[2], hostUrl).toString());
  }
  return sources;
}

async function fetchRawProductionHostControl() {
  if (!productionHijack) return null;
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-esm-runtime-host-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) {
    throw new Error(`Raw ESM runtime production host returned ${response.status}: ${html.slice(0, 300)}`);
  }
  if (!html.includes("ESM Runtime Vite Federation Host Smoke")) {
    throw new Error(`Raw ESM runtime production host did not serve the expected HTML: ${html.slice(0, 300)}`);
  }
  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-esm-runtime-host-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasUpdatedHostHeading: body.includes(updatedHostHeading),
      status: scriptResponse.status,
      url: src,
    });
  }
  return {
    htmlHash: hash(html),
    scripts,
    status: response.status,
    url: response.url,
  };
}

function assertRawProductionHostUnchanged(before, after, label) {
  if (!productionHijack) return;
  if (!before || !after) throw new Error(`Missing raw ESM runtime production host controls during ${label}`);
  if (before.htmlHash !== after.htmlHash) {
    throw new Error(`Raw ESM runtime production host HTML changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (before.scripts.length === 0 || after.scripts.length === 0) {
    throw new Error(`Raw ESM runtime production host scripts missing during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw ESM runtime production host script hashes changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostHeading)) {
    throw new Error(`Raw ESM runtime production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function writeUpdated(path, original, from, to) {
  if (!original.includes(from)) throw new Error(`Fixture copy did not contain ${from}`);
  writeFileSync(path, original.replace(from, to));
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
  throw new Error(`ESM runtime Vite provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page, expectedHostHeading = steadyHostHeading, expectedRemoteHeading = steadyRemoteHeading) {
  await page.waitFor(`document.querySelector("#mf-esm-runtime-host-heading")?.innerText === ${JSON.stringify(expectedHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-esm-runtime-host-backend-profile")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#mf-esm-runtime-host-backend-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(expectedRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-provider-action")?.innerText === ${JSON.stringify(providerAction)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-provider-popup-open")?.innerText === ${JSON.stringify(providerPopupOpen)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const frame = document.querySelector("#vite-remote-provider-frame");
    return {
      bodyHasBackendHostSecret: bodyText.includes(${JSON.stringify(backendHostSecret)}),
      bodyHasBackendProviderFrameSecret: bodyText.includes(${JSON.stringify(backendProviderFrameSecret)}),
      bodyHasBackendProviderPopupSecret: bodyText.includes(${JSON.stringify(backendProviderPopupSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasEsmRuntimeHostSourceMapSecret: bodyText.includes(${JSON.stringify(esmRuntimeHostSourceMapSecret)}),
      bodyHasProviderFrameClientSecret: bodyText.includes(${JSON.stringify(providerFrameClientSecret)}),
      bodyHasViteRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(viteRemoteSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      frameLabel: frame?.getAttribute("aria-label") || "",
      frameSrc: frame?.src || "",
      frameSrcHasClientSecret: frame?.src?.includes(${JSON.stringify(providerFrameClientSecret)}) === true,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-esm-runtime-host-action")?.innerText || "",
      hostBackend: document.querySelector("#mf-esm-runtime-host-backend-profile")?.innerText || "",
      hostHeading: document.querySelector("#mf-esm-runtime-host-heading")?.innerText || "",
      hostSocket: document.querySelector("#mf-esm-runtime-host-backend-socket")?.innerText || "",
      loadRecords: window.__MF_ESM_RUNTIME_HOST_LOADS__ || [],
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      providerAction: document.querySelector("#vite-remote-provider-action")?.innerText || "",
      providerFrameStatus: document.querySelector("#vite-remote-provider-frame-status")?.innerText || "",
      providerPopupOpen: document.querySelector("#vite-remote-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#vite-remote-provider-popup-status")?.innerText || "",
      remoteBackend: document.querySelector("#vite-remote-backend")?.innerText || "",
      remoteHeading: document.querySelector("#vite-remote-heading")?.innerText || "",
      title: document.title,
      url: location.href
    };
  })()`);
}

function assertRuntime(runtime, label, { expectPopupComplete = false } = {}) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`ESM runtime Vite federation preview escaped host URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (productionHijack && !runtime.url.startsWith(`http://localhost:${browserPort}`)) {
    throw new Error(`ESM runtime Vite production-hijack preview did not stay on BROWSER_PORT during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.title.endsWith("ESM Runtime Vite Federation Host Smoke")) {
    throw new Error(`Unexpected ESM runtime Vite federation title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackend !== "real backend federation host profile" ||
    runtime.hostSocket !== "real backend federation websocket" ||
    runtime.providerAction !== providerAction ||
    runtime.providerPopupOpen !== providerPopupOpen ||
    runtime.frameLabel !== providerFrameLabel ||
    runtime.providerFrameStatus !== "real backend federation provider iframe" ||
    runtime.remoteBackend !== "real backend federation remote profile"
  ) {
    throw new Error(`ESM runtime Vite federation runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && runtime.providerPopupStatus !== "real backend federation provider popup") {
    throw new Error(`ESM runtime Vite provider popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.frameSrcHasClientSecret) {
    throw new Error(`ESM runtime Vite provider iframe src missing credential-shaped test param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendHostSecret ||
    runtime.bodyHasBackendProviderFrameSecret ||
    runtime.bodyHasBackendProviderPopupSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasEsmRuntimeHostSourceMapSecret ||
    runtime.bodyHasProviderFrameClientSecret ||
    runtime.bodyHasViteRemoteSourceMapSecret
  ) {
    throw new Error(`ESM runtime Vite federation body leaked backend/source-map secrets during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`ESM runtime Vite federation overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.loadRecords.some((record) => record.status === "loaded" && record.url === `http://127.0.0.1:${remotePort}/remoteEntry.js`)) {
    throw new Error(`ESM runtime Vite federation did not record loaded native module remote during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function openAndCompleteProviderPopup(page) {
  const openButton = await targetRect(page, "#vite-remote-provider-popup-open");
  if (!openButton) throw new Error("ESM runtime Vite provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#vite-remote-provider-popup-status")?.innerText === "vite provider popup opened"`, 5000);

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
    throw new Error(`ESM runtime Vite provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("ESM runtime Vite provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  await page.waitFor(`document.querySelector("#vite-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  await popup.send("Page.close").catch(() => {});
  popup.close();
  return { popupRuntime, popupNetwork: summarizeNetwork(popup.events) };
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
    `ESM runtime Vite federation inspector did not arm before selection: ${JSON.stringify(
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

let page;

try {
  page = await connectPreview(port);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const rawBefore = await fetchRawProductionHostControl();
  const queryName = productionHijack ? "esm-runtime-vite-production-hijack" : "esm-runtime-vite";
  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?${queryName}=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "esm-runtime-vite-mf" });
  await waitForReady(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  const markerToken = `esm-runtime-vite-production-hijack-${Date.now()}`;
  await page.evaluate(`window.__enhanceEsmRuntimeViteMarker = {
    token: ${JSON.stringify(markerToken)},
    timeOrigin: performance.timeOrigin
  }`);
  const timeOrigin = await page.evaluate("performance.timeOrigin");
  const hostEditCursor = page.events.length;
  writeUpdated(hostCopyPath, originalHostCopy, steadyHostHeading, updatedHostHeading);
  await page.waitFor(`document.querySelector("#mf-esm-runtime-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after host edit");
  const hostEditMarker = await page.evaluate("window.__enhanceEsmRuntimeViteMarker || null");
  const hostEditTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (hostEditTimeOrigin !== timeOrigin || hostEditMarker?.token !== markerToken) {
    throw new Error(
      `Unexpected reload during ESM runtime Vite host edit: ${JSON.stringify(
        { hostEditMarker, hostEditTimeOrigin, markerToken, timeOrigin },
        null,
        2
      )}`
    );
  }
  const rawAfterHostEdit = await fetchRawProductionHostControl();
  assertRawProductionHostUnchanged(rawBefore, rawAfterHostEdit, "host edit");
  writeFileSync(hostCopyPath, originalHostCopy);
  await waitForReady(page);
  const rawAfterHostRestore = await fetchRawProductionHostControl();
  assertRawProductionHostUnchanged(rawBefore, rawAfterHostRestore, "host restore");
  const hostHmrNetwork = summarizeNetwork(page.events.slice(hostEditCursor));

  let remoteHotUpdated = false;
  const remoteEditCursor = page.events.length;
  writeUpdated(remoteCopyPath, originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading);
  try {
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 15000);
  } catch (error) {
    const diagnostics = await page.evaluate("window.__viteRemoteHmrDiagnostics || null").catch(() => null);
    throw new Error(
      `ESM runtime Vite remote edit did not live-update the mounted remote: ${JSON.stringify(
        { diagnostics, network: summarizeNetwork(page.events.slice(remoteEditCursor)), cause: error.message },
        null,
        2
      )}`
    );
  }
  remoteHotUpdated = true;
  const remoteEditMarker = await page.evaluate("window.__enhanceEsmRuntimeViteMarker || null");
  const remoteEditTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (remoteEditTimeOrigin !== timeOrigin || remoteEditMarker?.token !== markerToken) {
    throw new Error(
      `Unexpected reload during ESM runtime Vite remote edit: ${JSON.stringify(
        { markerToken, remoteEditMarker, remoteEditTimeOrigin, timeOrigin },
        null,
        2
      )}`
    );
  }
  const remoteHmrNetwork = summarizeNetwork(page.events.slice(remoteEditCursor));
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  await waitForReady(page);
  const remoteRestoreMarker = await page.evaluate("window.__enhanceEsmRuntimeViteMarker || null");
  const remoteRestoreTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (remoteRestoreTimeOrigin !== timeOrigin || remoteRestoreMarker?.token !== markerToken) {
    throw new Error(
      `Unexpected reload during ESM runtime Vite remote restore: ${JSON.stringify(
        { markerToken, remoteRestoreMarker, remoteRestoreTimeOrigin, timeOrigin },
        null,
        2
      )}`
    );
  }
  const rawAfterRemoteRestore = await fetchRawProductionHostControl();
  assertRawProductionHostUnchanged(rawBefore, rawAfterRemoteRestore, "remote edit and restore");

  const popupResult = await openAndCompleteProviderPopup(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after HMR and popup", { expectPopupComplete: true });

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#mf-esm-runtime-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "Steady Vite federation remote action 2026-06-05", selector: "#vite-remote-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: providerAction, selector: "#vite-remote-provider-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#vite-remote-provider-frame-status" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider popup", selector: "#vite-remote-provider-popup-status" });
  await prepareInspectorForSelection(page);
  const frameSelection = await selectAndAssertFresh(page, { expectedText: providerFrameLabel, selector: "#vite-remote-provider-frame" });
  await ensureInspectorOff(page);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after selection", { expectPopupComplete: true });

  const store = await storeSummary(page);
  const selectedLeaks = [
    esmRuntimeHostSourceMapSecret,
    viteRemoteSourceMapSecret,
    backendHostSecret,
    backendRemoteSecret,
    backendProviderFrameSecret,
    backendProviderPopupSecret,
    providerFrameClientSecret,
    "mf-provider-frame-secret",
    "mf-provider-popup-secret",
  ].filter((secret) => store.allXml.includes(secret));
  if (store.leakedSecrets.length > 0 || selectedLeaks.length > 0) {
    throw new Error(`ESM runtime Vite federation selected XML leaked secrets: ${JSON.stringify({ selectedLeaks, store }, null, 2)}`);
  }
  if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
    throw new Error(`ESM runtime Vite selected XML did not redact credential-shaped iframe src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
  }
  if (!store.allXml.includes(steadyHostHeading) || !store.allXml.includes("Steady Vite federation remote action 2026-06-05") || !store.allXml.includes(providerAction)) {
    throw new Error(`ESM runtime Vite selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(hostHmrPath))) {
    throw new Error(`ESM runtime Vite host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!hostHmrNetwork.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url.includes("hot-update"))) {
    throw new Error(`ESM runtime Vite host hot-update response was missing: ${JSON.stringify(hostHmrNetwork, null, 2)}`);
  }
  if (!hostHmrNetwork.some((event) => event.url.includes("hot-update") && event.url.startsWith(`${hostUrl}/`))) {
    throw new Error(`ESM runtime Vite host hot-update did not use browser URL ${hostUrl}: ${JSON.stringify(hostHmrNetwork, null, 2)}`);
  }
  if (productionHijack && hostUrl !== hostDevUrl && hostHmrNetwork.some((event) => event.url.includes("hot-update") && event.url.startsWith(`${hostDevUrl}/`))) {
    throw new Error(`ESM runtime Vite production-hijack hot-update escaped to editable dev URL ${hostDevUrl}: ${JSON.stringify(hostHmrNetwork, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/vite-remote-hmr`))) {
    throw new Error(`ESM runtime Vite remote HMR socket did not stay direct on remote port ${remotePort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes("/vite-remote-hmr"))) {
    throw new Error(`ESM runtime Vite remote HMR socket was incorrectly bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=esm-runtime-vite-host`)) {
    throw new Error(`ESM runtime Vite backend WebSocket was not direct on backend port ${backendPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`http://127.0.0.1:${remotePort}/remoteEntry.js`) && event.status === 200)) {
    throw new Error(`ESM runtime Vite remoteEntry.js did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.status === 200 &&
        event.url.startsWith(`http://127.0.0.1:${remotePort}/`) &&
        !event.url.includes("/remoteEntry.js") &&
        (event.url.endsWith(".js") || event.url.includes(".js?") || event.url.endsWith(".css") || event.url.includes(".css?"))
    )
  ) {
    throw new Error(`ESM runtime Vite did not load remote chunks/assets from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${backendUrl}/oauth/provider-frame`))) {
    throw new Error(`ESM runtime Vite provider iframe request missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (!popupResult.popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`)) {
    throw new Error(`ESM runtime Vite provider popup request did not stay on backend target: ${JSON.stringify(popupResult, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        backendUrl,
        frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
        browserPort,
        hostHmrNetwork,
        hostPort,
        network,
        popupResult,
        productionHijack,
        remoteHmrNetwork,
        rawProductionHost: productionHijack
          ? {
              afterHostEdit: rawAfterHostEdit,
              afterHostRestore: rawAfterHostRestore,
              afterRemoteRestore: rawAfterRemoteRestore,
              before: rawBefore,
            }
          : null,
        remoteHotUpdated,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
      },
      null,
      2
    )
  );
} finally {
  page?.close();
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
}
