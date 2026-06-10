import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  backendPort,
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
const expectedCoep = process.env.PRODUCTION_STATIC_COEP || "credentialless";
if (!["credentialless", "require-corp"].includes(expectedCoep)) {
  throw new Error("PRODUCTION_STATIC_COEP must be credentialless or require-corp");
}
const productionToken = `production-coep-${expectedCoep}-${Date.now()}`;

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
  if (!raw) throw new Error(`${name} must be set for production COEP smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function aliasBaseUrl(origin, aliasPath) {
  return `${origin}${aliasPath}`;
}

function entryUrl(origin, aliasPath, cacheSuffix) {
  return `${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js?prod-coep=${productionToken}-${cacheSuffix}`;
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
  return String(entry?.[1] || "");
}

async function waitForRendered(page) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(currentWidgetCopy.lazyMetric)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(currentHostCopy.iframeBackend)}`,
    25000
  );
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

async function runtimeSummary(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not running") || document.body.innerText.includes("Dev server is not reachable"),
    bodyHasProductionRuntimeSecret: document.body.innerText.includes("production-runtime-config-secret-federation-durable"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
    crossOriginFrameSrc: document.querySelector("#mf-cross-origin-frame")?.src || "",
    crossOriginIsolated,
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
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteLoads: window.__mfRemoteLoads || [],
    remoteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.crossOrigin || "",
    remoteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.integrity || "",
    remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
    sameOriginIframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText || "",
    sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
    svelteLoads: window.__mfSvelteLoads || [],
    svelteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.crossOrigin || "",
    svelteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.integrity || "",
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    title: document.title,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaLoads: window.__mfVanillaLoads || [],
    vanillaScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.crossOrigin || "",
    vanillaScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.integrity || "",
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
    vueLoads: window.__mfVueLoads || [],
    vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
    vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
    widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
    widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText || "",
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
    widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || "",
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || "",
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText || ""
  }))()`);
}

function assertDocumentHeaders(network) {
  const documentResponse = network.find(
    (event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith(hostUrl)
  );
  const documentCsp = headerValue(documentResponse?.headers, "Content-Security-Policy");
  if (!documentCsp || documentCsp.includes("'unsafe-eval'")) {
    throw new Error(`Production COEP CSP was missing or allowed unsafe eval: ${JSON.stringify({ documentCsp, documentResponse }, null, 2)}`);
  }
  if (headerValue(documentResponse.headers, "Cross-Origin-Opener-Policy") !== "same-origin") {
    throw new Error(`Production COEP document missed COOP: ${JSON.stringify(documentResponse, null, 2)}`);
  }
  if (headerValue(documentResponse.headers, "Cross-Origin-Embedder-Policy") !== expectedCoep) {
    throw new Error(`Production COEP document missed COEP: ${JSON.stringify(documentResponse, null, 2)}`);
  }
  for (const expectedOrigin of ["overlay.localhost", "desktop.enhancelabs.ai", "tomato.enhancelabs.ai", "cheese.enhancelabs.ai"]) {
    if (!documentCsp.includes(expectedOrigin)) {
      throw new Error(`Production COEP CSP was not expanded for ${expectedOrigin}: ${JSON.stringify(documentCsp)}`);
    }
  }
  return documentCsp;
}

function assertRuntime(runtime) {
  if (!runtime.title.endsWith("— Module Federation Host Smoke")) {
    throw new Error(`Unexpected title during production COEP smoke: ${runtime.title}`);
  }
  if (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable) {
    throw new Error(`Production COEP page is not cross-origin isolated: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during production COEP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret || runtime.bodyHasProductionRuntimeSecret) {
    throw new Error(`Sentinel leaked during production COEP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during production COEP smoke: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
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
    runtime.remoteAction !== currentRemoteCopy.action ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.widgetDirectWorkerPolicy !== currentWidgetCopy.directWorkerPolicy ||
    runtime.widgetWorkerScriptStatus !== currentWidgetCopy.workerScriptStatus ||
    runtime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
    runtime.widgetLazyMetric !== currentWidgetCopy.lazyMetric ||
    runtime.widgetShadowAction !== currentWidgetCopy.shadowAction ||
    runtime.widgetShadowBackend !== currentWidgetCopy.shadowBackend ||
    runtime.vanillaAction !== currentVanillaCopy.action ||
    runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
    runtime.vueAction !== currentVueCopy.action ||
    runtime.vueBackendProfile !== currentVueCopy.backend ||
    runtime.svelteAction !== currentSvelteCopy.action ||
    runtime.svelteBackendProfile !== currentSvelteCopy.backend ||
    runtime.sameOriginIframeBackend !== currentHostCopy.iframeBackend
  ) {
    throw new Error(`Runtime mismatch during production COEP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.crossOriginFrameSrc.startsWith(vanillaLoopbackUrl)) {
    throw new Error(`Cross-origin iframe src mismatch during production COEP smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScripts(runtime, network) {
  const checks = [
    ["remote", runtime.remoteScriptSrc, runtime.remoteScriptIntegrity, runtime.remoteScriptCrossOrigin, runtime.remoteLoads, entryUrls.remote, entryIntegrities.remote],
    ["widget", runtime.widgetScriptSrc, runtime.widgetScriptIntegrity, runtime.widgetScriptCrossOrigin, runtime.widgetLoads, entryUrls.widget, entryIntegrities.widget],
    ["vanilla", runtime.vanillaScriptSrc, runtime.vanillaScriptIntegrity, runtime.vanillaScriptCrossOrigin, runtime.vanillaLoads, entryUrls.vanilla, entryIntegrities.vanilla],
    ["vue", runtime.vueScriptSrc, runtime.vueScriptIntegrity, runtime.vueScriptCrossOrigin, runtime.vueLoads, entryUrls.vue, entryIntegrities.vue],
    ["svelte", runtime.svelteScriptSrc, runtime.svelteScriptIntegrity, runtime.svelteScriptCrossOrigin, runtime.svelteLoads, entryUrls.svelte, entryIntegrities.svelte],
  ];
  for (const [name, actualSrc, actualIntegrity, actualCrossOrigin, loads, expectedSrc, expectedIntegrity] of checks) {
    if (actualSrc !== expectedSrc || actualIntegrity !== expectedIntegrity || actualCrossOrigin !== "anonymous") {
      throw new Error(`${name} production COEP script mismatch: ${JSON.stringify({ actualCrossOrigin, actualIntegrity, actualSrc, expectedIntegrity, expectedSrc }, null, 2)}`);
    }
    if (!loads.some((load) => load.status === "loaded" && load.url === expectedSrc && load.integrity === expectedIntegrity)) {
      throw new Error(`${name} production COEP load not recorded: ${JSON.stringify({ loads, expectedSrc }, null, 2)}`);
    }
    const response = network.find((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedSrc);
    if (!response) throw new Error(`${name} production COEP remoteEntry response missing: ${JSON.stringify(network, null, 2)}`);
    if (headerValue(response.headers, "Cross-Origin-Resource-Policy") !== "cross-origin") {
      throw new Error(`${name} production COEP remoteEntry missed CORP: ${JSON.stringify(response, null, 2)}`);
    }
    if (headerValue(response.headers, "Cross-Origin-Embedder-Policy") !== expectedCoep) {
      throw new Error(`${name} production COEP remoteEntry missed COEP: ${JSON.stringify(response, null, 2)}`);
    }
  }
}

function assertNetwork(runtime, network) {
  const expectedFailureText = new Set(["net::ERR_ABORTED", "net::ERR_BLOCKED_BY_ORB"]);
  const failed = network.filter((event) => event.method === "Network.loadingFailed" && !expectedFailureText.has(event.errorText));
  if (failed.length > 0) throw new Error(`Network failures during production COEP smoke: ${JSON.stringify(failed, null, 2)}`);

  const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
  if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr") || event.url.endsWith("/ws"))) {
    throw new Error(`Production COEP run unexpectedly opened an HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
  }
  if (!websocketEvents.some((event) => event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
    throw new Error(`Did not observe direct host app WebSocket during production COEP smoke: ${JSON.stringify(websocketEvents, null, 2)}`);
  }
  for (const backendSocket of ["host", "remote", "widget"]) {
    if (!websocketEvents.some((event) => event.url === `${backendUrl.replace("http://", "ws://")}/socket?scope=${backendSocket}`)) {
      throw new Error(`Did not observe direct backend ${backendSocket} WebSocket during production COEP smoke: ${JSON.stringify(websocketEvents, null, 2)}`);
    }
  }

  for (const backendPath of [
    "/api/host-profile",
    "/api/remote-profile",
    "/api/widget-profile",
    "/api/widget-worker",
    "/api/widget-shadow",
    "/api/vanilla-profile",
    "/api/vue-profile",
    "/api/svelte-profile",
    "/api/iframe-profile",
  ]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
      throw new Error(`Did not observe direct backend traffic ${backendPath}: ${JSON.stringify(network, null, 2)}`);
    }
  }

  const crossOriginFrameResponse = network.find(
    (event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === runtime.crossOriginFrameSrc
  );
  if (!crossOriginFrameResponse) {
    throw new Error(`Cross-origin iframe response missing during production COEP smoke: ${JSON.stringify(network, null, 2)}`);
  }
  if (headerValue(crossOriginFrameResponse.headers, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Cross-origin iframe missed CORP during production COEP smoke: ${JSON.stringify(crossOriginFrameResponse, null, 2)}`);
  }

  const publicPathAssertions = [
    { label: "remote exposed chunk", matcher: (url) => url.includes("remote-bundle.js"), prefix: `${aliasBases.remote}/` },
    { label: "widget exposed chunk", matcher: (url) => url.includes("widget-bundle.js"), prefix: `${aliasBases.widget}/` },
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
      throw new Error(`Did not observe ${assertion.label} from production COEP alias public path: ${JSON.stringify(network, null, 2)}`);
    }
    if (matches.some((event) => event.url.includes(productionToken))) {
      throw new Error(`Production COEP entry token leaked into ${assertion.label}: ${JSON.stringify(matches, null, 2)}`);
    }
  }
  if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${aliasBases.widget}/`)) {
    throw new Error(`Widget asset did not render from production COEP alias path: ${JSON.stringify(runtime, null, 2)}`);
  }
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

await waitForRendered(page);
const runtime = await runtimeSummary(page);
const network = summarizeNetwork(page.events);
const documentCsp = assertDocumentHeaders(network);
assertRuntime(runtime);
assertScripts(runtime, network);
assertNetwork(runtime, network);

await startFreshOverlaySession(page, { name: `production-coep-${expectedCoep}-mf` });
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
  throw new Error(`Production COEP selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0 || store.allXml.includes("production-runtime-config-secret-federation-durable")) {
  throw new Error(`Production COEP selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(
  JSON.stringify(
    {
      aliasBases,
      documentCsp,
      entryUrls,
      expectedCoep,
      productionToken,
      runtime: {
        crossOriginFrameSrc: runtime.crossOriginFrameSrc,
        crossOriginIsolated: runtime.crossOriginIsolated,
        overlayPresent: runtime.overlayPresent,
        remoteLoads: runtime.remoteLoads,
        sharedArrayBufferAvailable: runtime.sharedArrayBufferAvailable,
        svelteLoads: runtime.svelteLoads,
        vanillaLoads: runtime.vanillaLoads,
        vueLoads: runtime.vueLoads,
        widgetLoads: runtime.widgetLoads,
      },
      store: {
        contextPills: store.contextPills.length,
      },
    },
    null,
    2
  )
);
