import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendRemoteSecret,
  backendUrl,
  backendWidgetSecret,
  browserPort,
  clearComposer,
  connectPreview,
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

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../runtime-host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const steadyHostHeading = "steady runtime federation host heading 2026-06-05";
const steadyHostAction = "Steady runtime federation host action 2026-06-05";
const updatedHostHeading = "updated runtime production federation host heading 2026-06-06";
const updatedHostAction = "Updated runtime production federation host action 2026-06-06";
const steadyRemoteHeading = currentRemoteCopy.heading;
const steadyRemoteAction = currentRemoteCopy.action;
const updatedRemoteHeading = "runtime production federation remote heading 2026-06-06";
const updatedRemoteAction = "Runtime production federation remote action 2026-06-06";
const runtimeHostSourceMapSecret = "source-map-only-federation-runtime-host-secret-durable";
const remoteAliasPath = normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf");

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostSource() {
  let next = originalHostCopy;
  next = replaceRequired(next, steadyHostHeading, updatedHostHeading, "runtime host heading");
  next = replaceRequired(next, steadyHostAction, updatedHostAction, "runtime host action");
  writeFileSync(hostCopyPath, next);
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
}

function writeUpdatedRemoteSource() {
  let next = originalRemoteCopy;
  next = replaceRequired(next, steadyRemoteHeading, updatedRemoteHeading, "runtime remote heading");
  next = replaceRequired(next, steadyRemoteAction, updatedRemoteAction, "runtime remote action");
  writeFileSync(remoteCopyPath, next);
}

function restoreRemoteSource() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-runtime-host-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) {
    throw new Error(`Raw runtime production host returned ${response.status}: ${html.slice(0, 300)}`);
  }
  if (!html.includes("Runtime Module Federation Host Smoke")) {
    throw new Error(`Raw runtime production host did not serve the runtime host HTML: ${html.slice(0, 300)}`);
  }
  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-runtime-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasSteadyHostHeading: body.includes(steadyHostHeading),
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

async function fetchRawProductionRemoteEntryControl() {
  const url = `${hostUrl}${remoteAliasPath}/remoteEntry.js`;
  const response = await fetch(appendCacheBust(url, "raw-runtime-remote-entry-control"), { cache: "no-store" });
  const body = await response.arrayBuffer();
  return {
    hash: hash(Buffer.from(body)),
    status: response.status,
    url,
  };
}

function assertRawHostUnchanged(before, after, label) {
  if (before.htmlHash !== after.htmlHash) {
    throw new Error(`Raw runtime production host HTML changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (before.scripts.length === 0 || after.scripts.length === 0) {
    throw new Error(`Raw runtime production host scripts missing during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw runtime production host script hashes changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostHeading)) {
    throw new Error(`Raw runtime production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function assertRawRemoteEntryUnchanged(before, after, label) {
  if (before.status !== 200 || after.status !== 200 || before.hash !== after.hash) {
    throw new Error(`Raw runtime production remote entry changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
}

function managedPreviewUrl() {
  const url = new URL(`${hostUrl}/`);
  url.searchParams.set("runtime-tools-production-hijack", String(Date.now()));
  return url.toString();
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  const shouldIncludeUrl = (url) =>
    url.includes("desktop.enhancelabs.ai") ||
    url.includes(remoteAliasPath) ||
    url.includes(`:${browserPort}`) ||
    url.includes(`:${hostPort}`) ||
    url.includes(`:${remotePort}`) ||
    url.includes(`:${widgetPort}`) ||
    url.includes(`:${backendPort}`);

  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return shouldIncludeUrl(event.params.request.url);
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return shouldIncludeUrl(event.params.response.url);
      }
      if (event.method === "Network.loadingFailed") return shouldIncludeUrl(requestUrls.get(event.params.requestId) || "");
      return false;
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return {
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: event.params.request.url,
        };
      }
      if (event.method === "Network.loadingFailed") {
        return {
          errorText: event.params.errorText,
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: requestUrls.get(event.params.requestId) || "",
        };
      }
      return {
        method: event.method,
        requestId: event.params.requestId,
        status: event.params.response.status,
        type: event.params.type,
        url: event.params.response.url,
      };
    });
}

async function waitForReady(page, expectedHostHeading = steadyHostHeading, expectedRemoteHeading = steadyRemoteHeading) {
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(expectedHostHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemoteHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowAction)}`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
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
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackend: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remoteScript: document.querySelector("script[src*=':${remotePort}/remoteEntry.js']")?.src || "",
    title: document.title,
    url: location.href,
    widgetBackend: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetScript: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || ""
  }))()`);
}

function assertRuntime(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Runtime production-hijack preview escaped the browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.title.endsWith("Runtime Module Federation Host Smoke")) {
    throw new Error(`Unexpected runtime production-hijack title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Runtime production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetScript !== `http://127.0.0.1:${widgetPort}/remoteEntry.js`) {
    throw new Error(`Runtime production-hijack widget entry did not load from editable widget origin during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.loadRecords.some((record) => record.status === "loaded" && record.url === `http://127.0.0.1:${remotePort}/remoteEntry.js`)) {
    throw new Error(`Runtime production-hijack remote entry did not load from editable remote origin during ${label}: ${JSON.stringify(runtime, null, 2)}`);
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
    throw new Error(`Runtime production-hijack body leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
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
  throw new Error("Runtime production-hijack inspector did not arm before selection");
}

let page;

try {
  const rawHostBefore = await fetchRawProductionHostControl();
  const rawRemoteBefore = await fetchRawProductionRemoteEntryControl();

  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(managedPreviewUrl())}`);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "runtime-tools-production-hijack-mf" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial");

  writeUpdatedHostSource();
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(updatedHostHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-action")?.innerText === ${JSON.stringify(updatedHostAction)}`, 30000);
  const rawHostAfterHostEdit = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterHostEdit, "host edit");

  restoreHostSource();
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText === ${JSON.stringify(steadyHostHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-action")?.innerText === ${JSON.stringify(steadyHostAction)}`, 30000);

  writeUpdatedRemoteSource();
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(updatedRemoteHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(updatedRemoteAction)}`, 30000);
  const rawRemoteAfterRemoteEdit = await fetchRawProductionRemoteEntryControl();
  assertRawRemoteEntryUnchanged(rawRemoteBefore, rawRemoteAfterRemoteEdit, "remote edit");

  restoreRemoteSource();
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(steadyRemoteHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(steadyRemoteAction)}`, 30000);

  const rawHostAfterAllEdits = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterAllEdits, "all edits restored");

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: steadyHostHeading, selector: "#mf-runtime-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: steadyRemoteAction, selector: "#mf-remote-action" });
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
  assertRuntime(runtime, "after source edits and selection");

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
    throw new Error(`Runtime production-hijack selected XML leaked backend/source-map sentinels: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes(steadyHostHeading) || !store.allXml.includes(steadyRemoteAction) || !store.allXml.includes(currentWidgetCopy.shadowAction)) {
    throw new Error(`Runtime production-hijack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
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
    throw new Error(`Runtime production-hijack host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Runtime production-hijack remote HMR socket did not stay direct on remote port ${remotePort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${widgetPort}/ws`))) {
    throw new Error(`Runtime production-hijack widget HMR socket did not stay direct on widget port ${widgetPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(new URL(backendUrl).host))) {
    throw new Error(`Runtime production-hijack backend WebSocket was not direct on backend port ${backendPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && (event.url.includes(`:${browserPort}`) || event.url.includes(`:${hostPort}`)))) {
    throw new Error(`Runtime production-hijack host hot-update request was missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Runtime production-hijack remote hot-update request was missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Runtime production-hijack remote socket was incorrectly bridged: ${JSON.stringify(network, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        browserPort,
        hostDevUrl,
        hostPort,
        network,
        rawHostBefore,
        rawHostAfterAllEdits,
        rawRemoteBefore,
        rawRemoteAfterRemoteEdit,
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
  restoreHostSource();
  restoreRemoteSource();
}
