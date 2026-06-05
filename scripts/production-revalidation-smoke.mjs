import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  backendPort,
  backendUrl,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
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
const revalidationToken = `production-revalidate-${Date.now()}`;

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
  if (!raw) throw new Error(`${name} must be set for production revalidation smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function aliasBaseUrl(origin, aliasPath) {
  return `${origin}${aliasPath}`;
}

function entryUrl(origin, aliasPath, cacheSuffix) {
  return `${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js?revalidate=${revalidationToken}-${cacheSuffix}`;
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
        return {
          headers: event.params.request.headers,
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: event.params.request.url,
        };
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

async function navigateWithEntries(page) {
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
}

async function reloadSameUrl(page) {
  const beforeTimeOrigin = await page.evaluate("performance.timeOrigin");
  page.events.length = 0;
  await page.send("Page.reload", { ignoreCache: false });
  await page.waitFor(`performance.timeOrigin !== ${JSON.stringify(beforeTimeOrigin)}`, 10000);
}

async function waitForRendered(page) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    25000
  );
  await new Promise((resolve) => setTimeout(resolve, 500));
}

async function runtimeSummary(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not running") || document.body.innerText.includes("Dev server is not reachable"),
    bodyHasProductionRuntimeSecret: document.body.innerText.includes("production-runtime-config-secret-federation-durable"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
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
    title: document.title,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
    vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText || "",
    widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
    widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

async function revalidationSummary() {
  const response = await fetch(`${hostUrl}/__mf-revalidation-summary`);
  if (!response.ok) throw new Error(`Revalidation summary failed ${response.status}`);
  return await response.json();
}

function assertRuntime(runtime, label) {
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
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin ||
    runtime.remoteAction !== currentRemoteCopy.action ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.widgetDirectWorkerPolicy !== currentWidgetCopy.directWorkerPolicy ||
    runtime.widgetWorkerResult !== currentWidgetCopy.workerResult ||
    runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
    runtime.vueAction !== currentVueCopy.action
  ) {
    throw new Error(`Runtime mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScripts(runtime, label) {
  const checks = [
    ["remote", runtime.remoteScriptSrc, runtime.remoteScriptIntegrity, runtime.remoteScriptCrossOrigin, entryUrls.remote, entryIntegrities.remote],
    ["widget", runtime.widgetScriptSrc, runtime.widgetScriptIntegrity, runtime.widgetScriptCrossOrigin, entryUrls.widget, entryIntegrities.widget],
    ["vue", runtime.vueScriptSrc, runtime.vueScriptIntegrity, runtime.vueScriptCrossOrigin, entryUrls.vue, entryIntegrities.vue],
  ];
  for (const [name, actualSrc, actualIntegrity, actualCrossOrigin, expectedSrc, expectedIntegrity] of checks) {
    if (actualSrc !== expectedSrc) {
      throw new Error(`${name} script src mismatch during ${label}: ${JSON.stringify({ actualSrc, expectedSrc }, null, 2)}`);
    }
    if (actualIntegrity !== expectedIntegrity || actualCrossOrigin !== "anonymous") {
      throw new Error(
        `${name} script SRI mismatch during ${label}: ${JSON.stringify(
          { actualCrossOrigin, actualIntegrity, expectedIntegrity },
          null,
          2
        )}`
      );
    }
  }
}

function assertInitialEntryEvents(summary) {
  for (const [name, url] of Object.entries(entryUrls)) {
    const event = summary.events.find((item) => item.url === url && item.status === 200);
    if (!event) throw new Error(`${name} initial revalidation event missing: ${JSON.stringify(summary, null, 2)}`);
    if (event.ifNoneMatch || event.ifModifiedSince) {
      throw new Error(`${name} initial request unexpectedly sent validators: ${JSON.stringify(event, null, 2)}`);
    }
    if (!event.etag || !event.lastModified || !event.cacheControl.includes("must-revalidate")) {
      throw new Error(`${name} initial response did not emit ETag revalidation headers: ${JSON.stringify(event, null, 2)}`);
    }
  }
}

function assertBrowserReloadEntryEvents(summary) {
  const browserReloadedEntries = [];
  for (const [name, url] of Object.entries(entryUrls)) {
    const events = summary.events.filter((item) => item.url === url);
    const [initial, reloaded] = events;
    if (!initial || !reloaded) {
      throw new Error(`${name} remoteEntry did not load twice across browser navigation: ${JSON.stringify({ events, summary }, null, 2)}`);
    }
    if (initial.status !== 200 || reloaded.status !== 200) {
      throw new Error(`${name} browser navigation did not re-fetch remoteEntry as 200: ${JSON.stringify({ events }, null, 2)}`);
    }
    if (reloaded.ifNoneMatch || reloaded.ifModifiedSince) {
      throw new Error(`${name} browser navigation unexpectedly sent conditional validators: ${JSON.stringify({ events }, null, 2)}`);
    }
    if (initial.etag !== reloaded.etag || initial.lastModified !== reloaded.lastModified) {
      throw new Error(`${name} remoteEntry validators changed across reload: ${JSON.stringify({ events }, null, 2)}`);
    }
    if (!reloaded.cacheControl.includes("must-revalidate")) {
      throw new Error(`${name} browser reload response did not preserve revalidation cache control: ${JSON.stringify(reloaded, null, 2)}`);
    }
    if (!reloaded.requestCacheControl.includes("no-cache") || !reloaded.requestPragma.includes("no-cache")) {
      throw new Error(`${name} browser reload did not use a no-cache request: ${JSON.stringify(reloaded, null, 2)}`);
    }
    browserReloadedEntries.push(reloaded);
  }
  return browserReloadedEntries;
}

async function assertServerHonorsConditionalValidators(summary) {
  const manualRevalidatedEntries = [];
  for (const [name, url] of Object.entries(entryUrls)) {
    const initial = summary.events.find((item) => item.url === url && item.status === 200 && item.etag);
    if (!initial) throw new Error(`${name} missing initial ETag for conditional request: ${JSON.stringify(summary, null, 2)}`);
    const response = await fetch(url, { headers: { "If-None-Match": initial.etag } });
    if (response.status !== 304) {
      throw new Error(
        `${name} server did not honor If-None-Match for remoteEntry: ${JSON.stringify(
          {
            cacheControl: response.headers.get("Cache-Control"),
            etag: response.headers.get("ETag"),
            expectedEtag: initial.etag,
            lastModified: response.headers.get("Last-Modified"),
            status: response.status,
            url,
          },
          null,
          2
        )}`
      );
    }
    const cacheControl = response.headers.get("Cache-Control") || "";
    if (!cacheControl.includes("must-revalidate")) {
      throw new Error(`${name} conditional response did not preserve cache control: ${cacheControl}`);
    }
    manualRevalidatedEntries.push({
      cacheControl,
      etag: response.headers.get("ETag"),
      lastModified: response.headers.get("Last-Modified"),
      status: response.status,
      url,
    });
  }
  return manualRevalidatedEntries;
}

function assertNetwork(network, label) {
  const expectedFailureText = new Set(["net::ERR_ABORTED", "net::ERR_BLOCKED_BY_ORB"]);
  const failed = network.filter((event) => event.method === "Network.loadingFailed" && !expectedFailureText.has(event.errorText));
  if (failed.length > 0) throw new Error(`Network failures during ${label}: ${JSON.stringify(failed, null, 2)}`);

  const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
  if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr") || event.url.endsWith("/ws"))) {
    throw new Error(`Production revalidation run unexpectedly opened an HMR socket during ${label}: ${JSON.stringify(websocketEvents, null, 2)}`);
  }
  for (const backendPath of ["/api/host-profile", "/api/remote-profile", "/api/widget-profile", "/api/vanilla-profile"]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
      throw new Error(`Did not observe backend ${backendPath} during ${label}: ${JSON.stringify(network, null, 2)}`);
    }
  }
}

const aliases = {
  remote: normalizeAliasPath(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf", "REMOTE_PUBLIC_PATH_ALIAS"),
  svelte: normalizeAliasPath(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf", "SVELTE_PUBLIC_PATH_ALIAS"),
  vanilla: normalizeAliasPath(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf", "VANILLA_PUBLIC_PATH_ALIAS"),
  vue: normalizeAliasPath(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf", "VUE_PUBLIC_PATH_ALIAS"),
  widget: normalizeAliasPath(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf", "WIDGET_PUBLIC_PATH_ALIAS"),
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
await page.send("Network.setCacheDisabled", { cacheDisabled: false }).catch(() => {});

await navigateWithEntries(page);
await waitForRendered(page);
const initialRuntime = await runtimeSummary(page);
const initialNetwork = summarizeNetwork(page.events);
const initialSummary = await revalidationSummary();
assertRuntime(initialRuntime, "initial production revalidation load");
assertScripts(initialRuntime, "initial production revalidation load");
assertNetwork(initialNetwork, "initial production revalidation load");
assertInitialEntryEvents(initialSummary);

await reloadSameUrl(page);
await waitForRendered(page);
const reloadRuntime = await runtimeSummary(page);
const reloadNetwork = summarizeNetwork(page.events);
const reloadSummary = await revalidationSummary();
assertRuntime(reloadRuntime, "production revalidation reload");
assertScripts(reloadRuntime, "production revalidation reload");
assertNetwork(reloadNetwork, "production revalidation reload");
const browserReloadedEntries = assertBrowserReloadEntryEvents(reloadSummary);
const manualRevalidatedEntries = await assertServerHonorsConditionalValidators(reloadSummary);

await startFreshOverlaySession(page, { name: "production-revalidation-mf" });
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
  throw new Error(`Production revalidation selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0 || store.allXml.includes("production-runtime-config-secret-federation-durable")) {
  throw new Error(`Production revalidation selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(
  JSON.stringify(
    {
      entryIntegrities,
      entryUrls,
      initialRuntime,
      browserReloadedEntries,
      manualRevalidatedEntries,
      revalidationToken,
      reloadRuntime,
      store: {
        contextPills: store.contextPills.length,
      },
    },
    null,
    2
  )
);
