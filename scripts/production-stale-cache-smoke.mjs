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
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  sveltePort,
  vanillaLoopbackUrl,
  vanillaPort,
  vueLoopbackUrl,
  vuePort,
  widgetLoopbackUrl,
  widgetPort,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const cacheToken = `production-cache-${Date.now()}`;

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
  if (!raw) throw new Error(`${name} must be set for production stale cache smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function aliasBaseUrl(origin, aliasPath) {
  return `${origin}${aliasPath}`;
}

function entryUrl(origin, aliasPath, params) {
  const url = new URL(`${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

function summarizeNetwork(events) {
  return events
    .filter(
      (event) =>
        event.method === "Network.requestServedFromCache" ||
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
      if (event.method === "Network.requestServedFromCache") return { method: event.method, requestId: event.params.requestId };
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, requestId: event.params.requestId, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          fromDiskCache: event.params.response.fromDiskCache === true,
          fromPrefetchCache: event.params.response.fromPrefetchCache === true,
          fromServiceWorker: event.params.response.fromServiceWorker === true,
          headers: event.params.response.headers,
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
      };
    });
}

function headerValue(headers, name) {
  const expected = name.toLowerCase();
  const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === expected);
  return entry?.[1] || "";
}

async function navigateWithEntries(page, entries) {
  page.events.length = 0;
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.pathname = "/";
    url.hash = "";
    url.searchParams.set("remote", ${JSON.stringify(entries.remote)});
    url.searchParams.set("widget", ${JSON.stringify(entries.widget)});
    url.searchParams.set("vanilla", ${JSON.stringify(entries.vanilla)});
    url.searchParams.set("vue", ${JSON.stringify(entries.vue)});
    url.searchParams.set("svelte", ${JSON.stringify(entries.svelte)});
    url.searchParams.delete("remoteIntegrity");
    url.searchParams.delete("widgetIntegrity");
    url.searchParams.delete("vanillaIntegrity");
    url.searchParams.delete("vueIntegrity");
    url.searchParams.delete("svelteIntegrity");
    location.href = url.toString();
  })()`);
}

async function runtimeSummary(page) {
  return await page.evaluate(`(() => ({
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
    remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText,
    remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
    remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    title: document.title,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText
  }))()`);
}

function assertBaseRuntime(runtime, label) {
  if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
    throw new Error(`Unexpected title during ${label}: ${runtime.title}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret || runtime.bodyHasProductionRuntimeSecret) {
    throw new Error(`Sentinel leaked during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during ${label}: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
  }
  if (
    runtime.hostHeading !== currentHostCopy.heading ||
    runtime.hostAction !== currentHostCopy.action ||
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendEvent !== "real backend federation event stream" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin
  ) {
    throw new Error(`Host/backend mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertEntryResponse({ expectedStale, label, network, url }) {
  const response = network.find((event) => event.method === "Network.responseReceived" && event.url === url);
  if (!response || response.status !== 200) {
    throw new Error(`${label} remoteEntry response missing: ${JSON.stringify(network, null, 2)}`);
  }
  const cacheControl = headerValue(response.headers, "Cache-Control");
  if (!cacheControl.includes("max-age=31536000") || !cacheControl.includes("immutable")) {
    throw new Error(`${label} remoteEntry did not use long-cache headers: ${JSON.stringify(response, null, 2)}`);
  }
  const staleHeader = headerValue(response.headers, "X-Enhance-MF-Stale-Entry");
  if (expectedStale && staleHeader !== "remote") {
    throw new Error(`${label} remoteEntry did not identify stale fixture entry: ${JSON.stringify(response, null, 2)}`);
  }
  if (!expectedStale && staleHeader) {
    throw new Error(`${label} fresh remoteEntry was marked stale: ${JSON.stringify(response, null, 2)}`);
  }
  return response;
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
const staleEntries = {
  remote: entryUrl(remoteLoopbackUrl, aliases.remote, { "mf-entry": "stale", "prod-cache": `${cacheToken}-stale-remote` }),
  svelte: entryUrl(svelteLoopbackUrl, aliases.svelte, { "prod-cache": `${cacheToken}-stale-svelte` }),
  vanilla: entryUrl(vanillaLoopbackUrl, aliases.vanilla, { "prod-cache": `${cacheToken}-stale-vanilla` }),
  vue: entryUrl(vueLoopbackUrl, aliases.vue, { "prod-cache": `${cacheToken}-stale-vue` }),
  widget: entryUrl(widgetLoopbackUrl, aliases.widget, { "prod-cache": `${cacheToken}-stale-widget` }),
};
const freshEntries = {
  remote: entryUrl(remoteLoopbackUrl, aliases.remote, { "mf-entry": "fresh", "prod-cache": `${cacheToken}-fresh-remote` }),
  svelte: entryUrl(svelteLoopbackUrl, aliases.svelte, { "prod-cache": `${cacheToken}-fresh-svelte` }),
  vanilla: entryUrl(vanillaLoopbackUrl, aliases.vanilla, { "prod-cache": `${cacheToken}-fresh-vanilla` }),
  vue: entryUrl(vueLoopbackUrl, aliases.vue, { "prod-cache": `${cacheToken}-fresh-vue` }),
  widget: entryUrl(widgetLoopbackUrl, aliases.widget, { "prod-cache": `${cacheToken}-fresh-widget` }),
};

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
await page.send("Network.setCacheDisabled", { cacheDisabled: false }).catch(() => {});

await navigateWithEntries(page, staleEntries);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
await page.waitFor(
  `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
  20000
);
await page.waitFor(`document.querySelector("#mf-remote-error-heading")?.innerText === "Remote panel error"`, 25000);
await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 25000);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
  25000
);
await new Promise((resolve) => setTimeout(resolve, 1000));

const staleRuntime = await runtimeSummary(page);
const staleNetwork = summarizeNetwork(page.events);
assertBaseRuntime(staleRuntime, "stale production cache stage");
assertEntryResponse({ expectedStale: true, label: "stale", network: staleNetwork, url: staleEntries.remote });
if (staleRuntime.remoteScriptSrc !== staleEntries.remote) {
  throw new Error(`Stale stage did not use the stale remote entry URL: ${JSON.stringify(staleRuntime, null, 2)}`);
}
if (!/ChunkLoadError|Loading chunk/.test(staleRuntime.remoteErrorDetail || "") || !staleRuntime.remoteErrorDetail.includes(".stale-remote.remote-bundle.js")) {
  throw new Error(`Stale remote entry failure was not a scoped hashed chunk failure: ${JSON.stringify(staleRuntime, null, 2)}`);
}
if (
  staleRuntime.vanillaAction !== currentVanillaCopy.action ||
  staleRuntime.vueAction !== currentVueCopy.action ||
  staleRuntime.svelteAction !== currentSvelteCopy.action ||
  staleRuntime.vanillaBackendProfile !== currentVanillaCopy.backend ||
  staleRuntime.vueBackendProfile !== currentVueCopy.backend ||
  staleRuntime.svelteBackendProfile !== currentSvelteCopy.backend
) {
  throw new Error(`Unrelated remotes did not survive stale remote entry stage: ${JSON.stringify(staleRuntime, null, 2)}`);
}
const staleChunkResponse = staleNetwork.find(
  (event) =>
    event.method === "Network.responseReceived" &&
    event.status === 404 &&
    event.url.startsWith(`${aliasBases.remote}/`) &&
    event.url.includes(".stale-remote.remote-bundle.js")
);
if (!staleChunkResponse) {
  throw new Error(`Did not observe stale hashed remote chunk failure: ${JSON.stringify(staleNetwork, null, 2)}`);
}

await startFreshOverlaySession(page, { name: "production-stale-cache-mf" });
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: "Loading chunk", selector: "#mf-remote-error-detail" });
await selectAndAssertFresh(page, { expectedText: currentVanillaCopy.action, selector: "#mf-vanilla-action" });
await ensureInspectorOff(page);

await navigateWithEntries(page, freshEntries);
await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(currentWidgetCopy.lazyMetric)}`, 25000);
await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 25000);
await page.waitFor(
  `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
  25000
);
await page.waitFor(
  `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
  25000
);
await new Promise((resolve) => setTimeout(resolve, 1000));

const freshRuntime = await runtimeSummary(page);
const freshNetwork = summarizeNetwork(page.events);
assertBaseRuntime(freshRuntime, "fresh production cache stage");
assertEntryResponse({ expectedStale: false, label: "fresh", network: freshNetwork, url: freshEntries.remote });
if (freshRuntime.remoteScriptSrc !== freshEntries.remote) {
  throw new Error(`Fresh stage did not use the fresh remote entry URL: ${JSON.stringify(freshRuntime, null, 2)}`);
}
if (
  freshRuntime.remoteAction !== currentRemoteCopy.action ||
  freshRuntime.widgetAction !== currentWidgetCopy.action ||
  freshRuntime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
  freshRuntime.widgetLazyMetric !== currentWidgetCopy.lazyMetric ||
  freshRuntime.vanillaAction !== currentVanillaCopy.action ||
  freshRuntime.vueAction !== currentVueCopy.action ||
  freshRuntime.svelteAction !== currentSvelteCopy.action
) {
  throw new Error(`Fresh cache-busted recovery did not render all remotes: ${JSON.stringify(freshRuntime, null, 2)}`);
}
const freshRemoteChunks = freshNetwork.filter(
  (event) =>
    event.method === "Network.responseReceived" &&
    event.status === 200 &&
    event.url.startsWith(`${aliasBases.remote}/`) &&
    /\.remote-bundle\.js$/.test(new URL(event.url).pathname) &&
    !event.url.includes("remoteEntry.js")
);
if (freshRemoteChunks.length === 0) {
  throw new Error(`Did not observe fresh remote hashed chunks: ${JSON.stringify(freshNetwork, null, 2)}`);
}
if (freshRemoteChunks.some((event) => !/[./][a-f0-9]{8}\.remote-bundle\.js$/.test(new URL(event.url).pathname))) {
  throw new Error(`Fresh remote chunks were not content-hashed: ${JSON.stringify(freshRemoteChunks, null, 2)}`);
}
if (freshRemoteChunks.some((event) => !headerValue(event.headers, "Cache-Control").includes("immutable"))) {
  throw new Error(`Fresh remote chunks did not use long-cache headers: ${JSON.stringify(freshRemoteChunks, null, 2)}`);
}
for (const event of freshNetwork) {
  if (!event.url?.includes(cacheToken)) continue;
  if (event.url.startsWith(`${hostUrl}/?`)) continue;
  if (!/remoteEntry\.js\?/.test(event.url)) {
    throw new Error(`Production cache token leaked into a non-entry request: ${JSON.stringify(freshNetwork, null, 2)}`);
  }
}
if (freshNetwork.some((event) => event.url?.includes(".stale-remote.remote-bundle.js"))) {
  throw new Error(`Fresh cache-busted recovery still requested stale remote chunks: ${JSON.stringify(freshNetwork, null, 2)}`);
}
for (const backendPath of ["/api/host-profile", "/api/remote-profile", "/api/widget-profile", "/api/vanilla-profile", "/api/vue-profile", "/api/svelte-profile"]) {
  if (!freshNetwork.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
    throw new Error(`Did not observe direct backend traffic ${backendPath} after recovery: ${JSON.stringify(freshNetwork, null, 2)}`);
  }
}

await startFreshOverlaySession(page, { name: "production-cache-recovery-mf" });
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.workerResult, selector: "#mf-widget-worker-result" });
await selectShadowAndAssertFresh(page, {
  expectedText: currentVueCopy.action,
  hostSelector: "#mf-vue-shadow-host",
  selector: "#mf-vue-action",
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(currentRemoteCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.workerResult) ||
  !store.allXml.includes(currentVueCopy.action)
) {
  throw new Error(`Fresh cache recovery selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0 || store.allXml.includes("production-runtime-config-secret-federation-durable")) {
  throw new Error(`Fresh cache recovery selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(
  JSON.stringify(
    {
      aliasBases,
      cacheToken,
      freshEntries,
      freshRemoteChunks,
      freshRuntime,
      staleChunkResponse,
      staleEntries,
      staleRuntime,
    },
    null,
    2
  )
);
