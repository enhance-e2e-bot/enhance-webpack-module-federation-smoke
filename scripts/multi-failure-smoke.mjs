import {
  asyncRuntimeConfigSecret,
  backendHostSecret,
  backendIframeSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendUrl,
  backendVanillaSecret,
  backendVueSecret,
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hmrSocketUrls,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostHmrPath,
  hostSourceMapSecret,
  hostUrl,
  iframeSourceMapSecret,
  minimizeOverlayChat,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  svelteSourceMapSecret,
  targetRect,
  vanillaLoopbackBaseUrl,
  vanillaLoopbackUrl,
  vanillaSourceMapSecret,
  vueLoopbackUrl,
  vueSourceMapSecret,
  widgetLoopbackUrl,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "fail";
const remoteEntryUrl = `${remoteLoopbackUrl}/remoteEntry.js?multi-failure=wrong-export`;
const brokenEntries = {
  svelte: `${svelteLoopbackUrl}/missing/remoteEntry.js?multi-failure=svelte`,
  vanilla: `${vanillaLoopbackBaseUrl}/missing/remoteEntry.js?multi-failure=vanilla`,
  vue: `${vueLoopbackUrl}/missing/remoteEntry.js?multi-failure=vue`,
};
const healthyEntries = {
  remote: remoteLoopbackUrl,
  svelte: svelteLoopbackUrl,
  vanilla: vanillaLoopbackBaseUrl,
  vue: vueLoopbackUrl,
  widget: widgetLoopbackUrl,
};
const secretSentinels = [
  asyncRuntimeConfigSecret,
  backendHostSecret,
  backendIframeSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendVanillaSecret,
  backendVueSecret,
  hostSourceMapSecret,
  iframeSourceMapSecret,
  remoteSourceMapSecret,
  runtimeConfigFailureSecret,
  runtimeConfigSecret,
  svelteSourceMapSecret,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
  widgetSourceMapSecret,
].filter(Boolean);

function summarizeNetwork(events) {
  return events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, requestId: event.params.requestId, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          requestId: event.params.requestId,
          status: event.params.response.status,
          type: event.params.type,
          url: event.params.response.url,
        };
      }
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
        url: "",
      };
    })
    .filter((event) => {
      const url = event.url || "";
      return !url.startsWith("data:image/");
    });
}

async function navigateToMultiFailure(page) {
  await page.send("Page.navigate", {
    url:
      `${hostUrl}/?` +
      new URLSearchParams({
        remote: remoteEntryUrl,
        svelte: brokenEntries.svelte,
        vanilla: brokenEntries.vanilla,
        vue: brokenEntries.vue,
        widget: healthyEntries.widget,
      }).toString(),
  });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
}

async function setHealthyParamsAndReloadWithPageControl(page) {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    url.searchParams.set("remote", ${JSON.stringify(healthyEntries.remote)});
    url.searchParams.set("widget", ${JSON.stringify(healthyEntries.widget)});
    url.searchParams.set("vanilla", ${JSON.stringify(healthyEntries.vanilla)});
    url.searchParams.set("vue", ${JSON.stringify(healthyEntries.vue)});
    url.searchParams.set("svelte", ${JSON.stringify(healthyEntries.svelte)});
    history.replaceState(null, "", url.toString());
  })()`);
  const action = await targetRect(page, "#mf-remote-error-action");
  if (action) await clickAt(page, action.center.x, action.center.y);
  else await page.send("Page.reload", { ignoreCache: true });
}

async function waitForHostSurfaces(page) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-event")?.innerText === "real backend federation event stream"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(currentHostCopy.iframeBackend)}`,
    20000
  );
}

async function waitForFailureSurfaces(page) {
  await waitForHostSurfaces(page);
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 25000);
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 25000);
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 25000);
}

async function waitForRecoveredSurfaces(page) {
  await waitForHostSurfaces(page);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`,
    25000
  );
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const secrets = ${JSON.stringify(secretSentinels)};
    return {
      bodyLeakedSecrets: secrets.filter((secret) => bodyText.includes(secret)),
      bodyHasDevServerStatus: bodyText.includes("Dev server is not running") || bodyText.includes("Dev server is not reachable"),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText || "",
      hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText || "",
      hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText || "",
      hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
      iframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText || "",
      remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText || "",
      remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText || "",
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      remoteLoads: window.__mfRemoteLoads || [],
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
      svelteErrorAction: document.querySelector("#mf-svelte-error-action")?.innerText || "",
      svelteErrorDetail: document.querySelector("#mf-svelte-error-detail")?.innerText || "",
      svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText || "",
      svelteLoads: window.__mfSvelteLoads || [],
      sveltePanelPresent: Boolean(document.querySelector("#mf-svelte-shadow-host")),
      vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
      vanillaErrorAction: document.querySelector("#mf-vanilla-error-action")?.innerText || "",
      vanillaErrorDetail: document.querySelector("#mf-vanilla-error-detail")?.innerText || "",
      vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
      vanillaLoads: window.__mfVanillaLoads || [],
      vanillaPanelPresent: Boolean(document.querySelector("#mf-vanilla-panel")),
      vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
      vueErrorAction: document.querySelector("#mf-vue-error-action")?.innerText || "",
      vueErrorDetail: document.querySelector("#mf-vue-error-detail")?.innerText || "",
      vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
      vueLoads: window.__mfVueLoads || [],
      vuePanelPresent: Boolean(document.querySelector("#mf-vue-shadow-host")),
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
      widgetLoads: window.__mfWidgetLoads || [],
      widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
      widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || "",
      wrongExportModuleLoaded: Boolean(window.__mfWrongExportModuleLoaded),
    };
  })()`);
}

function assertSharedRuntime(runtime, label) {
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus || runtime.cspViolations.length > 0) {
    throw new Error(`Multi-failure ${label} overlay/status/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyLeakedSecrets.length > 0) {
    throw new Error(`Multi-failure ${label} leaked sentinels into body text: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== currentHostCopy.heading ||
    runtime.hostAction !== currentHostCopy.action ||
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendEvent !== "real backend federation event stream" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin ||
    runtime.iframeBackend !== currentHostCopy.iframeBackend
  ) {
    throw new Error(`Multi-failure ${label} did not preserve the host/backend surfaces: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertHmrAndBackendNetwork(network, label) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Multi-failure ${label} did not observe bridged host HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Multi-failure ${label} did not observe direct React remote HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  for (const url of [`${backendUrl}/api/host-profile`, `${backendUrl}/api/iframe-profile`]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url)) {
      throw new Error(`Multi-failure ${label} did not observe direct backend request ${url}: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

function assertFailureRuntime(runtime, network) {
  assertSharedRuntime(runtime, "failure");
  assertHmrAndBackendNetwork(network, "failure");
  if (runtime.remotePanelPresent || runtime.widgetPanelPresent || runtime.vanillaPanelPresent || runtime.vuePanelPresent || runtime.sveltePanelPresent) {
    throw new Error(`Multi-failure rendered a broken remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteErrorAction !== "Reload remote" ||
    runtime.vanillaErrorAction !== "Reload vanilla" ||
    runtime.vueErrorAction !== "Reload vue" ||
    runtime.svelteErrorAction !== "Reload svelte"
  ) {
    throw new Error(`Multi-failure did not render every scoped error action: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.wrongExportModuleLoaded || !/(default|lazy|element type|undefined|module|resolved|promise)/i.test(runtime.remoteErrorDetail)) {
    throw new Error(`Multi-failure did not execute and surface the wrong-export React remote: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [name, url] of Object.entries(brokenEntries)) {
    const loads = runtime[`${name}Loads`];
    if (!loads.some((load) => load.status === "error" && load.url === url)) {
      throw new Error(`Multi-failure did not record ${name} as a failed remoteEntry load: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (!runtime[`${name}ErrorDetail`].includes(url)) {
      throw new Error(`Multi-failure ${name} error did not name the failed URL: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === remoteEntryUrl)) {
    throw new Error(`Multi-failure did not record the wrong-export remoteEntry as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === remoteEntryUrl)) {
    throw new Error(`Multi-failure did not observe wrong-export remoteEntry 200: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertRecoveredRuntime(runtime, network) {
  assertSharedRuntime(runtime, "recovery");
  assertHmrAndBackendNetwork(network, "recovery");
  if (
    runtime.remoteErrorAction ||
    runtime.vanillaErrorAction ||
    runtime.vueErrorAction ||
    runtime.svelteErrorAction ||
    !runtime.remotePanelPresent ||
    !runtime.widgetPanelPresent ||
    !runtime.vanillaPanelPresent ||
    !runtime.vuePanelPresent ||
    !runtime.sveltePanelPresent
  ) {
    throw new Error(`Multi-failure did not recover every remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteHeading !== currentRemoteCopy.heading ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    runtime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
    runtime.vanillaHeading !== currentVanillaCopy.heading ||
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
    runtime.vueHeading !== currentVueCopy.heading ||
    runtime.vueBackendProfile !== currentVueCopy.backend ||
    runtime.svelteHeading !== currentSvelteCopy.heading ||
    runtime.svelteBackendProfile !== currentSvelteCopy.backend
  ) {
    throw new Error(`Multi-failure recovery content/backend mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [name, url] of Object.entries(healthyEntries)) {
    const loads = runtime[`${name}Loads`];
    if (!loads || !loads.some((load) => load.status === "loaded" && (load.url === url || load.url === `${url}/remoteEntry.js`))) {
      throw new Error(`Multi-failure recovery did not record ${name} as loaded: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

async function selectFailureTargets(page, runtime) {
  await startFreshOverlaySession(page, { name: "mf-multi-failure" });
  await waitForFailureSurfaces(page);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: currentHostCopy.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-app-socket-message", expectedText: hostAppSocketMessage }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: "Element type is invalid" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-error-detail", expectedText: "vanilla remoteEntry load failed" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vue-error-detail", expectedText: "vue remoteEntry load failed" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-svelte-error-detail", expectedText: "svelte remoteEntry load failed" }));
  await ensureInspectorOff(page);
  const store = await storeSummary(page);
  return { remoteErrorDetail: runtime.remoteErrorDetail, selections: selections.length, store };
}

async function selectRecoveredTargets(page) {
  await startFreshOverlaySession(page, { name: "mf-multi-recovery" });
  await waitForRecoveredSurfaces(page);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: currentRemoteCopy.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: currentWidgetCopy.workerResult }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: currentVanillaCopy.action }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
      expectedText: currentVueCopy.action,
    })
  );
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
      expectedText: currentSvelteCopy.action,
    })
  );
  await ensureInspectorOff(page);
  const store = await storeSummary(page);
  return { selections: selections.length, store };
}

const page = await connectPreview(port);
page.events.length = 0;

if (mode === "fail") {
  await navigateToMultiFailure(page);
  await waitForFailureSurfaces(page);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const runtime = await readRuntime(page);
  const network = summarizeNetwork(page.events);
  assertFailureRuntime(runtime, network);
  const selected = await selectFailureTargets(page, runtime);
  page.close();
  console.log(JSON.stringify({ mode, networkEvents: network.length, runtime, selected: selected.selections }, null, 2));
} else if (mode === "recover") {
  await setHealthyParamsAndReloadWithPageControl(page);
  await waitForRecoveredSurfaces(page);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const runtime = await readRuntime(page);
  const network = summarizeNetwork(page.events);
  assertRecoveredRuntime(runtime, network);
  const selected = await selectRecoveredTargets(page);
  page.close();
  console.log(JSON.stringify({ mode, networkEvents: network.length, runtime, selected: selected.selections }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown multi-failure mode ${mode}`);
}
