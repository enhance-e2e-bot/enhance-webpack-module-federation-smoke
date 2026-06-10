import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendUrl,
  browserPort,
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOn,
  ensureInspectorOff,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  svelteLoopbackUrl,
  widgetLoopbackUrl,
  targetRect,
  vanillaLoopbackBaseUrl,
  vueLoopbackUrl,
  widgetPort,
  widgetSourceMapSecret
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const productionHijackRemoteOutage = process.env.PRODUCTION_HIJACK_REMOTE_OUTAGE === "1";
const productionHijackImportMapRuntime = process.env.PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME === "1";
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const directWorkerConstructedPolicy = "direct remote worker constructed from widget remote";
const remoteAliasPaths = {
  remote: normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf"),
  svelte: normalizePathPrefix(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf"),
  vanilla: normalizePathPrefix(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf"),
  vue: normalizePathPrefix(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf"),
  widget: normalizePathPrefix(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf")
};

if (productionHijackRemoteOutage) {
  process.on("exit", () => {
    restoreHostSource();
    restoreRemoteSource();
  });
}

if (productionHijackImportMapRuntime && !productionHijackRemoteOutage) {
  throw new Error("PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME requires PRODUCTION_HIJACK_REMOTE_OUTAGE");
}
if (productionHijackImportMapRuntime && process.env.RUNTIME_CONFIG_DELIVERY !== "import-map") {
  throw new Error("PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME requires RUNTIME_CONFIG_DELIVERY=import-map");
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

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

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function managedAliasRemoteEntryUrl(name) {
  const aliasPath = remoteAliasPaths[name];
  if (!aliasPath) throw new Error(`Missing alias path for ${name}`);
  const url = new URL(`${hostUrl}${aliasPath}/remoteEntry.js`);
  url.searchParams.set("managed-alias", name);
  return url.toString();
}

function expectedRemoteEntryUrls() {
  if (productionHijackImportMapRuntime) {
    return {
      remote: managedAliasRemoteEntryUrl("remote"),
      svelte: managedAliasRemoteEntryUrl("svelte"),
      vanilla: managedAliasRemoteEntryUrl("vanilla"),
      vue: managedAliasRemoteEntryUrl("vue"),
      widget: managedAliasRemoteEntryUrl("widget")
    };
  }
  return {
    remote: `${remoteLoopbackUrl}/remoteEntry.js`,
    svelte: `${svelteLoopbackUrl}/remoteEntry.js`,
    vanilla: `${vanillaLoopbackBaseUrl}/remoteEntry.js`,
    vue: `${vueLoopbackUrl}/remoteEntry.js`,
    widget: `${widgetLoopbackUrl}/remoteEntry.js`
  };
}

function expectedImportMapEntries() {
  const urls = expectedRemoteEntryUrls();
  return {
    "mf:remoteFederation": urls.remote,
    "mf:svelteFederation": urls.svelte,
    "mf:vanillaFederation": urls.vanilla,
    "mf:vueFederation": urls.vue,
    "mf:widgetFederation": urls.widget
  };
}

function expectedWidgetDirectWorkerPolicies() {
  return productionHijackImportMapRuntime
    ? [directWorkerConstructedPolicy]
    : [currentWidgetCopy.directWorkerPolicy, nextWidgetCopy.directWorkerPolicy];
}

function assertImportMapRuntime(runtime, label) {
  if (!productionHijackImportMapRuntime) return;
  if (runtime.queryRemoteParams?.length > 0) {
    throw new Error(`Import-map outage smoke used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfigEndpoint) {
    throw new Error(`Import-map outage smoke unexpectedly exposed runtime config JSON during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.runtimeConfig?.source !== "host-runtime-import-map") {
    throw new Error(`Import-map runtime config was not active during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const [specifier, expectedUrl] of Object.entries(expectedImportMapEntries())) {
    if (runtime.importMapEntries?.[specifier] !== expectedUrl) {
      throw new Error(`Import map ${specifier} mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }

  const expectedUrls = expectedRemoteEntryUrls();
  const configChecks = [
    ["remoteFederation", expectedUrls.remote],
    ["svelteFederation", expectedUrls.svelte],
    ["vanillaFederation", expectedUrls.vanilla],
    ["vueFederation", expectedUrls.vue],
    ["widgetFederation", expectedUrls.widget]
  ];
  for (const [scope, expectedUrl] of configChecks) {
    if (runtime.runtimeConfig?.remotes?.[scope]?.entry !== expectedUrl) {
      throw new Error(`Import-map runtime config ${scope} mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }

  const scriptChecks = [
    ["remote", runtime.remoteScriptSrc, expectedUrls.remote],
    ["svelte", runtime.svelteScriptSrc, expectedUrls.svelte],
    ["vanilla", runtime.vanillaScriptSrc, expectedUrls.vanilla],
    ["vue", runtime.vueScriptSrc, expectedUrls.vue],
    ["widget", runtime.widgetScriptSrc, expectedUrls.widget]
  ];
  for (const [name, scriptSrc, expectedUrl] of scriptChecks) {
    if (scriptSrc && scriptSrc !== expectedUrl) {
      throw new Error(`Import-map ${name} script URL mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

async function fetchRawProductionHostControl() {
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-remote-outage-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve the host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-remote-outage-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasUpdatedHostHeading: body.includes(nextHostCopy.heading),
      status: scriptResponse.status,
      url: src
    });
  }

  return { htmlHash: hash(html), scripts, status: response.status, url: response.url };
}

async function fetchRawProductionRemoteEntryControl() {
  const url = appendCacheBust(`${hostUrl}${remoteAliasPaths.remote}/remoteEntry.js`, "raw-remote-entry-control");
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.text();
  if (!response.ok) throw new Error(`Raw production remoteEntry returned ${response.status}: ${body.slice(0, 300)}`);
  return { hash: hash(body), status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostHeading)) {
    throw new Error(`Raw production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function assertRawRemoteEntryUnchanged(before, after, label) {
  if (before.hash !== after.hash) {
    throw new Error(`Raw production remoteEntry changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
}

function writeUpdatedHostSource() {
  let next = originalHostCopy;
  next = replaceRequired(next, currentHostCopy.heading, nextHostCopy.heading, "host heading");
  next = replaceRequired(next, currentHostCopy.action, nextHostCopy.action, "host action");
  writeFileSync(hostCopyPath, next);
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
}

function writeUpdatedRemoteSource() {
  let next = originalRemoteCopy;
  next = replaceRequired(next, currentRemoteCopy.heading, nextRemoteCopy.heading, "remote heading");
  next = replaceRequired(next, currentRemoteCopy.action, nextRemoteCopy.action, "remote action");
  writeFileSync(remoteCopyPath, next);
}

function restoreRemoteSource() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
}

function summarizeNetwork() {
  const requestUrls = new Map();
  return page.events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || requestUrls.get(event.params.requestId) || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return {
          method: event.method,
          status: event.params.response.status,
          type: event.params.type,
          url: event.params.response.url
        };
      }
      return {
        errorText: event.params.errorText,
        method: event.method,
        requestId: event.params.requestId,
        type: event.params.type,
        url: requestUrls.get(event.params.requestId) || ""
      };
    });
}

function assertProductionHostHmr(network, label) {
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Host HMR socket was not bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && (event.url.includes(`:${browserPort}`) || event.url.includes(`:${hostPort}`)))) {
    throw new Error(`Host hot-update request was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

function assertProductionRemoteHmr(network, label) {
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Remote HMR socket was not direct during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  const hasRemoteHotUpdate = productionHijackImportMapRuntime
    ? network.some((event) => event.url?.includes("hot-update") && new URL(event.url).pathname.includes(remoteAliasPaths.remote))
    : network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`));
  if (!hasRemoteHotUpdate) {
    throw new Error(`Remote hot-update request was missing during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Remote HMR socket was incorrectly bridged during ${label}: ${JSON.stringify(network, null, 2)}`);
  }
}

async function assertSelectedXmlNoSentinels(label) {
  const store = await storeSummary(page);
  for (const sentinel of [hostSourceMapSecret, remoteSourceMapSecret, widgetSourceMapSecret]) {
    if (store.allXml.includes(sentinel)) {
      throw new Error(`Selected XML leaked ${sentinel} during ${label}: ${JSON.stringify(store, null, 2)}`);
    }
  }
}

if (mode === "down") {
  const rawHostBefore = productionHijackRemoteOutage ? await fetchRawProductionHostControl() : null;
  const rawRemoteEntryBefore = productionHijackImportMapRuntime ? await fetchRawProductionRemoteEntryControl() : null;
  if (productionHijackImportMapRuntime) {
    await page.evaluate(`(() => {
      const url = new URL(location.href);
      url.pathname = "/";
      for (const name of ["remote", "widget", "vanilla", "vue", "svelte"]) url.searchParams.delete(name);
      url.searchParams.set("webpack-mf-import-map-remote-outage", String(Date.now()));
      history.replaceState(null, "", url.toString());
    })()`);
  } else {
    await page.evaluate(`(() => {
      const url = new URL(location.href);
      url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
      url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
      url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
      url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
      url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
      history.replaceState(null, "", url.toString());
    })()`);
  }
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`(() => {
    const vanillaBackendProfile = document.querySelector("#mf-vanilla-backend-profile")?.innerText;
    const vueBackendProfile = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText;
    const svelteBackendProfile = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText;
    return (
      vanillaBackendProfile === ${JSON.stringify(currentVanillaCopy.backend)} &&
      vueBackendProfile === ${JSON.stringify(currentVueCopy.backend)} &&
      svelteBackendProfile === ${JSON.stringify(currentSvelteCopy.backend)}
    );
  })()`, 20000);

  const runtime = await page.evaluate(`(() => ({
    importMapEntries: (() => {
      const script = document.querySelector("script[type='importmap'][data-mf-runtime-import-map]");
      if (!script) return null;
      return JSON.parse(script.textContent || "{}").imports || {};
    })(),
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    hostAction: document.querySelector("#mf-host-action")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
    remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText,
    remoteErrorDetail: document.querySelector("#mf-remote-error-detail")?.innerText,
    remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText,
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
    remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
    runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
    runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
    queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((name) => new URLSearchParams(location.search).has(name)),
    svelteLoads: window.__mfSvelteLoads || [],
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    vanillaLoads: window.__mfVanillaLoads || [],
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueLoads: window.__mfVueLoads || [],
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus || runtime.remotePanelPresent) {
    throw new Error(`Unexpected remote outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  assertImportMapRuntime(runtime, "remote outage down");
  const expectedHost = hostCopyOptions.find((copy) => copy.heading === runtime.hostHeading);
  if (!expectedHost || runtime.hostBackendProfile !== "real backend federation host profile") {
    throw new Error(`Host did not survive remote outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
    runtime.vueBackendProfile !== currentVueCopy.backend ||
    runtime.svelteBackendProfile !== currentSvelteCopy.backend
  ) {
    throw new Error(`Unrelated remotes did not survive remote outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  const expectedEntries = expectedRemoteEntryUrls();
  if (!runtime.remoteLoads.some((load) => load.status === "error" && load.url === expectedEntries.remote)) {
    throw new Error(`Remote outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (productionHijackImportMapRuntime && !runtime.remoteErrorDetail.includes(expectedEntries.remote)) {
    throw new Error(`Remote outage did not surface the import-map alias URL: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "remote-down" });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 20000);
  let network = summarizeNetwork();
  if (productionHijackRemoteOutage) {
    writeUpdatedHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(nextHostCopy.action)}`, 30000);
    const rawHostAfterEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, "remote outage host edit");
    if (productionHijackImportMapRuntime) {
      assertRawRemoteEntryUnchanged(rawRemoteEntryBefore, await fetchRawProductionRemoteEntryControl(), "remote outage host edit");
    }
    network = summarizeNetwork();
    assertProductionHostHmr(network, "remote outage host edit");
  }
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(
    await selectAndAssertFresh(page, {
      selector: "#mf-host-action",
      expectedText: productionHijackRemoteOutage ? nextHostCopy.action : expectedHost.action
    })
  );
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: currentVanillaCopy.action }));
  selections.push(
    await selectShadowAndAssertFresh(page, {
      expectedText: currentVueCopy.action,
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action"
    })
  );
  selections.push(
    await selectShadowAndAssertFresh(page, {
      expectedText: currentSvelteCopy.action,
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action"
    })
  );
  await ensureInspectorOff(page);
  if (productionHijackRemoteOutage) {
    await assertSelectedXmlNoSentinels("remote outage production-hijack");
    restoreHostSource();
    await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(currentHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(currentHostCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "remote outage host restore");
    if (productionHijackImportMapRuntime) {
      assertRawRemoteEntryUnchanged(rawRemoteEntryBefore, await fetchRawProductionRemoteEntryControl(), "remote outage host restore");
    }
  }
  page.close();
  console.log(
    JSON.stringify(
      {
        browserPort,
        hostPort,
        mode,
        networkEvents: network.length,
        productionHijackImportMapRuntime,
        productionHijackRemoteOutage,
        remotePort,
        runtime,
        selections: selections.length,
        widgetPort
      },
      null,
      2
    )
  );
} else if (mode === "recover") {
  const rawHostBefore = productionHijackRemoteOutage ? await fetchRawProductionHostControl() : null;
  const rawRemoteEntryBefore = productionHijackImportMapRuntime ? await fetchRawProductionRemoteEntryControl() : null;
  const action = await targetRect(page, "#mf-remote-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`(() => {
    const directWorkerPolicy = document.querySelector("#mf-widget-direct-worker-policy")?.innerText;
    return ${JSON.stringify(expectedWidgetDirectWorkerPolicies())}.includes(directWorkerPolicy);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerScriptStatus = document.querySelector("#mf-widget-worker-script-status")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.workerScriptStatus, nextWidgetCopy.workerScriptStatus])}.includes(workerScriptStatus);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerResult = document.querySelector("#mf-widget-worker-result")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.workerResult, nextWidgetCopy.workerResult])}.includes(workerResult);
  })()`, 20000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.shadowAction, nextWidgetCopy.shadowAction])}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    importMapEntries: (() => {
      const script = document.querySelector("script[type='importmap'][data-mf-runtime-import-map]");
      if (!script) return null;
      return JSON.parse(script.textContent || "{}").imports || {};
    })(),
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((name) => new URLSearchParams(location.search).has(name)),
    remoteLoads: window.__mfRemoteLoads || [],
    remoteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='remoteFederation']")?.src || "",
    runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
    runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
    svelteScriptSrc: document.querySelector("script[data-dynamic-federation-remote='svelteFederation']")?.src || "",
    vanillaScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vanillaFederation']")?.src || "",
    vueScriptSrc: document.querySelector("script[data-dynamic-federation-remote='vueFederation']")?.src || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetScriptSrc: document.querySelector("script[data-dynamic-federation-remote='widgetFederation']")?.src || "",
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  let network = summarizeNetwork();

  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  const expectedWidget = [currentWidgetCopy, nextWidgetCopy].find((copy) => copy.heading === runtime.widgetHeading);
  if (!runtime.overlayPresent || runtime.remoteErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedRemote || !expectedWidget) {
    throw new Error(`Remote did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  assertImportMapRuntime(runtime, "remote outage recover");
  if (runtime.widgetWorkerResult !== expectedWidget.workerResult || runtime.widgetLazyMetric !== expectedWidget.lazyMetric) {
    throw new Error(`Recovered nested widget worker/lazy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetShadowAction !== expectedWidget.shadowAction || runtime.widgetShadowBackend !== expectedWidget.shadowBackend) {
    throw new Error(`Recovered nested widget shadow mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    !expectedWidgetDirectWorkerPolicies().includes(runtime.widgetDirectWorkerPolicy) ||
    runtime.widgetWorkerScriptStatus !== expectedWidget.workerScriptStatus
  ) {
    throw new Error(`Recovered nested widget direct worker policy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  const expectedEntries = expectedRemoteEntryUrls();
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === expectedEntries.remote)) {
    throw new Error(`Recovered remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === expectedEntries.widget)) {
    throw new Error(`Recovered widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedEntries.remote)) {
    throw new Error(`Did not observe recovered remoteEntry response: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === expectedEntries.widget)) {
    throw new Error(`Did not observe recovered widget remoteEntry response: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
    throw new Error(`Recovered remote backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
    throw new Error(`Recovered widget backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-worker`)) {
    throw new Error(`Recovered widget worker backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-shadow`)) {
    throw new Error(`Recovered widget shadow backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "remote-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  if (productionHijackRemoteOutage) {
    writeUpdatedRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(nextRemoteCopy.action)}`, 30000);
    const rawHostAfterRemoteEdit = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRemoteEdit, "remote outage recovery remote edit");
    if (productionHijackImportMapRuntime) {
      assertRawRemoteEntryUnchanged(rawRemoteEntryBefore, await fetchRawProductionRemoteEntryControl(), "remote outage recovery remote edit");
    }
    network = summarizeNetwork();
    assertProductionRemoteHmr(network, "remote outage recovery remote edit");
  }
  const runtimeAfterEdit = await page.evaluate(`(() => ({
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText
  }))()`);
  const expectedRemoteAfterEdit = remoteCopyOptions.find((copy) => copy.heading === runtimeAfterEdit.remoteHeading);
  const expectedWidgetAfterEdit = [currentWidgetCopy, nextWidgetCopy].find((copy) => copy.heading === runtimeAfterEdit.widgetHeading);
  if (!expectedRemoteAfterEdit || !expectedWidgetAfterEdit) {
    throw new Error(`Remote/widget state changed unexpectedly after recovery edit: ${JSON.stringify(runtimeAfterEdit, null, 2)}`);
  }
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selection = await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expectedRemoteAfterEdit.action });
  await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: expectedWidgetAfterEdit.action });
  await selectAndAssertFresh(page, { selector: "#mf-widget-direct-worker-policy", expectedText: runtimeAfterEdit.widgetDirectWorkerPolicy });
  await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: expectedWidgetAfterEdit.workerResult });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-action",
    expectedText: expectedWidgetAfterEdit.shadowAction
  });
  await ensureInspectorOff(page);
  if (productionHijackRemoteOutage) {
    await assertSelectedXmlNoSentinels("remote outage production-hijack recovery");
    restoreRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);
    const rawHostAfterRestore = await fetchRawProductionHostControl();
    assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "remote outage recovery remote restore");
    if (productionHijackImportMapRuntime) {
      assertRawRemoteEntryUnchanged(rawRemoteEntryBefore, await fetchRawProductionRemoteEntryControl(), "remote outage recovery remote restore");
    }
  }
  page.close();
  console.log(
    JSON.stringify(
      {
        browserPort,
        hostPort,
        mode,
        networkEvents: network.length,
        productionHijackImportMapRuntime,
        productionHijackRemoteOutage,
        remotePort,
        runtime,
        selection: selection.rect,
        widgetPort
      },
      null,
      2
    )
  );
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
