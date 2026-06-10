import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendUrl,
  backendWidgetSecret,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  sveltePort,
  svelteSourceMapSecret,
  vanillaPort,
  vanillaSourceMapSecret,
  vuePort,
  vueSourceMapSecret,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const directDevAllRemoteHmr = process.env.WEBPACK_DIRECT_DEV_ALL_REMOTE_HMR === "1";
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const svelteCopyPath = new URL("../svelte/src/copy.js", import.meta.url);
const svelteCardPath = new URL("../svelte/src/SvelteCard.svelte", import.meta.url);
const vanillaCopyPath = new URL("../vanilla/src/copy.js", import.meta.url);
const vanillaStylesPath = new URL("../vanilla/src/styles.css", import.meta.url);
const vueCopyPath = new URL("../vue/src/copy.js", import.meta.url);
const vueStylesPath = new URL("../vue/src/styles.css", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
const originalSvelteCopy = readFileSync(svelteCopyPath, "utf8");
const originalSvelteCard = readFileSync(svelteCardPath, "utf8");
const originalVanillaCopy = readFileSync(vanillaCopyPath, "utf8");
const originalVanillaStyles = readFileSync(vanillaStylesPath, "utf8");
const originalVueCopy = readFileSync(vueCopyPath, "utf8");
const originalVueStyles = readFileSync(vueStylesPath, "utf8");
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");
const originalWidgetStyles = readFileSync(widgetStylesPath, "utf8");

const hostCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "generatedAction",
  "iframeAction",
  "crossOriginFrameLabel",
  "callbackAction",
  "routeHeading",
  "routeAction",
];
const remoteCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "dialogAction",
  "lazyAssetAction",
  "lazyAssetCaption",
  "oauthAction",
  "oauthStart",
  "popoverAction",
  "portalAction",
  "providerAction",
  "providerPopupOpen",
];
const widgetCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "portalAction",
  "lazyMetric",
  "shadowAction",
];
const leafCopyKeys = ["heading", "action", "shadowAction"];

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    ...(directDevAllRemoteHmr
      ? [
          { name: "VANILLA_PORT", port: vanillaPort },
          { name: "VUE_PORT", port: vuePort },
          { name: "SVELTE_PORT", port: sveltePort },
        ]
      : []),
  ],
});

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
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

function writeUpdatedRemoteSource() {
  let nextCopy = originalRemoteCopy;
  for (const key of remoteCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentRemoteCopy[key], nextRemoteCopy[key], `remote copy ${key}`);
  }
  const nextStyles = replaceRequired(originalRemoteStyles, "#7b535b", "#435680", "remote panel border");
  writeFileSync(remoteCopyPath, nextCopy);
  writeFileSync(remoteStylesPath, nextStyles);
}

function writeUpdatedWidgetSource() {
  let nextCopy = originalWidgetCopy;
  for (const key of widgetCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentWidgetCopy[key], nextWidgetCopy[key], `widget copy ${key}`);
  }
  nextCopy = replaceRequired(
    nextCopy,
    currentWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    nextWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    "widget copy workerResult"
  );
  const nextStyles = replaceRequired(originalWidgetStyles, "#3f6f6c", "#704668", "widget panel border");
  writeFileSync(widgetCopyPath, nextCopy);
  writeFileSync(widgetStylesPath, nextStyles);
}

function writeUpdatedVanillaSource() {
  let nextCopy = originalVanillaCopy;
  for (const key of leafCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentVanillaCopy[key], nextVanillaCopy[key], `vanilla copy ${key}`);
  }
  const nextStyles = replaceRequired(originalVanillaStyles, "#546a88", "#694b7a", "vanilla panel border");
  writeFileSync(vanillaCopyPath, nextCopy);
  writeFileSync(vanillaStylesPath, nextStyles);
}

function writeUpdatedVueSource() {
  let nextCopy = originalVueCopy;
  for (const key of leafCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentVueCopy[key], nextVueCopy[key], `vue copy ${key}`);
  }
  const nextStyles = replaceRequired(originalVueStyles, "#5f6f44", "#5d4e80", "vue panel border");
  writeFileSync(vueCopyPath, nextCopy);
  writeFileSync(vueStylesPath, nextStyles);
}

function writeUpdatedSvelteSource() {
  let nextCopy = originalSvelteCopy;
  for (const key of leafCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentSvelteCopy[key], nextSvelteCopy[key], `svelte copy ${key}`);
  }
  const nextCard = replaceRequired(originalSvelteCard, "#7d6247", "#6b527d", "svelte panel border");
  writeFileSync(svelteCopyPath, nextCopy);
  writeFileSync(svelteCardPath, nextCard);
}

function restoreSources() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
  writeFileSync(svelteCopyPath, originalSvelteCopy);
  writeFileSync(svelteCardPath, originalSvelteCard);
  writeFileSync(vanillaCopyPath, originalVanillaCopy);
  writeFileSync(vanillaStylesPath, originalVanillaStyles);
  writeFileSync(vueCopyPath, originalVueCopy);
  writeFileSync(vueStylesPath, originalVueStyles);
  writeFileSync(widgetCopyPath, originalWidgetCopy);
  writeFileSync(widgetStylesPath, originalWidgetStyles);
}

async function waitForReady(page, expectedHost, expectedRemote, expectedWidget, expectedLeaves = {}) {
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expectedRemote.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(expectedWidget.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 30000);
  if (directDevAllRemoteHmr) {
    const expectedVanilla = expectedLeaves.vanilla ?? currentVanillaCopy;
    const expectedVue = expectedLeaves.vue ?? currentVueCopy;
    const expectedSvelte = expectedLeaves.svelte ?? currentSvelteCopy;
    await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(expectedVanilla.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(expectedVanilla.action)}`, 30000);
    await page.waitFor(
      `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(
        expectedVanilla.shadowAction
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(
        expectedVue.heading
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(
        expectedVue.action
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText === ${JSON.stringify(
        expectedVue.shadowAction
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(
        expectedSvelte.heading
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(
        expectedSvelte.action
      )}`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText === ${JSON.stringify(
        expectedSvelte.shadowAction
      )}`,
      30000
    );
    await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === "real backend federation vanilla profile"`, 30000);
    await page.waitFor(
      `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === "real backend federation vue profile"`,
      30000
    );
    await page.waitFor(
      `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === "real backend federation svelte profile"`,
      30000
    );
  }
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
  await new Promise((resolve) => setTimeout(resolve, 500));
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#mf-host-action")?.innerText || "",
    hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText || "",
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
    hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
    hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText || "",
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
    rootBackground: getComputedStyle(document.documentElement).backgroundColor,
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText || "",
    sveltePanelBorder: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector(".svelte-remote-panel")
      ? getComputedStyle(document.querySelector("#mf-svelte-shadow-host").shadowRoot.querySelector(".svelte-remote-panel")).borderTopColor
      : "",
    svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText || "",
    url: location.href,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
    vanillaPanelBorder: document.querySelector(".vanilla-remote-panel")
      ? getComputedStyle(document.querySelector(".vanilla-remote-panel")).borderTopColor
      : "",
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
    vuePanelBorder: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector(".vue-remote-panel")
      ? getComputedStyle(document.querySelector("#mf-vue-shadow-host").shadowRoot.querySelector(".vue-remote-panel")).borderTopColor
      : "",
    vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText || "",
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetPanelBorder: getComputedStyle(document.querySelector(".widget-panel")).borderTopColor,
  }))()`);
}

function assertRuntime(runtime, label, expectedHost, expectedRemote, expectedWidget, expectedLeaves = {}) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Webpack direct dev HMR escaped host URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Webpack direct dev HMR overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostHeading !== expectedHost.heading || runtime.hostAction !== expectedHost.action) {
    throw new Error(`Webpack direct dev HMR host copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteHeading !== expectedRemote.heading || runtime.remoteAction !== expectedRemote.action) {
    throw new Error(`Webpack direct dev HMR remote copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetHeading !== expectedWidget.heading || runtime.widgetAction !== expectedWidget.action) {
    throw new Error(`Webpack direct dev HMR widget copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.hostPanelBorder !== expectedHost.hostPanelBorder || runtime.rootBackground !== expectedHost.rootBackground) {
    throw new Error(`Webpack direct dev HMR host CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remotePanelBorder !== expectedRemote.remotePanelBorder) {
    throw new Error(`Webpack direct dev HMR remote CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetPanelBorder !== expectedWidget.widgetPanelBorder) {
    throw new Error(`Webpack direct dev HMR widget CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.remoteBackendSocket !== "real backend federation websocket" ||
    runtime.widgetBackendSocket !== "real backend federation websocket"
  ) {
    throw new Error(`Webpack direct dev HMR backend sockets were not live during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (directDevAllRemoteHmr) {
    const expectedVanilla = expectedLeaves.vanilla ?? currentVanillaCopy;
    const expectedVue = expectedLeaves.vue ?? currentVueCopy;
    const expectedSvelte = expectedLeaves.svelte ?? currentSvelteCopy;
    if (
      runtime.vanillaHeading !== expectedVanilla.heading ||
      runtime.vanillaAction !== expectedVanilla.action ||
      runtime.vanillaShadowAction !== expectedVanilla.shadowAction ||
      runtime.vanillaPanelBorder !== expectedVanilla.panelBorder
    ) {
      throw new Error(`Webpack direct dev all-remotes HMR vanilla mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (
      runtime.vueHeading !== expectedVue.heading ||
      runtime.vueAction !== expectedVue.action ||
      runtime.vueShadowAction !== expectedVue.shadowAction ||
      runtime.vuePanelBorder !== expectedVue.panelBorder
    ) {
      throw new Error(`Webpack direct dev all-remotes HMR Vue mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (
      runtime.svelteHeading !== expectedSvelte.heading ||
      runtime.svelteAction !== expectedSvelte.action ||
      runtime.svelteShadowAction !== expectedSvelte.shadowAction ||
      runtime.sveltePanelBorder !== expectedSvelte.panelBorder
    ) {
      throw new Error(`Webpack direct dev all-remotes HMR Svelte mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (
      runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
      runtime.vueBackendProfile !== "real backend federation vue profile" ||
      runtime.svelteBackendProfile !== "real backend federation svelte profile"
    ) {
      throw new Error(`Webpack direct dev all-remotes backend rows were not live during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  const leakedSecrets = [
    backendHostSecret,
    backendRemoteSecret,
    backendSvelteSecret,
    backendSvelteShadowSecret,
    backendVanillaSecret,
    backendVanillaShadowSecret,
    backendVueSecret,
    backendVueShadowSecret,
    backendWidgetSecret,
    hostSourceMapSecret,
    remoteSourceMapSecret,
    svelteSourceMapSecret,
    vanillaSourceMapSecret,
    vueSourceMapSecret,
    widgetSourceMapSecret,
  ].filter((secret) => runtime.bodyText.includes(secret));
  if (leakedSecrets.length > 0) {
    throw new Error(`Webpack direct dev HMR leaked sentinels during ${label}: ${JSON.stringify({ leakedSecrets, runtime }, null, 2)}`);
  }
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return (
        event.method === "Network.webSocketCreated" ||
        url.includes("hot-update") ||
        url.includes("desktop.enhancelabs.ai") ||
        url.includes(`:${hostPort}`) ||
        url.includes(`:${remotePort}`) ||
        url.includes(`:${sveltePort}`) ||
        url.includes(`:${vanillaPort}`) ||
        url.includes(`:${vuePort}`) ||
        url.includes(`:${widgetPort}`) ||
        url.includes(new URL(backendUrl).host)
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

let page;

try {
  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?webpack-direct-dev-hmr=${Date.now()}`)}`);
  await waitForReady(page, currentHostCopy, currentRemoteCopy, currentWidgetCopy);
  await startFreshOverlaySession(page, { name: "webpack-mf-direct-dev-hmr" });
  await clearComposer(page);
  await minimizeOverlayChat(page);

  writeUpdatedHostSource();
  await waitForReady(page, nextHostCopy, currentRemoteCopy, currentWidgetCopy);
  let runtime = await readRuntime(page);
  assertRuntime(runtime, "after host edit", nextHostCopy, currentRemoteCopy, currentWidgetCopy);

  writeUpdatedRemoteSource();
  writeUpdatedWidgetSource();
  await waitForReady(page, nextHostCopy, nextRemoteCopy, nextWidgetCopy);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after remote and widget edits", nextHostCopy, nextRemoteCopy, nextWidgetCopy);

  if (directDevAllRemoteHmr) {
    writeUpdatedVanillaSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, nextWidgetCopy, { vanilla: nextVanillaCopy });

    writeUpdatedVueSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, nextWidgetCopy, {
      vanilla: nextVanillaCopy,
      vue: nextVueCopy,
    });

    writeUpdatedSvelteSource();
    const expectedPostEditLeaves = {
      svelte: nextSvelteCopy,
      vanilla: nextVanillaCopy,
      vue: nextVueCopy,
    };
    await waitForReady(page, nextHostCopy, nextRemoteCopy, nextWidgetCopy, expectedPostEditLeaves);
    runtime = await readRuntime(page);
    assertRuntime(runtime, "after all leaf remote edits", nextHostCopy, nextRemoteCopy, nextWidgetCopy, expectedPostEditLeaves);
  }

  await ensureInspectorOn(page);
  await selectAndAssertFresh(page, { expectedText: nextHostCopy.action, selector: "#mf-host-action", timeoutMs: 8000 });
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.action, selector: "#mf-remote-action", timeoutMs: 8000 });
  await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.action, selector: "#mf-widget-action", timeoutMs: 8000 });
  if (directDevAllRemoteHmr) {
    await selectAndAssertFresh(page, { expectedText: nextVanillaCopy.action, selector: "#mf-vanilla-action", timeoutMs: 8000 });
    await selectShadowAndAssertFresh(page, {
      expectedText: nextVanillaCopy.shadowAction,
      hostSelector: "#mf-vanilla-shadow-host",
      selector: "#mf-vanilla-shadow-action",
      timeoutMs: 8000,
    });
    await selectShadowAndAssertFresh(page, {
      expectedText: nextVueCopy.action,
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
      timeoutMs: 8000,
    });
    await selectShadowAndAssertFresh(page, {
      expectedText: nextSvelteCopy.action,
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
      timeoutMs: 8000,
    });
  }
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  const selectedLeaks = [
    backendHostSecret,
    backendRemoteSecret,
    backendSvelteSecret,
    backendSvelteShadowSecret,
    backendVanillaSecret,
    backendVanillaShadowSecret,
    backendVueSecret,
    backendVueShadowSecret,
    backendWidgetSecret,
    hostSourceMapSecret,
    remoteSourceMapSecret,
    svelteSourceMapSecret,
    vanillaSourceMapSecret,
    vueSourceMapSecret,
    widgetSourceMapSecret,
  ].filter((secret) => store.allXml.includes(secret));
  if (selectedLeaks.length > 0) {
    throw new Error(`Webpack direct dev HMR selected XML leaked sentinels: ${JSON.stringify({ selectedLeaks, store }, null, 2)}`);
  }
  const missingSelections = [nextHostCopy.action, nextRemoteCopy.action, nextWidgetCopy.action].filter(
    (text) => !store.allXml.includes(text)
  );
  if (missingSelections.length > 0) {
    throw new Error(`Webpack direct dev HMR selected XML missed selected targets: ${JSON.stringify({ missingSelections, store }, null, 2)}`);
  }
  if (directDevAllRemoteHmr) {
    const missingLeafSelections = [
      nextVanillaCopy.action,
      nextVanillaCopy.shadowAction,
      nextVueCopy.action,
      nextSvelteCopy.action,
    ].filter((text) => !store.allXml.includes(text));
    if (missingLeafSelections.length > 0) {
      throw new Error(
        `Webpack direct dev all-remotes HMR selected XML missed leaf targets: ${JSON.stringify(
          { missingLeafSelections, store },
          null,
          2
        )}`
      );
    }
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
    throw new Error(`Webpack direct dev HMR host socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Webpack direct dev HMR remote socket was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${widgetPort}/ws`))) {
    throw new Error(`Webpack direct dev HMR widget socket was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (directDevAllRemoteHmr) {
    for (const [name, port] of [
      ["vanilla", vanillaPort],
      ["vue", vuePort],
      ["svelte", sveltePort],
    ]) {
      if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${port}/ws`))) {
        throw new Error(`Webpack direct dev all-remotes HMR ${name} socket was not direct: ${JSON.stringify(network, null, 2)}`);
      }
      if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${port}`))) {
        throw new Error(`Webpack direct dev all-remotes HMR ${name} hot-update was missing: ${JSON.stringify(network, null, 2)}`);
      }
    }
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${hostPort}`))) {
    throw new Error(`Webpack direct dev HMR host hot-update was missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Webpack direct dev HMR remote hot-update was missing: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${widgetPort}`))) {
    throw new Error(`Webpack direct dev HMR widget hot-update was missing: ${JSON.stringify(network, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        hostPort,
        directDevAllRemoteHmr,
        network,
        remotePort,
        runtime,
        sveltePort,
        store: { contextPills: store.contextPills.length },
        vanillaPort,
        vuePort,
        widgetPort,
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
  try {
    if (page) await waitForReady(page, currentHostCopy, currentRemoteCopy, currentWidgetCopy);
  } finally {
    page?.close();
  }
}
