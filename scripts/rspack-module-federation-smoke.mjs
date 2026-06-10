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
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const hostCopyPath = new URL("../rspack-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../rspack-remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady rspack host heading 2026-06-05";
const steadyRemoteHeading = "steady rspack remote heading 2026-06-05";
const updatedHostHeading = "updated rspack host heading 2026-06-05";
const updatedRemoteHeading = "updated rspack remote heading 2026-06-05";
const hostSourceMapSecret = "rspack-host-source-map-secret-durable";
const remoteSourceMapSecret = "rspack-remote-source-map-secret-durable";

function writeUpdated(path, original, from, to) {
  if (!original.includes(from)) throw new Error(`Fixture copy did not contain ${from}`);
  writeFileSync(path, original.replace(from, to));
}

function summarizeSockets(events) {
  return events
    .filter((event) => event.method === "Network.webSocketCreated")
    .map((event) => ({ url: event.params.url }));
}

async function waitForReady(page) {
  await page.waitFor(`document.querySelector("#rspack-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#rspack-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#rspack-host-backend")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#rspack-remote-backend")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#rspack-host-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

function assertRuntime(runtime, label) {
  if (!runtime.title.endsWith("Rspack Module Federation Host Smoke")) {
    throw new Error(`Unexpected title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyText.includes(backendHostSecret) ||
    runtime.bodyText.includes(backendRemoteSecret) ||
    runtime.bodyText.includes(hostSourceMapSecret) ||
    runtime.bodyText.includes(remoteSourceMapSecret)
  ) {
    throw new Error(`Rspack runtime leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostBackend: document.querySelector("#rspack-host-backend")?.innerText || "",
    hostHeading: document.querySelector("#rspack-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#rspack-host-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteBackend: document.querySelector("#rspack-remote-backend")?.innerText || "",
    remoteHeading: document.querySelector("#rspack-remote-heading")?.innerText || "",
    title: document.title,
    url: location.href
  }))()`);
}

try {
  const page = await connectPreview(port);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?rspack=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "rspack-mf" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  const sockets = summarizeSockets(page.events);
  const hostHmrSocket = sockets.find((event) => event.url.includes("desktop.enhancelabs.ai") && event.url.includes("/rspack-host-hmr"));
  if (!hostHmrSocket) {
    throw new Error(`Rspack host HMR socket was not bridged through Enhance: ${JSON.stringify(sockets, null, 2)}`);
  }
  const remoteHmrSocket = sockets.find((event) => event.url.includes(`:${remotePort}/rspack-remote-hmr`));
  if (!remoteHmrSocket) {
    throw new Error(`Rspack remote HMR socket was not direct on the remote port: ${JSON.stringify(sockets, null, 2)}`);
  }
  if (sockets.some((event) => event.url.includes("desktop.enhancelabs.ai") && event.url.includes("/rspack-remote-hmr"))) {
    throw new Error(`Rspack remote HMR socket was incorrectly bridged: ${JSON.stringify(sockets, null, 2)}`);
  }
  if (!sockets.some((event) => event.url === `ws://localhost:${backendPort}/socket?scope=rspack-host`)) {
    throw new Error(`Backend WebSocket did not stay direct on backend port ${backendPort}: ${JSON.stringify(sockets, null, 2)}`);
  }

  writeUpdated(hostCopyPath, originalHostCopy, steadyHostHeading, updatedHostHeading);
  await page.waitFor(`document.querySelector("#rspack-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  writeFileSync(hostCopyPath, originalHostCopy);
  await page.waitFor(`document.querySelector("#rspack-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);

  writeUpdated(remoteCopyPath, originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading);
  await page.waitFor(`document.querySelector("#rspack-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 25000);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  await page.waitFor(`document.querySelector("#rspack-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);

  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#rspack-host-heading" });
  await selectAndAssertFresh(page, { expectedText: "Steady rspack remote action 2026-06-05", selector: "#rspack-remote-action" });
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#rspack-remote-backend" });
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
    throw new Error(`Rspack selected XML leaked backend/source-map sentinels: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes(steadyHostHeading) || !store.allXml.includes("Steady rspack remote action 2026-06-05")) {
    throw new Error(`Rspack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }

  page.close();
  console.log(
    JSON.stringify(
      {
        backendUrl,
        hostPort,
        remotePort,
        runtime,
        sockets,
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
