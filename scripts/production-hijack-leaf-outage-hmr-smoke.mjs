import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendPort,
  backendUrl,
  browserPort,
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
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  sveltePort,
  svelteSourceMapSecret,
  targetRect,
  vanillaLoopbackBaseUrl,
  vanillaPort,
  vanillaSourceMapSecret,
  vueLoopbackUrl,
  vuePort,
  vueSourceMapSecret,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const knownModes = new Set(["down", "recover"]);
const firstArg = process.argv[3] ?? "svelte";
const secondArg = process.argv[4] ?? "down";
const mode = knownModes.has(firstArg) ? firstArg : secondArg;
const leafName = knownModes.has(firstArg) ? (process.argv[4] ?? "svelte") : firstArg;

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

const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);
const vanillaCopyPath = new URL("../vanilla/src/copy.js", import.meta.url);
const vanillaStylesPath = new URL("../vanilla/src/styles.css", import.meta.url);
const vueCopyPath = new URL("../vue/src/copy.js", import.meta.url);
const vueStylesPath = new URL("../vue/src/styles.css", import.meta.url);
const svelteCopyPath = new URL("../svelte/src/copy.js", import.meta.url);
const svelteCardPath = new URL("../svelte/src/SvelteCard.svelte", import.meta.url);

const originalSources = {
  hostCopy: readFileSync(hostCopyPath, "utf8"),
  hostStyles: readFileSync(hostStylesPath, "utf8"),
  svelteCard: readFileSync(svelteCardPath, "utf8"),
  svelteCopy: readFileSync(svelteCopyPath, "utf8"),
  vanillaCopy: readFileSync(vanillaCopyPath, "utf8"),
  vanillaStyles: readFileSync(vanillaStylesPath, "utf8"),
  vueCopy: readFileSync(vueCopyPath, "utf8"),
  vueStyles: readFileSync(vueStylesPath, "utf8"),
  widgetCopy: readFileSync(widgetCopyPath, "utf8"),
  widgetStyles: readFileSync(widgetStylesPath, "utf8"),
};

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
const runtimeSecrets = [
  hostSourceMapSecret,
  remoteSourceMapSecret,
  widgetSourceMapSecret,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
  svelteSourceMapSecret,
];

const leafConfigs = {
  svelte: {
    actionSelector: "#mf-svelte-action",
    copyPath: svelteCopyPath,
    currentCopy: currentSvelteCopy,
    entryBaseUrl: svelteLoopbackUrl,
    errorActionSelector: "#mf-svelte-error-action",
    errorActionText: "Reload svelte",
    errorPanelSelector: "#mf-svelte-error-panel",
    headingSelector: "#mf-svelte-heading",
    hostSelector: "#mf-svelte-shadow-host",
    loadProperty: "__mfSvelteLoads",
    name: "svelte",
    nextCopy: nextSvelteCopy,
    panelBorder: "rgb(107, 82, 125)",
    panelBorderSource: "#7d6247",
    panelFile: svelteCardPath,
    panelSelector: ".svelte-remote-panel",
    port: sveltePort,
    shadowActionSelector: "#mf-svelte-shadow-action",
    shadowBackendSelector: "#mf-svelte-shadow-backend",
  },
  vanilla: {
    actionSelector: "#mf-vanilla-action",
    copyPath: vanillaCopyPath,
    currentCopy: currentVanillaCopy,
    entryBaseUrl: vanillaLoopbackBaseUrl,
    errorActionSelector: "#mf-vanilla-error-action",
    errorActionText: "Reload vanilla",
    errorPanelSelector: "#mf-vanilla-error-panel",
    headingSelector: "#mf-vanilla-heading",
    hostSelector: "#mf-vanilla-shadow-host",
    loadProperty: "__mfVanillaLoads",
    name: "vanilla",
    nextCopy: nextVanillaCopy,
    panelBorder: "rgb(105, 75, 122)",
    panelBorderSource: "#546a88",
    panelFile: vanillaStylesPath,
    panelSelector: ".vanilla-remote-panel",
    port: vanillaPort,
    shadowActionSelector: "#mf-vanilla-shadow-action",
    shadowBackendSelector: "#mf-vanilla-shadow-backend",
  },
  vue: {
    actionSelector: "#mf-vue-action",
    copyPath: vueCopyPath,
    currentCopy: currentVueCopy,
    entryBaseUrl: vueLoopbackUrl,
    errorActionSelector: "#mf-vue-error-action",
    errorActionText: "Reload vue",
    errorPanelSelector: "#mf-vue-error-panel",
    headingSelector: "#mf-vue-heading",
    hostSelector: "#mf-vue-shadow-host",
    loadProperty: "__mfVueLoads",
    name: "vue",
    nextCopy: nextVueCopy,
    panelBorder: "rgb(93, 78, 128)",
    panelBorderSource: "#5f6f44",
    panelFile: vueStylesPath,
    panelSelector: ".vue-remote-panel",
    port: vuePort,
    shadowActionSelector: "#mf-vue-shadow-action",
    shadowBackendSelector: "#mf-vue-shadow-backend",
  },
  widget: {
    actionSelector: "#mf-widget-action",
    copyPath: widgetCopyPath,
    currentCopy: currentWidgetCopy,
    entryBaseUrl: widgetLoopbackUrl,
    errorActionSelector: "#mf-widget-error-action",
    errorActionText: "Reload widget",
    errorPanelSelector: "#mf-widget-error-panel",
    headingSelector: "#mf-widget-heading",
    hostSelector: "#mf-widget-shadow-host",
    loadProperty: "__mfWidgetLoads",
    name: "widget",
    nextCopy: nextWidgetCopy,
    panelBorder: "rgb(112, 70, 104)",
    panelBorderSource: "#3f6f6c",
    panelFile: widgetStylesPath,
    panelSelector: "#mf-widget-panel",
    port: widgetPort,
    shadowActionSelector: "#mf-widget-shadow-action",
    shadowBackendSelector: "#mf-widget-shadow-backend",
    workerResultSelector: "#mf-widget-worker-result",
  },
};

const leaf = leafConfigs[leafName];
if (!leaf) throw new Error(`Unknown leaf remote ${leafName}; expected ${Object.keys(leafConfigs).join(", ")}`);
if (!knownModes.has(mode)) throw new Error(`Unknown mode ${mode}; expected down or recover`);

process.on("exit", () => {
  restoreAllSources();
});

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let updated = source;
  for (const key of keys) {
    updated = replaceRequired(updated, currentCopy[key], nextCopy[key], `${label} copy ${key}`);
  }
  return updated;
}

function restoreAllSources() {
  writeFileSync(hostCopyPath, originalSources.hostCopy);
  writeFileSync(hostStylesPath, originalSources.hostStyles);
  writeFileSync(widgetCopyPath, originalSources.widgetCopy);
  writeFileSync(widgetStylesPath, originalSources.widgetStyles);
  writeFileSync(vanillaCopyPath, originalSources.vanillaCopy);
  writeFileSync(vanillaStylesPath, originalSources.vanillaStyles);
  writeFileSync(vueCopyPath, originalSources.vueCopy);
  writeFileSync(vueStylesPath, originalSources.vueStyles);
  writeFileSync(svelteCopyPath, originalSources.svelteCopy);
  writeFileSync(svelteCardPath, originalSources.svelteCard);
}

function writeUpdatedHostSource() {
  let nextCopy = originalSources.hostCopy;
  for (const key of hostCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentHostCopy[key], nextHostCopy[key], `host copy ${key}`);
  }
  let nextStyles = originalSources.hostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");
  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function writeUpdatedLeafSource(target) {
  let nextCopy = replaceCopyValues({
    currentCopy: target.currentCopy,
    keys: target.name === "widget" ? widgetCopyKeys : leafCopyKeys,
    label: target.name,
    nextCopy: target.nextCopy,
    source: originalSources[`${target.name}Copy`],
  });
  if (target.name === "widget") {
    nextCopy = replaceRequired(
      nextCopy,
      currentWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
      nextWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
      "widget copy workerResult"
    );
  }
  const nextPanel = replaceRequired(
    readFileSync(target.panelFile, "utf8"),
    target.panelBorderSource,
    colorToHex(target.panelBorder),
    `${target.name} panel border`
  );
  writeFileSync(target.copyPath, nextCopy);
  writeFileSync(target.panelFile, nextPanel);
}

function colorToHex(rgb) {
  const channels = rgb.match(/\d+/g)?.map(Number) ?? [];
  if (channels.length !== 3) throw new Error(`Unsupported rgb color: ${rgb}`);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-leaf-outage-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve host HTML: ${html.slice(0, 300)}`);
  }
  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-leaf-outage-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: sha256(body),
      hasUpdatedHostCopy: body.includes(nextHostCopy.heading) || body.includes(nextHostCopy.action),
      status: scriptResponse.status,
      url: src,
    });
  }
  return { htmlHash: sha256(html), scripts, status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostCopy)) {
    throw new Error(`Raw production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function summarizeNetwork(page) {
  const requestUrls = new Map();
  const interestingPorts = [browserPort, hostPort, remotePort, widgetPort, vanillaPort, vuePort, sveltePort, backendPort];
  const shouldInclude = (url) =>
    url.includes("desktop.enhancelabs.ai") || interestingPorts.some((port) => url.includes(`:${port}`));

  return page.events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return shouldInclude(event.params.request.url);
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return shouldInclude(event.params.response.url);
      }
      if (event.method === "Network.loadingFailed") {
        return shouldInclude(requestUrls.get(event.params.requestId) || "");
      }
      return false;
    })
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || requestUrls.get(event.params.requestId) || "";
      return !url.startsWith("data:image/");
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
        url: requestUrls.get(event.params.requestId) || "",
      };
    });
}

function assertHostHmr(network, label) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Host HMR socket was not bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && (event.url.includes(`:${browserPort}`) || event.url.includes(`:${hostPort}`)))) {
    throw new Error(`Host hot-update was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertLeafHmr(network, target, label) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${target.port}/ws`))) {
    throw new Error(`${target.name} HMR socket was not direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${target.port}`))) {
    throw new Error(`${target.name} hot-update was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    network.some(
      (event) =>
        event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes("/dev-server/ws")
    )
  ) {
    throw new Error(`${target.name} HMR socket was bridged instead of direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

async function assertSelectedXmlClean(page, label) {
  const store = await storeSummary(page);
  if (store.leakedSecrets.length > 0) {
    throw new Error(`Selected XML leaked runtime secrets during ${label}: ${JSON.stringify(store, null, 2)}`);
  }
  for (const secret of runtimeSecrets) {
    if (store.allXml.includes(secret)) {
      throw new Error(`Selected XML leaked ${secret} during ${label}: ${JSON.stringify(store, null, 2)}`);
    }
  }
}

async function setLoopbackRemoteQueryAndReload(page) {
  await page.evaluate(`(() => {
    const url = new URL(${JSON.stringify(`${hostUrl}/`)});
    url.searchParams.set("webpack-mf-production-hijack-leaf-outage", String(Date.now()));
    url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
    url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
    url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
    url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
    url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
}

async function waitForSharedRuntime(page, expectedHost = currentHostCopy) {
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function waitForHealthyLeaf(page, target, expectedCopy = target.currentCopy) {
  if (target.name === "widget") {
    await page.waitFor(`document.querySelector(${JSON.stringify(target.headingSelector)})?.innerText === ${JSON.stringify(expectedCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector(${JSON.stringify(target.actionSelector)})?.innerText === ${JSON.stringify(expectedCopy.action)}`, 30000);
    await page.waitFor(`document.querySelector(${JSON.stringify(target.workerResultSelector)})?.innerText === ${JSON.stringify(expectedCopy.workerResult)}`, 30000);
    await page.waitFor(
      `document.querySelector(${JSON.stringify(target.hostSelector)})?.shadowRoot?.querySelector(${JSON.stringify(target.shadowActionSelector)})?.innerText === ${JSON.stringify(
        expectedCopy.shadowAction
      )}`,
      30000
    );
    return;
  }

  const queryRoot =
    target.name === "vanilla" ? `document` : `document.querySelector(${JSON.stringify(target.hostSelector)})?.shadowRoot`;
  await page.waitFor(`${queryRoot}?.querySelector(${JSON.stringify(target.headingSelector)})?.innerText === ${JSON.stringify(expectedCopy.heading)}`, 30000);
  await page.waitFor(`${queryRoot}?.querySelector(${JSON.stringify(target.actionSelector)})?.innerText === ${JSON.stringify(expectedCopy.action)}`, 30000);
  await page.waitFor(
    `document.querySelector(${JSON.stringify(target.hostSelector)})?.shadowRoot?.querySelector(${JSON.stringify(target.shadowActionSelector)})?.innerText === ${JSON.stringify(
      expectedCopy.shadowAction
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector(${JSON.stringify(target.hostSelector)})?.shadowRoot?.querySelector(${JSON.stringify(target.shadowBackendSelector)})?.innerText === ${JSON.stringify(
      expectedCopy.shadowBackend
    )}`,
    30000
  );
}

async function waitForHealthyLeavesExcept(page, downLeafName) {
  for (const target of Object.values(leafConfigs)) {
    if (target.name !== downLeafName) await waitForHealthyLeaf(page, target);
  }
}

async function readRuntime(page, target) {
  return await page.evaluate(`(() => {
    const target = ${JSON.stringify({
      actionSelector: target.actionSelector,
      errorActionSelector: target.errorActionSelector,
      errorPanelSelector: target.errorPanelSelector,
      headingSelector: target.headingSelector,
      hostSelector: target.hostSelector,
      loadProperty: target.loadProperty,
      name: target.name,
      panelSelector: target.panelSelector,
      shadowActionSelector: target.shadowActionSelector,
    })};
    const root = target.name === "widget" || target.name === "vanilla"
      ? document
      : document.querySelector(target.hostSelector)?.shadowRoot;
    return {
      bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
      bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
      leafAction: root?.querySelector(target.actionSelector)?.innerText || "",
      leafErrorAction: document.querySelector(target.errorActionSelector)?.innerText || "",
      leafErrorPresent: Boolean(document.querySelector(target.errorPanelSelector)),
      leafHeading: root?.querySelector(target.headingSelector)?.innerText || "",
      leafLoads: window[target.loadProperty] || [],
      leafPanelPresent: target.name === "vue" || target.name === "svelte"
        ? Boolean(document.querySelector(target.hostSelector))
        : Boolean(document.querySelector(target.panelSelector)),
      leafShadowAction: document.querySelector(target.hostSelector)?.shadowRoot?.querySelector(target.shadowActionSelector)?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
      remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText || "",
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      title: document.title,
      url: location.href
    };
  })()`);
}

async function selectLeafAction(page, target, expectedCopy) {
  if (target.name === "widget" || target.name === "vanilla") {
    await selectAndAssertFresh(page, { expectedText: expectedCopy.action, selector: target.actionSelector });
  } else {
    await selectShadowAndAssertFresh(page, {
      expectedText: expectedCopy.action,
      hostSelector: target.hostSelector,
      selector: target.actionSelector,
    });
  }
  await selectShadowAndAssertFresh(page, {
    expectedText: expectedCopy.shadowAction,
    hostSelector: target.hostSelector,
    selector: target.shadowActionSelector,
  });
}

async function runDownMode(page, target) {
  const rawHostBefore = await fetchRawProductionHostControl();
  await setLoopbackRemoteQueryAndReload(page);
  await waitForSharedRuntime(page);
  await page.waitFor(`document.querySelector(${JSON.stringify(target.errorActionSelector)})?.innerText === ${JSON.stringify(target.errorActionText)}`, 30000);
  await waitForHealthyLeavesExcept(page, target.name);

  const downRuntime = await readRuntime(page, target);
  if (
    !downRuntime.overlayPresent ||
    downRuntime.hasEnhanceStatusPage ||
    downRuntime.bodyHasDevServerStatus ||
    downRuntime.bodyHasBackendSecret ||
    downRuntime.leafPanelPresent ||
    downRuntime.leafErrorAction !== target.errorActionText
  ) {
    throw new Error(`Unexpected ${target.name} production-hijack down state: ${JSON.stringify(downRuntime, null, 2)}`);
  }
  if (!downRuntime.leafLoads.some((load) => load.status === "error" && load.url === `${target.entryBaseUrl}/remoteEntry.js`)) {
    throw new Error(`${target.name} outage did not record failed remoteEntry load: ${JSON.stringify(downRuntime, null, 2)}`);
  }

  writeUpdatedHostSource();
  await waitForSharedRuntime(page, nextHostCopy);
  const rawHostAfterEdit = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, `${target.name} down host edit`);
  const networkAfterHostEdit = summarizeNetwork(page);
  assertHostHmr(networkAfterHostEdit, `${target.name} down host edit`);

  await startFreshOverlaySession(page, { name: `prod-leaf-${target.name}-down` });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectAndAssertFresh(page, { expectedText: nextHostCopy.action, selector: "#mf-host-action" });
  await selectAndAssertFresh(page, { expectedText: target.errorActionText, selector: target.errorActionSelector });
  await ensureInspectorOff(page);
  await assertSelectedXmlClean(page, `${target.name} production-hijack down`);

  restoreAllSources();
  await waitForSharedRuntime(page, currentHostCopy);
  const rawHostAfterRestore = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, `${target.name} down host restore`);

  return {
    mode,
    networkEvents: networkAfterHostEdit.length,
    rawHostBefore,
    rawHostAfterEdit,
    rawHostAfterRestore,
    runtime: await readRuntime(page, target),
  };
}

async function runRecoverMode(page, target) {
  const rawHostBefore = await fetchRawProductionHostControl();
  const errorAction = await targetRect(page, target.errorActionSelector);
  if (!errorAction) throw new Error(`${target.name} error action was not present before recovery`);
  await clickAt(page, errorAction.center.x, errorAction.center.y);
  await waitForSharedRuntime(page);
  await waitForHealthyLeaf(page, target);

  writeUpdatedLeafSource(target);
  await waitForHealthyLeaf(page, target, target.nextCopy);
  const networkAfterLeafEdit = summarizeNetwork(page);
  assertLeafHmr(networkAfterLeafEdit, target, `${target.name} recovery edit`);
  const rawHostAfterLeafEdit = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterLeafEdit, `${target.name} recovery leaf edit`);

  await startFreshOverlaySession(page, { name: `prod-leaf-${target.name}-recover` });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectLeafAction(page, target, target.nextCopy);
  await ensureInspectorOff(page);
  await assertSelectedXmlClean(page, `${target.name} production-hijack recover`);

  restoreAllSources();
  await waitForHealthyLeaf(page, target, target.currentCopy);
  const rawHostAfterRestore = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, `${target.name} recovery restore`);

  return {
    mode,
    networkEvents: networkAfterLeafEdit.length,
    rawHostAfterLeafEdit,
    rawHostAfterRestore,
    rawHostBefore,
    runtime: await readRuntime(page, target),
  };
}

const page = await connectPreview(previewCdpPort);
try {
  const result = mode === "down" ? await runDownMode(page, leaf) : await runRecoverMode(page, leaf);
  console.log(
    JSON.stringify(
      {
        backendUrl,
        browserPort,
        hostHmrPath,
        hostPort,
        leaf: leaf.name,
        leafPort: leaf.port,
        mode,
        ...result,
      },
      null,
      2
    )
  );
} finally {
  page.close();
  restoreAllSources();
}
