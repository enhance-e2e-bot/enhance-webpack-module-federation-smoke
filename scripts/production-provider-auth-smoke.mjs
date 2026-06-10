import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  backendPort,
  backendProviderFrameSecret,
  backendProviderPopupSecret,
  backendRemoteSecret,
  backendUrl,
  CdpClient,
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
  providerFrameClientSecret,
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
const productionToken = `production-provider-auth-${Date.now()}`;
const expectedProductionCoep = process.env.PRODUCTION_STATIC_COEP || "";
const expectPopupCompletion = !expectedProductionCoep;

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
  if (!raw) throw new Error(`${name} must be set for production provider auth smoke`);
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

function redactUrl(value) {
  if (!value) return value;
  return value
    .replaceAll(providerFrameClientSecret, "[redacted]")
    .replaceAll(backendProviderFrameSecret, "[redacted]")
    .replaceAll(backendProviderPopupSecret, "[redacted]")
    .replace(/([?&#]client_secret=)[^&#]*/gi, "$1[redacted]");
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

async function connectPopupTarget() {
  const popupPrefix = `${backendUrl}/oauth/provider-popup`;
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = targets.find((item) => item.type === "page" && item.url.startsWith(popupPrefix));
    if (target) {
      const client = new CdpClient(target.webSocketDebuggerUrl);
      await client.connect();
      await client.send("Runtime.enable");
      await client.send("Network.enable").catch(() => {});
      await client.send("Page.enable").catch(() => {});
      return client;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Provider popup target not found at ${popupPrefix}`);
}

async function navigateWithProductionEntries(page) {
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

async function waitForProviderReady(page) {
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-remote-provider-action")?.innerText === ${JSON.stringify(currentRemoteCopy.providerAction)}`,
    25000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-provider-frame-status")?.innerText === "real backend federation provider iframe"`,
    25000
  );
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

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const providerFrame = document.querySelector("#mf-remote-provider-frame");
    const providerPanel = document.querySelector("#mf-remote-provider-panel");
    return {
      bodyHasBackendProviderFrameSecret: bodyText.includes(${JSON.stringify(backendProviderFrameSecret)}),
      bodyHasBackendProviderPopupSecret: bodyText.includes(${JSON.stringify(backendProviderPopupSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasProviderFrameClientSecret: bodyText.includes(${JSON.stringify(providerFrameClientSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasSvelteSourceMapSecret: bodyText.includes(${JSON.stringify(svelteSourceMapSecret)}),
      bodyHasVanillaSourceMapSecret: bodyText.includes(${JSON.stringify(vanillaSourceMapSecret)}),
      bodyHasVueSourceMapSecret: bodyText.includes(${JSON.stringify(vueSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      bodyHasProductionRuntimeSecret: bodyText.includes("production-runtime-config-secret-federation-durable"),
      crossOriginIsolated: window.crossOriginIsolated === true,
      cspViolations: window.__mfCspViolations || [],
      frameMessages: window.__mfRemoteProviderFrameMessages || 0,
      hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      popupMessages: window.__mfRemoteProviderPopupMessages || 0,
      providerAction: document.querySelector("#mf-remote-provider-action")?.innerText || "",
      providerFrameLabel: providerFrame?.getAttribute("aria-label") || "",
      providerFrameSrc: providerFrame?.src || "",
      providerFrameSrcHasClientSecret: providerFrame?.src?.includes(${JSON.stringify(providerFrameClientSecret)}) === true,
      providerFrameStatus: document.querySelector("#mf-remote-provider-frame-status")?.innerText || "",
      providerPanelBorder: providerPanel ? getComputedStyle(providerPanel).borderTopColor : "",
      providerPopupOpen: document.querySelector("#mf-remote-provider-popup-open")?.innerText || "",
      providerPopupStatus: document.querySelector("#mf-remote-provider-popup-status")?.innerText || "",
      remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
      sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
      remoteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.crossOrigin || "",
      remoteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.integrity || "",
      remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
      svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
      svelteScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.crossOrigin || "",
      svelteScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.integrity || "",
      svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
      title: document.title,
      url: location.href,
      vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
      vanillaScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.crossOrigin || "",
      vanillaScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.integrity || "",
      vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
      vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
      vueScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.crossOrigin || "",
      vueScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.integrity || "",
      vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
      widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
      widgetScriptCrossOrigin: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.crossOrigin || "",
      widgetScriptIntegrity: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.integrity || "",
      widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || ""
    };
  })()`);
}

function assertRuntime(runtime, label, { expectPopupComplete }) {
  if (runtime.title !== `Webpack Module Federation Smoke ${hostPort} — Module Federation Host Smoke`) {
    throw new Error(`Unexpected title during ${label}: ${runtime.title}`);
  }
  if (runtime.providerAction !== currentRemoteCopy.providerAction || runtime.providerPopupOpen !== currentRemoteCopy.providerPopupOpen) {
    throw new Error(`Provider copy mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerFrameLabel !== currentRemoteCopy.providerFrameLabel) {
    throw new Error(`Provider iframe label mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerFrameStatus !== "real backend federation provider iframe" || runtime.frameMessages < 1) {
    throw new Error(`Provider iframe did not deliver backend status during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectPopupComplete && (runtime.providerPopupStatus !== "real backend federation provider popup" || runtime.popupMessages < 1)) {
    throw new Error(`Provider popup did not complete during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!expectPopupComplete && runtime.providerPopupStatus === "real backend federation provider popup") {
    throw new Error(`Provider popup unexpectedly completed through opener during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (expectedProductionCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`Production provider auth run was not cross-origin isolated during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.providerPanelBorder !== currentRemoteCopy.providerPanelBorder) {
    throw new Error(`Provider panel CSS mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.providerFrameSrcHasClientSecret) {
    throw new Error(`Provider iframe src did not carry the credential-shaped test param during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    runtime.widgetAction !== currentWidgetCopy.action ||
    runtime.vanillaAction !== currentVanillaCopy.action ||
    runtime.vueAction !== currentVueCopy.action ||
    runtime.svelteAction !== currentSvelteCopy.action
  ) {
    throw new Error(`Federated remote/backend state mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendProviderFrameSecret ||
    runtime.bodyHasBackendProviderPopupSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasProviderFrameClientSecret ||
    runtime.bodyHasRemoteSourceMapSecret ||
    runtime.bodyHasSvelteSourceMapSecret ||
    runtime.bodyHasVanillaSourceMapSecret ||
    runtime.bodyHasVueSourceMapSecret ||
    runtime.bodyHasWidgetSourceMapSecret ||
    runtime.bodyHasProductionRuntimeSecret
  ) {
    throw new Error(`Provider auth body leaked backend/source-map secrets during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Provider auth overlay/status/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertScript({ actualCrossOrigin, actualIntegrity, actualSrc, expectedIntegrity, expectedSrc, label }) {
  if (actualSrc !== expectedSrc) {
    throw new Error(`${label} production script did not use the alias entry URL: ${JSON.stringify({ actualSrc, expectedSrc }, null, 2)}`);
  }
  if (actualIntegrity !== expectedIntegrity || actualCrossOrigin !== "anonymous") {
    throw new Error(
      `${label} production script did not preserve SRI attributes: ${JSON.stringify(
        { actualCrossOrigin, actualIntegrity, expectedIntegrity },
        null,
        2
      )}`
    );
  }
}

function assertNetwork(network) {
  for (const [name, url] of Object.entries(entryUrls)) {
    const response = network.find((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === url);
    if (!response) throw new Error(`${name} production remoteEntry response was not observed: ${JSON.stringify(network, null, 2)}`);
    const cacheControl = headerValue(response.headers, "Cache-Control");
    if (!cacheControl.includes("no-store") && !cacheControl.includes("max-age=31536000")) {
      throw new Error(`${name} production remoteEntry had unexpected cache headers: ${JSON.stringify(response, null, 2)}`);
    }
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith(redactUrl(`${backendUrl}/oauth/provider-frame`)))) {
    throw new Error(`Did not observe backend provider iframe request: ${JSON.stringify(network, null, 2)}`);
  }
  const websocketEvents = network.filter((event) => event.method === "Network.webSocketCreated");
  if (websocketEvents.some((event) => event.url.includes("/dev-server/") || event.url.includes("/mf-host-hmr") || event.url.endsWith("/ws"))) {
    throw new Error(`Production provider auth run unexpectedly opened an HMR socket: ${JSON.stringify(websocketEvents, null, 2)}`);
  }
}

async function assertProviderFrameBackendDocument(providerFrameSrc) {
  const response = await fetch(providerFrameSrc);
  if (!response.ok) throw new Error(`Provider iframe backend document was not reachable: ${response.status} ${providerFrameSrc}`);
  const body = await response.text();
  if (!body.includes(backendProviderFrameSecret) || !body.includes(providerFrameClientSecret)) {
    throw new Error(`Provider iframe backend document did not contain the expected sentinels`);
  }
  return { length: body.length, status: response.status };
}

async function openAndCompleteProviderPopup(page, { expectOpenerMessage }) {
  const openButton = await targetRect(page, "#mf-remote-provider-popup-open");
  if (!openButton) throw new Error("Provider popup open button missing");
  await clickAt(page, openButton.center.x, openButton.center.y);
  await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "remote provider popup opened"`, 5000);

  const popup = await connectPopupTarget();
  await popup.waitFor(`document.querySelector("#mf-provider-popup-complete")?.innerText === "Complete provider popup"`, 10000);
  const popupRuntime = await popup.evaluate(`(() => ({
    bodyHasProviderPopupSecret: document.body.innerText.includes(${JSON.stringify(backendProviderPopupSecret)}),
    completeText: document.querySelector("#mf-provider-popup-complete")?.innerText || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    title: document.title,
    url: location.href
  }))()`);
  if (!popupRuntime.bodyHasProviderPopupSecret || popupRuntime.overlayPresent) {
    throw new Error(`Provider popup boundary invariant failed: ${JSON.stringify(popupRuntime, null, 2)}`);
  }
  if (!popupRuntime.url.startsWith(`${backendUrl}/oauth/provider-popup`) || !popupRuntime.url.includes("plain=kept")) {
    throw new Error(`Provider popup URL mismatch: ${JSON.stringify(popupRuntime, null, 2)}`);
  }

  const completeButton = await targetRect(popup, "#mf-provider-popup-complete");
  if (!completeButton) throw new Error("Provider popup complete button missing");
  await clickAt(popup, completeButton.center.x, completeButton.center.y);
  await popup.waitFor(`window.__mfProviderPopupCompleted === true`, 5000);
  const openerBoundary = await popup.evaluate(`(() => ({ openerPresent: Boolean(window.opener) }))()`);
  if (expectOpenerMessage) {
    if (!openerBoundary.openerPresent) {
      throw new Error(`Provider popup opener was missing in non-isolated production run: ${JSON.stringify({ openerBoundary, popupRuntime }, null, 2)}`);
    }
    await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "real backend federation provider popup"`, 10000);
  } else {
    if (openerBoundary.openerPresent) {
      throw new Error(`Provider popup opener survived strict production isolation: ${JSON.stringify({ openerBoundary, popupRuntime }, null, 2)}`);
    }
    await page.waitFor(`document.querySelector("#mf-remote-provider-popup-status")?.innerText === "remote provider popup opened"`, 5000);
  }
  await popup.send("Page.close").catch(() => {});
  const popupNetwork = summarizeNetwork(popup.events);
  popup.close();
  return { openerBoundary, popupNetwork, popupRuntime };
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

await navigateWithProductionEntries(page);
await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
await waitForProviderReady(page);
await startFreshOverlaySession(page, { name: "production-provider-auth-mf" });
await waitForProviderReady(page);
await clearComposer(page);
await ensureInspectorOff(page);
await minimizeOverlayChat(page);

let runtime = await readRuntime(page);
assertRuntime(runtime, "before popup", { expectPopupComplete: false });
const providerFrameBackendDocument = await assertProviderFrameBackendDocument(runtime.providerFrameSrc);
const popupResult = await openAndCompleteProviderPopup(page, { expectOpenerMessage: expectPopupCompletion });
runtime = await readRuntime(page);
assertRuntime(runtime, "after popup", { expectPopupComplete: expectPopupCompletion });

assertScript({
  actualCrossOrigin: runtime.remoteScriptCrossOrigin,
  actualIntegrity: runtime.remoteScriptIntegrity,
  actualSrc: runtime.remoteScriptSrc,
  expectedIntegrity: entryIntegrities.remote,
  expectedSrc: entryUrls.remote,
  label: "remote",
});
assertScript({
  actualCrossOrigin: runtime.widgetScriptCrossOrigin,
  actualIntegrity: runtime.widgetScriptIntegrity,
  actualSrc: runtime.widgetScriptSrc,
  expectedIntegrity: entryIntegrities.widget,
  expectedSrc: entryUrls.widget,
  label: "widget",
});
assertScript({
  actualCrossOrigin: runtime.vanillaScriptCrossOrigin,
  actualIntegrity: runtime.vanillaScriptIntegrity,
  actualSrc: runtime.vanillaScriptSrc,
  expectedIntegrity: entryIntegrities.vanilla,
  expectedSrc: entryUrls.vanilla,
  label: "vanilla",
});
assertScript({
  actualCrossOrigin: runtime.vueScriptCrossOrigin,
  actualIntegrity: runtime.vueScriptIntegrity,
  actualSrc: runtime.vueScriptSrc,
  expectedIntegrity: entryIntegrities.vue,
  expectedSrc: entryUrls.vue,
  label: "vue",
});
assertScript({
  actualCrossOrigin: runtime.svelteScriptCrossOrigin,
  actualIntegrity: runtime.svelteScriptIntegrity,
  actualSrc: runtime.svelteScriptSrc,
  expectedIntegrity: entryIntegrities.svelte,
  expectedSrc: entryUrls.svelte,
  label: "svelte",
});

const network = summarizeNetwork(page.events);
assertNetwork(network);

await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const expectedProviderPopupStatus = expectPopupCompletion ? "real backend federation provider popup" : "remote provider popup opened";
await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.providerAction, selector: "#mf-remote-provider-action" });
await selectAndAssertFresh(page, { expectedText: "real backend federation provider iframe", selector: "#mf-remote-provider-frame-status" });
await selectAndAssertFresh(page, { expectedText: expectedProviderPopupStatus, selector: "#mf-remote-provider-popup-status" });
const frameSelection = await selectAndAssertFresh(page, {
  expectedText: currentRemoteCopy.providerFrameLabel,
  selector: "#mf-remote-provider-frame",
});
await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0) {
  throw new Error(`Provider auth selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (
  store.allXml.includes("Provider iframe action 2026-06-05") ||
  store.allXml.includes("Remote provider popup") ||
  store.allXml.includes("mf-provider-frame-secret") ||
  store.allXml.includes("mf-provider-popup-secret")
) {
  throw new Error(`Provider auth selected XML leaked provider internals: ${JSON.stringify(store, null, 2)}`);
}
if (store.allXml.includes("client_secret=") && !store.allXml.includes("client_secret=[redacted]") && !store.allXml.includes("client_secret=%5Bredacted%5D")) {
  throw new Error(`Provider iframe selected XML did not redact credential-shaped src params: ${JSON.stringify({ frameSelection, store }, null, 2)}`);
}
if (!store.allXml.includes(currentRemoteCopy.providerAction) || !store.allXml.includes(expectedProviderPopupStatus)) {
  throw new Error(`Provider auth selected XML missed selected provider targets: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(
  JSON.stringify(
    {
      entryIntegrities,
      entryUrls,
      frameSelection: { label: frameSelection.selectedPill.label, text: frameSelection.rect.text },
      network,
      expectedProductionCoep: expectedProductionCoep || null,
      expectPopupCompletion,
      popupResult,
      productionToken,
      providerFrameBackendDocument,
      runtime,
      store: { contextPills: store.contextPills.length },
    },
    null,
    2
  )
);
