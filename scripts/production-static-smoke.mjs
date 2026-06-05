import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  backendUrl,
  backendPort,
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
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostPort,
  hostUrl,
  minimizeOverlayChat,
  remoteLoopbackUrl,
  remotePort,
  remoteUrl,
  selectAndAssertFresh,
  selectIframeAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  sveltePort,
  svelteUrl,
  vanillaLoopbackUrl,
  vanillaPort,
  vanillaUrl,
  vueLoopbackUrl,
  vuePort,
  vueUrl,
  widgetLoopbackUrl,
  widgetPort,
  widgetUrl,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const productionToken = `production-static-${Date.now()}`;

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "VUE_PORT", port: vuePort },
    { name: "SVELTE_PORT", port: sveltePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function normalizeAliasPath(value, name) {
  const raw = (value || "").trim();
  if (!raw) throw new Error(`${name} must be set for production static smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function aliasBaseUrl(origin, aliasPath) {
  return `${origin}${aliasPath}`;
}

function entryUrl(origin, aliasPath, cacheSuffix) {
  return `${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js?prod-cache=${productionToken}-${cacheSuffix}`;
}

function remoteEntryIntegrity(projectName) {
  const body = readFileSync(new URL(`../${projectName}/dist/remoteEntry.js`, import.meta.url));
  return `sha384-${createHash("sha384").update(body).digest("base64")}`;
}

function summarizeNetwork(events) {
  return events
    .filter(
      (event) =>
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
        return { method: event.method, type: event.params.type, url: event.params.request.url };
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

function headerValue(headers, name) {
  const expected = name.toLowerCase();
  const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === expected);
  return entry?.[1] || "";
}

const aliases = {
  remote: normalizeAliasPath(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf", "REMOTE_PUBLIC_PATH_ALIAS"),
  svelte: normalizeAliasPath(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf", "SVELTE_PUBLIC_PATH_ALIAS"),
  vanilla: normalizeAliasPath(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf", "VANILLA_PUBLIC_PATH_ALIAS"),
  vue: normalizeAliasPath(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf", "VUE_PUBLIC_PATH_ALIAS"),
  widget: normalizeAliasPath(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf", "WIDGET_PUBLIC_PATH_ALIAS"),
};
const aliasBases = {
  remote: aliasBaseUrl(remoteLoopbackUrl, aliases.remote),
  svelte: aliasBaseUrl(svelteLoopbackUrl, aliases.svelte),
  vanilla: aliasBaseUrl(vanillaLoopbackUrl, aliases.vanilla),
  vue: aliasBaseUrl(vueLoopbackUrl, aliases.vue),
  widget: aliasBaseUrl(widgetLoopbackUrl, aliases.widget),
};
const entryUrls = {
  remote: entryUrl(remoteLoopbackUrl, aliases.remote, "remote"),
  svelte: entryUrl(svelteLoopbackUrl, aliases.svelte, "svelte"),
  vanilla: entryUrl(vanillaLoopbackUrl, aliases.vanilla, "vanilla"),
  vue: entryUrl(vueLoopbackUrl, aliases.vue, "vue"),
  widget: entryUrl(widgetLoopbackUrl, aliases.widget, "widget"),
};
const entryIntegrities = {
  remote: remoteEntryIntegrity("remote"),
  svelte: remoteEntryIntegrity("svelte"),
  vanilla: remoteEntryIntegrity("vanilla"),
  vue: remoteEntryIntegrity("vue"),
  widget: remoteEntryIntegrity("widget"),
};

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

await page.evaluate(`(() => {
  const url = new URL(location.href);
  url.pathname = "/";
  url.hash = "";
  url.searchParams.set("remote", ${JSON.stringify(entryUrls.remote)});
  url.searchParams.set("widget", ${JSON.stringify(entryUrls.widget)});
  url.searchParams.set("vanilla", ${JSON.stringify(entryUrls.vanilla)});
  url.searchParams.set("vue", ${JSON.stringify(entryUrls.vue)});
  url.searchParams.set("svelte", ${JSON.stringify(entryUrls.svelte)});
  url.searchParams.set("remoteIntegrity", ${JSON.stringify(entryIntegrities.remote)});
  url.searchParams.set("widgetIntegrity", ${JSON.stringify(entryIntegrities.widget)});
  url.searchParams.set("vanillaIntegrity", ${JSON.stringify(entryIntegrities.vanilla)});
  url.searchParams.set("vueIntegrity", ${JSON.stringify(entryIntegrities.vue)});
  url.searchParams.set("svelteIntegrity", ${JSON.stringify(entryIntegrities.svelte)});
  location.href = url.toString();
})()`);

await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(currentWidgetCopy.lazyMetric)}`, 25000);
await page.waitFor(
  `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`,
  25000
);
await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 25000);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(currentHostCopy.iframeBackend)}`,
  20000
);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(() => ({
  bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
  bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not running") || document.body.innerText.includes("Dev server is not reachable"),
  bodyHasProductionRuntimeSecret: document.body.innerText.includes("production-runtime-config-secret-federation-durable"),
  bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
  cspViolations: window.__mfCspViolations || [],
  hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
  hostAction: document.querySelector("#mf-host-action")?.innerText,
  hostAppSocketMessage: document.querySelector("#mf-host-app-socket-message")?.innerText,
  hostAppSocketOrigin: document.querySelector("#mf-host-app-socket-origin")?.innerText,
  hostAppSocketStatus: document.querySelector("#mf-host-app-socket-status")?.innerText,
  hostBackendEvent: document.querySelector("#mf-host-backend-event")?.innerText,
  hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
  hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
  hostHeading: document.querySelector("#mf-host-heading")?.innerText,
  overlayPresent: Boolean(document.querySelector("enhance-overlay")),
  remoteAction: document.querySelector("#mf-remote-action")?.innerText,
  remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
  remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
  remoteLoads: window.__mfRemoteLoads || [],
  remoteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.crossOrigin || "",
  remoteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.integrity || "",
  remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
  rootBackground: getComputedStyle(document.documentElement).backgroundColor,
  sameOriginIframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText,
  svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
  svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
  svelteLoads: window.__mfSvelteLoads || [],
  svelteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.crossOrigin || "",
  svelteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.integrity || "",
  svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
  title: document.title,
  url: location.href,
  vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
  vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
  vanillaLoads: window.__mfVanillaLoads || [],
  vanillaScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.crossOrigin || "",
  vanillaScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.integrity || "",
  vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
  vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
  vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
  vueLoads: window.__mfVueLoads || [],
  vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
  vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
  vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
  widgetAction: document.querySelector("#mf-widget-action")?.innerText,
  widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
  widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
  widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
  widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
  widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
  widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
  widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
  widgetLoads: window.__mfWidgetLoads || [],
  widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
  widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
  widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
  widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
  widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
  widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
  widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText
}))()`);
const network = summarizeNetwork(page.events);

const documentResponse = network.find(
  (event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith(hostUrl)
);
const documentCsp = headerValue(documentResponse?.headers, "Content-Security-Policy");
if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
  throw new Error(`Unexpected title during production static smoke: ${runtime.title}`);
}
if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
  throw new Error(`Overlay/status mismatch during production static smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret || runtime.bodyHasProductionRuntimeSecret) {
  throw new Error(`Sentinel leaked into production static page text: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.cspViolations.length > 0) {
  throw new Error(`CSP violations during production static smoke: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
}
if (!documentCsp || documentCsp.includes("'unsafe-eval'")) {
  throw new Error(`Production static CSP was missing or allowed unsafe eval: ${JSON.stringify({ documentCsp, documentResponse }, null, 2)}`);
}
for (const expectedOrigin of ["overlay.localhost", "desktop.enhancelabs.ai", "tomato.enhancelabs.ai", "cheese.enhancelabs.ai"]) {
  if (!documentCsp.includes(expectedOrigin)) {
    throw new Error(`Production static CSP was not expanded for ${expectedOrigin}: ${JSON.stringify(documentCsp)}`);
  }
}
if (runtime.hostHeading !== currentHostCopy.heading || runtime.hostAction !== currentHostCopy.action) {
  throw new Error(`Host copy mismatch during production static smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostBackendProfile !== "real backend federation host profile" ||
  runtime.hostBackendEvent !== "real backend federation event stream" ||
  runtime.hostBackendSocket !== "real backend federation websocket" ||
  runtime.remoteBackendProfile !== "real backend federation remote profile" ||
  runtime.remoteBackendSocket !== "real backend federation websocket" ||
  runtime.widgetBackendProfile !== "real backend federation widget profile" ||
  runtime.widgetBackendSocket !== "real backend federation websocket" ||
  runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  runtime.vueBackendProfile !== currentVueCopy.backend ||
  runtime.svelteBackendProfile !== currentSvelteCopy.backend ||
  runtime.sameOriginIframeBackend !== currentHostCopy.iframeBackend
) {
  throw new Error(`Backend state mismatch during production static smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.hostAppSocketStatus !== hostAppSocketStatus ||
  runtime.hostAppSocketMessage !== hostAppSocketMessage ||
  runtime.hostAppSocketOrigin !== hostAppSocketOrigin
) {
  throw new Error(`Host same-origin app WebSocket mismatch during production static smoke: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.remoteAction !== currentRemoteCopy.action ||
  runtime.widgetAction !== currentWidgetCopy.action ||
  runtime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
  runtime.widgetLazyMetric !== currentWidgetCopy.lazyMetric ||
  runtime.widgetShadowAction !== currentWidgetCopy.shadowAction ||
  runtime.widgetShadowBackend !== currentWidgetCopy.shadowBackend ||
  runtime.vanillaAction !== currentVanillaCopy.action ||
  runtime.vueAction !== currentVueCopy.action ||
  runtime.svelteAction !== currentSvelteCopy.action
) {
  throw new Error(`Federated copy mismatch during production static smoke: ${JSON.stringify(runtime, null, 2)}`);
}

const scriptChecks = [
  [
    "remote",
    runtime.remoteScriptSrc,
    runtime.remoteScriptIntegrity,
    runtime.remoteScriptCrossOrigin,
    runtime.remoteLoads,
    entryUrls.remote,
    entryIntegrities.remote,
  ],
  [
    "widget",
    runtime.widgetScriptSrc,
    runtime.widgetScriptIntegrity,
    runtime.widgetScriptCrossOrigin,
    runtime.widgetLoads,
    entryUrls.widget,
    entryIntegrities.widget,
  ],
  [
    "vanilla",
    runtime.vanillaScriptSrc,
    runtime.vanillaScriptIntegrity,
    runtime.vanillaScriptCrossOrigin,
    runtime.vanillaLoads,
    entryUrls.vanilla,
    entryIntegrities.vanilla,
  ],
  [
    "vue",
    runtime.vueScriptSrc,
    runtime.vueScriptIntegrity,
    runtime.vueScriptCrossOrigin,
    runtime.vueLoads,
    entryUrls.vue,
    entryIntegrities.vue,
  ],
  [
    "svelte",
    runtime.svelteScriptSrc,
    runtime.svelteScriptIntegrity,
    runtime.svelteScriptCrossOrigin,
    runtime.svelteLoads,
    entryUrls.svelte,
    entryIntegrities.svelte,
  ],
];
for (const [name, scriptSrc, scriptIntegrity, scriptCrossOrigin, loads, expectedUrl, expectedIntegrity] of scriptChecks) {
  if (scriptSrc !== expectedUrl) {
    throw new Error(`${name} production script did not use the alias entry URL: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (scriptIntegrity !== expectedIntegrity || scriptCrossOrigin !== "anonymous") {
    throw new Error(`${name} production script did not preserve SRI attributes: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!loads.some((load) => load.status === "loaded" && load.url === expectedUrl && load.integrity === expectedIntegrity)) {
    throw new Error(`${name} production alias load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedUrl)) {
    throw new Error(`${name} production alias remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
  }
}

const publicPathAssertions = [
  { label: "remote exposed/vendor chunk", matcher: (url) => url.includes("remote-bundle.js"), prefix: `${aliasBases.remote}/` },
  { label: "widget exposed/lazy chunk", matcher: (url) => url.includes("widget-bundle.js"), prefix: `${aliasBases.widget}/` },
  {
    label: "widget worker asset",
    matcher: (url) => /\/assets\/widget-worker(?:\.[a-f0-9]{8})?\.js$/.test(new URL(url).pathname),
    prefix: `${aliasBases.widget}/`,
  },
  {
    label: "widget image asset",
    matcher: (url) => /\/assets\/widget-badge(?:\.[a-f0-9]{8})?\.svg$/.test(new URL(url).pathname),
    prefix: `${aliasBases.widget}/`,
  },
  { label: "vanilla exposed chunk", matcher: (url) => url.includes("vanilla-bundle.js"), prefix: `${aliasBases.vanilla}/` },
  { label: "vue exposed chunk", matcher: (url) => url.includes("vue-bundle.js"), prefix: `${aliasBases.vue}/` },
  { label: "svelte exposed chunk", matcher: (url) => url.includes("svelte-bundle.js"), prefix: `${aliasBases.svelte}/` },
];
for (const assertion of publicPathAssertions) {
  const matches = network.filter(
    (event) =>
      event.method === "Network.responseReceived" &&
      event.status === 200 &&
      event.url.startsWith(assertion.prefix) &&
      assertion.matcher(event.url)
  );
  if (matches.length === 0) {
    throw new Error(`Did not observe ${assertion.label} from production alias public path ${assertion.prefix}: ${JSON.stringify(network, null, 2)}`);
  }
  if (matches.some((event) => event.url.includes(productionToken))) {
    throw new Error(`Production alias entry cache token leaked into ${assertion.label}: ${JSON.stringify(matches, null, 2)}`);
  }
}
if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${aliasBases.widget}/`)) {
  throw new Error(`Widget asset did not render from production alias public path: ${JSON.stringify(runtime, null, 2)}`);
}
for (const event of network) {
  if (!event.url?.includes(productionToken)) continue;
  if (event.type === "Document" && event.url.startsWith(`${hostUrl}/?`)) continue;
  if (!/remoteEntry\.js\?prod-cache=/.test(event.url)) {
    throw new Error(`Production alias cache token leaked into a non-entry request: ${JSON.stringify(network, null, 2)}`);
  }
}

const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr"))) {
  throw new Error(`Production static run unexpectedly opened an Enhance or host HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
}
const remoteOrigins = [remoteUrl, remoteLoopbackUrl, widgetUrl, widgetLoopbackUrl, vanillaUrl, vanillaLoopbackUrl, vueUrl, vueLoopbackUrl, svelteUrl, svelteLoopbackUrl];
if (
  websocketEvents.some((event) =>
    remoteOrigins.some((origin) => event.url === `${origin.replace("http://", "ws://")}/ws`)
  )
) {
  throw new Error(`Production static run unexpectedly opened remote webpack HMR sockets: ${JSON.stringify(websocketEvents, null, 2)}`);
}
if (!websocketEvents.some((event) => event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
  throw new Error(`Did not observe direct host app WebSocket during production static smoke: ${JSON.stringify(websocketEvents, null, 2)}`);
}
for (const backendSocket of ["host", "remote", "widget"]) {
  if (!websocketEvents.some((event) => event.url === `${backendUrl.replace("http://", "ws://")}/socket?scope=${backendSocket}`)) {
    throw new Error(`Did not observe direct backend ${backendSocket} WebSocket during production static smoke: ${JSON.stringify(websocketEvents, null, 2)}`);
  }
}
for (const backendPath of [
  "/api/host-profile",
  "/api/remote-profile",
  "/api/widget-profile",
  "/api/widget-worker",
  "/api/widget-shadow",
  "/api/vanilla-profile",
  "/api/vanilla-shadow",
  "/api/vue-profile",
  "/api/vue-shadow",
  "/api/svelte-profile",
  "/api/svelte-shadow",
  "/api/iframe-profile",
]) {
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
    throw new Error(`Did not observe direct backend traffic ${backendPath}: ${JSON.stringify(network, null, 2)}`);
  }
}

await startFreshOverlaySession(page, { name: "production-static-mf" });
await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 20000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.workerResult, selector: "#mf-widget-worker-result" });
await selectAndAssertFresh(page, { expectedText: currentVanillaCopy.action, selector: "#mf-vanilla-action" });
await selectShadowAndAssertFresh(page, {
  expectedText: currentVueCopy.action,
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
});
await selectShadowAndAssertFresh(page, {
  expectedText: currentSvelteCopy.action,
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
});
await selectIframeAndAssertFresh(page, {
  expectedText: currentHostCopy.iframeBackend,
  frameSelector: "#mf-same-origin-frame",
  selector: "#mf-same-origin-iframe-backend",
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(currentRemoteCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.workerResult) ||
  !store.allXml.includes(currentVanillaCopy.action) ||
  !store.allXml.includes(currentVueCopy.action) ||
  !store.allXml.includes(currentSvelteCopy.action) ||
  !store.allXml.includes(currentHostCopy.iframeBackend)
) {
  throw new Error(`Production static selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0 || store.allXml.includes("production-runtime-config-secret-federation-durable")) {
  throw new Error(`Production static selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(JSON.stringify({ aliasBases, documentCsp, entryIntegrities, entryUrls, productionToken, runtime }, null, 2));
