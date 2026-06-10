import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendRemoteSecret,
  backendUrl,
  backendWidgetSecret,
  clearComposer,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const hostCopyPath = new URL("../runtime-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady runtime federation host heading 2026-06-05";
const updatedHostHeading = "updated runtime federation host heading 2026-06-05";
const steadyRemoteHeading = currentRemoteCopy.heading;
const updatedRemoteHeading = "runtime-loaded federation remote heading 2026-06-05";
const runtimeHostSourceMapSecret = "source-map-only-federation-runtime-host-secret-durable";

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "BACKEND_PORT", port: Number(new URL(backendUrl).port) },
  ],
});

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return (
        event.method === "Network.webSocketCreated" ||
        url.includes(`:${hostPort}`) ||
        url.includes(`:${remotePort}`) ||
        url.includes(`:${widgetPort}`) ||
        url.includes(`:${new URL(backendUrl).port}`)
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
        type: event.params.type,
      };
    });
}

function writeUpdated(path, original, from, to) {
  if (!original.includes(from)) throw new Error(`Fixture copy did not contain ${from}`);
  writeFileSync(path, original.replace(from, to));
}

async function waitForReady(page, expectedHostHeading = steadyHostHeading, expectedRemoteHeading = steadyRemoteHeading) {
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(expectedHostHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-profile")?.innerText === "real backend federation host profile"`, 25000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemoteHeading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowAction)}`, 25000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 25000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#mf-runtime-host-action")?.innerText || "",
    hostBackend: document.querySelector("#mf-runtime-host-backend-profile")?.innerText || "",
    hostHeading: document.querySelector("#mf-runtime-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#mf-runtime-host-backend-socket")?.innerText || "",
    loadRecords: window.__MF_RUNTIME_HOST_LOADS__ || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteBackend: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remoteScript: document.querySelector("script[src*=':${remotePort}/remoteEntry.js']")?.src || "",
    title: document.title,
    widgetBackend: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetScript: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || "",
    url: location.href
  }))()`);
}

function assertRuntime(runtime, label) {
  if (!runtime.title.endsWith("Runtime Module Federation Host Smoke")) {
    throw new Error(`Unexpected runtime host title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Runtime host overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetScript !== `http://127.0.0.1:${widgetPort}/remoteEntry.js`) {
    throw new Error(`Runtime nested widget entry did not load from configured widget origin during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.loadRecords.some((record) => record.status === "loaded" && record.url === `http://127.0.0.1:${remotePort}/remoteEntry.js`)) {
    throw new Error(`Runtime host did not record loaded remote entry during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyText.includes(backendHostSecret) ||
    runtime.bodyText.includes(backendRemoteSecret) ||
    runtime.bodyText.includes(backendWidgetSecret) ||
    runtime.bodyText.includes(hostSourceMapSecret) ||
    runtime.bodyText.includes(remoteSourceMapSecret) ||
    runtime.bodyText.includes(widgetSourceMapSecret) ||
    runtime.bodyText.includes(runtimeHostSourceMapSecret)
  ) {
    throw new Error(`Runtime host leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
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
  throw new Error("Runtime host inspector did not arm before selection");
}

let page;

try {
  page = await connectPreview(port);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?runtime-tools=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "runtime-tools-mf" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  writeUpdated(hostCopyPath, originalHostCopy, steadyHostHeading, updatedHostHeading);
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 25000);
  writeFileSync(hostCopyPath, originalHostCopy);
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 25000);

  let remoteHotUpdated = false;
  writeUpdated(remoteCopyPath, originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading);
  try {
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 8000);
    remoteHotUpdated = true;
  } catch {
    await page.evaluate("location.reload()");
    await waitForReady(page, steadyHostHeading, updatedRemoteHeading);
  }
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  if (remoteHotUpdated) {
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 25000);
  } else {
    await page.evaluate("location.reload()");
    await waitForReady(page);
  }

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#mf-runtime-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.action, selector: "#mf-remote-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
  await prepareInspectorForSelection(page);
  await selectShadowAndAssertFresh(page, {
    expectedText: currentWidgetCopy.shadowAction,
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-action",
  });
  await ensureInspectorOff(page);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after hmr and selection");

  const store = await storeSummary(page);
  if (
    store.allXml.includes(backendHostSecret) ||
    store.allXml.includes(backendRemoteSecret) ||
    store.allXml.includes(backendWidgetSecret) ||
    store.allXml.includes(hostSourceMapSecret) ||
    store.allXml.includes(remoteSourceMapSecret) ||
    store.allXml.includes(widgetSourceMapSecret) ||
    store.allXml.includes(runtimeHostSourceMapSecret)
  ) {
    throw new Error(`Runtime host selected XML leaked backend/source-map sentinels: ${JSON.stringify(store, null, 2)}`);
  }
  if (
    !store.allXml.includes(steadyHostHeading) ||
    !store.allXml.includes(currentRemoteCopy.action) ||
    !store.allXml.includes(currentWidgetCopy.shadowAction)
  ) {
    throw new Error(`Runtime host selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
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
    throw new Error(`Runtime host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Runtime remote HMR socket did not stay direct on remote port ${remotePort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${widgetPort}/ws`))) {
    throw new Error(`Runtime widget HMR socket did not stay direct on widget port ${widgetPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(new URL(backendUrl).host))) {
    throw new Error(`Runtime backend WebSocket was not direct on backend port: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Runtime remote socket was incorrectly bridged: ${JSON.stringify(network, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        hostPort,
        network,
        remoteHotUpdated,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
        widgetPort,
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
