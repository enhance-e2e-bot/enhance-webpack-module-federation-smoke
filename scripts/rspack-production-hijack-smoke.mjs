import { readdirSync, readFileSync, writeFileSync } from "node:fs";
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
  hostDevUrl,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  remoteLoopbackUrl,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostDistPath = new URL("../rspack-host/dist/", import.meta.url);
const hostCopyPath = new URL("../rspack-host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../rspack-host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../rspack-remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../rspack-remote/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");

const steadyHostHeading = "steady rspack host heading 2026-06-05";
const steadyHostAction = "Steady rspack host action 2026-06-05";
const steadyRemoteHeading = "steady rspack remote heading 2026-06-05";
const steadyRemoteAction = "Steady rspack remote action 2026-06-05";
const updatedHostHeading = "updated rspack production-hijack host heading 2026-06-05";
const updatedHostAction = "Updated rspack production-hijack host action 2026-06-05";
const updatedRemoteHeading = "updated rspack production-hijack remote heading 2026-06-05";
const updatedRemoteAction = "Updated rspack production-hijack remote action 2026-06-05";
const hostSourceMapSecret = "rspack-host-source-map-secret-durable";
const remoteSourceMapSecret = "rspack-remote-source-map-secret-durable";
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/rspack-host-hmr";
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/rspack-remote-hmr";
const updatedRootBackground = "rgb(247, 240, 232)";
const updatedHostBorder = "rgb(96, 125, 139)";
const updatedRemoteBorder = "rgb(128, 93, 145)";

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Rspack fixture source did not contain ${label}: ${from}`);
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
      replaceRequired(originalHostStyles, "#f5f7f2", "#f7f0e8", "host background"),
      "#b9c5d2",
      "#607d8b",
      "host border"
    )
  );
}

function writeUpdatedRemoteSource() {
  writeFileSync(
    remoteCopyPath,
    replaceRequired(
      replaceRequired(originalRemoteCopy, steadyRemoteHeading, updatedRemoteHeading, "remote heading"),
      steadyRemoteAction,
      updatedRemoteAction,
      "remote action"
    )
  );
  writeFileSync(remoteStylesPath, replaceRequired(originalRemoteStyles, "#92a85d", "#805d91", "remote border"));
}

function restoreSources() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
}

function scriptSourcesFromHtml(html) {
  return [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map((match) => match[1]);
}

async function readDirectProductionBundle(label) {
  const response = await fetch(`${hostUrl}/?rspack-prod-control=${Date.now()}`, { cache: "no-store" });
  const rawHostCsp = response.headers.get("content-security-policy") ?? "";
  const html = await response.text();
  if (!rawHostCsp || rawHostCsp.includes("overlay.localhost") || rawHostCsp.includes("desktop.enhancelabs.ai")) {
    throw new Error(`Raw Rspack production host CSP was not restrictive during ${label}: ${rawHostCsp}`);
  }
  const scriptSources = scriptSourcesFromHtml(html);
  if (scriptSources.length === 0) throw new Error(`Raw Rspack production host had no script sources during ${label}`);
  const chunkSources = readdirSync(hostDistPath)
    .filter((name) => name.endsWith(".js"))
    .filter((name) => !scriptSources.includes(name));
  const bundles = await Promise.all(
    [...scriptSources, ...chunkSources].map(async (src) => {
      const url = new URL(src, hostUrl).toString();
      const bundleResponse = await fetch(url, { cache: "no-store" });
      return { status: bundleResponse.status, text: await bundleResponse.text(), url };
    })
  );
  const combined = bundles.map((bundle) => bundle.text).join("\n");
  if (bundles.some((bundle) => bundle.status !== 200)) {
    throw new Error(`Raw Rspack production bundle fetch failed during ${label}: ${JSON.stringify(bundles.map(({ status, url }) => ({ status, url })))}`);
  }
  if (!combined.includes(steadyHostHeading) || !combined.includes(steadyHostAction)) {
    throw new Error(`Raw Rspack production bundle missed steady host copy during ${label}`);
  }
  if (
    combined.includes(updatedHostHeading) ||
    combined.includes(updatedHostAction) ||
    combined.includes(updatedRemoteHeading) ||
    combined.includes(updatedRemoteAction)
  ) {
    throw new Error(`Raw Rspack production bundle reflected editable dev source during ${label}`);
  }
  return { rawHostCsp, scriptUrls: bundles.map((bundle) => bundle.url) };
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method !== "Network.responseReceived" && event.method !== "Network.loadingFailed") return false;
      const url = event.params.response?.url || "";
      return url.includes(`:${browserPort}`) || url.includes(`:${hostPort}`) || url.includes(`:${remotePort}`) || url.includes(`:${backendPort}`);
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.loadingFailed") {
        return {
          errorText: event.params.errorText,
          method: event.method,
          requestId: event.params.requestId,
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

async function waitForReady(page, expected = {}) {
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  const hostAction = expected.hostAction ?? steadyHostAction;
  const remoteHeading = expected.remoteHeading ?? steadyRemoteHeading;
  const remoteAction = expected.remoteAction ?? steadyRemoteAction;
  await page.waitFor(`document.querySelector("#rspack-host-heading")?.innerText === ${JSON.stringify(hostHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#rspack-host-action")?.innerText === ${JSON.stringify(hostAction)}`, 30000);
  await page.waitFor(`document.querySelector("#rspack-remote-heading")?.innerText === ${JSON.stringify(remoteHeading)}`, 30000);
  await page.waitFor(`document.querySelector("#rspack-remote-action")?.innerText === ${JSON.stringify(remoteAction)}`, 30000);
  await page.waitFor(`document.querySelector("#rspack-host-backend")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#rspack-remote-backend")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#rspack-host-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#rspack-host-action")?.innerText || "",
    hostBackend: document.querySelector("#rspack-host-backend")?.innerText || "",
    hostBorder: getComputedStyle(document.querySelector(".rspack-band")).borderTopColor,
    hostHeading: document.querySelector("#rspack-host-heading")?.innerText || "",
    hostSocket: document.querySelector("#rspack-host-socket")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#rspack-remote-action")?.innerText || "",
    remoteBackend: document.querySelector("#rspack-remote-backend")?.innerText || "",
    remoteBorder: getComputedStyle(document.querySelector(".rspack-remote-panel")).borderTopColor,
    remoteHeading: document.querySelector("#rspack-remote-heading")?.innerText || "",
    rootBackground: getComputedStyle(document.body).backgroundColor,
    title: document.title,
    url: location.href
  }))()`);
}

function assertRuntime(runtime, label, expected = {}) {
  const hostHeading = expected.hostHeading ?? steadyHostHeading;
  const hostAction = expected.hostAction ?? steadyHostAction;
  const remoteHeading = expected.remoteHeading ?? steadyRemoteHeading;
  const remoteAction = expected.remoteAction ?? steadyRemoteAction;
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Rspack production-hijack preview URL was not the browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.title.endsWith("Rspack Module Federation Host Smoke")) {
    throw new Error(`Unexpected Rspack production-hijack title during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== hostHeading ||
    runtime.hostAction !== hostAction ||
    runtime.remoteHeading !== remoteHeading ||
    runtime.remoteAction !== remoteAction
  ) {
    throw new Error(`Rspack production-hijack rendered copy was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackend !== "real backend federation host profile" ||
    runtime.remoteBackend !== "real backend federation remote profile" ||
    runtime.hostSocket !== "real backend federation websocket"
  ) {
    throw new Error(`Rspack production-hijack backend state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Rspack production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const secret of [backendHostSecret, backendRemoteSecret, hostSourceMapSecret, remoteSourceMapSecret]) {
    if (runtime.bodyText.includes(secret)) {
      throw new Error(`Rspack production-hijack leaked ${secret} during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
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
  throw new Error("Rspack production-hijack inspector did not arm before selection");
}

const page = await connectPreview(previewCdpPort);
try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const directBeforeEdit = await readDirectProductionBundle("before source edits");
  const remoteEntryStatus = await fetch(`${remoteLoopbackUrl}/remoteEntry.js`, { cache: "no-store" }).then((response) => response.status);
  if (remoteEntryStatus !== 200) {
    throw new Error(`Rspack production-hijack remoteEntry.js returned ${remoteEntryStatus}`);
  }

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?rspack-production-hijack=${Date.now()}`)}`);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForReady(page);
  await clearOverlaySessionStores(page);
  await startFreshOverlaySession(page, { name: "rspack-production-hijack" });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial managed preview");

  writeUpdatedHostSource();
  await waitForReady(page, { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after host source edit", { hostAction: updatedHostAction, hostHeading: updatedHostHeading });
  if (runtime.rootBackground !== updatedRootBackground || runtime.hostBorder !== updatedHostBorder) {
    throw new Error(`Rspack production-hijack host CSS did not update: ${JSON.stringify(runtime, null, 2)}`);
  }

  writeUpdatedRemoteSource();
  await waitForReady(page, {
    hostAction: updatedHostAction,
    hostHeading: updatedHostHeading,
    remoteAction: updatedRemoteAction,
    remoteHeading: updatedRemoteHeading,
  });
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after remote source edit", {
    hostAction: updatedHostAction,
    hostHeading: updatedHostHeading,
    remoteAction: updatedRemoteAction,
    remoteHeading: updatedRemoteHeading,
  });
  if (runtime.remoteBorder !== updatedRemoteBorder) {
    throw new Error(`Rspack production-hijack remote CSS did not update: ${JSON.stringify(runtime, null, 2)}`);
  }

  const directAfterEdit = await readDirectProductionBundle("after source edits");

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedHostHeading, selector: "#rspack-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: updatedRemoteAction, selector: "#rspack-remote-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#rspack-remote-backend" });
  await ensureInspectorOff(page);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after selection", {
    hostAction: updatedHostAction,
    hostHeading: updatedHostHeading,
    remoteAction: updatedRemoteAction,
    remoteHeading: updatedRemoteHeading,
  });

  const store = await storeSummary(page);
  for (const secret of [backendHostSecret, backendRemoteSecret, hostSourceMapSecret, remoteSourceMapSecret]) {
    if (store.allXml.includes(secret)) {
      throw new Error(`Rspack production-hijack selected XML leaked ${secret}: ${JSON.stringify(store, null, 2)}`);
    }
  }
  if (!store.allXml.includes(updatedHostHeading) || !store.allXml.includes(updatedRemoteAction)) {
    throw new Error(`Rspack production-hijack selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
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
    throw new Error(`Rspack production-hijack host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${hostPort}${hostHmrPath}`))) {
    throw new Error(`Rspack production-hijack opened a direct host HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}${remoteHmrPath}`))) {
    throw new Error(`Rspack production-hijack remote HMR socket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(remoteHmrPath))) {
    throw new Error(`Rspack production-hijack remote HMR socket was incorrectly bridged: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${backendUrl.replace("http://", "ws://")}/socket?scope=rspack-host`)) {
    throw new Error(`Rspack production-hijack backend WebSocket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}/remoteEntry.js`) && event.status === 200)) {
    throw new Error(`Rspack production-hijack remoteEntry.js did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.loadingFailed")) {
    throw new Error(`Rspack production-hijack had failed host/remote/backend network events: ${JSON.stringify(network, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        backendUrl,
        browserPort,
        directAfterEdit,
        directBeforeEdit,
        hostDevUrl,
        hostHmrPath,
        hostPort,
        hostUrl,
        network,
        remoteEntryStatus,
        remoteHmrPath,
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
