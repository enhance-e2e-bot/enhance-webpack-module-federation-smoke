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
  remotePort,
  remoteUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  sveltePort,
  svelteUrl,
  vanillaPort,
  vanillaUrl,
  vuePort,
  vueUrl,
  widgetPort,
  widgetUrl,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const port = Number(process.argv[2] ?? "55555");
const expectedCoep = process.env.PRODUCTION_STATIC_COEP || "";
if (expectedCoep && !["credentialless", "require-corp"].includes(expectedCoep)) {
  throw new Error("PRODUCTION_STATIC_COEP must be credentialless or require-corp");
}
const productionToken = `production-credentials${expectedCoep ? `-${expectedCoep}` : ""}-${Date.now()}`;
const credentialCookieValue = "mf-entry-credential-cookie-secret";
const credentialCrossOrigin = "use-credentials";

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
  if (!raw) throw new Error(`${name} must be set for production credentials smoke`);
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) throw new Error(`${name} must not be root`);
  return `/${parts.join("/")}`;
}

function entryUrl(origin, aliasPath, cacheSuffix) {
  return `${origin}${aliasPath}/remoteEntry.js?prod-credentials=${productionToken}-${cacheSuffix}&mf-credentials=required`;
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
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: event.params.request.url,
        };
      }
      if (event.method === "Network.responseReceived") {
        return {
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

async function seedCredentialCookie(page) {
  const endpoints = [remoteUrl, widgetUrl, vanillaUrl, vueUrl, svelteUrl].map((origin) => `${origin}/__mf-credential-cookie`);
  const results = await page.evaluate(`Promise.all(${JSON.stringify(endpoints)}.map(async (url) => {
    const response = await fetch(url, { credentials: "include" });
    return { body: await response.json(), status: response.status, url };
  }))`);
  const failed = results.filter((result) => result.status !== 200 || result.body?.ok !== true);
  if (failed.length > 0) throw new Error(`Credential cookie seed failed: ${JSON.stringify({ failed, results }, null, 2)}`);
  return results;
}

async function navigateWithCredentials(page) {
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
    url.searchParams.set("remoteCrossOrigin", ${JSON.stringify(credentialCrossOrigin)});
    url.searchParams.set("widgetCrossOrigin", ${JSON.stringify(credentialCrossOrigin)});
    url.searchParams.set("vanillaCrossOrigin", ${JSON.stringify(credentialCrossOrigin)});
    url.searchParams.set("vueCrossOrigin", ${JSON.stringify(credentialCrossOrigin)});
    url.searchParams.set("svelteCrossOrigin", ${JSON.stringify(credentialCrossOrigin)});
    location.href = url.toString();
  })()`);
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
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
    25000
  );
  await new Promise((resolve) => setTimeout(resolve, 500));
}

async function runtimeSummary(page) {
  return await page.evaluate(`(() => ({
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation"),
    bodyHasCredentialSecret: document.body.innerText.includes(${JSON.stringify(credentialCookieValue)}),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not running") || document.body.innerText.includes("Dev server is not reachable"),
    bodyHasProductionRuntimeSecret: document.body.innerText.includes("production-runtime-config-secret-federation-durable"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-federation"),
    crossOriginIsolated,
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
    svelteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.crossOrigin || "",
    svelteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.integrity || "",
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
    title: document.title,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaLoads: window.__mfVanillaLoads || [],
    vanillaScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.crossOrigin || "",
    vanillaScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.integrity || "",
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueLoads: window.__mfVueLoads || [],
    vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
    vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
    widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

async function credentialSummary() {
  const response = await fetch(`${hostUrl}/__mf-credential-summary`);
  if (!response.ok) throw new Error(`Credential summary failed ${response.status}`);
  return await response.json();
}

function assertRuntime(runtime) {
  if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
    throw new Error(`Unexpected title during credential smoke: ${runtime.title}`);
  }
  if (expectedCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`Production credential page is not cross-origin isolated: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus) {
    throw new Error(`Overlay/status mismatch during credential smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret || runtime.bodyHasProductionRuntimeSecret || runtime.bodyHasCredentialSecret) {
    throw new Error(`Sentinel leaked during credential smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.cspViolations.length > 0) {
    throw new Error(`CSP violations during credential smoke: ${JSON.stringify(runtime.cspViolations, null, 2)}`);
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
    runtime.vanillaAction !== currentVanillaCopy.action ||
    runtime.vanillaBackendProfile !== "real backend federation vanilla profile" ||
    runtime.vueAction !== currentVueCopy.action ||
    runtime.svelteAction !== currentSvelteCopy.action
  ) {
    throw new Error(`Runtime mismatch during credential smoke: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScripts(runtime) {
  const checks = [
    ["remote", runtime.remoteScriptSrc, runtime.remoteScriptIntegrity, runtime.remoteScriptCrossOrigin, entryUrls.remote, entryIntegrities.remote],
    ["widget", runtime.widgetScriptSrc, runtime.widgetScriptIntegrity, runtime.widgetScriptCrossOrigin, entryUrls.widget, entryIntegrities.widget],
    ["vanilla", runtime.vanillaScriptSrc, runtime.vanillaScriptIntegrity, runtime.vanillaScriptCrossOrigin, entryUrls.vanilla, entryIntegrities.vanilla],
    ["vue", runtime.vueScriptSrc, runtime.vueScriptIntegrity, runtime.vueScriptCrossOrigin, entryUrls.vue, entryIntegrities.vue],
    ["svelte", runtime.svelteScriptSrc, runtime.svelteScriptIntegrity, runtime.svelteScriptCrossOrigin, entryUrls.svelte, entryIntegrities.svelte],
  ];
  for (const [name, actualSrc, actualIntegrity, actualCrossOrigin, expectedSrc, expectedIntegrity] of checks) {
    if (actualSrc !== expectedSrc) {
      throw new Error(`${name} script src mismatch during credential smoke: ${JSON.stringify({ actualSrc, expectedSrc }, null, 2)}`);
    }
    if (actualIntegrity !== expectedIntegrity || actualCrossOrigin !== credentialCrossOrigin) {
      throw new Error(
        `${name} script attributes mismatch during credential smoke: ${JSON.stringify(
          { actualCrossOrigin, actualIntegrity, expectedCrossOrigin: credentialCrossOrigin, expectedIntegrity },
          null,
          2
        )}`
      );
    }
  }
}

function assertCredentialEvents(summary) {
  for (const [name, url] of Object.entries(entryUrls)) {
    const event = summary.events.find((item) => item.url === url);
    if (!event) throw new Error(`${name} credential event missing: ${JSON.stringify(summary, null, 2)}`);
    if (event.status !== 200 || !event.cookieMatched || event.origin !== hostUrl) {
      throw new Error(`${name} credential event mismatch: ${JSON.stringify(event, null, 2)}`);
    }
  }
}

function assertNetwork(network) {
  const expectedFailureText = new Set(["net::ERR_ABORTED", "net::ERR_BLOCKED_BY_ORB"]);
  const failed = network.filter((event) => event.method === "Network.loadingFailed" && !expectedFailureText.has(event.errorText));
  if (failed.length > 0) throw new Error(`Network failures during credential smoke: ${JSON.stringify(failed, null, 2)}`);

  if (expectedCoep) {
    const documentResponse = network.find(
      (event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith(hostUrl)
    );
    if (headerValue(documentResponse?.headers, "Cross-Origin-Opener-Policy") !== "same-origin") {
      throw new Error(`Credential COEP document missed COOP: ${JSON.stringify(documentResponse, null, 2)}`);
    }
    if (headerValue(documentResponse?.headers, "Cross-Origin-Embedder-Policy") !== expectedCoep) {
      throw new Error(`Credential COEP document missed COEP: ${JSON.stringify(documentResponse, null, 2)}`);
    }
  }

  const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
  if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr") || event.url.endsWith("/ws"))) {
    throw new Error(`Production credential run unexpectedly opened an HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
  }

  for (const backendPath of ["/api/host-profile", "/api/remote-profile", "/api/widget-profile", "/api/vanilla-profile"]) {
    if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}${backendPath}`)) {
      throw new Error(`Did not observe backend ${backendPath} during credential smoke: ${JSON.stringify(network, null, 2)}`);
    }
  }

  for (const [name, url] of Object.entries(entryUrls)) {
    const response = network.find((event) => event.method === "Network.responseReceived" && event.url === url);
    if (!response || response.status !== 200) {
      throw new Error(`${name} credentialed remoteEntry response missing: ${JSON.stringify(network, null, 2)}`);
    }
    if (headerValue(response.headers, "access-control-allow-origin") !== hostUrl) {
      throw new Error(`${name} credentialed remoteEntry did not echo host origin: ${JSON.stringify(response, null, 2)}`);
    }
    if (headerValue(response.headers, "access-control-allow-credentials") !== "true") {
      throw new Error(`${name} credentialed remoteEntry did not allow credentials: ${JSON.stringify(response, null, 2)}`);
    }
    if (expectedCoep) {
      if (headerValue(response.headers, "cross-origin-resource-policy") !== "cross-origin") {
        throw new Error(`${name} credentialed remoteEntry missed CORP: ${JSON.stringify(response, null, 2)}`);
      }
      if (headerValue(response.headers, "cross-origin-embedder-policy") !== expectedCoep) {
        throw new Error(`${name} credentialed remoteEntry missed COEP: ${JSON.stringify(response, null, 2)}`);
      }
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
  remote: entryUrl(remoteUrl, aliases.remote, "remote"),
  svelte: entryUrl(svelteUrl, aliases.svelte, "svelte"),
  vanilla: entryUrl(vanillaUrl, aliases.vanilla, "vanilla"),
  vue: entryUrl(vueUrl, aliases.vue, "vue"),
  widget: entryUrl(widgetUrl, aliases.widget, "widget"),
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

const cookieSeeds = await seedCredentialCookie(page);
await navigateWithCredentials(page);
await waitForRendered(page);

const runtime = await runtimeSummary(page);
const network = summarizeNetwork(page.events);
const credentials = await credentialSummary();
assertRuntime(runtime);
assertScripts(runtime);
assertNetwork(network);
assertCredentialEvents(credentials);

await startFreshOverlaySession(page, { name: `production-credentials${expectedCoep ? `-${expectedCoep}` : ""}-mf` });
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.action, selector: "#mf-remote-action" });
await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.workerResult, selector: "#mf-widget-worker-result" });
await selectAndAssertFresh(page, { expectedText: currentVanillaCopy.action, selector: "#mf-vanilla-action" });
await selectShadowAndAssertFresh(page, {
  expectedText: currentSvelteCopy.action,
  hostSelector: "#mf-svelte-shadow-host",
  selector: "#mf-svelte-action",
});
const store = await storeSummary(page);
if (
  !store.allXml.includes(currentRemoteCopy.action) ||
  !store.allXml.includes(currentWidgetCopy.workerResult) ||
  !store.allXml.includes(currentVanillaCopy.action) ||
  !store.allXml.includes(currentSvelteCopy.action)
) {
  throw new Error(`Production credential selected XML missed expected content: ${JSON.stringify(store, null, 2)}`);
}
if (store.leakedSecrets.length > 0 || store.allXml.includes(credentialCookieValue)) {
  throw new Error(`Production credential selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
await ensureInspectorOff(page);

page.close();
console.log(
  JSON.stringify(
    {
      credentialedEntries: credentials.events.filter((event) => event.url.includes(productionToken)),
      cookieSeeds,
      entryIntegrities,
      entryUrls,
      expectedCoep: expectedCoep || "none",
      productionToken,
      runtime: {
        crossOriginIsolated: runtime.crossOriginIsolated,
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
