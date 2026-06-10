import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendPort,
  backendUrl,
  browserPort,
  clearComposer,
  clearOverlaySessionStores,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  overlayButtonRect,
  remotePort,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  sveltePort,
  vanillaPort,
  vuePort,
  widgetPort,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const hostCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "generatedAction",
  "serviceWorkerAction",
  "iframeAction",
  "crossOriginFrameLabel",
  "callbackAction",
  "routeHeading",
  "routeAction",
];
const serviceWorkerOwnedText = "module federation host service worker owned response 2026-06-06";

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

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function cacheBusted(url, label) {
  const parsed = new URL(url);
  parsed.searchParams.set(label, String(Date.now()));
  return parsed.toString();
}

function managedPreviewUrl() {
  const url = new URL(`${hostUrl}/`);
  url.searchParams.set("webpack-mf-production-hijack-service-worker", String(Date.now()));
  url.searchParams.set("mfServiceWorker", "1");
  return url.toString();
}

function writeUpdatedHostSource() {
  let nextCopy = originalHostCopy;
  for (const key of hostCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentHostCopy[key], nextHostCopy[key], `host copy ${key}`);
  }

  let nextStyles = originalHostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");

  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
}

async function fetchControl(pathname, label) {
  const response = await fetch(cacheBusted(`${hostUrl}${pathname}`, label), { cache: "no-store" });
  const body = Buffer.from(await response.arrayBuffer());
  return {
    body: body.toString("utf8"),
    hash: sha256(body),
    pathname,
    status: response.status,
    url: response.url,
  };
}

async function fetchRawProductionControls(label) {
  const [html, bundle, serviceWorker] = await Promise.all([
    fetchControl("/", `${label}-html`),
    fetchControl("/host-bundle.js", `${label}-bundle`),
    fetchControl("/mf-host-sw.js", `${label}-sw`),
  ]);
  return { bundle, html, serviceWorker };
}

function assertRawProductionControls({ after, before, label }) {
  for (const key of ["html", "bundle", "serviceWorker"]) {
    if (after[key].status !== 200 || before[key].status !== 200) {
      throw new Error(`Raw production ${key} did not return 200 during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
    }
    if (after[key].hash !== before[key].hash) {
      throw new Error(`Raw production ${key} changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
    }
  }
  if (!before.html.body.includes(currentHostCopy.heading) || !before.html.body.includes(currentHostCopy.action)) {
    throw new Error(`Raw production host controls missed steady copy during ${label}`);
  }
  if (
    after.html.body.includes(nextHostCopy.heading) ||
    after.html.body.includes(nextHostCopy.serviceWorkerAction) ||
    after.bundle.body.includes(nextHostCopy.heading) ||
    after.bundle.body.includes(nextHostCopy.serviceWorkerAction)
  ) {
    throw new Error(`Raw production host controls reflected editable source during ${label}`);
  }
  if (!before.serviceWorker.body.includes(serviceWorkerOwnedText)) {
    throw new Error(`Raw production service worker control missed owned response text during ${label}`);
  }
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  const includeUrl = (url) =>
    url.includes("desktop.enhancelabs.ai") ||
    url.includes(`:${browserPort}`) ||
    url.includes(`:${hostPort}`) ||
    url.includes(`:${remotePort}`) ||
    url.includes(`:${widgetPort}`) ||
    url.includes(`:${vanillaPort}`) ||
    url.includes(`:${vuePort}`) ||
    url.includes(`:${sveltePort}`) ||
    url.includes(`:${backendPort}`);

  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return includeUrl(event.params.url);
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return includeUrl(event.params.request.url);
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return includeUrl(event.params.response.url);
      }
      if (event.method === "Network.loadingFailed") {
        return includeUrl(requestUrls.get(event.params.requestId) || "");
      }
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

async function cleanupHostServiceWorker(page) {
  await page.send("Storage.clearDataForOrigin", {
    origin: hostUrl,
    storageTypes: "service_workers,cache_storage",
  });
  await page.send("Page.navigate", { url: `${hostUrl}/?mf-sw-cleanup=${Date.now()}` });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await page.waitFor(`document.readyState === "complete"`, 10000);
}

async function waitForBase(page, expectedHost) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-host-service-worker-action")?.innerText === ${JSON.stringify(expectedHost.serviceWorkerAction)}`,
    30000
  );
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(
      currentVueCopy.action
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(
      currentSvelteCopy.action
    )}`,
    30000
  );
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-status")?.innerText === ${JSON.stringify(hostAppSocketStatus)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-origin")?.innerText === ${JSON.stringify(hostAppSocketOrigin)}`, 30000);
  await page.waitFor(`getComputedStyle(document.documentElement).backgroundColor === ${JSON.stringify(expectedHost.rootBackground)}`, 30000);
  await page.waitFor(`getComputedStyle(document.querySelector(".host-panel")).borderTopColor === ${JSON.stringify(expectedHost.hostPanelBorder)}`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function waitForServiceWorker(page) {
  await page.waitFor(`document.querySelector("#mf-host-service-worker-registration")?.innerText.startsWith("host service worker registered")`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-service-worker-controller")?.innerText === "host service worker controller present"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-service-worker-owned")?.innerText === ${JSON.stringify(serviceWorkerOwnedText)}`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(async () => {
    const ownedResponse = await fetch("/mf-sw-owned?runtime=" + Date.now(), { cache: "no-store" });
    return {
      backendUrl: ${JSON.stringify(backendUrl)},
      bodyText: document.body.innerText,
      controllerPresent: Boolean(navigator.serviceWorker?.controller),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText || "",
      hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText || "",
      hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
      hostServiceWorkerAction: document.querySelector("#mf-host-service-worker-action")?.innerText || "",
      hostServiceWorkerController: document.querySelector("#mf-host-service-worker-controller")?.innerText || "",
      hostServiceWorkerOwned: document.querySelector("#mf-host-service-worker-owned")?.innerText || "",
      hostServiceWorkerOwnedFetchHeader: ownedResponse.headers.get("X-Enhance-MF-Service-Worker") || "",
      hostServiceWorkerOwnedFetchText: await ownedResponse.text(),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      url: location.href
    };
  })()`);
}

function assertRuntime(runtime, label, expectedHost) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Webpack MF service-worker preview URL was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== expectedHost.heading ||
    runtime.hostAction !== expectedHost.action ||
    runtime.hostServiceWorkerAction !== expectedHost.serviceWorkerAction ||
    runtime.rootBackground !== expectedHost.rootBackground
  ) {
    throw new Error(`Webpack MF service-worker host state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !runtime.controllerPresent ||
    runtime.hostServiceWorkerController !== "host service worker controller present" ||
    runtime.hostServiceWorkerOwned !== serviceWorkerOwnedText ||
    runtime.hostServiceWorkerOwnedFetchText !== serviceWorkerOwnedText ||
    runtime.hostServiceWorkerOwnedFetchHeader !== "owned"
  ) {
    throw new Error(`Webpack MF service-worker control state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile"
  ) {
    throw new Error(`Webpack MF service-worker backend state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin
  ) {
    throw new Error(`Webpack MF service-worker same-origin socket state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteAction !== currentRemoteCopy.action) {
    throw new Error(`Webpack MF service-worker remote state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Webpack MF service-worker overlay/CSP state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertHostHmrNetwork({ allNetwork, hmrNetwork }) {
  if (!hmrNetwork.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url.includes("hot-update"))) {
    throw new Error(`Webpack MF service-worker host HMR missed hot-update responses: ${JSON.stringify(hmrNetwork, null, 2)}`);
  }
  if (!hmrNetwork.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${hostUrl}/`) && event.url.includes("hot-update"))) {
    throw new Error(`Webpack MF service-worker host HMR did not use browser URL hot-update paths: ${JSON.stringify(hmrNetwork, null, 2)}`);
  }
  if (hmrNetwork.some((event) => event.url.startsWith(`${hostDevUrl}/`) && event.url.includes("hot-update"))) {
    throw new Error(`Webpack MF service-worker host HMR escaped to editable dev URL: ${JSON.stringify(hmrNetwork, null, 2)}`);
  }
  if (
    !allNetwork.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath.replace(/^\//, ""))
      )
  ) {
    throw new Error(`Webpack MF service-worker host HMR bridge socket was missing: ${JSON.stringify(allNetwork, null, 2)}`);
  }
  if (!allNetwork.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://127.0.0.1:${remotePort}/ws`)) {
    throw new Error(`Webpack MF service-worker remote HMR socket did not stay direct: ${JSON.stringify(allNetwork, null, 2)}`);
  }
}

async function ordinaryReload(page, label) {
  const timeOrigin = await page.evaluate("performance.timeOrigin");
  await page.evaluate("location.reload()");
  await page.waitFor(`performance.timeOrigin !== ${JSON.stringify(timeOrigin)}`, 15000);
  await page.waitFor(`document.readyState === "complete"`, 10000);
  await waitForBase(page, currentHostCopy);
  await waitForServiceWorker(page);
  const runtime = await readRuntime(page);
  assertRuntime(runtime, label, currentHostCopy);
  return runtime;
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
  throw new Error("Webpack MF service-worker inspector did not arm before selection");
}

const page = await connectPreview(previewCdpPort, { autoAttachWorkers: false });

try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  restoreHostSource();
  const rawBefore = await fetchRawProductionControls("before");
  await cleanupHostServiceWorker(page);

  await page.send("Page.navigate", { url: managedPreviewUrl() });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForBase(page, currentHostCopy);
  await page.waitFor(`document.querySelector("#mf-host-service-worker-registration")?.innerText.startsWith("host service worker registered")`, 30000);

  const firstReloadRuntime = await ordinaryReload(page, "first ordinary reload");

  await clearOverlaySessionStores(page);
  const session = await startFreshOverlaySession(page, { name: "webpack-mf-production-hijack-service-worker" });
  await waitForBase(page, currentHostCopy);
  await waitForServiceWorker(page);
  const sessionRuntime = await readRuntime(page);
  assertRuntime(sessionRuntime, "fresh overlay session", currentHostCopy);

  const marker = await page.evaluate(`(() => {
    window.__mfServiceWorkerHmrMarker = { id: "mf-sw-" + Date.now(), timeOrigin: performance.timeOrigin };
    return window.__mfServiceWorkerHmrMarker;
  })()`);
  const hmrCursor = page.events.length;
  writeUpdatedHostSource();
  await waitForBase(page, nextHostCopy);
  await waitForServiceWorker(page);
  const markerAfterHmr = await page.evaluate(`({ marker: window.__mfServiceWorkerHmrMarker, timeOrigin: performance.timeOrigin })`);
  if (markerAfterHmr.timeOrigin !== marker.timeOrigin || markerAfterHmr.marker?.id !== marker.id) {
    throw new Error(`Webpack MF service-worker host HMR caused a document reload: ${JSON.stringify({ marker, markerAfterHmr }, null, 2)}`);
  }

  const runtimeAfterHmr = await readRuntime(page);
  assertRuntime(runtimeAfterHmr, "after host HMR", nextHostCopy);
  const hmrNetwork = summarizeNetwork(page.events.slice(hmrCursor));
  const allNetwork = summarizeNetwork(page.events);
  assertHostHmrNetwork({ allNetwork, hmrNetwork });

  const rawAfterHmr = await fetchRawProductionControls("after-hmr");
  assertRawProductionControls({ after: rawAfterHmr, before: rawBefore, label: "after HMR" });

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  const selections = [
    await selectAndAssertFresh(page, { expectedText: nextHostCopy.serviceWorkerAction, selector: "#mf-host-service-worker-action" }),
    await selectAndAssertFresh(page, { expectedText: "host service worker controller present", selector: "#mf-host-service-worker-controller" }),
    await selectAndAssertFresh(page, { expectedText: serviceWorkerOwnedText, selector: "#mf-host-service-worker-owned" }),
    await selectAndAssertFresh(page, { expectedText: "real backend federation host profile", selector: "#mf-host-backend-profile" }),
  ];
  await ensureInspectorOff(page);
  const store = await storeSummary(page);
  if (!store.allXml.includes(nextHostCopy.serviceWorkerAction) || !store.allXml.includes(serviceWorkerOwnedText)) {
    throw new Error(`Webpack MF service-worker selected XML missed post-HMR service-worker targets: ${JSON.stringify(store, null, 2)}`);
  }
  if (store.leakedSecrets.length > 0) {
    throw new Error(`Webpack MF service-worker selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
  }

  restoreHostSource();
  await waitForBase(page, currentHostCopy);
  await waitForServiceWorker(page);
  const rawAfterRestore = await fetchRawProductionControls("after-restore");
  assertRawProductionControls({ after: rawAfterRestore, before: rawBefore, label: "after restore" });
  await cleanupHostServiceWorker(page);

  page.close();
  console.log(
    JSON.stringify(
      {
        firstReloadRuntime,
        hmrNetworkEvents: hmrNetwork.length,
        rawAfterHmr: {
          bundleHash: rawAfterHmr.bundle.hash,
          htmlHash: rawAfterHmr.html.hash,
          serviceWorkerHash: rawAfterHmr.serviceWorker.hash,
        },
        rawBefore: {
          bundleHash: rawBefore.bundle.hash,
          htmlHash: rawBefore.html.hash,
          serviceWorkerHash: rawBefore.serviceWorker.hash,
        },
        runtimeAfterHmr,
        selections: selections.length,
        session,
        sessionRuntime,
      },
      null,
      2
    )
  );
} catch (error) {
  restoreHostSource();
  await cleanupHostServiceWorker(page).catch(() => {});
  page.close();
  throw error;
}
