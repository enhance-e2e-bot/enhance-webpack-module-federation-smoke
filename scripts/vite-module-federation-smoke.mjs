import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendRemoteSecret,
  backendUrl,
  clearComposer,
  connectPreview,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const hostCopyPath = new URL("../vite-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../vite-remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady vite federation host heading 2026-06-05";
const steadyRemoteHeading = "steady vite federation remote heading 2026-06-05";
const updatedHostHeading = "updated vite federation host heading 2026-06-05";
const updatedRemoteHeading = "updated vite federation remote heading 2026-06-05";
const hostSourceMapSecret = "vite-host-source-map-secret-durable";
const remoteSourceMapSecret = "vite-remote-source-map-secret-durable";
const remoteEntryKind = process.env.VITE_REMOTE_ENTRY_KIND ?? "remote-entry";
const expectedRemoteEntryPath = remoteEntryKind === "manifest" ? "/mf-manifest.json" : "/remoteEntry.js";
const expectedRemoteEntryResource = remoteEntryKind === "manifest" ? "manifest" : "remoteEntry.js";
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/vite-remote-hmr";

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") return false;
      const url = event.params.response?.url || "";
      return url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`) || url.includes(`:${backendPort}`);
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
        url: event.params.response.url,
      };
    });
}

function writeUpdated(path, original, from, to) {
  if (!original.includes(from)) throw new Error(`Fixture copy did not contain ${from}`);
  writeFileSync(path, original.replace(from, to));
}

async function waitForReady(page) {
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#vite-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#vite-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostBackend: document.querySelector("#vite-host-backend")?.innerText || "",
    hostHeading: document.querySelector("#vite-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#vite-host-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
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
    throw new Error(`Unexpected Vite federation title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Vite federation overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyText.includes(backendHostSecret) ||
    runtime.bodyText.includes(backendRemoteSecret) ||
    runtime.bodyText.includes(hostSourceMapSecret) ||
    runtime.bodyText.includes(remoteSourceMapSecret)
  ) {
    throw new Error(`Vite federation leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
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
    `Vite federation inspector did not arm before selection: ${JSON.stringify(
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

try {
  const page = await connectPreview(port);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?vite-federation=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "vite-mf" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  writeUpdated(hostCopyPath, originalHostCopy, steadyHostHeading, updatedHostHeading);
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  writeFileSync(hostCopyPath, originalHostCopy);
  await page.waitFor(`document.querySelector("#vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);

  const remoteDiagnosticsBeforeEdit = await readRemoteHmrDiagnostics(page);
  if (!remoteDiagnosticsBeforeEdit.diagnostics.some((entry) => entry.kind === "registered-copy-accept")) {
    throw new Error(
      `Vite remote HMR diagnostics did not register the copy accept boundary before edit: ${JSON.stringify(
        remoteDiagnosticsBeforeEdit,
        null,
        2
      )}`
    );
  }

  let remoteDiagnosticsBeforeReload = null;
  let remoteDiagnosticsAfterRestore = null;
  let remoteHotUpdated = false;
  writeUpdated(remoteCopyPath, originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading);
  try {
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 6000);
    remoteHotUpdated = true;
  } catch {
    remoteDiagnosticsBeforeReload = await readRemoteHmrDiagnostics(page);
    await page.evaluate("location.reload()");
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 25000);
  }
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  if (remoteHotUpdated) {
    await page.waitFor(`document.querySelector("#vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  } else {
    await page.evaluate("location.reload()");
    await waitForReady(page);
  }
  remoteDiagnosticsAfterRestore = await readRemoteHmrDiagnostics(page);

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#vite-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "Steady Vite federation remote action 2026-06-05", selector: "#vite-remote-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#vite-remote-backend" });
  await ensureInspectorOff(page);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after hmr and selection");

  const store = await storeSummary(page);
  if (
    store.allXml.includes(backendHostSecret) ||
    store.allXml.includes(backendRemoteSecret) ||
    store.allXml.includes(hostSourceMapSecret) ||
    store.allXml.includes(remoteSourceMapSecret)
  ) {
    throw new Error(`Vite federation selected XML leaked backend/source-map sentinels: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes(steadyHostHeading) || !store.allXml.includes("Steady Vite federation remote action 2026-06-05")) {
    throw new Error(`Vite federation selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Vite host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}${remoteHmrPath}`))) {
    throw new Error(`Vite remote HMR socket did not stay direct on remote port ${remotePort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(remoteHmrPath)
    )
  ) {
    throw new Error(`Vite remote HMR socket was incorrectly bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=vite-host`)) {
    throw new Error(`Vite backend WebSocket did not stay direct on backend port ${backendPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}${expectedRemoteEntryPath}`) && event.status === 200)) {
    throw new Error(`Vite ${expectedRemoteEntryResource} did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (remoteEntryKind === "manifest") {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}/remoteEntry.js`) && event.status === 200)) {
      throw new Error(`Vite manifest did not lead to a remoteEntry.js load from the remote origin: ${JSON.stringify(network, null, 2)}`);
    }
    if (
      network.some(
        (event) =>
          event.method === "Network.responseReceived" &&
          event.url.includes("desktop.enhancelabs.ai") &&
          (event.url.includes("/mf-manifest.json") || event.url.includes("/remoteEntry.js"))
      )
    ) {
      throw new Error(`Vite manifest or remote entry was incorrectly bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
    }
  }

  page.close();
  console.log(
    JSON.stringify(
      {
        backendUrl,
        hostHmrPath,
        hostPort,
        network,
        remoteDiagnosticsAfterRestore,
        remoteDiagnosticsBeforeEdit,
        remoteDiagnosticsBeforeReload,
        remoteEntryKind,
        remoteHmrPath,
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
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
}
