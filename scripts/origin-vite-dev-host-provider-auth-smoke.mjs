import { readFileSync, writeFileSync } from "node:fs";
import {
  backendPort,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendUrl,
  CdpClient,
  clearComposer,
  clickAt,
  connectPreview,
  ensureInspectorOff,
  ensureInspectorOn,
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

const port = Number(process.argv[2] ?? "55555");
const hostCopyPath = new URL("../origin-vite-host/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const steadyHostHeading = "steady originjs vite federation host heading 2026-06-05";
const updatedHostHeading = "updated originjs vite dev host provider heading 2026-06-05";
const steadyRemoteHeading = "steady originjs vite federation remote heading 2026-06-05";
const providerAction = "Steady OriginJS Vite federation provider action 2026-06-05";
const providerFrameLabel = "OriginJS Vite federation provider iframe";
const providerPopupOpen = "Steady OriginJS Vite federation provider popup open 2026-06-05";
const hostSourceMapSecret = "origin-vite-host-source-map-secret-durable";
const remoteSourceMapSecret = "origin-vite-remote-source-map-secret-durable";
const originProviderFrameClientSecret = `origin-vite-provider-frame-client-secret-${backendPort}`;

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function redactUrl(value) {
  return String(value || "")
    .replaceAll(originProviderFrameClientSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.requestWillBeSent" && event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") {
        return false;
      }
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`) || url.includes(`:${backendPort}`);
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
  throw new Error(`OriginJS Vite provider popup target not found at ${popupPrefix}`);
}

async function waitForReady(page) {
  await page.waitFor(`document.querySelector("#origin-vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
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
    return {
      bodyHasBackendProviderFrameSecret: bodyText.includes(${JSON.stringify(backendProviderFrameSecret)}),
      bodyHasBackendProviderPopupSecret: bodyText.includes(${JSON.stringify(backendProviderPopupSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasProviderFrameClientSecret: bodyText.includes(${JSON.stringify(originProviderFrameClientSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      frameLabel: frame?.getAttribute("aria-label") || "",
      frameSrc: frame?.src || "",
      frameSrcHasClientSecret: frame?.src?.includes(${JSON.stringify(originProviderFrameClientSecret)}) === true,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostBackend: document.querySelector("#origin-vite-host-backend")?.innerText || "",
      hostHeading: document.querySelector("#origin-vite-host-heading")?.innerText || "",
      hostSocket: document.querySelector("#origin-vite-host-socket")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      providerAction: document.querySelector("#origin-vite-remote-provider-action")?.innerText || "",
      providerFrameStatus: document.querySelector("#origin-vite-remote-provider-frame-status")?.innerText || "",
      providerPopupOpen: document.querySelector("#origin-vite-remote-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText || "",
      remoteBackend: document.querySelector("#origin-vite-remote-backend")?.innerText || "",
      remoteHeading: document.querySelector("#origin-vite-remote-heading")?.innerText || "",
      title: document.title,
      url: location.href
    };
  })()`);
}

function assertRuntime(runtime, label, { expectPopupComplete }) {
  if (!runtime.title.endsWith("OriginJS Vite Federation Host Smoke")) {
    throw new Error(`Unexpected OriginJS Vite dev-host title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.providerAction !== providerAction ||
    runtime.providerPopupOpen !== providerPopupOpen ||
    runtime.frameLabel !== providerFrameLabel ||
    runtime.providerFrameStatus !== "real backend federation provider iframe" ||
    runtime.hostBackend !== "real backend federation host profile" ||
    runtime.remoteBackend !== "real backend federation remote profile" ||
    runtime.hostSocket !== "real backend federation websocket"
  ) {
    throw new Error(`OriginJS Vite dev-host runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && runtime.providerPopupStatus !== "real backend federation provider popup") {
    throw new Error(`OriginJS Vite dev-host provider popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.frameSrcHasClientSecret) {
    throw new Error(`OriginJS Vite dev-host provider iframe src missing credential-shaped param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendProviderFrameSecret ||
    runtime.bodyHasBackendProviderPopupSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasProviderFrameClientSecret ||
    runtime.bodyHasRemoteSourceMapSecret
  ) {
    throw new Error(`OriginJS Vite dev-host leaked backend/source-map/provider sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`OriginJS Vite dev-host overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function openAndCompleteProviderPopup(page) {
  const openButton = await targetRect(page, "#origin-vite-remote-provider-popup-open");
  if (!openButton) throw new Error("OriginJS Vite provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText === "originjs vite provider popup opened"`, 5000);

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
    throw new Error(`OriginJS Vite provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("OriginJS Vite provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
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
    `OriginJS Vite dev-host inspector did not arm before selection: ${JSON.stringify(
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

function writeUpdatedHostCopy() {
  if (!originalHostCopy.includes(steadyHostHeading)) throw new Error(`OriginJS Vite host copy missing ${steadyHostHeading}`);
  writeFileSync(hostCopyPath, originalHostCopy.replace(steadyHostHeading, updatedHostHeading));
}

try {
  const page = await connectPreview(port);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?origin-vite-dev-provider-auth=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "origin-vite-dev-provider-auth" });
  await waitForReady(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial", { expectPopupComplete: false });

  writeUpdatedHostCopy();
  await page.waitFor(`document.querySelector("#origin-vite-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  writeFileSync(hostCopyPath, originalHostCopy);
  await page.waitFor(`document.querySelector("#origin-vite-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await waitForReady(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after host hmr", { expectPopupComplete: false });

  const popupResult = await openAndCompleteProviderPopup(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after popup", { expectPopupComplete: true });

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: providerAction, selector: "#origin-vite-remote-provider-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#origin-vite-remote-provider-frame-status" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation provider popup", selector: "#origin-vite-remote-provider-popup-status" });
  await prepareInspectorForSelection(page);
  const frameSelection = await selectAndAssertFresh(page, { expectedText: providerFrameLabel, selector: "#origin-vite-remote-provider-frame" });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0) {
    throw new Error(`OriginJS Vite dev-host selected XML leaked known secrets: ${JSON.stringify(store, null, 2)}`);
  }
  if (
    store.allXml.includes("Provider iframe action 2026-06-05") ||
    store.allXml.includes("mf-provider-frame-secret") ||
    store.allXml.includes("mf-provider-popup-secret") ||
    store.allXml.includes(originProviderFrameClientSecret)
  ) {
    throw new Error(`OriginJS Vite dev-host selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
  }
  if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
    throw new Error(`OriginJS Vite dev-host selected XML did not redact credential-shaped iframe src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes("/origin-vite-host-hmr"))) {
    throw new Error(`OriginJS Vite dev-host HMR socket was not bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}`))) {
    throw new Error(`OriginJS Vite built remote unexpectedly opened a dev HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=origin-vite-host`)) {
    throw new Error(`OriginJS Vite dev-host backend WebSocket was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `http://127.0.0.1:${remotePort}/assets/remoteEntry.js`)) {
    throw new Error(`OriginJS Vite dev-host did not load built remoteEntry.js from remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${backendUrl}/oauth/provider-frame`))) {
    throw new Error(`OriginJS Vite dev-host provider iframe request missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (!popupResult.popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`)) {
    throw new Error(`OriginJS Vite dev-host provider popup request did not stay on backend target: ${JSON.stringify(popupResult, null, 2)}`);
  }

  page.close();
  console.log(
    JSON.stringify(
      {
        frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
        hostPort,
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
  writeFileSync(hostCopyPath, originalHostCopy);
}
