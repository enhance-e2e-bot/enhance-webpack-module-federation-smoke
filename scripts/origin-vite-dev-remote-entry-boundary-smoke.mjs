import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendRemoteSecret,
  backendUrl,
  browserPort,
  clearComposer,
  clearOverlaySessionStores,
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

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../origin-vite-host/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const steadyHostHeading = "steady originjs vite federation host heading 2026-06-05";
const steadyHostAction = "Steady OriginJS Vite federation host action 2026-06-05";
const updatedHostHeading = "updated originjs vite dev remote boundary host heading 2026-06-06";
const updatedHostAction = "Updated OriginJS Vite dev remote boundary host action 2026-06-06";
const hostSourceMapSecret = "origin-vite-host-source-map-secret-durable";
const remoteSourceMapSecret = "origin-vite-remote-source-map-secret-durable";
const runtimeSecrets = [backendHostSecret, backendRemoteSecret, hostSourceMapSecret, remoteSourceMapSecret];
const expectedRemoteEntryUrl = `http://127.0.0.1:${remotePort}/assets/remoteEntry.js`;

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`OriginJS Vite fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostCopy() {
  writeFileSync(
    hostCopyPath,
    replaceRequired(
      replaceRequired(originalHostCopy, steadyHostHeading, updatedHostHeading, "host heading"),
      steadyHostAction,
      updatedHostAction,
      "host action"
    )
  );
}

function restoreHostCopy() {
  writeFileSync(hostCopyPath, originalHostCopy);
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

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.requestWillBeSent" && event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") {
        return false;
      }
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return url.includes(`:${browserPort}`) || url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`);
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return {
          method: event.method,
          type: event.params.type,
          url: event.params.request.url,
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
        contentType: responseHeader(event.params.response, "Content-Type"),
        method: event.method,
        status: event.params.response.status,
        type: event.params.type,
        url: event.params.response.url,
      };
    });
}

async function waitForBoundary(page, expected = {}) {
  const hostAction = expected.hostAction ?? steadyHostAction;
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  await page.waitFor(`document.querySelector("#origin-vite-host-heading")?.innerText === ${JSON.stringify(hostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-action")?.innerText === ${JSON.stringify(hostAction)}`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`document.querySelector("#origin-vite-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    return {
      bodyText,
      cspViolations: window.__mfCspViolations || [],
      errorAction: document.querySelector("#origin-vite-remote-error-action")?.innerText || "",
      errorDetail: document.querySelector("#origin-vite-remote-error-detail")?.innerText || "",
      errorHeading: document.querySelector("#origin-vite-remote-error-heading")?.innerText || "",
      errorPanelPresent: Boolean(document.querySelector("#origin-vite-remote-error-panel")),
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#origin-vite-host-action")?.innerText || "",
      hostBackend: document.querySelector("#origin-vite-host-backend")?.innerText || "",
      hostHeading: document.querySelector("#origin-vite-host-heading")?.innerText || "",
      hostSocket: document.querySelector("#origin-vite-host-socket")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remotePanelPresent: Boolean(document.querySelector("#origin-vite-remote-heading")),
      title: document.title,
      url: location.href,
    };
  })()`);
}

function assertRuntime(runtime, label, expected = {}) {
  const hostAction = expected.hostAction ?? steadyHostAction;
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  if (!runtime.title.endsWith("OriginJS Vite Federation Host Smoke")) {
    throw new Error(`Unexpected OriginJS Vite remote-entry boundary title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`OriginJS Vite remote-entry boundary escaped host URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAction !== hostAction ||
    runtime.hostHeading !== hostHeading ||
    runtime.hostBackend !== "real backend federation host profile" ||
    runtime.hostSocket !== "real backend federation websocket"
  ) {
    throw new Error(`OriginJS Vite remote-entry boundary host runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !runtime.errorPanelPresent ||
    runtime.remotePanelPresent ||
    runtime.errorHeading !== "Remote panel error" ||
    runtime.errorAction !== "Reload remote" ||
    !runtime.errorDetail.includes(expectedRemoteEntryUrl)
  ) {
    throw new Error(`OriginJS Vite dev remote entry did not stay scoped to the remote error panel during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`OriginJS Vite remote-entry boundary overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtimeSecrets.some((secret) => runtime.bodyText.includes(secret))) {
    throw new Error(`OriginJS Vite remote-entry boundary leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertNetwork(events) {
  const network = summarizeNetwork(events);
  const remoteEntryResponse = latestResponse(events, (event) => event.params.response.url === expectedRemoteEntryUrl);
  if (!remoteEntryResponse) {
    throw new Error(`OriginJS Vite dev remote entry response was missing: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteEntryContentType = responseHeader(remoteEntryResponse.params.response, "Content-Type").toLowerCase();
  if (remoteEntryResponse.params.response.status === 200 && /(?:javascript|ecmascript)/.test(remoteEntryContentType)) {
    throw new Error(`OriginJS Vite dev remote unexpectedly exposed a usable JS remote entry: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`OriginJS Vite remote-entry boundary host HMR socket was not bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes(`:${hostPort}`) &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`OriginJS Vite remote-entry boundary host HMR socket bypassed the bridge: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}`))) {
    throw new Error(`OriginJS Vite unsupported dev remote unexpectedly opened HMR: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://localhost:${backendPort}/socket?scope=origin-vite-host`)) {
    throw new Error(`OriginJS Vite remote-entry boundary backend WebSocket was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  return network;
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
    `OriginJS Vite remote-entry boundary inspector did not arm before selection: ${JSON.stringify(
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
  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?origin-vite-dev-remote-entry-boundary=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForBoundary(page);
  await clearOverlaySessionStores(page);
  await startFreshOverlaySession(page, { name: "origin-vite-dev-remote-entry-boundary" });
  await waitForBoundary(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  writeUpdatedHostCopy();
  await waitForBoundary(page, { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after host source edit", { hostAction: updatedHostAction, hostHeading: updatedHostHeading });

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedHostHeading, selector: "#origin-vite-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "Remote panel error", selector: "#origin-vite-remote-error-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "Reload remote", selector: "#origin-vite-remote-error-action" });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0 || runtimeSecrets.some((secret) => store.allXml.includes(secret))) {
    throw new Error(`OriginJS Vite remote-entry boundary selected XML leaked sentinels: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes(updatedHostHeading) || !store.allXml.includes("Remote panel error") || !store.allXml.includes("Reload remote")) {
    throw new Error(`OriginJS Vite remote-entry boundary selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  restoreHostCopy();
  await waitForBoundary(page);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after restore");
  const network = assertNetwork(page.events);

  console.log(
    JSON.stringify(
      {
        expectedRemoteEntryUrl,
        hostHmrPath,
        hostPort,
        network,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
      },
      null,
      2
    )
  );
} finally {
  restoreHostCopy();
  page?.close();
}
