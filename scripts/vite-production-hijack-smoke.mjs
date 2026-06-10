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
  hostHmrPath,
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

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../vite-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../vite-remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady vite federation host heading 2026-06-05";
const steadyHostAction = "Steady Vite federation host action 2026-06-05";
const steadyRemoteHeading = "steady vite federation remote heading 2026-06-05";
const steadyRemoteAction = "Steady Vite federation remote action 2026-06-05";
const updatedHostHeading = "updated vite production federation host heading 2026-06-06";
const updatedHostAction = "Updated Vite production federation host action 2026-06-06";
const updatedRemoteHeading = "updated vite production federation remote heading 2026-06-06";
const updatedRemoteAction = "Updated Vite production federation remote action 2026-06-06";
const hostSourceMapSecret = "vite-host-source-map-secret-durable";
const remoteSourceMapSecret = "vite-remote-source-map-secret-durable";
const runtimeSecrets = [
  backendHostSecret,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  hostSourceMapSecret,
  providerFrameClientSecret,
  remoteSourceMapSecret,
];
const remoteEntryKind = process.env.VITE_REMOTE_ENTRY_KIND ?? "remote-entry";
const expectedRemoteEntryPath = remoteEntryKind === "manifest" ? "/mf-manifest.json" : "/remoteEntry.js";
const expectedRemoteEntryResource = remoteEntryKind === "manifest" ? "manifest" : "remoteEntry.js";
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/vite-prod-remote-hmr";
const providerAuthMode = process.env.VITE_PRODUCTION_HIJACK_PROVIDER_AUTH === "1";
const providerAction = "Steady Vite federation provider action 2026-06-05";
const providerFrameLabel = "Vite federation provider iframe";
const providerPopupOpen = "Steady Vite federation provider popup open 2026-06-05";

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

function redactUrl(value) {
  return String(value || "")
    .replaceAll(providerFrameClientSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
}

function replaceRequired(source, from, to) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostCopy() {
  const updated = replaceRequired(
    replaceRequired(originalHostCopy, steadyHostHeading, updatedHostHeading),
    steadyHostAction,
    updatedHostAction
  );
  writeFileSync(hostCopyPath, updated);
}

function writeUpdatedRemoteCopy() {
  const updated = replaceRequired(
    replaceRequired(originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading),
    steadyRemoteAction,
    updatedRemoteAction
  );
  writeFileSync(remoteCopyPath, updated);
}

function extractLiteralModuleSpecifiers(source) {
  const specs = [];
  const fromPattern = /\b(?:import|export)\s*[^"'`]*?\s*from\s*["'`]([^"'`$]+)["'`]/g;
  const sideEffectPattern = /\bimport\s*["'`]([^"'`$]+)["'`]/g;
  const dynamicPattern = /import\s*\(\s*["'`]([^"'`$]+)["'`]\s*\)/g;
  const federationBootstrapPattern = /__mfImport\s*\(\s*["'`]([^"'`$]+)["'`]\s*\)/g;
  for (const match of source.matchAll(fromPattern)) specs.push(match[1]);
  for (const match of source.matchAll(sideEffectPattern)) specs.push(match[1]);
  for (const match of source.matchAll(dynamicPattern)) specs.push(match[1]);
  for (const match of source.matchAll(federationBootstrapPattern)) specs.push(match[1]);
  return specs;
}

async function readProductionModuleGraph(entryUrls) {
  const modules = new Map();

  async function visit(moduleUrl) {
    if (modules.has(moduleUrl)) return;
    const response = await fetch(moduleUrl, { cache: "no-store" });
    const body = await response.text();
    const module = { body, status: response.status, url: moduleUrl };
    modules.set(moduleUrl, module);

    for (const specifier of extractLiteralModuleSpecifiers(body)) {
      if (!specifier.startsWith(".") && !specifier.startsWith("/")) continue;
      await visit(new URL(specifier, moduleUrl).toString());
    }
  }

  for (const entryUrl of entryUrls) await visit(entryUrl);
  return [...modules.values()];
}

async function readRawProductionControl(label) {
  const htmlResponse = await fetch(`${hostUrl}/?raw-vite-production-hijack=${Date.now()}`, { cache: "no-store" });
  const html = await htmlResponse.text();
  const scriptMatches = [...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)];
  if (scriptMatches.length === 0) {
    throw new Error(`Vite raw production host did not expose a module script during ${label}: ${html.slice(0, 500)}`);
  }
  const scriptUrls = scriptMatches.map((match) => new URL(match[1], hostUrl).toString());
  const scripts = await readProductionModuleGraph(scriptUrls);
  const scriptBody = scripts.map((script) => script.body).join("\n/* next production module */\n");
  return {
    htmlHash: sha256(html),
    htmlStatus: htmlResponse.status,
    htmlUrl: htmlResponse.url,
    scriptHash: sha256(scriptBody),
    scriptHasUpdatedHost: scriptBody.includes(updatedHostHeading) || scriptBody.includes(updatedHostAction),
    scriptHasUpdatedRemote: scriptBody.includes(updatedRemoteHeading) || scriptBody.includes(updatedRemoteAction),
    scriptUsesExpectedRemoteEntry: scriptBody.includes(expectedRemoteEntryPath),
    scriptStatuses: scripts.map((script) => script.status),
    scriptUrls: scripts.map((script) => script.url),
  };
}

function assertRawProductionUnchanged(before, current, label) {
  if (
    before.htmlHash !== current.htmlHash ||
    before.scriptHash !== current.scriptHash ||
    current.scriptHasUpdatedHost ||
    current.scriptHasUpdatedRemote ||
    !current.scriptUsesExpectedRemoteEntry
  ) {
    throw new Error(
      `Vite raw production host changed during ${label}: ${JSON.stringify(
        {
          before,
          current,
        },
        null,
        2
      )}`
    );
  }
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") return false;
      const url = event.params.response?.url || "";
      return (
        url.includes(`:${browserPort}`) ||
        url.includes(`:${hostPort}`) ||
        url.includes(`:${remotePort}`) ||
        url.includes(`:${backendPort}`)
      );
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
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

async function connectPopupTarget(port) {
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
  throw new Error(`Vite production-hijack provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page) {
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-action")?.innerText === ${JSON.stringify(steadyHostAction)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-action")?.innerText === ${JSON.stringify(steadyRemoteAction)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  if (providerAuthMode) {
    await page.waitFor(`document.querySelector("#vite-remote-provider-action")?.innerText === ${JSON.stringify(providerAction)}`, 25000);
    await page.waitFor(`document.querySelector("#vite-remote-provider-popup-open")?.innerText === ${JSON.stringify(providerPopupOpen)}`, 25000);
    await page.waitFor(`document.querySelector("#vite-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`, 25000);
  }
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#vite-host-action")?.innerText || "",
    hostBackend: document.querySelector("#vite-host-backend")?.innerText || "",
    hostHeading: document.querySelector("#vite-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#vite-host-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    providerAction: document.querySelector("#vite-remote-provider-action")?.innerText || "",
    providerFrameLabel: document.querySelector("#vite-remote-provider-frame")?.getAttribute("aria-label") || "",
    providerFrameSrc: document.querySelector("#vite-remote-provider-frame")?.src || "",
    providerFrameStatus: document.querySelector("#vite-remote-provider-frame-status")?.innerText || "",
    providerPopupOpen: document.querySelector("#vite-remote-provider-popup-open")?.innerText || "",
    providerPopupStatus: document.querySelector("#vite-remote-provider-popup-status")?.innerText || "",
    remoteAction: document.querySelector("#vite-remote-action")?.innerText || "",
    remoteBackend: document.querySelector("#vite-remote-backend")?.innerText || "",
    remoteHmrDiagnostics: window.__viteRemoteHmrDiagnostics || [],
    remoteHmrState: window.__viteRemoteCopyState || null,
    remoteHeading: document.querySelector("#vite-remote-heading")?.innerText || "",
    title: document.title,
    url: location.href
  }))()`);
}

async function readRemoteHmrDiagnostics(page) {
  return await page.evaluate(`(() => ({
    diagnostics: window.__viteRemoteHmrDiagnostics || [],
    state: window.__viteRemoteCopyState || null
  }))()`);
}

function assertRuntime(runtime, label) {
  if (!runtime.title.endsWith("Vite Module Federation Host Smoke")) {
    throw new Error(`Unexpected Vite production-hijack title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.url.startsWith(hostUrl) || runtime.url.startsWith(hostDevUrl)) {
    throw new Error(`Vite production-hijack preview escaped split browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Vite production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtimeSecrets.some((secret) => runtime.bodyText.includes(secret))) {
    throw new Error(`Vite production-hijack leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    providerAuthMode &&
    (
      runtime.providerAction !== providerAction ||
      runtime.providerFrameLabel !== providerFrameLabel ||
      runtime.providerFrameStatus !== "real backend federation provider iframe" ||
      runtime.providerPopupOpen !== providerPopupOpen ||
      !runtime.providerFrameSrc.includes(providerFrameClientSecret)
    )
  ) {
    throw new Error(`Vite production-hijack provider runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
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
    `Vite production-hijack inspector did not arm before selection: ${JSON.stringify(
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

function assertStoreContains(store, expectedText, label) {
  if (runtimeSecrets.some((secret) => store.allXml.includes(secret))) {
    throw new Error(`Vite production-hijack selected XML leaked sentinels during ${label}: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes(expectedText)) {
    throw new Error(`Vite production-hijack selected XML missed ${label}: ${JSON.stringify(store, null, 2)}`);
  }
}

function assertProviderStoreSafe(store, label) {
  const forbiddenProviderInternals = [
    "Provider iframe action 2026-06-05",
    "mf-provider-frame-secret",
    "mf-provider-popup-secret",
    backendProviderFrameSecret,
    backendProviderPopupSecret,
  ];
  const leakedProviderInternals = forbiddenProviderInternals.filter((text) => store.allXml.includes(text));
  if (leakedProviderInternals.length > 0) {
    throw new Error(
      `Vite production-hijack provider selected XML leaked internals during ${label}: ${JSON.stringify(
        { leakedProviderInternals, store },
        null,
        2
      )}`
    );
  }
  if (
    store.allXml.includes("client_secret=") &&
    !store.allXml.includes("client_secret=[redacted]") &&
    !store.allXml.includes("client_secret=%5Bredacted%5D")
  ) {
    throw new Error(`Vite production-hijack provider selected XML did not redact iframe src credential params during ${label}: ${JSON.stringify(store, null, 2)}`);
  }
}

async function openAndCompleteProviderPopup(page, port) {
  const openButton = await targetRect(page, "#vite-remote-provider-popup-open");
  if (!openButton) throw new Error("Vite production-hijack provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#vite-remote-provider-popup-status")?.innerText === "vite provider popup opened"`, 5000);

  const popup = await connectPopupTarget(port);
  await popup.waitFor(`document.querySelector("#mf-provider-popup-complete")?.innerText === "Complete provider popup"`, 10000);
  const popupRuntime = await popup.evaluate(`(() => ({
    bodyHasProviderPopupSecret: document.body.innerText.includes(${JSON.stringify(backendProviderPopupSecret)}),
    completeText: document.querySelector("#mf-provider-popup-complete")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    title: document.title,
    url: location.href,
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent) {
    throw new Error(`Vite production-hijack provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("Vite production-hijack provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  await page.waitFor(`document.querySelector("#vite-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  await popup.send("Page.close").catch(() => {});
  popup.close();
  return { popupRuntime, popupNetwork: summarizeNetwork(popup.events) };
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
    throw new Error(`Vite production-hijack host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes(`:${hostPort}`) &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Vite production-hijack host HMR socket bypassed the bridge: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}${remoteHmrPath}`))) {
    throw new Error(`Vite production-hijack remote HMR socket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(remoteHmrPath)
    )
  ) {
    throw new Error(`Vite production-hijack remote HMR socket was incorrectly bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=vite-host`)) {
    throw new Error(`Vite production-hijack backend WebSocket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}${expectedRemoteEntryPath}`) && event.status === 200)) {
    throw new Error(`Vite production-hijack ${expectedRemoteEntryResource} did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (remoteEntryKind === "manifest") {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}/remoteEntry.js`) && event.status === 200)) {
      throw new Error(`Vite production-hijack manifest did not lead to remoteEntry.js from the remote origin: ${JSON.stringify(network, null, 2)}`);
    }
    if (
      network.some(
        (event) =>
          event.method === "Network.responseReceived" &&
          event.url.includes("desktop.enhancelabs.ai") &&
          (event.url.includes("/mf-manifest.json") || event.url.includes("/remoteEntry.js"))
      )
    ) {
      throw new Error(`Vite production-hijack manifest or remote entry was incorrectly bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
    }
  }
  if (providerAuthMode && !network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${backendUrl}/oauth/provider-frame`))) {
    throw new Error(`Vite production-hijack provider iframe request missing: ${JSON.stringify(network, null, 2)}`);
  }
}

let page;
let remoteDiagnosticsAfterRestore = null;
let remoteDiagnosticsBeforeEdit = null;
let remoteDiagnosticsBeforeReload = null;
let remoteHotUpdated = false;

try {
  const rawBefore = await readRawProductionControl("before source edits");
  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const managedUrl = `${hostUrl}/?vite-production-hijack=${Date.now()}`;
  await page.evaluate(`location.href = ${JSON.stringify(managedUrl)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "vite-mf-production-hijack" });
  await waitForReady(page);
  assertRuntime(await readRuntime(page), "initial");

  writeUpdatedHostCopy();
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-action")?.innerText === ${JSON.stringify(updatedHostAction)}`, 25000);
  assertRawProductionUnchanged(rawBefore, await readRawProductionControl("host source edit"), "host source edit");
  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedHostAction, selector: "#vite-host-action" });
  assertStoreContains(await storeSummary(page), updatedHostAction, "updated host action");
  writeFileSync(hostCopyPath, originalHostCopy);
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-action")?.innerText === ${JSON.stringify(steadyHostAction)}`, 25000);

  remoteDiagnosticsBeforeEdit = await readRemoteHmrDiagnostics(page);
  if (!remoteDiagnosticsBeforeEdit.diagnostics.some((entry) => entry.kind === "registered-copy-accept")) {
    throw new Error(
      `Vite production-hijack remote HMR diagnostics did not register the copy accept boundary before edit: ${JSON.stringify(
        remoteDiagnosticsBeforeEdit,
        null,
        2
      )}`
    );
  }

  writeUpdatedRemoteCopy();
  try {
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 6000);
    await page.waitFor(`document.querySelector("#vite-remote-action")?.innerText === ${JSON.stringify(updatedRemoteAction)}`, 6000);
    remoteHotUpdated = true;
  } catch {
    remoteDiagnosticsBeforeReload = await readRemoteHmrDiagnostics(page);
    await page.evaluate("location.reload()");
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 25000);
    await page.waitFor(`document.querySelector("#vite-remote-action")?.innerText === ${JSON.stringify(updatedRemoteAction)}`, 25000);
  }
  assertRawProductionUnchanged(rawBefore, await readRawProductionControl("remote source edit"), "remote source edit");
  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedRemoteAction, selector: "#vite-remote-action" });
  assertStoreContains(await storeSummary(page), updatedRemoteAction, "updated remote action");
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  if (remoteHotUpdated) {
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
    await page.waitFor(`document.querySelector("#vite-remote-action")?.innerText === ${JSON.stringify(steadyRemoteAction)}`, 25000);
  } else {
    await page.evaluate("location.reload()");
    await waitForReady(page);
  }
  remoteDiagnosticsAfterRestore = await readRemoteHmrDiagnostics(page);

  const runtime = await readRuntime(page);
  let finalRuntime = runtime;
  assertRuntime(runtime, "after restore");
  let providerPopupResult = null;
  if (providerAuthMode) {
    await ensureInspectorOff(page);
    await minimizeOverlayChat(page);
    providerPopupResult = await openAndCompleteProviderPopup(page, previewCdpPort);
    const providerRuntime = await readRuntime(page);
    finalRuntime = providerRuntime;
    assertRuntime(providerRuntime, "after provider popup");
    if (providerRuntime.providerPopupStatus !== "real backend federation provider popup") {
      throw new Error(`Vite production-hijack provider popup did not complete: ${JSON.stringify(providerRuntime, null, 2)}`);
    }

    await clearComposer(page);
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: providerAction, selector: "#vite-remote-provider-action" });
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#vite-remote-provider-frame-status" });
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: "real backend federation provider popup", selector: "#vite-remote-provider-popup-status" });
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: providerFrameLabel, selector: "#vite-remote-provider-frame" });
    const providerStore = await storeSummary(page);
    assertStoreContains(providerStore, providerAction, "provider action");
    assertStoreContains(providerStore, "real backend federation provider popup", "provider popup status");
    assertProviderStoreSafe(providerStore, "provider selections");
    if (!providerPopupResult.popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`)) {
      throw new Error(`Vite production-hijack provider popup request did not stay on backend target: ${JSON.stringify(providerPopupResult, null, 2)}`);
    }
  }
  const network = summarizeNetwork(page.events);
  assertNetwork(network);
  assertRawProductionUnchanged(rawBefore, await readRawProductionControl("after restore"), "after restore");
  await ensureInspectorOff(page);

  console.log(
    JSON.stringify(
      {
        backendUrl,
        browserPort,
        hostDevUrl,
        hostHmrPath,
        network,
        providerAuthMode,
        providerPopupResult,
        rawBefore,
        remoteDiagnosticsAfterRestore,
        remoteDiagnosticsBeforeEdit,
        remoteDiagnosticsBeforeReload,
        remoteEntryKind,
        remoteHmrPath,
        remoteHotUpdated,
        remotePort,
        runtime: finalRuntime,
      },
      null,
      2
    )
  );
} finally {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  page?.close();
}
