import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendRemoteLazyAssetSecret,
  backendRemoteSecret,
  backendUrl,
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
  hmrSocketUrls,
  hostDevUrl,
  hostHmrPath,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  remoteHmrHost,
  remoteLoopbackUrl,
  remotePort,
  remoteRuntimeUrl,
  remoteSourceMapSecret,
  remoteUrl,
  nextRemoteCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteSourceMapSecret,
  targetRect,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
  widgetHmrHost,
  widgetLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret,
  widgetUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const lazyChunkUrl = `${remoteRuntimeUrl}/remote-lazy-asset-panel.remote-bundle.js`;
const lazyAssetUrl = `${remoteRuntimeUrl}/assets/remote-lazy-asset.svg`;
const remoteControlUrl = `${remoteLoopbackUrl}/__mf-control/lazy-asset-chunk`;
const shouldEditRemoteAfterRecovery = process.env.REMOTE_LAZY_CHUNK_FAILURE_EDIT_REMOTE === "1";
const isProductionHijack = hostUrl !== hostDevUrl;
const hmrMarkerName = "__remoteLazyChunkFailureHmrMarker";
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
let remoteSourceEdited = false;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function colorToHex(rgb) {
  const channels = rgb.match(/\d+/g)?.map(Number) ?? [];
  if (channels.length !== 3) throw new Error(`Unsupported rgb color: ${rgb}`);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function writeUpdatedRemoteLazySource() {
  let nextCopy = originalRemoteCopy;
  nextCopy = replaceRequired(nextCopy, currentRemoteCopy.lazyAssetAction, nextRemoteCopy.lazyAssetAction, "remote lazy asset action");
  nextCopy = replaceRequired(nextCopy, currentRemoteCopy.lazyAssetCaption, nextRemoteCopy.lazyAssetCaption, "remote lazy asset caption");
  const nextStyles = replaceRequired(
    originalRemoteStyles,
    "#6a7950",
    colorToHex(nextRemoteCopy.lazyAssetPanelBorder),
    "remote lazy asset panel border"
  );
  remoteSourceEdited = true;
  writeFileSync(remoteCopyPath, nextCopy);
  writeFileSync(remoteStylesPath, nextStyles);
}

function restoreRemoteLazySource() {
  if (!remoteSourceEdited) return;
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
  remoteSourceEdited = false;
}

process.on("exit", restoreRemoteLazySource);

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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-remote-lazy-chunk-failure-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve the host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-remote-lazy-chunk-failure-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: sha256(body),
      hasUpdatedLazyCopy: body.includes(nextRemoteCopy.lazyAssetAction) || body.includes(nextRemoteCopy.lazyAssetCaption),
      status: scriptResponse.status,
      url: src,
    });
  }

  return { htmlHash: sha256(html), scripts, status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  if (!before || !after) return;
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedLazyCopy)) {
    throw new Error(`Raw production host included editable remote lazy copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

async function setLazyChunkMode(mode) {
  const response = await fetch(`${remoteControlUrl}?mode=${mode}`);
  const body = await response.json();
  if (!response.ok || body.mode !== mode) {
    throw new Error(`Remote lazy chunk control failed: ${JSON.stringify({ status: response.status, body }, null, 2)}`);
  }
  return body;
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  return events
    .filter(
      (event) =>
        event.method === "Network.webSocketCreated" ||
        event.method === "Network.requestWillBeSent" ||
        event.method === "Network.responseReceived" ||
        event.method === "Network.loadingFailed"
    )
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return { method: event.method, requestId: event.params.requestId, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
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
    })
    .filter((event) => {
      const url = event.url || "";
      return (
        event.method === "Network.webSocketCreated" ||
        url.startsWith(remoteRuntimeUrl) ||
        url.startsWith(backendUrl) ||
        url.includes("/dev-server/")
      );
    });
}

async function waitForBase(page) {
  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(currentVueCopy.heading)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(currentSvelteCopy.heading)}`,
    20000
  );
}

async function openLazyAsset(page) {
  const loadButton = await targetRect(page, "#mf-remote-lazy-asset-load");
  if (!loadButton) throw new Error("Remote lazy asset load button missing");
  await clickAt(page, loadButton.center.x, loadButton.center.y);
}

async function waitForRecoveredLazyAsset(page) {
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-action")?.innerText === ${JSON.stringify(currentRemoteCopy.lazyAssetAction)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-backend")?.innerText === ${JSON.stringify(currentRemoteCopy.lazyAssetBackend)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-caption")?.innerText === ${JSON.stringify(currentRemoteCopy.lazyAssetCaption)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-image")?.complete === true && document.querySelector("#mf-remote-lazy-asset-image")?.naturalWidth > 0`,
    20000
  );
}

async function waitForEditedLazyAsset(page) {
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-action")?.innerText === ${JSON.stringify(nextRemoteCopy.lazyAssetAction)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-backend")?.innerText === ${JSON.stringify(nextRemoteCopy.lazyAssetBackend)}`,
    20000
  );
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-caption")?.innerText === ${JSON.stringify(nextRemoteCopy.lazyAssetCaption)}`,
    20000
  );
  await page.waitFor(
    `getComputedStyle(document.querySelector("#mf-remote-lazy-asset-panel")).borderTopColor === ${JSON.stringify(nextRemoteCopy.lazyAssetPanelBorder)}`,
    20000
  );
}

async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText;
    const image = document.querySelector("#mf-remote-lazy-asset-image");
    const panel = document.querySelector("#mf-remote-lazy-asset-panel");
    return {
      bodyHasBackendRemoteLazyAssetSecret: bodyText.includes(${JSON.stringify(backendRemoteLazyAssetSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      bodyHasSvelteSourceMapSecret: bodyText.includes(${JSON.stringify(svelteSourceMapSecret)}),
      bodyHasVanillaSourceMapSecret: bodyText.includes(${JSON.stringify(vanillaSourceMapSecret)}),
      bodyHasVueSourceMapSecret: bodyText.includes(${JSON.stringify(vueSourceMapSecret)}),
      bodyHasWidgetSourceMapSecret: bodyText.includes(${JSON.stringify(widgetSourceMapSecret)}),
      cspViolations: window.__mfCspViolations || [],
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      hostAction: document.querySelector("#mf-host-action")?.innerText || "",
      hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText || "",
      hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText || "",
      hostHeading: document.querySelector("#mf-host-heading")?.innerText || "",
      imageComplete: image?.complete === true,
      imageNaturalWidth: image?.naturalWidth || 0,
      imageSrc: image?.src || "",
      lazyAction: document.querySelector("#mf-remote-lazy-asset-action")?.innerText || "",
      lazyBackend: document.querySelector("#mf-remote-lazy-asset-backend")?.innerText || "",
      lazyCaption: document.querySelector("#mf-remote-lazy-asset-caption")?.innerText || "",
      lazyPanelBorder: panel ? getComputedStyle(panel).borderTopColor : "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText || "",
      remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText || "",
      remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText || "",
      remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
      remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
      remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
      svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
      svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText || "",
      vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
      vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
      vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
      vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
      widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
      widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
      url: location.href,
    };
  })()`);
}

function assertSharedInvariants(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Remote lazy chunk ${label} preview escaped the browser URL: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Remote lazy chunk ${label} overlay/status/CSP invariant failed: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyHasBackendRemoteLazyAssetSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasRemoteSourceMapSecret ||
    runtime.bodyHasSvelteSourceMapSecret ||
    runtime.bodyHasVanillaSourceMapSecret ||
    runtime.bodyHasVueSourceMapSecret ||
    runtime.bodyHasWidgetSourceMapSecret
  ) {
    throw new Error(`Remote lazy chunk ${label} leaked backend/source-map secrets: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== currentHostCopy.heading ||
    runtime.hostAction !== currentHostCopy.action ||
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.vanillaHeading !== currentVanillaCopy.heading ||
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
    runtime.vueHeading !== currentVueCopy.heading ||
    runtime.vueBackendProfile !== currentVueCopy.backend ||
    runtime.svelteHeading !== currentSvelteCopy.heading ||
    runtime.svelteBackendProfile !== currentSvelteCopy.backend
  ) {
    throw new Error(`Remote lazy chunk ${label} did not preserve unrelated host/remotes: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertFailureRuntime(runtime) {
  assertSharedInvariants(runtime, "failure");
  const errorText = `${runtime.remoteErrorHeading}\n${runtime.remoteErrorDetail}`;
  if (runtime.remotePanelPresent || !runtime.remoteErrorPanelPresent || runtime.remoteErrorAction !== "Reload remote") {
    throw new Error(`Remote lazy chunk failure was not scoped to the remote error panel: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!/chunk|remote-lazy-asset-panel|loading/i.test(errorText)) {
    throw new Error(`Remote lazy chunk failure detail did not name a chunk loading problem: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetPanelPresent) {
    throw new Error(`Nested widget should unmount with the failed parent remote panel: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertRecoveredRuntime(runtime) {
  assertSharedInvariants(runtime, "recovery");
  if (
    runtime.remoteHeading !== currentRemoteCopy.heading ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    !runtime.remotePanelPresent ||
    runtime.remoteErrorPanelPresent ||
    !runtime.widgetPanelPresent ||
    runtime.lazyAction !== currentRemoteCopy.lazyAssetAction ||
    runtime.lazyBackend !== currentRemoteCopy.lazyAssetBackend ||
    runtime.lazyCaption !== currentRemoteCopy.lazyAssetCaption ||
    runtime.lazyPanelBorder !== currentRemoteCopy.lazyAssetPanelBorder ||
    runtime.imageSrc !== lazyAssetUrl ||
    !runtime.imageComplete ||
    runtime.imageNaturalWidth <= 0
  ) {
    throw new Error(`Remote lazy chunk failure did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertEditedRuntime(runtime) {
  assertSharedInvariants(runtime, "post-recovery remote HMR");
  if (
    runtime.remoteHeading !== currentRemoteCopy.heading ||
    runtime.widgetHeading !== currentWidgetCopy.heading ||
    !runtime.remotePanelPresent ||
    runtime.remoteErrorPanelPresent ||
    !runtime.widgetPanelPresent ||
    runtime.lazyAction !== nextRemoteCopy.lazyAssetAction ||
    runtime.lazyBackend !== nextRemoteCopy.lazyAssetBackend ||
    runtime.lazyCaption !== nextRemoteCopy.lazyAssetCaption ||
    runtime.lazyPanelBorder !== nextRemoteCopy.lazyAssetPanelBorder ||
    runtime.imageSrc !== lazyAssetUrl ||
    !runtime.imageComplete ||
    runtime.imageNaturalWidth <= 0
  ) {
    throw new Error(`Remote lazy chunk post-recovery HMR edit did not land cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertHmrSockets(network, label) {
  const bridgedHostHmrPath = `/dev-server${hostHmrPath}`;
  if (
    !network.some(
      (event) => event.method === "Network.webSocketCreated" && event.url.includes("/container/") && event.url.endsWith(bridgedHostHmrPath)
    )
  ) {
    throw new Error(`Did not observe bridged host HMR socket during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const remoteHmrUrls = hmrSocketUrls({ configuredHost: remoteHmrHost, loopbackUrl: remoteLoopbackUrl, port: remotePort, url: remoteUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && remoteHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct remote HMR socket during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const widgetHmrUrls = hmrSocketUrls({ configuredHost: widgetHmrHost, loopbackUrl: widgetLoopbackUrl, port: widgetPort, url: widgetUrl });
  if (!network.some((event) => event.method === "Network.webSocketCreated" && widgetHmrUrls.includes(event.url))) {
    throw new Error(`Did not observe direct widget HMR socket during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertFailureNetwork(network) {
  assertHmrSockets(network, "remote lazy chunk failure");
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteRuntimeUrl}/remoteEntry.js`)) {
    throw new Error(`Remote container did not load before lazy chunk failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url.includes("remote_src_RemotePanel_jsx"))) {
    throw new Error(`Remote panel chunk did not load before lazy chunk failure: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !network.some(
      (event) =>
        event.url === lazyChunkUrl &&
        ((event.method === "Network.responseReceived" && event.status >= 400) || event.method === "Network.loadingFailed")
    )
  ) {
    throw new Error(`Did not observe failed remote lazy chunk request: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.url.includes("/container/") && event.url.includes("remote-lazy-asset-panel"))) {
    throw new Error(`Remote lazy chunk should not be requested through the Enhance host bridge: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertRecoveryNetwork(network) {
  assertHmrSockets(network, "remote lazy chunk recovery");
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === lazyChunkUrl)) {
    throw new Error(`Did not observe recovered remote lazy chunk request: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === lazyAssetUrl)) {
    throw new Error(`Did not observe recovered remote lazy asset request: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${backendUrl}/api/remote-lazy-asset`)) {
    throw new Error(`Did not observe recovered remote lazy backend request: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertRemoteLazyHmrNetwork(network, label) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.status === 200 &&
        event.url.includes("hot-update") &&
        event.url.startsWith(`${remoteRuntimeUrl}/`)
    )
  ) {
    throw new Error(`Remote lazy chunk ${label} missed remote hot-update assets: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.url.includes("/container/") && event.url.includes("hot-update") && event.url.includes("remote"))) {
    throw new Error(`Remote lazy chunk ${label} hot-update was bridged through the host: ${JSON.stringify(network, null, 2)}`);
  }
}

async function setHmrMarker(page, value) {
  return await page.evaluate(`(() => {
    window[${JSON.stringify(hmrMarkerName)}] = { marker: ${JSON.stringify(value)}, timeOrigin: performance.timeOrigin };
    return window[${JSON.stringify(hmrMarkerName)}];
  })()`);
}

async function readHmrMarker(page) {
  return await page.evaluate(`window[${JSON.stringify(hmrMarkerName)}] || null`);
}

function assertHmrMarkerPreserved(before, after, label) {
  if (!before || !after || before.marker !== after.marker || before.timeOrigin !== after.timeOrigin) {
    throw new Error(`Remote lazy chunk ${label} changed the HMR marker: ${JSON.stringify({ after, before }, null, 2)}`);
  }
}

const page = await connectPreview(port);
await page.send("Network.enable").catch(() => {});
await page.send("Page.enable").catch(() => {});
page.events.length = 0;

const rawHostBefore = isProductionHijack ? await fetchRawProductionHostControl() : null;
let postRecoveryHmr = null;

await setLazyChunkMode("ok");
await page.send("Page.navigate", { url: hostUrl });
await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
await waitForBase(page);
await startFreshOverlaySession(page, { name: "remote-lazy-chunk-failure" });
await waitForBase(page);
await clearComposer(page);
await ensureInspectorOff(page);
await minimizeOverlayChat(page);

await setLazyChunkMode("fail");
await openLazyAsset(page);
await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 20000);
await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);

const failureRuntime = await readRuntime(page);
const failureNetwork = summarizeNetwork(page.events);
assertFailureRuntime(failureRuntime);
assertFailureNetwork(failureNetwork);

await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const failureSelections = [];
failureSelections.push(await selectAndAssertFresh(page, { expectedText: currentHostCopy.action, selector: "#mf-host-action" }));
failureSelections.push(await selectAndAssertFresh(page, { expectedText: "Remote panel error", selector: "#mf-remote-error-heading" }));
failureSelections.push(await selectAndAssertFresh(page, { expectedText: "Reload remote", selector: "#mf-remote-error-action" }));
if (failureRuntime.remoteErrorDetail.includes("remote-lazy-asset-panel")) {
  failureSelections.push(
    await selectAndAssertFresh(page, { expectedText: "remote-lazy-asset-panel", selector: "#mf-remote-error-detail" })
  );
}
await ensureInspectorOff(page);

await setLazyChunkMode("ok");
page.events.length = 0;
const reloadButton = await targetRect(page, "#mf-remote-error-action");
if (!reloadButton) throw new Error("Remote error reload button missing");
await clickAt(page, reloadButton.center.x, reloadButton.center.y);
await waitForBase(page);
await openLazyAsset(page);
await waitForRecoveredLazyAsset(page);

const recoveryRuntime = await readRuntime(page);
const recoveryNetwork = summarizeNetwork(page.events);
assertRecoveredRuntime(recoveryRuntime);
assertRecoveryNetwork(recoveryNetwork);

await startFreshOverlaySession(page, { name: "remote-lazy-chunk-recovery" });
await waitForBase(page);
await openLazyAsset(page);
await waitForRecoveredLazyAsset(page);
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
const recoverySelections = [];
recoverySelections.push(await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.lazyAssetLoad, selector: "#mf-remote-lazy-asset-load" }));
recoverySelections.push(await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.lazyAssetAction, selector: "#mf-remote-lazy-asset-action" }));
recoverySelections.push(await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.lazyAssetBackend, selector: "#mf-remote-lazy-asset-backend" }));
recoverySelections.push(await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.lazyAssetCaption, selector: "#mf-remote-lazy-asset-caption" }));
recoverySelections.push(
  await selectShadowAndAssertFresh(page, {
    expectedText: currentVueCopy.shadowAction,
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-shadow-action",
  })
);
await ensureInspectorOff(page);

const store = await storeSummary(page);
if (store.leakedSecrets.length > 0 || store.allXml.includes(backendRemoteLazyAssetSecret)) {
  throw new Error(`Remote lazy chunk failure selected XML leaked secrets: ${JSON.stringify(store, null, 2)}`);
}

if (shouldEditRemoteAfterRecovery) {
  page.events.length = 0;
  const editMarker = await setHmrMarker(page, `remote-lazy-chunk-failure-edit-${Date.now()}`);
  writeUpdatedRemoteLazySource();
  await waitForEditedLazyAsset(page);
  const editedRuntime = await readRuntime(page);
  assertEditedRuntime(editedRuntime);
  const editedMarker = await readHmrMarker(page);
  assertHmrMarkerPreserved(editMarker, editedMarker, "post-recovery remote edit");
  const editedNetwork = summarizeNetwork(page.events);
  assertRemoteLazyHmrNetwork(editedNetwork, "post-recovery remote edit");
  const rawHostAfterEdit = isProductionHijack ? await fetchRawProductionHostControl() : null;
  assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, "remote lazy source edit");

  await startFreshOverlaySession(page, { name: "remote-lazy-chunk-recovery-hmr-edit" });
  await waitForBase(page);
  await openLazyAsset(page);
  await waitForEditedLazyAsset(page);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const editSelections = [];
  editSelections.push(await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.lazyAssetAction, selector: "#mf-remote-lazy-asset-action" }));
  editSelections.push(await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.lazyAssetBackend, selector: "#mf-remote-lazy-asset-backend" }));
  editSelections.push(await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.lazyAssetCaption, selector: "#mf-remote-lazy-asset-caption" }));
  await ensureInspectorOff(page);

  const editStore = await storeSummary(page);
  if (editStore.leakedSecrets.length > 0 || editStore.allXml.includes(backendRemoteLazyAssetSecret)) {
    throw new Error(`Remote lazy chunk HMR selected XML leaked secrets: ${JSON.stringify(editStore, null, 2)}`);
  }
  if (
    !editStore.allXml.includes(nextRemoteCopy.lazyAssetAction) ||
    !editStore.allXml.includes(nextRemoteCopy.lazyAssetBackend) ||
    !editStore.allXml.includes(nextRemoteCopy.lazyAssetCaption)
  ) {
    throw new Error(`Remote lazy chunk HMR selected XML missed updated lazy panel: ${JSON.stringify({ editSelections, editStore }, null, 2)}`);
  }

  page.events.length = 0;
  const restoreMarker = await setHmrMarker(page, `remote-lazy-chunk-failure-restore-${Date.now()}`);
  restoreRemoteLazySource();
  await waitForRecoveredLazyAsset(page);
  const restoredRuntime = await readRuntime(page);
  assertRecoveredRuntime(restoredRuntime);
  const restoredMarker = await readHmrMarker(page);
  assertHmrMarkerPreserved(restoreMarker, restoredMarker, "post-recovery remote restore");
  const restoredNetwork = summarizeNetwork(page.events);
  assertRemoteLazyHmrNetwork(restoredNetwork, "post-recovery remote restore");
  const rawHostAfterRestore = isProductionHijack ? await fetchRawProductionHostControl() : null;
  assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "remote lazy source restore");

  postRecoveryHmr = {
    editNetworkEvents: editedNetwork.length,
    editSelections: editSelections.length,
    rawHostAfterEdit,
    rawHostAfterRestore,
    restoreNetworkEvents: restoredNetwork.length,
  };
}

await setLazyChunkMode("ok");
page.close();
console.log(
  JSON.stringify(
    {
      failure: {
        errorDetail: failureRuntime.remoteErrorDetail,
        selections: failureSelections.length,
      },
      recovery: {
        imageSrc: recoveryRuntime.imageSrc,
        selections: recoverySelections.length,
      },
      postRecoveryHmr,
      productionHijack: isProductionHijack,
      rawHostBefore,
    },
    null,
    2
  )
);
