import { readFileSync, writeFileSync } from "node:fs";
import {
  backendUrl,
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
  hmrSocketUrls,
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostHmrHost,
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
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteRuntimeUrl,
  remoteSourceMapSecret,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteHmrHost,
  svelteLoopbackUrl,
  sveltePort,
  svelteRuntimeUrl,
  svelteSourceMapSecret,
  svelteUrl,
  vanillaHmrHost,
  vanillaLoopbackBaseUrl,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaRuntimeBaseUrl,
  vanillaSourceMapSecret,
  vanillaUrl,
  vueHmrHost,
  vueLoopbackUrl,
  vuePort,
  vueRuntimeUrl,
  vueSourceMapSecret,
  vueUrl,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetRuntimeUrl,
  widgetSourceMapSecret,
  widgetUrl,
  wsUrlForHost,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);
const vanillaCopyPath = new URL("../vanilla/src/copy.js", import.meta.url);
const vanillaStylesPath = new URL("../vanilla/src/styles.css", import.meta.url);
const vueCopyPath = new URL("../vue/src/copy.js", import.meta.url);
const vueStylesPath = new URL("../vue/src/styles.css", import.meta.url);
const svelteCopyPath = new URL("../svelte/src/copy.js", import.meta.url);
const svelteCardPath = new URL("../svelte/src/SvelteCard.svelte", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");
const originalWidgetStyles = readFileSync(widgetStylesPath, "utf8");
const originalVanillaCopy = readFileSync(vanillaCopyPath, "utf8");
const originalVanillaStyles = readFileSync(vanillaStylesPath, "utf8");
const originalVueCopy = readFileSync(vueCopyPath, "utf8");
const originalVueStyles = readFileSync(vueStylesPath, "utf8");
const originalSvelteCopy = readFileSync(svelteCopyPath, "utf8");
const originalSvelteCard = readFileSync(svelteCardPath, "utf8");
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
const widgetCopyKeys = ["heading", "action", "duplicateFirst", "duplicateSecond", "portalAction", "lazyMetric", "shadowAction"];
const leafRemoteCopyKeys = ["heading", "action", "shadowAction"];

function headerValue(headers, name) {
  const expected = name.toLowerCase();
  const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === expected);
  return String(entry?.[1] || "");
}

function summarizeNetwork(events) {
  return events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return {
          method: event.method,
          type: event.params.type,
          url: event.params.request.url,
        };
      }
      if (event.method === "Network.responseReceived") {
        return {
          headers: event.params.response.headers,
          method: event.method,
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
      };
    });
}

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

function writeUpdatedHostSource() {
  let nextCopy = replaceCopyValues({
    currentCopy: currentHostCopy,
    keys: hostCopyKeys,
    label: "host",
    nextCopy: nextHostCopy,
    source: originalHostCopy,
  });
  let nextStyles = originalHostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");
  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function writeUpdatedRemoteSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentRemoteCopy,
    keys: remoteCopyKeys,
    label: "remote",
    nextCopy: nextRemoteCopy,
    source: originalRemoteCopy,
  });
  const nextStyles = replaceRequired(originalRemoteStyles, "#7b535b", "#435680", "remote panel border");
  writeFileSync(remoteCopyPath, nextCopy);
  writeFileSync(remoteStylesPath, nextStyles);
}

function writeUpdatedWidgetSource() {
  let nextCopy = replaceCopyValues({
    currentCopy: currentWidgetCopy,
    keys: widgetCopyKeys,
    label: "widget",
    nextCopy: nextWidgetCopy,
    source: originalWidgetCopy,
  });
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
  const nextCopy = replaceCopyValues({
    currentCopy: currentVanillaCopy,
    keys: leafRemoteCopyKeys,
    label: "vanilla",
    nextCopy: nextVanillaCopy,
    source: originalVanillaCopy,
  });
  const nextStyles = replaceRequired(originalVanillaStyles, "#546a88", "#694b7a", "vanilla panel border");
  writeFileSync(vanillaCopyPath, nextCopy);
  writeFileSync(vanillaStylesPath, nextStyles);
}

function writeUpdatedVueSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentVueCopy,
    keys: leafRemoteCopyKeys,
    label: "vue",
    nextCopy: nextVueCopy,
    source: originalVueCopy,
  });
  const nextStyles = replaceRequired(originalVueStyles, "#5f6f44", "#5d4e80", "vue panel border");
  writeFileSync(vueCopyPath, nextCopy);
  writeFileSync(vueStylesPath, nextStyles);
}

function writeUpdatedSvelteSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentSvelteCopy,
    keys: leafRemoteCopyKeys,
    label: "svelte",
    nextCopy: nextSvelteCopy,
    source: originalSvelteCopy,
  });
  const nextCard = replaceRequired(originalSvelteCard, "#7d6247", "#6b527d", "svelte panel border");
  writeFileSync(svelteCopyPath, nextCopy);
  writeFileSync(svelteCardPath, nextCard);
}

function writeUpdatedSources() {
  writeUpdatedHostSource();
  writeUpdatedRemoteSource();
  writeUpdatedWidgetSource();
  writeUpdatedVanillaSource();
  writeUpdatedVueSource();
  writeUpdatedSvelteSource();
}

function restoreSources() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
  writeFileSync(widgetCopyPath, originalWidgetCopy);
  writeFileSync(widgetStylesPath, originalWidgetStyles);
  writeFileSync(vanillaCopyPath, originalVanillaCopy);
  writeFileSync(vanillaStylesPath, originalVanillaStyles);
  writeFileSync(vueCopyPath, originalVueCopy);
  writeFileSync(vueStylesPath, originalVueStyles);
  writeFileSync(svelteCopyPath, originalSvelteCopy);
  writeFileSync(svelteCardPath, originalSvelteCard);
}

async function waitForRendered(
  page,
  {
    hostCopy = currentHostCopy,
    remoteCopy = currentRemoteCopy,
    svelteCopy = currentSvelteCopy,
    vanillaCopy = currentVanillaCopy,
    vueCopy = currentVueCopy,
    widgetCopy = currentWidgetCopy,
  } = {}
) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(hostCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(hostCopy.action)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(remoteCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(remoteCopy.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(widgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(widgetCopy.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(widgetCopy.workerResult)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(vanillaCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(vanillaCopy.action)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(vueCopy.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(svelteCopy.action)}`,
    25000
  );
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

async function runtimeSummary(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not running") || document.body.innerText.includes("Dev server is not reachable"),
    bodyHasSourceMapSecret:
      document.body.innerText.includes(${JSON.stringify(hostSourceMapSecret)}) ||
      document.body.innerText.includes(${JSON.stringify(remoteSourceMapSecret)}) ||
      document.body.innerText.includes(${JSON.stringify(widgetSourceMapSecret)}) ||
      document.body.innerText.includes(${JSON.stringify(vanillaSourceMapSecret)}) ||
      document.body.innerText.includes(${JSON.stringify(vueSourceMapSecret)}) ||
      document.body.innerText.includes(${JSON.stringify(svelteSourceMapSecret)}),
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    hostAction: document.querySelector("#mf-host-action")?.innerText || "",
    hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText || "",
    hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText || "",
    hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText || "",
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
    hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteLoads: window.__mfRemoteLoads || [],
    remoteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.crossOrigin || "",
    remoteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.integrity || "",
    remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
    svelteLoads: window.__mfSvelteLoads || [],
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    title: document.title,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaLoads: window.__mfVanillaLoads || [],
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueLoads: window.__mfVueLoads || [],
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

function assertRuntime(
  runtime,
  {
    hostCopy = currentHostCopy,
    remoteCopy = currentRemoteCopy,
    svelteCopy = currentSvelteCopy,
    vanillaCopy = currentVanillaCopy,
    vueCopy = currentVueCopy,
    widgetCopy = currentWidgetCopy,
  } = {}
) {
  if (!runtime.title.includes(String(hostPort)) || !runtime.title.endsWith("— Module Federation Host Smoke")) {
    throw new Error(`Unexpected title during unsafe-eval CSP smoke: ${runtime.title}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during unsafe-eval CSP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
    throw new Error(`Sentinel leaked during unsafe-eval CSP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during unsafe-eval CSP smoke: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
  }
  if (
    runtime.hostHeading !== hostCopy.heading ||
    runtime.hostAction !== hostCopy.action ||
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin ||
    runtime.remoteAction !== remoteCopy.action ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetAction !== widgetCopy.action ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.widgetDirectWorkerPolicy !== widgetCopy.directWorkerPolicy ||
    runtime.widgetWorkerResult !== widgetCopy.workerResult ||
    runtime.vanillaAction !== vanillaCopy.action ||
    runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
    runtime.vueAction !== vueCopy.action ||
    runtime.svelteAction !== svelteCopy.action
  ) {
    throw new Error(`Runtime mismatch during unsafe-eval CSP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScripts(runtime) {
  const checks = [
    ["remote", runtime.remoteScriptSrc, `${remoteRuntimeUrl}/remoteEntry.js`, runtime.remoteLoads],
    ["widget", runtime.widgetScriptSrc, `${widgetRuntimeUrl}/remoteEntry.js`, runtime.widgetLoads],
    ["vanilla", runtime.vanillaScriptSrc, `${vanillaRuntimeBaseUrl}/remoteEntry.js`, runtime.vanillaLoads],
    ["vue", runtime.vueScriptSrc, `${vueRuntimeUrl}/remoteEntry.js`, runtime.vueLoads],
    ["svelte", runtime.svelteScriptSrc, `${svelteRuntimeUrl}/remoteEntry.js`, runtime.svelteLoads],
  ];
  for (const [name, actualSrc, expectedSrc, loads] of checks) {
    if (actualSrc !== expectedSrc) {
      throw new Error(`${name} promise remote script src mismatch: ${JSON.stringify({ actualSrc, expectedSrc }, null, 2)}`);
    }
    if (!loads.some((load) => load.status === "loaded" && load.url === expectedSrc)) {
      throw new Error(`${name} promise remote load not recorded: ${JSON.stringify({ expectedSrc, loads }, null, 2)}`);
    }
  }
  if (runtime.remoteScriptIntegrity || runtime.remoteScriptCrossOrigin) {
    throw new Error(`Dev promise remote unexpectedly used production SRI/crossorigin attributes: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertCsp(network) {
  const documentResponse = network.find(
    (event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith(hostUrl)
  );
  const documentCsp = headerValue(documentResponse?.headers, "Content-Security-Policy");
  if (!documentCsp) throw new Error(`Missing document CSP response: ${JSON.stringify(network, null, 2)}`);
  const cspOrigin = (url) => new URL(url).origin;
  const requiredTokens = [
    "default-src 'self'",
    "script-src",
    "'unsafe-eval'",
    "'unsafe-inline'",
    cspOrigin(remoteUrl),
    cspOrigin(widgetUrl),
    cspOrigin(vanillaUrl),
    cspOrigin(vueUrl),
    cspOrigin(svelteUrl),
    cspOrigin(remoteRuntimeUrl),
    cspOrigin(widgetRuntimeUrl),
    cspOrigin(vanillaRuntimeBaseUrl),
    cspOrigin(vueRuntimeUrl),
    cspOrigin(svelteRuntimeUrl),
    cspOrigin(backendUrl),
    "overlay.localhost",
    "desktop.enhancelabs.ai",
    "tomato.enhancelabs.ai",
    "cheese.enhancelabs.ai",
  ];
  const missing = requiredTokens.filter((token) => !documentCsp.includes(token));
  if (missing.length > 0) {
    throw new Error(`Expanded unsafe-eval CSP is missing tokens: ${JSON.stringify({ documentCsp, missing }, null, 2)}`);
  }
  return documentCsp;
}

function assertNetwork(network) {
  const expectedFailureText = new Set(["net::ERR_ABORTED", "net::ERR_BLOCKED_BY_ORB"]);
  const failed = network.filter((event) => event.method === "Network.loadingFailed" && !expectedFailureText.has(event.errorText));
  if (failed.length > 0) throw new Error(`Network failures during unsafe-eval CSP smoke: ${JSON.stringify(failed, null, 2)}`);

  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR WebSocket: ${JSON.stringify(network, null, 2)}`);
  }
  const directHostHmrUrls = [
    `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`,
    `ws://127.0.0.1:${hostPort}${hostHmrPath}`,
    wsUrlForHost("::1", hostPort, hostHmrPath),
    ...(hostHmrHost ? [wsUrlForHost(hostHmrHost, hostPort, hostHmrPath)] : []),
  ];
  if (network.some((event) => event.method === "Network.webSocketCreated" && directHostHmrUrls.includes(event.url))) {
    throw new Error(`Host HMR socket stayed direct during unsafe-eval CSP smoke: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
    throw new Error(`Did not observe direct host app WebSocket: ${JSON.stringify(network, null, 2)}`);
  }

  const directSocketGroups = [
    ["React remote", hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl })],
    ["nested widget", hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl })],
    ["vanilla remote", hmrSocketUrls({ configuredHost: vanillaHmrHost, loopbackUrl: vanillaLoopbackUrl, port: vanillaPort, url: vanillaUrl })],
    ["Vue remote", hmrSocketUrls({ configuredHost: vueHmrHost, loopbackUrl: vueLoopbackUrl, port: vuePort, url: vueUrl })],
    ["Svelte remote", hmrSocketUrls({ configuredHost: svelteHmrHost, loopbackUrl: svelteLoopbackUrl, port: sveltePort, url: svelteUrl })],
  ];
  for (const [label, urls] of directSocketGroups) {
    if (!network.some((event) => event.method === "Network.webSocketCreated" && urls.includes(event.url))) {
      throw new Error(`Did not observe direct ${label} HMR socket: ${JSON.stringify({ urls, network }, null, 2)}`);
    }
  }

  for (const url of [
    `${remoteRuntimeUrl}/remoteEntry.js`,
    `${widgetRuntimeUrl}/remoteEntry.js`,
    `${vanillaRuntimeBaseUrl}/remoteEntry.js`,
    `${vueRuntimeUrl}/remoteEntry.js`,
    `${svelteRuntimeUrl}/remoteEntry.js`,
  ]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url)) {
      throw new Error(`Missing promise remote entry response ${url}: ${JSON.stringify(network, null, 2)}`);
    }
  }

  for (const backendPath of ["/api/host-profile", "/api/remote-profile", "/api/widget-profile", "/api/vanilla-profile"]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
      throw new Error(`Did not observe backend ${backendPath}: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

async function assertNoReload(page, expectedTimeOrigin, label) {
  const actualTimeOrigin = await page.evaluate("performance.timeOrigin");
  if (actualTimeOrigin !== expectedTimeOrigin) {
    throw new Error(
      `Unexpected page reload during unsafe-eval promise remote ${label}: ${JSON.stringify(
        { actualTimeOrigin, expectedTimeOrigin },
        null,
        2
      )}`
    );
  }
}

function assertHotUpdates(network, targets) {
  const expectedTargets = targets ?? [
    ["host", hostPort],
    ["remote", remotePort],
    ["widget", widgetPort],
    ["vanilla", vanillaPort],
    ["vue", vuePort],
    ["svelte", sveltePort],
  ];
  for (const [name, targetPort] of expectedTargets) {
    if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${targetPort}`))) {
      throw new Error(`Missing ${name} hot-update after unsafe-eval promise remote edit: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

async function updateAndAssert(page, { label, port, update, waitOptions, timeOrigin }) {
  const startEventIndex = page.events.length;
  update();
  await waitForRendered(page, waitOptions);
  await assertNoReload(page, timeOrigin, label);
  assertHotUpdates(summarizeNetwork(page.events.slice(startEventIndex)), [[label, port]]);
}

let page;

try {
  page = await connectPreview(port);
  page.events.length = 0;
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("remote", ${JSON.stringify(remoteRuntimeUrl)});
    url.searchParams.set("widget", ${JSON.stringify(widgetRuntimeUrl)});
    url.searchParams.set("vanilla", ${JSON.stringify(vanillaRuntimeBaseUrl)});
    url.searchParams.set("vue", ${JSON.stringify(vueRuntimeUrl)});
    url.searchParams.set("svelte", ${JSON.stringify(svelteRuntimeUrl)});
    url.searchParams.set("promise-unsafe-eval-csp", String(Date.now()));
    location.href = url.toString();
  })()`);
  await waitForRendered(page);

  const runtime = await runtimeSummary(page);
  const network = summarizeNetwork(page.events);
  const documentCsp = assertCsp(network);
  assertRuntime(runtime);
  assertScripts(runtime);
  assertNetwork(network);

  const timeOrigin = await page.evaluate("performance.timeOrigin");
  const expected = {};

  expected.hostCopy = nextHostCopy;
  await updateAndAssert(page, {
    label: "host",
    port: hostPort,
    timeOrigin,
    update: writeUpdatedHostSource,
    waitOptions: expected,
  });

  expected.remoteCopy = nextRemoteCopy;
  await updateAndAssert(page, {
    label: "remote",
    port: remotePort,
    timeOrigin,
    update: writeUpdatedRemoteSource,
    waitOptions: expected,
  });

  expected.widgetCopy = nextWidgetCopy;
  await updateAndAssert(page, {
    label: "widget",
    port: widgetPort,
    timeOrigin,
    update: writeUpdatedWidgetSource,
    waitOptions: expected,
  });

  expected.vanillaCopy = nextVanillaCopy;
  await updateAndAssert(page, {
    label: "vanilla",
    port: vanillaPort,
    timeOrigin,
    update: writeUpdatedVanillaSource,
    waitOptions: expected,
  });

  expected.vueCopy = nextVueCopy;
  await updateAndAssert(page, {
    label: "vue",
    port: vuePort,
    timeOrigin,
    update: writeUpdatedVueSource,
    waitOptions: expected,
  });

  expected.svelteCopy = nextSvelteCopy;
  await updateAndAssert(page, {
    label: "svelte",
    port: sveltePort,
    timeOrigin,
    update: writeUpdatedSvelteSource,
    waitOptions: expected,
  });

  const updatedRuntime = await runtimeSummary(page);
  assertRuntime(updatedRuntime, {
    hostCopy: nextHostCopy,
    remoteCopy: nextRemoteCopy,
    svelteCopy: nextSvelteCopy,
    vanillaCopy: nextVanillaCopy,
    vueCopy: nextVueCopy,
    widgetCopy: nextWidgetCopy,
  });

  await startFreshOverlaySession(page, { name: "promise-unsafe-eval-mf" });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectAndAssertFresh(page, { expectedText: nextHostCopy.action, selector: "#mf-host-action" });
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.action, selector: "#mf-remote-action" });
  await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.workerResult, selector: "#mf-widget-worker-result" });
  await selectAndAssertFresh(page, { expectedText: nextVanillaCopy.action, selector: "#mf-vanilla-action" });
  await selectShadowAndAssertFresh(page, {
    expectedText: nextVueCopy.action,
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-action",
  });
  await selectShadowAndAssertFresh(page, {
    expectedText: nextSvelteCopy.action,
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-action",
  });
  const store = await storeSummary(page);
  if (
    !store.allXml.includes(nextHostCopy.action) ||
    !store.allXml.includes(nextRemoteCopy.action) ||
    !store.allXml.includes(nextWidgetCopy.workerResult) ||
    !store.allXml.includes(nextVanillaCopy.action) ||
    !store.allXml.includes(nextVueCopy.action) ||
    !store.allXml.includes(nextSvelteCopy.action)
  ) {
    throw new Error(`Unsafe-eval selected XML missed expected post-edit content: ${JSON.stringify(store, null, 2)}`);
  }
  await ensureInspectorOff(page);

  console.log(
    JSON.stringify(
      {
        documentCsp,
        hotUpdateTargets: [hostPort, remotePort, widgetPort, vanillaPort, vuePort, sveltePort],
        runtime: {
          remoteLoads: updatedRuntime.remoteLoads,
          svelteLoads: updatedRuntime.svelteLoads,
          vanillaLoads: updatedRuntime.vanillaLoads,
          vueLoads: updatedRuntime.vueLoads,
          widgetLoads: updatedRuntime.widgetLoads,
        },
        store: {
          contextPills: store.contextPills.length,
        },
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
  try {
    if (page) await waitForRendered(page);
  } finally {
    page?.close();
  }
}
