import {
  backendUrl,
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
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  svelteLoopbackUrl,
  targetRect,
  vanillaLoopbackBaseUrl,
  vueLoopbackUrl,
  widgetLoopbackUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "missing";
const page = await connectPreview(port);

const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];
const svelteCopyOptions = [currentSvelteCopy, nextSvelteCopy];

function matchingCopy(options, heading) {
  return options.find((copy) => copy.heading === heading);
}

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
        method: event.method,
        type: event.params.type,
        errorText: event.params.errorText,
        requestId: event.params.requestId,
      };
    });
}

async function setFederationParamsAndReload() {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
    url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
    url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
    url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
    url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
}

async function waitForSurvivingSurfaces() {
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 15000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === "real backend federation vanilla profile"`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === "real backend federation vue profile"`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === "real backend federation svelte profile"`,
    20000
  );
}

async function readRuntime() {
  return await page.evaluate(`(() => ({
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    hostAction: document.querySelector("#mf-host-action")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
    remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText,
    remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText,
    remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText,
    widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
    widgetLoads: window.__mfWidgetLoads || [],
    vanillaLoads: window.__mfVanillaLoads || [],
    vueLoads: window.__mfVueLoads || [],
    svelteLoads: window.__mfSvelteLoads || [],
    wrongExportModuleLoaded: Boolean(window.__mfWrongExportModuleLoaded),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation")
  }))()`);
}

function assertSurvivingRuntime(runtime) {
  const expectedHost = matchingCopy(hostCopyOptions, runtime.hostHeading);
  const expectedVanilla = matchingCopy(vanillaCopyOptions, runtime.vanillaHeading);
  const expectedVue = matchingCopy(vueCopyOptions, runtime.vueHeading);
  const expectedSvelte = matchingCopy(svelteCopyOptions, runtime.svelteHeading);

  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Enhance treated remote contract failure like a host outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
    throw new Error(`Remote contract failure leaked backend/source-map sentinels: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!expectedHost || runtime.hostBackendProfile !== "real backend federation host profile") {
    throw new Error(`Host did not survive remote contract failure: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!expectedVanilla || runtime.vanillaBackendProfile !== expectedVanilla.backend) {
    throw new Error(`Vanilla remote did not survive remote contract failure: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!expectedVue || runtime.vueBackendProfile !== expectedVue.backend) {
    throw new Error(`Vue remote did not survive remote contract failure: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!expectedSvelte || runtime.svelteBackendProfile !== expectedSvelte.backend) {
    throw new Error(`Svelte remote did not survive remote contract failure: ${JSON.stringify(runtime, null, 2)}`);
  }

  return { expectedHost, expectedVanilla, expectedVue, expectedSvelte };
}

function assertMissingExposeRuntime(runtime, network) {
  const expected = assertSurvivingRuntime(runtime);
  const errorText = `${runtime.remoteErrorHeading || ""}\n${runtime.remoteErrorDetail || ""}`;
  if (runtime.remotePanelPresent || !runtime.remoteErrorPanelPresent || runtime.remoteErrorAction !== "Reload remote") {
    throw new Error(`Missing exposed module did not stay scoped to the remote error panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!/(RemotePanel|expos|container|module|exist|missing)/i.test(errorText)) {
    throw new Error(`Remote error did not describe a missing exposed module: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Broken remoteEntry loaded but was not recorded as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Broken remoteEntry did not return 200 before expose lookup failed: ${JSON.stringify(network, null, 2)}`);
  }
  if (runtime.widgetPanelPresent) {
    throw new Error(`Nested widget UI should not render when the parent exposed module is missing: ${JSON.stringify(runtime, null, 2)}`);
  }
  return expected;
}

function assertWrongExportRuntime(runtime, network) {
  const expected = assertSurvivingRuntime(runtime);
  const errorText = `${runtime.remoteErrorHeading || ""}\n${runtime.remoteErrorDetail || ""}`;
  if (runtime.remotePanelPresent || !runtime.remoteErrorPanelPresent || runtime.remoteErrorAction !== "Reload remote") {
    throw new Error(`Wrong remote export shape did not stay scoped to the remote error panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!/(default|lazy|element type|undefined|module|resolved|promise)/i.test(errorText)) {
    throw new Error(`Remote error did not describe an invalid lazy export shape: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.wrongExportModuleLoaded) {
    throw new Error(`Wrong-export module did not execute before React lazy failed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Wrong-export remoteEntry loaded but was not recorded as loaded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Wrong-export remoteEntry did not return 200 before render failed: ${JSON.stringify(network, null, 2)}`);
  }
  if (runtime.widgetPanelPresent) {
    throw new Error(`Nested widget UI should not render when the parent lazy export shape is invalid: ${JSON.stringify(runtime, null, 2)}`);
  }
  return expected;
}

function assertRecoveredRuntime(runtime, network) {
  const expected = assertSurvivingRuntime(runtime);
  const expectedRemote = matchingCopy(remoteCopyOptions, runtime.remoteHeading);
  const expectedWidget = matchingCopy(widgetCopyOptions, runtime.widgetHeading);

  if (!expectedRemote || !expectedWidget || runtime.remoteErrorPanelPresent || !runtime.remotePanelPresent || !runtime.widgetPanelPresent) {
    throw new Error(`Remote contract failure did not recover to healthy React remote/widget state: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteBackendProfile !== "real backend federation remote profile" || runtime.remoteBackendSocket !== "real backend federation websocket") {
    throw new Error(`Recovered React remote did not hit real backend: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetBackendProfile !== "real backend federation widget profile" || runtime.widgetBackendSocket !== "real backend federation websocket") {
    throw new Error(`Recovered widget did not hit real backend: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetWorkerResult !== expectedWidget.workerResult) {
    throw new Error(`Recovered widget worker did not hit real backend: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetShadowAction !== expectedWidget.shadowAction || runtime.widgetShadowBackend !== expectedWidget.shadowBackend) {
    throw new Error(`Recovered widget Shadow DOM did not render correctly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered widget remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
    throw new Error(`Recovered remote backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
    throw new Error(`Recovered widget backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }

  return { ...expected, expectedRemote, expectedWidget };
}

if (mode === "missing") {
  await setFederationParamsAndReload();
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await waitForSurvivingSurfaces();
  await new Promise((resolve) => setTimeout(resolve, 500));

  const runtime = await readRuntime();
  const network = summarizeNetwork(page.events);
  const expected = assertMissingExposeRuntime(runtime, network);

  await startFreshOverlaySession(page, { name: "remote-contract-missing" });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await waitForSurvivingSurfaces();
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const detailText = runtime.remoteErrorDetail || "Remote panel error";
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expected.expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: detailText }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: expected.expectedVanilla.action }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
      expectedText: expected.expectedVue.action,
    })
  );
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
      expectedText: expected.expectedSvelte.action,
    })
  );
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length, networkEvents: network.length }, null, 2));
} else if (mode === "wrong-export") {
  await setFederationParamsAndReload();
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await waitForSurvivingSurfaces();
  await new Promise((resolve) => setTimeout(resolve, 500));

  const runtime = await readRuntime();
  const network = summarizeNetwork(page.events);
  const expected = assertWrongExportRuntime(runtime, network);

  await startFreshOverlaySession(page, { name: "remote-contract-wrong-export" });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 25000);
  await waitForSurvivingSurfaces();
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const detailText = runtime.remoteErrorDetail || "Remote panel error";
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expected.expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-detail", expectedText: detailText }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: expected.expectedVanilla.action }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
      expectedText: expected.expectedVue.action,
    })
  );
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
      expectedText: expected.expectedSvelte.action,
    })
  );
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length, networkEvents: network.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-remote-error-action");
  if (action) await clickAt(page, action.center.x, action.center.y);
  else await setFederationParamsAndReload();

  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await waitForSurvivingSurfaces();
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`(() => {
    const workerResult = document.querySelector("#mf-widget-worker-result")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.workerResult, nextWidgetCopy.workerResult])}.includes(workerResult);
  })()`, 20000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.shadowAction, nextWidgetCopy.shadowAction])}.includes(shadowAction);
  })()`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 500));

  const runtime = await readRuntime();
  const network = summarizeNetwork(page.events);
  const expected = assertRecoveredRuntime(runtime, network);

  await startFreshOverlaySession(page, { name: "remote-contract-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await waitForSurvivingSurfaces();
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expected.expectedRemote.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: expected.expectedWidget.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: expected.expectedWidget.workerResult }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      hostSelector: "#mf-widget-shadow-host",
      selector: "#mf-widget-shadow-action",
      expectedText: expected.expectedWidget.shadowAction,
    })
  );
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length, networkEvents: network.length }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown remote-contract mode ${mode}`);
}
