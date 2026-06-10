import { readFileSync, writeFileSync } from "node:fs";
import {
  asyncRuntimeConfigSecret,
  backendUrl,
  clearComposer,
  connectPreview,
  currentHostCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostAppSocketMessage,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  vanillaLoopbackUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const shouldEditHostSource = process.env.RUNTIME_CONFIG_FAILURE_EDIT_HOST === "1";
const mode = process.argv[3] ?? (shouldEditHostSource ? "all" : "initial");
const markerName = "__mfRuntimeConfigFailureSmokeMarker";
const page = await connectPreview(port);
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
let hostSourceEdited = false;

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeUpdatedHostSource() {
  let nextCopy = originalHostCopy;
  nextCopy = replaceRequired(nextCopy, currentHostCopy.heading, nextHostCopy.heading, "host heading");
  nextCopy = replaceRequired(nextCopy, currentHostCopy.action, nextHostCopy.action, "host action");
  nextCopy = replaceRequired(nextCopy, currentHostCopy.generatedAction, nextHostCopy.generatedAction, "host generated action");
  nextCopy = replaceRequired(nextCopy, currentHostCopy.iframeAction, nextHostCopy.iframeAction, "host iframe action");
  let nextStyles = originalHostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");

  hostSourceEdited = true;
  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function restoreHostSource() {
  if (!hostSourceEdited) return;
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  hostSourceEdited = false;
}

process.on("exit", restoreHostSource);

function summarizeNetwork(events) {
  return events
    .filter((event) =>
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed" ||
      event.method === "Network.webSocketCreated"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          type: event.params.type,
          status: event.params.response.status,
          url: event.params.response.url,
        };
      }
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
      };
    });
}

async function navigateToFailureRoute() {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    for (const key of ["remote", "widget", "vanilla", "vue", "svelte"]) url.searchParams.delete(key);
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
}

async function waitForFailurePanels() {
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 25000);
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 25000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 15000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    15000
  );
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === "real backend federation iframe profile"`,
    15000
  );
}

async function readRuntime() {
  return await page.evaluate(`(() => {
    const scriptCount = (scope) => document.querySelectorAll("script[data-dynamic-federation-remote='" + scope + "']").length;
    const sameOriginFrameDocument = document.querySelector("#mf-same-origin-frame")?.contentDocument;
    return {
      bodyHasAsyncRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(asyncRuntimeConfigSecret)}),
      bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
      bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
      bodyHasRuntimeConfigFailureSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigFailureSecret)}),
      bodyHasRuntimeConfigSecret: document.body.innerText.includes(${JSON.stringify(runtimeConfigSecret)}),
      bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
      crossOriginFrameLabel: document.querySelector("#mf-cross-origin-frame")?.getAttribute("aria-label"),
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText,
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
      hostHeading: document.querySelector("#mf-host-heading")?.innerText,
      hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
      marker: window.${markerName} || null,
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((key) => new URL(location.href).searchParams.has(key)),
      remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText,
      remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText,
      remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      remoteScriptCount: scriptCount("remoteFederation"),
      rootBackground: getComputedStyle(document.documentElement).backgroundColor,
      runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
      runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
      sameOriginIframeBackend: sameOriginFrameDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
      svelteErrorAction: document.querySelector("#mf-svelte-error-action")?.innerText,
      svelteErrorDetail: document.querySelector("#mf-svelte-error-detail")?.innerText,
      svelteScriptCount: scriptCount("svelteFederation"),
      title: document.title,
      url: location.href,
      vanillaErrorAction: document.querySelector("#mf-vanilla-error-action")?.innerText,
      vanillaErrorDetail: document.querySelector("#mf-vanilla-error-detail")?.innerText,
      vanillaScriptCount: scriptCount("vanillaFederation"),
      vueErrorAction: document.querySelector("#mf-vue-error-action")?.innerText,
      vueErrorDetail: document.querySelector("#mf-vue-error-detail")?.innerText,
      vueScriptCount: scriptCount("vueFederation")
    };
  })()`);
}

function assertFailureRuntime(runtime, network, expectedHost, label) {
  if (
    !runtime.title.includes(String(hostPort)) ||
    !runtime.title.endsWith("Module Federation Host Smoke")
  ) {
    throw new Error(`Unexpected title during ${label}: ${runtime.title}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Enhance treated runtime config failure like a host outage during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendSecret ||
    runtime.bodyHasSourceMapSecret ||
    runtime.bodyHasRuntimeConfigSecret ||
    runtime.bodyHasAsyncRuntimeConfigSecret ||
    runtime.bodyHasRuntimeConfigFailureSecret
  ) {
    throw new Error(`Sentinel leaked into runtime config failure page during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.queryRemoteParams.length > 0) {
    throw new Error(`Runtime config failure smoke used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.source !== "host-runtime-config-endpoint" || runtime.runtimeConfigEndpoint !== "/mf-runtime-config.json") {
    throw new Error(`Runtime config endpoint marker missing during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostHeading !== expectedHost.heading || runtime.hostAction !== expectedHost.action) {
    throw new Error(`Host copy mismatch during ${label}: ${JSON.stringify({ expectedHost, runtime }, null, 2)}`);
  }
  if (runtime.rootBackground !== expectedHost.rootBackground || runtime.hostPanelBorder !== expectedHost.hostPanelBorder) {
    throw new Error(`Host CSS mismatch during ${label}: ${JSON.stringify({ expectedHost, runtime }, null, 2)}`);
  }
  if (runtime.hostBackendProfile !== "real backend federation host profile" || runtime.hostBackendSocket !== "real backend federation websocket") {
    throw new Error(`Host backend did not survive runtime config failure during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostAppSocketMessage !== hostAppSocketMessage) {
    throw new Error(`Host same-origin app WebSocket did not survive runtime config failure during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.sameOriginIframeBackend !== "real backend federation iframe profile") {
    throw new Error(`Same-origin iframe backend did not survive runtime config failure during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.crossOriginFrameLabel !== "Cross origin federation frame") {
    throw new Error(`Cross-origin iframe boundary changed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [name, detail, action] of [
    ["remote", runtime.remoteErrorDetail, runtime.remoteErrorAction],
    ["vanilla", runtime.vanillaErrorDetail, runtime.vanillaErrorAction],
    ["vue", runtime.vueErrorDetail, runtime.vueErrorAction],
    ["svelte", runtime.svelteErrorDetail, runtime.svelteErrorAction],
  ]) {
    if (!detail?.includes("runtime config request failed 500") || !action?.startsWith("Reload")) {
      throw new Error(`${name} runtime config failure panel mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (runtime.remotePanelPresent || !runtime.remoteErrorPanelPresent) {
    throw new Error(`React remote did not stay scoped to an error panel during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteScriptCount || runtime.vanillaScriptCount || runtime.vueScriptCount || runtime.svelteScriptCount) {
    throw new Error(`Dynamic remote scripts loaded despite config failure during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    network.length &&
    !network.some((event) => event.method === "Network.responseReceived" && event.status === 500 && event.url === `${hostUrl}/mf-runtime-config.json`)
  ) {
    throw new Error(`Runtime config JSON 500 response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.length &&
    network.some((event) => event.method === "Network.responseReceived" && /remoteEntry\.js/.test(event.url || ""))
  ) {
    throw new Error(`remoteEntry.js loaded despite runtime config JSON failure during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertNetworkBoundaries(network) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath))) {
    throw new Error(`Host HMR was not bridged during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`)) {
    throw new Error(`Host HMR socket stayed direct during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    hostUrl !== hostDevUrl &&
    network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostDevUrl.replace("http://", "ws://")}${hostHmrPath}`)
  ) {
    throw new Error(`Host HMR socket escaped to editable dev URL during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  const appSocketUrl = `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`;
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === appSocketUrl)) {
    throw new Error(`Host app WebSocket did not stay direct during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith("/dev-server/ws?scope=host-app"))) {
    throw new Error(`Host app WebSocket was bridged during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/host-profile`)) {
    throw new Error(`Host backend profile request was not observed during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/iframe-profile`)) {
    throw new Error(`Iframe backend profile request was not observed during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(`${vanillaLoopbackUrl}/cross-origin-frame.html`))) {
    throw new Error(`Cross-origin iframe boundary request was not observed during runtime config failure: ${JSON.stringify(network, null, 2)}`);
  }
}

async function selectFailureSurfaces(expectedHost, selectionName = mode) {
  await startFreshOverlaySession(page, { name: `runtime-config-failure-${selectionName}` });
  await waitForFailurePanels();
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);

  const runtime = await readRuntime();
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-backend-profile", expectedText: "real backend federation host profile" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: "runtime config request failed 500" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-error-detail", expectedText: "runtime config request failed 500" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vue-error-detail", expectedText: "runtime config request failed 500" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-svelte-error-detail", expectedText: "runtime config request failed 500" }));
  for (const selection of selections) {
    if (selection.selectedPill.selector !== selection.rect.selector) {
      throw new Error(`Selected context selector mismatch: ${JSON.stringify(selection, null, 2)}`);
    }
  }
  await ensureInspectorOff(page);
  return selections;
}

async function markPage() {
  await page.evaluate(`window.${markerName} = { at: Date.now(), timeOrigin: performance.timeOrigin }`);
  return await page.evaluate(`window.${markerName}`);
}

async function waitForHost(expectedHost) {
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 20000);
  await waitForFailurePanels();
}

function summarizeHostUpdateNetwork(events, label) {
  const network = summarizeNetwork(events);
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url?.includes("hot-update"))) {
    throw new Error(`Host hot-update response missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostUrl}/`))) {
    throw new Error(`Host hot-update did not use browser URL ${hostUrl} during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (hostUrl !== hostDevUrl && network.some((event) => event.url?.includes("hot-update") && event.url.startsWith(`${hostDevUrl}/`))) {
    throw new Error(`Host hot-update escaped to editable dev URL ${hostDevUrl} during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  return network;
}

async function runAllModes() {
  await navigateToFailureRoute();
  await waitForFailurePanels();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const initialRuntime = await readRuntime();
  const initialNetwork = summarizeNetwork(page.events);
  assertFailureRuntime(initialRuntime, initialNetwork, currentHostCopy, "initial");
  assertNetworkBoundaries(initialNetwork);
  const initialSelections = await selectFailureSurfaces(currentHostCopy, "initial");
  const initialMarker = await markPage();

  const editCursor = page.events.length;
  writeUpdatedHostSource();
  await waitForHost(nextHostCopy);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const hmrRuntime = await readRuntime();
  assertFailureRuntime(hmrRuntime, [], nextHostCopy, "hmr");
  const hmrNetwork = summarizeHostUpdateNetwork(page.events.slice(editCursor), "runtime config failure host edit");
  const hmrTimeOrigin = await page.evaluate("performance.timeOrigin");
  const hmrFullReloadObserved = !hmrRuntime.marker || hmrRuntime.marker.timeOrigin !== hmrTimeOrigin;
  const hmrSelections = await selectFailureSurfaces(nextHostCopy, "hmr");
  await markPage();

  const revertCursor = page.events.length;
  restoreHostSource();
  await waitForHost(currentHostCopy);
  await new Promise((resolve) => setTimeout(resolve, 750));
  const postRevertRuntime = await readRuntime();
  assertFailureRuntime(postRevertRuntime, [], currentHostCopy, "post-revert");
  const postRevertNetwork = summarizeHostUpdateNetwork(page.events.slice(revertCursor), "runtime config failure host revert");
  const postRevertTimeOrigin = await page.evaluate("performance.timeOrigin");
  const postRevertFullReloadObserved = !postRevertRuntime.marker || postRevertRuntime.marker.timeOrigin !== postRevertTimeOrigin;
  const postRevertSelections = await selectFailureSurfaces(currentHostCopy, "post-revert");

  return {
    hmrFullReloadObserved,
    hmrNetworkEvents: hmrNetwork.length,
    hmrRuntime,
    hmrSelections: hmrSelections.length,
    initialMarker,
    initialNetworkEvents: initialNetwork.length,
    initialRuntime,
    initialSelections: initialSelections.length,
    mode,
    postRevertFullReloadObserved,
    postRevertNetworkEvents: postRevertNetwork.length,
    postRevertRuntime,
    postRevertSelections: postRevertSelections.length,
  };
}

try {
  if (mode === "all") {
    const result = await runAllModes();
    page.close();
    console.log(JSON.stringify(result, null, 2));
  } else if (mode === "initial") {
    await navigateToFailureRoute();
    await waitForFailurePanels();
    await new Promise((resolve) => setTimeout(resolve, 500));

    const runtime = await readRuntime();
    const network = summarizeNetwork(page.events);
    assertFailureRuntime(runtime, network, currentHostCopy, "initial");
    assertNetworkBoundaries(network);
    const selections = await selectFailureSurfaces(currentHostCopy);
    await page.evaluate(`window.${markerName} = { at: Date.now(), timeOrigin: performance.timeOrigin }`);
    page.close();
    console.log(JSON.stringify({ mode, networkEvents: network.length, runtime, selections: selections.length }, null, 2));
  } else if (mode === "hmr") {
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(nextHostCopy.action)}`, 20000);
    await waitForFailurePanels();
    const runtime = await readRuntime();
    assertFailureRuntime(runtime, [], nextHostCopy, "hmr");
    const timeOrigin = await page.evaluate("performance.timeOrigin");
    const fullReloadObserved = !runtime.marker || runtime.marker.timeOrigin !== timeOrigin;
    const selections = await selectFailureSurfaces(nextHostCopy);
    await page.evaluate(`window.${markerName} = { at: Date.now(), timeOrigin: performance.timeOrigin }`);
    page.close();
    console.log(JSON.stringify({ fullReloadObserved, mode, runtime, selections: selections.length }, null, 2));
  } else if (mode === "post-revert") {
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 20000);
    await waitForFailurePanels();
    const runtime = await readRuntime();
    assertFailureRuntime(runtime, [], currentHostCopy, "post-revert");
    const timeOrigin = await page.evaluate("performance.timeOrigin");
    const fullReloadObserved = !runtime.marker || runtime.marker.timeOrigin !== timeOrigin;
    const selections = await selectFailureSurfaces(currentHostCopy);
    page.close();
    console.log(JSON.stringify({ fullReloadObserved, mode, runtime, selections: selections.length }, null, 2));
  } else {
    page.close();
    throw new Error(`Unknown runtime-config-failure mode ${mode}`);
  }
} catch (error) {
  restoreHostSource();
  page.close();
  throw error;
}
