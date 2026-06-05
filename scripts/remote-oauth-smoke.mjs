import {
  backendRemoteSecret,
  backendUrl,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextRemoteCopy,
  oauthAccessTokenSecret,
  oauthClientSecret,
  oauthCodeSecret,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
  widgetUrl,
  hmrSocketUrls,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const state = process.argv[3] ?? "current";
const mode = process.argv[4] ?? "reload";
const expectedMarker = process.argv[5] ?? "";
const expectedRemote = state === "next" ? nextRemoteCopy : state === "current" ? currentRemoteCopy : null;
const expectedWidget = currentWidgetCopy;

if (!expectedRemote || !expectedWidget) {
  throw new Error(`State must be current or next, received ${state}`);
}
if (!["preserve", "reload"].includes(mode)) {
  throw new Error(`Mode must be reload or preserve, received ${mode}`);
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
          method: event.method,
          type: event.params.type,
          status: event.params.response.status,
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

async function waitForRemoteReady(page) {
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-oauth-start")?.innerText === ${JSON.stringify(expectedRemote.oauthStart)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 20000);
}

async function clickRemoteOAuthStart(page) {
  const startLink = await targetRect(page, "#mf-remote-oauth-start");
  if (!startLink) throw new Error("Remote OAuth start link missing");
  await clickAt(page, startLink.center.x, startLink.center.y);
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

if (mode === "reload") {
  await page.send("Page.navigate", { url: hostUrl });
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await waitForRemoteReady(page);
  await startFreshOverlaySession(page, { name: `remote-oauth-${state}` });
  await waitForRemoteReady(page);
  await clearComposer(page);
  await ensureInspectorOff(page);
  await minimizeOverlayChat(page);
  page.events.length = 0;
  await clickRemoteOAuthStart(page);
}

await page.waitFor(`location.pathname === "/remote-callback"`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-action")?.innerText === ${JSON.stringify(expectedRemote.oauthAction)}`, 20000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-query")?.innerText.includes("state=federation-state-ok")`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-hash")?.innerText.includes("plainHash=kept")`, 10000);
await waitForRemoteReady(page);

if (expectedMarker) {
  await page.waitFor(`window.__remoteOauthNoReloadMarker === ${JSON.stringify(expectedMarker)}`, 1000);
}

const runtime = await page.evaluate(`(() => {
  const search = location.search;
  const hash = location.hash;
  const bodyText = document.body.innerText;
  return {
    bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
    bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
    bodyHasOauthAccessTokenSecret: bodyText.includes(${JSON.stringify(oauthAccessTokenSecret)}),
    bodyHasOauthClientSecret: bodyText.includes(${JSON.stringify(oauthClientSecret)}),
    bodyHasOauthCodeSecret: bodyText.includes(${JSON.stringify(oauthCodeSecret)}),
    bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
    bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
    cspViolations: window.__mfCspViolations || [],
    hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    path: location.pathname,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    remoteOauthAction: document.querySelector("#mf-remote-oauth-action")?.innerText,
    remoteOauthHash: document.querySelector("#mf-remote-oauth-hash")?.innerText,
    remoteOauthQuery: document.querySelector("#mf-remote-oauth-query")?.innerText,
    remoteOauthStart: document.querySelector("#mf-remote-oauth-start")?.innerText,
    remotePanelBorder: getComputedStyle(document.querySelector("#mf-remote-panel")).borderTopColor,
    urlHashHasAccessTokenSecret: hash.includes(${JSON.stringify(oauthAccessTokenSecret)}),
    urlSearchHasClientSecret: search.includes(${JSON.stringify(oauthClientSecret)}),
    urlSearchHasCodeSecret: search.includes(${JSON.stringify(oauthCodeSecret)}),
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
  };
})()`);
const network = summarizeNetwork(page.events);

if (runtime.path !== "/remote-callback") throw new Error(`Remote OAuth path mismatch: ${JSON.stringify(runtime, null, 2)}`);
if (!runtime.urlSearchHasCodeSecret || !runtime.urlSearchHasClientSecret || !runtime.urlHashHasAccessTokenSecret) {
  throw new Error(`Remote OAuth callback URL did not carry backend secrets: ${JSON.stringify(runtime, null, 2)}`);
}
if (
  runtime.bodyHasBackendRemoteSecret ||
  runtime.bodyHasOauthAccessTokenSecret ||
  runtime.bodyHasOauthClientSecret ||
  runtime.bodyHasOauthCodeSecret ||
  runtime.bodyHasHostSourceMapSecret ||
  runtime.bodyHasRemoteSourceMapSecret ||
  runtime.bodyHasWidgetSourceMapSecret
) {
  throw new Error(`Remote OAuth body leaked backend/source-map secrets: ${JSON.stringify(runtime, null, 2)}`);
}
const expectedQueryParts = ["code=[redacted]", "client_secret=[redacted]", "state=federation-state-ok", "plain=kept"];
const missingQueryParts = expectedQueryParts.filter((part) => !runtime.remoteOauthQuery.includes(part));
if (missingQueryParts.length > 0) {
  throw new Error(`Remote OAuth query text mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteOauthHash !== "access_token=[redacted]&plainHash=kept") {
  throw new Error(`Remote OAuth hash text mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteOauthAction !== expectedRemote.oauthAction || runtime.remoteOauthStart !== expectedRemote.oauthStart) {
  throw new Error(`Remote OAuth copy mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remotePanelBorder !== expectedRemote.remotePanelBorder) {
  throw new Error(`Remote OAuth HMR CSS mismatch: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.remoteBackendProfile !== "real backend federation remote profile" || runtime.remoteBackendSocket !== "real backend federation websocket") {
  throw new Error(`Remote backend data was not live after OAuth redirect: ${JSON.stringify(runtime, null, 2)}`);
}
if (runtime.widgetHeading !== expectedWidget.heading || runtime.widgetAction !== expectedWidget.action) {
  throw new Error(`Nested widget did not survive remote OAuth redirect: ${JSON.stringify(runtime, null, 2)}`);
}
if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
  throw new Error(`Remote OAuth overlay/status/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
}

if (mode === "reload") {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket during remote OAuth: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct remote HMR socket during remote OAuth: ${JSON.stringify(network, null, 2)}`);
  }
  const widgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct widget HMR socket during remote OAuth: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.requestWillBeSent" && event.url.startsWith(`${backendUrl}/oauth/start`))) {
    throw new Error(`Did not observe backend OAuth start request: ${JSON.stringify(network, null, 2)}`);
  }
}

await startFreshOverlaySession(page, { name: `remote-oauth-select-${state}` });
await page.waitFor(`location.pathname === "/remote-callback"`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-oauth-action")?.innerText === ${JSON.stringify(expectedRemote.oauthAction)}`, 10000);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
await selectAndAssertFresh(page, { expectedText: "state=federation-state-ok", selector: "#mf-remote-oauth-query" });
await selectAndAssertFresh(page, { expectedText: "plainHash=kept", selector: "#mf-remote-oauth-hash" });
await selectAndAssertFresh(page, { expectedText: expectedRemote.oauthAction, selector: "#mf-remote-oauth-action" });
await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0) {
  throw new Error(`Remote OAuth selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("code=%5Bredacted%5D") && !store.allXml.includes("code=[redacted]")) {
  throw new Error(`Remote OAuth selected XML did not redact code: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("client_secret=%5Bredacted%5D") && !store.allXml.includes("client_secret=[redacted]")) {
  throw new Error(`Remote OAuth selected XML did not redact client_secret: ${JSON.stringify(store, null, 2)}`);
}
if (!store.allXml.includes("access_token=%5Bredacted%5D") && !store.allXml.includes("access_token=[redacted]")) {
  throw new Error(`Remote OAuth selected XML did not redact access_token: ${JSON.stringify(store, null, 2)}`);
}
if (!store.includesPlain || !store.includesPlainHash) {
  throw new Error(`Remote OAuth selected XML did not preserve ordinary params: ${JSON.stringify(store, null, 2)}`);
}

page.close();
console.log(JSON.stringify({ mode, network, runtime, state, store: { contextPills: store.contextPills.length, includesPlain: store.includesPlain, includesPlainHash: store.includesPlainHash } }, null, 2));
