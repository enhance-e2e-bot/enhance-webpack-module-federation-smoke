import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  backendPort,
  backendRemoteSecret,
  backendUrl,
  browserPort,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  oauthAccessTokenSecret,
  oauthClientSecret,
  oauthCodeSecret,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  sveltePort,
  svelteSourceMapSecret,
  targetRect,
  vanillaLoopbackUrl,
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

const port = Number(process.argv[2] ?? "55555");
const callbackMode = process.argv[3] ?? "preserve-overrides";
const productionToken = `production-remote-oauth-${Date.now()}`;
const productionHijack = browserPort !== hostPort;

if (!["preserve-overrides", "runtime-config-only"].includes(callbackMode)) {
  throw new Error(`Callback mode must be preserve-overrides or runtime-config-only, received ${callbackMode}`);
}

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
  if (!raw) throw new Error(`${name} must be set for production remote OAuth smoke`);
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

function runtimeEntryUrl(origin, aliasPath) {
  return `${aliasBaseUrl(origin, aliasPath)}/remoteEntry.js`;
}

function remoteEntryIntegrity(projectName) {
  const body = readFileSync(new URL(`../${projectName}/dist/remoteEntry.js`, import.meta.url));
  return `sha384-${createHash("sha384").update(body).digest("base64")}`;
}

function redactUrl(value) {
  if (!value) return value;
  let redacted = value
    .replaceAll(oauthCodeSecret, "[redacted]")
    .replaceAll(oauthClientSecret, "[redacted]")
    .replaceAll(oauthAccessTokenSecret, "[redacted]");
  redacted = redacted.replace(/([?&#](?:code|client_secret|access_token)=)[^&#]*/gi, "$1[redacted]");
  redacted = redacted.replace(/(callback=[^&#]*)/gi, (match) => {
    try {
      return `callback=${encodeURIComponent(redactUrl(decodeURIComponent(match.slice("callback=".length))))}`;
    } catch {
      return match;
    }
  });
  return redacted;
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
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: redactUrl(event.params.url) };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: redactUrl(event.params.request.url) };
      }
      if (event.method === "Network.responseReceived") {
        return {
          headers: event.params.response.headers,
          method: event.method,
          status: event.params.response.status,
          type: event.params.type,
          url: redactUrl(event.params.response.url),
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

function expectedPlaygroundName() {
  const prefix = process.env.PLAYGROUND_NAME_PREFIX ?? "Webpack Module Federation Smoke";
  return browserPort === hostPort ? `${prefix} ${hostPort}` : `${prefix} ${browserPort}->${hostPort}`;
}

async function navigateWithProductionEntries(page) {
  page.events.length = 0;
  await page.evaluate(`(() => {
    const current = new URL(location.href);
    const playground = current.searchParams.get("playground");
    const session = current.searchParams.get("session");
    current.pathname = "/";
    current.hash = "";
    current.search = "";
    if (playground) current.searchParams.set("playground", playground);
    if (session) current.searchParams.set("session", session);
    current.searchParams.set("remote", ${JSON.stringify(entryUrls.remote)});
    current.searchParams.set("widget", ${JSON.stringify(entryUrls.widget)});
    current.searchParams.set("vanilla", ${JSON.stringify(entryUrls.vanilla)});
    current.searchParams.set("vue", ${JSON.stringify(entryUrls.vue)});
    current.searchParams.set("svelte", ${JSON.stringify(entryUrls.svelte)});
    current.searchParams.set("remoteIntegrity", ${JSON.stringify(entryIntegrities.remote)});
    current.searchParams.set("widgetIntegrity", ${JSON.stringify(entryIntegrities.widget)});
    current.searchParams.set("vanillaIntegrity", ${JSON.stringify(entryIntegrities.vanilla)});
    current.searchParams.set("vueIntegrity", ${JSON.stringify(entryIntegrities.vue)});
    current.searchParams.set("svelteIntegrity", ${JSON.stringify(entryIntegrities.svelte)});
    if (${JSON.stringify(callbackMode)} === "runtime-config-only") {
      current.searchParams.set("oauthCallbackConfig", "runtime-config-only");
    }
    location.href = current.toString();
  })()`);
}

async function waitForRemoteReady(page) {
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-oauth-start")?.innerText === ${JSON.stringify(currentRemoteCopy.oauthStart)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(currentWidgetCopy.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(currentVueCopy.action)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(currentSvelteCopy.action)}`,
    25000
  );
}

async function clickRemoteOAuthStart(page) {
  const startLink = await targetRect(page, "#mf-remote-oauth-start");
  if (!startLink) throw new Error("Remote OAuth start link missing");
  await clickAt(page, startLink.center.x, startLink.center.y);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const url = new URL(location.href);
    const bodyText = document.body.innerText;
    const remotePanel = document.querySelector("#mf-remote-panel");
    return {
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasOauthAccessTokenSecret: bodyText.includes(${JSON.stringify(oauthAccessTokenSecret)}),
      bodyHasOauthClientSecret: bodyText.includes(${JSON.stringify(oauthClientSecret)}),
      bodyHasOauthCodeSecret: bodyText.includes(${JSON.stringify(oauthCodeSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasSvelteSourceMapSecret: bodyText.includes(${JSON.stringify(svelteSourceMapSecret)}),
      bodyHasVanillaSourceMapSecret: bodyText.includes(${JSON.stringify(vanillaSourceMapSecret)}),
      bodyHasVueSourceMapSecret: bodyText.includes(${JSON.stringify(vueSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      bodyHasProductionRuntimeSecret: bodyText.includes("production-runtime-config-secret-federation-durable"),
      configParams: {
        remote: url.searchParams.get("remote") || "",
        remoteIntegrity: url.searchParams.get("remoteIntegrity") || "",
        svelte: url.searchParams.get("svelte") || "",
        svelteIntegrity: url.searchParams.get("svelteIntegrity") || "",
        vanilla: url.searchParams.get("vanilla") || "",
        vanillaIntegrity: url.searchParams.get("vanillaIntegrity") || "",
        vue: url.searchParams.get("vue") || "",
        vueIntegrity: url.searchParams.get("vueIntegrity") || "",
        widget: url.searchParams.get("widget") || "",
        widgetIntegrity: url.searchParams.get("widgetIntegrity") || ""
      },
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      path: location.pathname,
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
      remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText || "",
      remoteOauthAction: document.querySelector("#mf-remote-oauth-action")?.innerText || "",
      remoteOauthHash: document.querySelector("#mf-remote-oauth-hash")?.innerText || "",
      remoteOauthQuery: document.querySelector("#mf-remote-oauth-query")?.innerText || "",
      remoteOauthStart: document.querySelector("#mf-remote-oauth-start")?.innerText || "",
      remotePanelBorder: remotePanel ? getComputedStyle(remotePanel).borderTopColor : "",
      remoteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.crossOrigin || "",
      remoteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.integrity || "",
      remoteScriptOriginalIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.getAttribute("data-enhance-original-integrity") || "",
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
      svelteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.crossOrigin || "",
      svelteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.integrity || "",
      svelteScriptOriginalIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.getAttribute("data-enhance-original-integrity") || "",
      svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
      title: document.title,
      url: location.href,
      urlHashHasAccessTokenSecret: location.hash.includes(${JSON.stringify(oauthAccessTokenSecret)}),
      urlSearchHasClientSecret: location.search.includes(${JSON.stringify(oauthClientSecret)}),
      urlSearchHasCodeSecret: location.search.includes(${JSON.stringify(oauthCodeSecret)}),
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
      vanillaScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.crossOrigin || "",
      vanillaScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.integrity || "",
      vanillaScriptOriginalIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.getAttribute("data-enhance-original-integrity") || "",
      vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
      vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
      vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
      vueScriptOriginalIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.getAttribute("data-enhance-original-integrity") || "",
      vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
      widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
      widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
      widgetScriptOriginalIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.getAttribute("data-enhance-original-integrity") || "",
      widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || ""
    };
  })()`);
}

function assertConfigParams(runtime) {
  const actual = runtime.configParams;
  if (callbackMode === "runtime-config-only") {
    const present = Object.entries(actual).filter(([, value]) => value);
    if (present.length > 0) {
      throw new Error(`Production remote OAuth callback kept URL remote override params instead of using runtime config: ${JSON.stringify(actual, null, 2)}`);
    }
    return;
  }
  const expected = {
    remote: entryUrls.remote,
    remoteIntegrity: entryIntegrities.remote,
    svelte: entryUrls.svelte,
    svelteIntegrity: entryIntegrities.svelte,
    vanilla: entryUrls.vanilla,
    vanillaIntegrity: entryIntegrities.vanilla,
    vue: entryUrls.vue,
    vueIntegrity: entryIntegrities.vue,
    widget: entryUrls.widget,
    widgetIntegrity: entryIntegrities.widget,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (actual[key] !== value) {
      throw new Error(`Production remote OAuth callback lost runtime config param ${key}: ${JSON.stringify({ actual, expected }, null, 2)}`);
    }
  }
}

function assertRuntime(runtime) {
  const expectedTitle = `${expectedPlaygroundName()} — Module Federation Host Smoke`;
  if (runtime.title !== expectedTitle) {
    throw new Error(`Unexpected title after production remote OAuth: ${runtime.title}`);
  }
  if (runtime.path !== "/remote-callback") throw new Error(`Remote OAuth path mismatch: ${JSON.stringify(runtime, null, 2)}`);
  if (!runtime.urlSearchHasCodeSecret || !runtime.urlSearchHasClientSecret || !runtime.urlHashHasAccessTokenSecret) {
    throw new Error(`Remote OAuth callback URL did not carry backend secrets: ${JSON.stringify(runtime, null, 2)}`);
  }
  assertConfigParams(runtime);
  if (
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasOauthAccessTokenSecret ||
    runtime.bodyHasOauthClientSecret ||
    runtime.bodyHasOauthCodeSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasRemoteSourceMapSecret ||
    runtime.bodyHasSvelteSourceMapSecret ||
    runtime.bodyHasVanillaSourceMapSecret ||
    runtime.bodyHasVueSourceMapSecret ||
    runtime.bodyHasWidgetSourceMapSecret ||
    runtime.bodyHasProductionRuntimeSecret
  ) {
    throw new Error(`Production remote OAuth body leaked backend/source-map/runtime secrets: ${JSON.stringify(runtime, null, 2)}`);
  }
  const expectedQueryParts = ["code=[redacted]", "client_secret=[redacted]", "state=federation-state-ok", "plain=kept"];
  const missingQueryParts = expectedQueryParts.filter((part) => !runtime.remoteOauthQuery.includes(part));
  if (missingQueryParts.length > 0) {
    throw new Error(`Remote OAuth query text mismatch: ${JSON.stringify({ missingQueryParts, runtime }, null, 2)}`);
  }
  const remoteOverridePattern =
    /(?:^|&)(?:remote|widget|vanilla|vue|svelte|remoteIntegrity|widgetIntegrity|vanillaIntegrity|vueIntegrity|svelteIntegrity)=/;
  if (callbackMode === "runtime-config-only" && remoteOverridePattern.test(runtime.remoteOauthQuery)) {
    throw new Error(`Runtime-config-only OAuth callback kept remote override text: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteOauthHash !== "access_token=[redacted]&plainHash=kept") {
    throw new Error(`Remote OAuth hash text mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteOauthAction !== currentRemoteCopy.oauthAction || runtime.remoteOauthStart !== currentRemoteCopy.oauthStart) {
    throw new Error(`Remote OAuth copy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remotePanelBorder !== currentRemoteCopy.remotePanelBorder) {
    throw new Error(`Remote OAuth production CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.remoteBackendSocket !== "real backend federation websocket" ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.vanillaAction !== currentVanillaCopy.action ||
    runtime.vueAction !== currentVueCopy.action ||
    runtime.svelteAction !== currentSvelteCopy.action
  ) {
    throw new Error(`Federated remote/backend state mismatch after production OAuth redirect: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Production remote OAuth overlay/status/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScript({ actualCrossOrigin, actualIntegrity, actualOriginalIntegrity, actualSrc, expectedIntegrity, expectedSrc, label }) {
  if (actualSrc !== expectedSrc) {
    throw new Error(`${label} production script did not survive OAuth redirect with the alias entry URL: ${JSON.stringify({ actualSrc, expectedSrc }, null, 2)}`);
  }
  if (expectedIntegrity && actualCrossOrigin !== "anonymous") {
    throw new Error(
      `${label} production script did not preserve crossOrigin after OAuth redirect: ${JSON.stringify(
        { actualCrossOrigin, expectedIntegrity },
        null,
        2
      )}`
    );
  }
  if (productionHijack) {
    if (expectedIntegrity && (actualIntegrity !== "" || actualOriginalIntegrity !== expectedIntegrity)) {
      throw new Error(
        `${label} production-hijack script did not move SRI to data-enhance-original-integrity: ${JSON.stringify(
          { actualIntegrity, actualOriginalIntegrity, expectedIntegrity },
          null,
          2
        )}`
      );
    }
    if (!expectedIntegrity && (actualIntegrity !== "" || actualOriginalIntegrity !== "")) {
      throw new Error(
        `${label} production-hijack runtime-config script unexpectedly carried SRI: ${JSON.stringify(
          { actualIntegrity, actualOriginalIntegrity },
          null,
          2
        )}`
      );
    }
    return;
  }
  if (actualIntegrity !== expectedIntegrity) {
    throw new Error(
      `${label} production script did not preserve SRI attributes after OAuth redirect: ${JSON.stringify(
        { actualCrossOrigin, actualIntegrity, expectedIntegrity },
        null,
        2
      )}`
    );
  }
}

function assertNetwork(network) {
  for (const [name, url] of Object.entries(expectedPostRedirectEntryUrls)) {
    const response = network.find((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url);
    if (!response) throw new Error(`${name} production remoteEntry response was not observed after remote OAuth: ${JSON.stringify(network, null, 2)}`);
    const cacheControl = headerValue(response.headers, "Cache-Control");
    if (!cacheControl.includes("no-store") && !cacheControl.includes("max-age=31536000")) {
      throw new Error(`${name} production remoteEntry had unexpected cache headers: ${JSON.stringify(response, null, 2)}`);
    }
  }
  if (!network.some((event) => event.method === "Network.requestWillBeSent" && event.url.startsWith(redactUrl(`${backendUrl}/oauth/start`)))) {
    throw new Error(`Did not observe backend OAuth start request: ${JSON.stringify(network, null, 2)}`);
  }
  const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
  if (productionHijack) {
    const hostHmrSocket = websocketEvents.find((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr"));
    if (!hostHmrSocket) {
      throw new Error(`Production hijack remote OAuth run did not open the host HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
    }
    const remotePorts = new Set([remotePort, widgetPort, vanillaPort, vuePort, sveltePort].map(String));
    const remoteHmrSockets = websocketEvents.filter((event) => {
      const url = new URL(event.url);
      return remotePorts.has(url.port) && /(?:hmr|hot|sockjs|webpack|\/ws(?:$|\?))/.test(`${url.pathname}${url.search}`);
    });
    if (remoteHmrSockets.length > 0) {
      throw new Error(`Production hijack remote OAuth opened remote HMR sockets: ${JSON.stringify(remoteHmrSockets, null, 2)}`);
    }
    return;
  }
  if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr") || event.url.endsWith("/ws"))) {
    throw new Error(`Production remote OAuth run unexpectedly opened an HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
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
const runtimeConfigEntryUrls = {
  remote: runtimeEntryUrl(remoteLoopbackUrl, aliases.remote),
  svelte: runtimeEntryUrl(svelteLoopbackUrl, aliases.svelte),
  vanilla: runtimeEntryUrl(vanillaLoopbackUrl, aliases.vanilla),
  vue: runtimeEntryUrl(vueLoopbackUrl, aliases.vue),
  widget: runtimeEntryUrl(widgetLoopbackUrl, aliases.widget),
};
const devRuntimeConfigEntryUrls = {
  remote: `${remoteLoopbackUrl}/remoteEntry.js`,
  svelte: `${svelteLoopbackUrl}/remoteEntry.js`,
  vanilla: `${vanillaLoopbackBaseUrl}/remoteEntry.js`,
  vue: `${vueLoopbackUrl}/remoteEntry.js`,
  widget: `${widgetLoopbackUrl}/remoteEntry.js`,
};
const entryIntegrities = {
  remote: remoteEntryIntegrity("remote"),
  svelte: remoteEntryIntegrity("svelte"),
  vanilla: remoteEntryIntegrity("vanilla"),
  vue: remoteEntryIntegrity("vue"),
  widget: remoteEntryIntegrity("widget"),
};
const emptyIntegrities = {
  remote: "",
  svelte: "",
  vanilla: "",
  vue: "",
  widget: "",
};
const expectedPostRedirectEntryUrls =
  callbackMode === "runtime-config-only" ? (productionHijack ? devRuntimeConfigEntryUrls : runtimeConfigEntryUrls) : entryUrls;
const expectedPostRedirectIntegrities =
  callbackMode === "runtime-config-only" && productionHijack ? emptyIntegrities : entryIntegrities;

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});

await navigateWithProductionEntries(page);
await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
await waitForRemoteReady(page);
await startFreshOverlaySession(page, { name: "production-remote-oauth-mf" });
await waitForRemoteReady(page);
await clearComposer(page);
await ensureInspectorOff(page);
await minimizeOverlayChat(page);
page.events.length = 0;
await clickRemoteOAuthStart(page);

await page.waitFor(`location.pathname === "/remote-callback"`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-action")?.innerText === ${JSON.stringify(currentRemoteCopy.oauthAction)}`, 25000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-query")?.innerText.includes("state=federation-state-ok")`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-hash")?.innerText.includes("plainHash=kept")`, 10000);
await waitForRemoteReady(page);

const runtime = await readRuntime(page);
const network = summarizeNetwork(page.events);
assertRuntime(runtime);
assertScript({
  actualCrossOrigin: runtime.remoteScriptCrossOrigin,
  actualIntegrity: runtime.remoteScriptIntegrity,
  actualOriginalIntegrity: runtime.remoteScriptOriginalIntegrity,
  actualSrc: runtime.remoteScriptSrc,
  expectedIntegrity: expectedPostRedirectIntegrities.remote,
  expectedSrc: expectedPostRedirectEntryUrls.remote,
  label: "remote",
});
assertScript({
  actualCrossOrigin: runtime.widgetScriptCrossOrigin,
  actualIntegrity: runtime.widgetScriptIntegrity,
  actualOriginalIntegrity: runtime.widgetScriptOriginalIntegrity,
  actualSrc: runtime.widgetScriptSrc,
  expectedIntegrity: expectedPostRedirectIntegrities.widget,
  expectedSrc: expectedPostRedirectEntryUrls.widget,
  label: "widget",
});
assertScript({
  actualCrossOrigin: runtime.vanillaScriptCrossOrigin,
  actualIntegrity: runtime.vanillaScriptIntegrity,
  actualOriginalIntegrity: runtime.vanillaScriptOriginalIntegrity,
  actualSrc: runtime.vanillaScriptSrc,
  expectedIntegrity: expectedPostRedirectIntegrities.vanilla,
  expectedSrc: expectedPostRedirectEntryUrls.vanilla,
  label: "vanilla",
});
assertScript({
  actualCrossOrigin: runtime.vueScriptCrossOrigin,
  actualIntegrity: runtime.vueScriptIntegrity,
  actualOriginalIntegrity: runtime.vueScriptOriginalIntegrity,
  actualSrc: runtime.vueScriptSrc,
  expectedIntegrity: expectedPostRedirectIntegrities.vue,
  expectedSrc: expectedPostRedirectEntryUrls.vue,
  label: "vue",
});
assertScript({
  actualCrossOrigin: runtime.svelteScriptCrossOrigin,
  actualIntegrity: runtime.svelteScriptIntegrity,
  actualOriginalIntegrity: runtime.svelteScriptOriginalIntegrity,
  actualSrc: runtime.svelteScriptSrc,
  expectedIntegrity: expectedPostRedirectIntegrities.svelte,
  expectedSrc: expectedPostRedirectEntryUrls.svelte,
  label: "svelte",
});
assertNetwork(network);

await startFreshOverlaySession(page, { name: "production-remote-oauth-select-mf" });
await page.waitFor(`location.pathname === "/remote-callback"`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-action")?.innerText === ${JSON.stringify(currentRemoteCopy.oauthAction)}`, 10000);
await waitForRemoteReady(page);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: "state=federation-state-ok", selector: "#mf-remote-oauth-query" });
await selectAndAssertFresh(page, { expectedText: "plainHash=kept", selector: "#mf-remote-oauth-hash" });
await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.oauthAction, selector: "#mf-remote-oauth-action" });
await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
await selectAndAssertFresh(page, { expectedText: currentWidgetCopy.action, selector: "#mf-widget-action" });
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0) {
  throw new Error(`Production remote OAuth selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("code=%5Bredacted%5D") && !store.allXml.includes("code=[redacted]")) {
  throw new Error(`Production remote OAuth selected XML did not redact code: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("client_secret=%5Bredacted%5D") && !store.allXml.includes("client_secret=[redacted]")) {
  throw new Error(`Production remote OAuth selected XML did not redact client_secret: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("access_token=%5Bredacted%5D") && !store.allXml.includes("access_token=[redacted]")) {
  throw new Error(`Production remote OAuth selected XML did not redact access_token: ${JSON.stringify(store, null, 2)}`);
}
if (!store.includesPlain || !store.includesPlainHash) {
  throw new Error(`Production remote OAuth selected XML did not preserve ordinary params: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      entryIntegrities,
      entryUrls,
      callbackMode,
      network,
      productionToken,
      runtimeConfigEntryUrls,
      runtime,
      store: {
        contextPills: store.contextPills.length,
        includesPlain: store.includesPlain,
        includesPlainHash: store.includesPlainHash,
      },
    },
    null,
    2
  )
);
