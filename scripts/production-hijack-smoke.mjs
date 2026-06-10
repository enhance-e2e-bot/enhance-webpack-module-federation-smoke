import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendIframeSecret,
  backendPort,
  backendRemoteLazyAssetSecret,
  backendRemoteSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendUrl,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  browserPort,
  cdnPort,
  cdnUrl,
  clearComposer,
  clearOverlaySessionStores,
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
  hostAppSocketMessage,
  hostAppSocketOrigin,
  hostAppSocketStatus,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  iframeSourceMapSecret,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  overlayButtonRect,
  oauthAccessTokenSecret,
  oauthClientSecret,
  oauthCodeSecret,
  remoteLoopbackUrl,
  remotePort,
  remoteSourceMapSecret,
  remoteRuntimeUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  sveltePort,
  svelteSourceMapSecret,
  targetRect,
  vanillaPort,
  vanillaSourceMapSecret,
  vuePort,
  vueSourceMapSecret,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);
const vanillaCopyPath = new URL("../vanilla/src/copy.js", import.meta.url);
const vanillaStylesPath = new URL("../vanilla/src/styles.css", import.meta.url);
const vueCopyPath = new URL("../vue/src/copy.js", import.meta.url);
const vueStylesPath = new URL("../vue/src/styles.css", import.meta.url);
const svelteCopyPath = new URL("../svelte/src/copy.js", import.meta.url);
const svelteCardPath = new URL("../svelte/src/SvelteCard.svelte", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalHostStyles = readFileSync(hostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");
const originalWidgetStyles = readFileSync(widgetStylesPath, "utf8");
const originalVanillaCopy = readFileSync(vanillaCopyPath, "utf8");
const originalVanillaStyles = readFileSync(vanillaStylesPath, "utf8");
const originalVueCopy = readFileSync(vueCopyPath, "utf8");
const originalVueStyles = readFileSync(vueStylesPath, "utf8");
const originalSvelteCopy = readFileSync(svelteCopyPath, "utf8");
const originalSvelteCard = readFileSync(svelteCardPath, "utf8");
const expectedProductionHijackCoep = process.env.PRODUCTION_HIJACK_COEP ?? "";
const productionHijackAliasRemotes = process.env.PRODUCTION_HIJACK_ALIAS_REMOTES === "1";
const productionHijackAllRemoteHmr = process.env.PRODUCTION_HIJACK_ALL_REMOTE_HMR === "1";
const productionHijackCacheBustedRemotes = process.env.PRODUCTION_HIJACK_CACHE_BUSTED_REMOTES === "1";
const productionHijackCdnRemotes = process.env.PRODUCTION_HIJACK_CDN_REMOTES === "1";
const productionHijackCredentialRemotes = process.env.PRODUCTION_HIJACK_CREDENTIAL_REMOTES === "1";
const productionHijackImportMapRuntime = process.env.PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME === "1";
const productionHijackRuntimePublicPath = process.env.PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH === "1";
const productionHijackStaleRemoteEntrySri = process.env.PRODUCTION_HIJACK_STALE_REMOTE_ENTRY_SRI === "1";
const productionHijackRecoverStatusPageBeforeHmr = process.env.PRODUCTION_HIJACK_RECOVER_STATUS_PAGE_BEFORE_HMR === "1";
const productionHijackCacheSeed = process.env.PRODUCTION_HIJACK_CACHE_SEED ?? `prod-hijack-cache-${Date.now()}`;
const credentialCookieName = "mf_remote_entry_auth";
const credentialCookieValue = "mf-entry-credential-cookie-secret";
const credentialCrossOrigin = "use-credentials";
const remoteAliasPaths = {
  remote: normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf"),
  remoteRuntimePublicPath: normalizePathPrefix(
    process.env.REMOTE_RUNTIME_PUBLIC_PATH_ALIAS ??
      (process.env.PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH === "1" ? "/cdn/runtime-public-remote-mf" : "")
  ),
  svelte: normalizePathPrefix(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf"),
  vanilla: normalizePathPrefix(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf"),
  vue: normalizePathPrefix(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf"),
  widget: normalizePathPrefix(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf"),
};

if (expectedProductionHijackCoep && !["credentialless", "require-corp"].includes(expectedProductionHijackCoep)) {
  throw new Error("PRODUCTION_HIJACK_COEP must be credentialless or require-corp");
}
if (productionHijackCredentialRemotes && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_CREDENTIAL_REMOTES requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (productionHijackCacheBustedRemotes && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_CACHE_BUSTED_REMOTES requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (productionHijackCdnRemotes && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_CDN_REMOTES requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (productionHijackRuntimePublicPath && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (productionHijackStaleRemoteEntrySri && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_STALE_REMOTE_ENTRY_SRI requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (productionHijackImportMapRuntime && process.env.RUNTIME_CONFIG_DELIVERY !== "import-map") {
  throw new Error("PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME requires RUNTIME_CONFIG_DELIVERY=import-map");
}
if (productionHijackImportMapRuntime && !productionHijackAliasRemotes) {
  throw new Error("PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME requires PRODUCTION_HIJACK_ALIAS_REMOTES");
}
if (
  productionHijackImportMapRuntime &&
  (productionHijackCacheBustedRemotes ||
    productionHijackCredentialRemotes ||
    productionHijackRuntimePublicPath ||
    productionHijackStaleRemoteEntrySri)
) {
  throw new Error("PRODUCTION_HIJACK_IMPORT_MAP_RUNTIME must run without query-param, credential, runtime-public-path, or SRI remote overrides");
}
if (productionHijackRuntimePublicPath && !remoteAliasPaths.remoteRuntimePublicPath) {
  throw new Error("PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH requires REMOTE_RUNTIME_PUBLIC_PATH_ALIAS");
}

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "CDN_PORT", port: cdnPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "VUE_PORT", port: vuePort },
    { name: "SVELTE_PORT", port: sveltePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

const hostCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "generatedAction",
  "iframeAction",
  "crossOriginFrameLabel",
  "callbackAction",
  "routeHeading",
  "routeAction",
];
const remoteCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "dialogAction",
  "lazyAssetAction",
  "lazyAssetCaption",
  "oauthAction",
  "oauthStart",
  "popoverAction",
  "portalAction",
  "providerAction",
  "providerPopupOpen",
];
const widgetCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "portalAction",
  "lazyMetric",
  "shadowAction",
];
const leafRemoteCopyKeys = ["heading", "action", "shadowAction"];
const runtimeSecrets = [
  backendHostSecret,
  backendRemoteSecret,
  backendRemoteLazyAssetSecret,
  backendWidgetSecret,
  backendWidgetWorkerSecret,
  backendWidgetShadowSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendIframeSecret,
  oauthAccessTokenSecret,
  oauthClientSecret,
  oauthCodeSecret,
  hostSourceMapSecret,
  remoteSourceMapSecret,
  widgetSourceMapSecret,
  vanillaSourceMapSecret,
  vueSourceMapSecret,
  svelteSourceMapSecret,
  iframeSourceMapSecret,
  credentialCookieValue,
];

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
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

function aliasRemoteEntryUrl(name) {
  const aliasPath = remoteAliasPaths[name];
  if (!aliasPath) throw new Error(`Missing alias path for ${name}`);
  return `${remoteAliasOrigin()}${aliasPath}/remoteEntry.js`;
}

function remoteAliasOrigin() {
  return productionHijackCdnRemotes ? cdnUrl : hostUrl;
}

function managedAliasRemoteEntryUrl(name) {
  const url = new URL(aliasRemoteEntryUrl(name));
  url.searchParams.set("managed-alias", name);
  if (productionHijackCacheBustedRemotes) {
    url.searchParams.set("mf-entry-cache", `${productionHijackCacheSeed}-${name}`);
  }
  if (productionHijackCredentialRemotes) {
    url.searchParams.set("mf-credentials", "required");
  }
  return url.toString();
}

function expectedImportMapRemoteEntries() {
  return {
    remoteFederation: {
      specifier: "mf:remoteFederation",
      url: managedAliasRemoteEntryUrl("remote"),
      loads: "remoteLoads",
    },
    svelteFederation: {
      specifier: "mf:svelteFederation",
      url: managedAliasRemoteEntryUrl("svelte"),
      loads: "svelteLoads",
    },
    vanillaFederation: {
      specifier: "mf:vanillaFederation",
      url: managedAliasRemoteEntryUrl("vanilla"),
      loads: "vanillaLoads",
    },
    vueFederation: {
      specifier: "mf:vueFederation",
      url: managedAliasRemoteEntryUrl("vue"),
      loads: "vueLoads",
    },
    widgetFederation: {
      specifier: "mf:widgetFederation",
      url: managedAliasRemoteEntryUrl("widget"),
      loads: "widgetLoads",
    },
  };
}

function managedPreviewUrl() {
  const url = new URL(`${hostUrl}/`);
  url.searchParams.set("webpack-mf-production-hijack", String(Date.now()));
  if (productionHijackAliasRemotes && !productionHijackImportMapRuntime) {
    url.searchParams.set("remote", managedAliasRemoteEntryUrl("remote"));
    url.searchParams.set("widget", managedAliasRemoteEntryUrl("widget"));
    url.searchParams.set("vanilla", managedAliasRemoteEntryUrl("vanilla"));
    url.searchParams.set("vue", managedAliasRemoteEntryUrl("vue"));
    url.searchParams.set("svelte", managedAliasRemoteEntryUrl("svelte"));
  }
  if (productionHijackStaleRemoteEntrySri) {
    url.searchParams.set("remoteIntegrity", remoteEntryIntegrity("remote"));
    url.searchParams.set("widgetIntegrity", remoteEntryIntegrity("widget"));
    url.searchParams.set("vanillaIntegrity", remoteEntryIntegrity("vanilla"));
    url.searchParams.set("vueIntegrity", remoteEntryIntegrity("vue"));
    url.searchParams.set("svelteIntegrity", remoteEntryIntegrity("svelte"));
  }
  if (productionHijackCredentialRemotes) {
    url.searchParams.set("remoteCrossOrigin", credentialCrossOrigin);
    url.searchParams.set("widgetCrossOrigin", credentialCrossOrigin);
    url.searchParams.set("vanillaCrossOrigin", credentialCrossOrigin);
    url.searchParams.set("vueCrossOrigin", credentialCrossOrigin);
    url.searchParams.set("svelteCrossOrigin", credentialCrossOrigin);
  }
  if (productionHijackRuntimePublicPath) {
    url.searchParams.set("remotePublicPath", remoteRuntimeAssetBaseUrl());
  }
  return url.toString();
}

async function fetchRemoteEntryControl() {
  const url = productionHijackAliasRemotes ? `${aliasRemoteEntryUrl("remote")}?raw-alias-control=${Date.now()}` : `${remoteLoopbackUrl}/remoteEntry.js`;
  const response = await fetch(url, { cache: "no-store" });
  const body = Buffer.from(await response.arrayBuffer());
  return {
    hash: sha256(body),
    status: response.status,
    url,
  };
}

async function assertEditableHostAliasRoutes() {
  if (!productionHijackAliasRemotes || productionHijackCdnRemotes) return null;
  const hostResponse = await fetch(`${hostDevUrl}/?editable-host-isolation-control=${Date.now()}`, { cache: "no-store" });
  const hostControl = {
    coep: hostResponse.headers.get("cross-origin-embedder-policy") ?? "",
    coop: hostResponse.headers.get("cross-origin-opener-policy") ?? "",
    status: hostResponse.status,
    url: hostResponse.url,
  };
  const controls = [];
  for (const [name, aliasPath] of Object.entries(remoteAliasPaths)) {
    if (!aliasPath) continue;
    const url = new URL(`${hostDevUrl}${aliasPath}/remoteEntry.js`);
    url.searchParams.set("editable-host-alias-control", `${name}-${Date.now()}`);
    const response = await fetch(url, { cache: "no-store" });
    controls.push({
      coep: response.headers.get("cross-origin-embedder-policy") ?? "",
      corp: response.headers.get("cross-origin-resource-policy") ?? "",
      name,
      status: response.status,
      url: url.toString(),
    });
  }
  const missing = controls.filter((control) => control.status !== 200);
  if (missing.length > 0) {
    throw new Error(
      `Webpack production-hijack editable host did not serve expected federation alias routes: ${JSON.stringify(
        { controls, hostDevUrl },
        null,
        2
      )}`
    );
  }
  if (expectedProductionHijackCoep) {
    const isolationFailures = [
      ...(hostControl.status === 200 &&
      hostControl.coop === "same-origin" &&
      hostControl.coep === expectedProductionHijackCoep
        ? []
        : [{ name: "host-document", ...hostControl }]),
      ...controls.filter(
        (control) =>
          control.coep !== expectedProductionHijackCoep ||
          (productionHijackCredentialRemotes ? control.corp && control.corp !== "cross-origin" : control.corp !== "cross-origin")
      ),
    ];
    if (isolationFailures.length > 0) {
      throw new Error(
        `Webpack production-hijack editable host missed isolation headers: ${JSON.stringify(
          { expectedProductionHijackCoep, hostDevUrl, isolationFailures },
          null,
          2
        )}`
      );
    }
  }
  return { aliases: controls, host: hostControl };
}

async function assertBackendCorsForProductionOrigin() {
  const widgetWorkerUrl = `${backendUrl}/api/widget-worker`;
  const response = await fetch(widgetWorkerUrl, {
    cache: "no-store",
    headers: { Origin: hostUrl },
  });
  const allowOrigin = response.headers.get("access-control-allow-origin") ?? "";
  if (!response.ok || allowOrigin !== hostUrl) {
    throw new Error(
      `Webpack production-hijack backend did not allow the production origin: ${JSON.stringify(
        {
          allowOrigin,
          backendUrl,
          hostUrl,
          status: response.status,
        },
        null,
        2
      )}`
    );
  }
  const providerFrameUrl = new URL(`${backendUrl}/oauth/provider-frame`);
  providerFrameUrl.searchParams.set("client_secret", "provider-frame-header-control");
  providerFrameUrl.searchParams.set("plain", "kept");
  const providerFrameResponse = await fetch(providerFrameUrl, { cache: "no-store" });
  const providerFrameControl = {
    coep: providerFrameResponse.headers.get("cross-origin-embedder-policy") ?? "",
    corp: providerFrameResponse.headers.get("cross-origin-resource-policy") ?? "",
    status: providerFrameResponse.status,
    url: providerFrameUrl.toString(),
  };
  if (
    expectedProductionHijackCoep &&
    (providerFrameControl.status !== 200 ||
      providerFrameControl.coep !== expectedProductionHijackCoep ||
      providerFrameControl.corp !== "cross-origin")
  ) {
    throw new Error(
      `Webpack production-hijack backend missed isolation headers: ${JSON.stringify(
        { backendUrl, expectedProductionHijackCoep, providerFrameControl },
        null,
        2
      )}`
    );
  }
  return {
    allowOrigin,
    providerFrame: providerFrameControl,
    status: response.status,
    url: widgetWorkerUrl,
  };
}

async function seedHostCredentialCookie(page) {
  const setCookieResult = await page.send("Network.setCookie", {
    name: credentialCookieName,
    path: "/",
    sameSite: "Lax",
    url: hostUrl,
    value: credentialCookieValue,
  });
  if (!setCookieResult.success) {
    throw new Error(`Webpack production-hijack credential cookie was not set: ${JSON.stringify(setCookieResult, null, 2)}`);
  }
  const cookieResult = await page.send("Network.getCookies", { urls: [hostUrl] });
  const cookie = cookieResult.cookies?.find((item) => item.name === credentialCookieName && item.value === credentialCookieValue);
  if (!cookie) {
    throw new Error(`Webpack production-hijack credential cookie missing after set: ${JSON.stringify(cookieResult, null, 2)}`);
  }
  return cookie;
}

async function fetchAliasCredentialSummary() {
  const response = await fetch(`${hostDevUrl}/__mf-alias-credential-summary`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Webpack production-hijack alias credential summary failed ${response.status}`);
  return await response.json();
}

function assertAliasCredentialSummary(summary) {
  const names = ["remote", "widget", "vanilla", "vue", "svelte"];
  for (const name of names) {
    const event = summary.events?.find(
      (item) =>
        item.remoteName === name &&
        item.status === 200 &&
        item.cookieMatched === true &&
        String(item.url || "").includes("mf-credentials=required")
    );
    if (!event) {
      throw new Error(`Webpack production-hijack ${name} credentialed alias event missing: ${JSON.stringify(summary, null, 2)}`);
    }
  }
}

function writeUpdatedHostSource() {
  let nextCopy = originalHostCopy;
  for (const key of hostCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentHostCopy[key], nextHostCopy[key], `host copy ${key}`);
  }

  let nextStyles = originalHostStyles;
  nextStyles = replaceRequired(nextStyles, "#f0f6f1", "#f7f2eb", "host root background");
  nextStyles = replaceRequired(nextStyles, "#6f4b42", "#455e65", "host panel border");

  writeFileSync(hostCopyPath, nextCopy);
  writeFileSync(hostStylesPath, nextStyles);
}

function restoreHostSource() {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(hostStylesPath, originalHostStyles);
}

function writeUpdatedRemoteSource() {
  let nextCopy = originalRemoteCopy;
  for (const key of remoteCopyKeys) {
    nextCopy = replaceRequired(nextCopy, currentRemoteCopy[key], nextRemoteCopy[key], `remote copy ${key}`);
  }

  const nextStyles = replaceRequired(originalRemoteStyles, "#7b535b", "#435680", "remote panel border");

  writeFileSync(remoteCopyPath, nextCopy);
  writeFileSync(remoteStylesPath, nextStyles);
}

function restoreRemoteSource() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let updated = source;
  for (const key of keys) {
    updated = replaceRequired(updated, currentCopy[key], nextCopy[key], `${label} copy ${key}`);
  }
  return updated;
}

function writeUpdatedWidgetSource() {
  let nextCopy = replaceCopyValues({
    currentCopy: currentWidgetCopy,
    keys: widgetCopyKeys,
    label: "widget",
    nextCopy: nextWidgetCopy,
    source: originalWidgetCopy,
  });
  nextCopy = replaceRequired(
    nextCopy,
    currentWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    nextWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    "widget copy workerResult"
  );
  const nextStyles = replaceRequired(originalWidgetStyles, "#3f6f6c", "#704668", "widget panel border");

  writeFileSync(widgetCopyPath, nextCopy);
  writeFileSync(widgetStylesPath, nextStyles);
}

function restoreWidgetSource() {
  writeFileSync(widgetCopyPath, originalWidgetCopy);
  writeFileSync(widgetStylesPath, originalWidgetStyles);
}

function writeUpdatedVanillaSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentVanillaCopy,
    keys: leafRemoteCopyKeys,
    label: "vanilla",
    nextCopy: nextVanillaCopy,
    source: originalVanillaCopy,
  });
  const nextStyles = replaceRequired(originalVanillaStyles, "#546a88", "#694b7a", "vanilla panel border");

  writeFileSync(vanillaCopyPath, nextCopy);
  writeFileSync(vanillaStylesPath, nextStyles);
}

function restoreVanillaSource() {
  writeFileSync(vanillaCopyPath, originalVanillaCopy);
  writeFileSync(vanillaStylesPath, originalVanillaStyles);
}

function writeUpdatedVueSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentVueCopy,
    keys: leafRemoteCopyKeys,
    label: "vue",
    nextCopy: nextVueCopy,
    source: originalVueCopy,
  });
  const nextStyles = replaceRequired(originalVueStyles, "#5f6f44", "#5d4e80", "vue panel border");

  writeFileSync(vueCopyPath, nextCopy);
  writeFileSync(vueStylesPath, nextStyles);
}

function restoreVueSource() {
  writeFileSync(vueCopyPath, originalVueCopy);
  writeFileSync(vueStylesPath, originalVueStyles);
}

function writeUpdatedSvelteSource() {
  const nextCopy = replaceCopyValues({
    currentCopy: currentSvelteCopy,
    keys: leafRemoteCopyKeys,
    label: "svelte",
    nextCopy: nextSvelteCopy,
    source: originalSvelteCopy,
  });
  const nextCard = replaceRequired(originalSvelteCard, "#7d6247", "#6b527d", "svelte panel border");

  writeFileSync(svelteCopyPath, nextCopy);
  writeFileSync(svelteCardPath, nextCard);
}

function restoreSvelteSource() {
  writeFileSync(svelteCopyPath, originalSvelteCopy);
  writeFileSync(svelteCardPath, originalSvelteCard);
}

function writeUpdatedAllRemoteSources() {
  writeUpdatedWidgetSource();
  writeUpdatedVanillaSource();
  writeUpdatedVueSource();
  writeUpdatedSvelteSource();
}

function restoreAllRemoteSources() {
  restoreWidgetSource();
  restoreVanillaSource();
  restoreVueSource();
  restoreSvelteSource();
}

function summarizeNetwork(events) {
  const requestUrls = new Map();
  const shouldIncludeUrl = (url) =>
    url.includes("desktop.enhancelabs.ai") ||
    url.includes("/cdn/remote-mf") ||
    url.includes("/cdn/widget-mf") ||
    url.includes("/cdn/vanilla-mf") ||
    url.includes("/cdn/vue-mf") ||
    url.includes("/cdn/svelte-mf") ||
    url.includes(`:${browserPort}`) ||
    url.includes(`:${cdnPort}`) ||
    url.includes(`:${hostPort}`) ||
    url.includes(`:${remotePort}`) ||
    url.includes(`:${widgetPort}`) ||
    url.includes(`:${vanillaPort}`) ||
    url.includes(`:${vuePort}`) ||
    url.includes(`:${sveltePort}`) ||
    url.includes(`:${backendPort}`);

  return events
    .filter((event) => {
      if (event.method === "Network.webSocketCreated") return true;
      if (event.method === "Network.requestWillBeSent") {
        requestUrls.set(event.params.requestId, event.params.request.url);
        return shouldIncludeUrl(event.params.request.url);
      }
      if (event.method === "Network.responseReceived") {
        requestUrls.set(event.params.requestId, event.params.response.url);
        return shouldIncludeUrl(event.params.response.url);
      }
      if (event.method === "Network.loadingFailed") {
        return shouldIncludeUrl(requestUrls.get(event.params.requestId) || "");
      }
      return false;
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: redactUrl(event.params.url) };
      if (event.method === "Network.requestWillBeSent") {
        return {
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: redactUrl(event.params.request.url),
        };
      }
      if (event.method === "Network.loadingFailed") {
        return {
          errorText: event.params.errorText,
          method: event.method,
          requestId: event.params.requestId,
          type: event.params.type,
          url: redactUrl(requestUrls.get(event.params.requestId) || ""),
        };
      }
      return {
        method: event.method,
        requestId: event.params.requestId,
        status: event.params.response.status,
        type: event.params.type,
        url: redactUrl(event.params.response.url),
      };
    });
}

function isExpectedLoadingFailure(event) {
  if (event.method !== "Network.loadingFailed") return false;
  if (event.errorText === "net::ERR_ABORTED" && event.type === "Document" && event.url.startsWith(`${hostUrl}/?webpack-mf-production-hijack=`)) return true;
  if (event.errorText === "net::ERR_ABORTED" && event.url.includes("/workspace/overlay-layout")) return true;
  if (event.errorText === "net::ERR_ABORTED" && event.url.includes("/opencode-proxy/event")) return true;
  if (event.errorText === "net::ERR_ABORTED" && event.url === "https://desktop.enhancelabs.ai:15123/users/me") return true;
  if (event.errorText === "net::ERR_ABORTED" && event.url === `${backendUrl}/events`) return true;
  if (event.errorText === "net::ERR_FAILED" && event.url === `${backendUrl}/api/iframe-profile`) return true;
  if (event.errorText === "net::ERR_ABORTED" && event.url === `${remoteAssetBaseUrl().replace(remoteAliasPaths.remote, remoteAliasPaths.widget)}/assets/widget-worker.js`) return true;
  if (event.errorText === "net::ERR_BLOCKED_BY_ORB" && event.url.endsWith("/favicon.ico")) return true;
  return false;
}

function isExpectedObsoleteHotUpdateAbort(event, network) {
  if (event.method !== "Network.loadingFailed") return false;
  if (event.errorText !== "net::ERR_ABORTED" || !event.url.includes("hot-update.js")) return false;
  const failedUrl = new URL(event.url);
  const failedDirectory = failedUrl.pathname.slice(0, failedUrl.pathname.lastIndexOf("/") + 1);
  return network.some((candidate) => {
    if (candidate.method !== "Network.responseReceived" || candidate.status !== 200 || !candidate.url.includes("hot-update")) return false;
    const candidateUrl = new URL(candidate.url);
    return candidateUrl.origin === failedUrl.origin && candidateUrl.pathname.startsWith(failedDirectory);
  });
}

function responseHeader(response, name) {
  const expected = name.toLowerCase();
  for (const [key, value] of Object.entries(response.headers || {})) {
    if (key.toLowerCase() === expected) return String(value);
  }
  return "";
}

function latestResponse(events, predicate) {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.method === "Network.responseReceived" && predicate(event)) return event;
  }
  return null;
}

function responseAssertionSummary(event) {
  if (!event) return null;
  return {
    coep: responseHeader(event.params.response, "Cross-Origin-Embedder-Policy"),
    coop: responseHeader(event.params.response, "Cross-Origin-Opener-Policy"),
    corp: responseHeader(event.params.response, "Cross-Origin-Resource-Policy"),
    status: event.params.response.status,
    type: event.params.type,
    url: event.params.response.url,
  };
}

function targetResponsePredicate({ aliasPath, port }, event) {
  const responseUrl = event.params.response.url;
  const pathname = new URL(responseUrl).pathname;
  if (productionHijackAliasRemotes) {
    return pathname.includes(aliasPath) && pathname.endsWith("/remoteEntry.js");
  }
  return responseUrl.includes(`:${port}`) && pathname.endsWith("/remoteEntry.js");
}

function hotUpdateResponsePredicate({ aliasPath, name, port }, event) {
  const responseUrl = event.params.response.url;
  if (name === "remote" && productionHijackRuntimePublicPath) {
    return responseUrl.startsWith(`${remoteRuntimeAssetBaseUrl()}/`) && responseUrl.includes("hot-update");
  }
  if (productionHijackAliasRemotes) {
    return new URL(responseUrl).pathname.includes(aliasPath) && responseUrl.includes("hot-update");
  }
  return responseUrl.includes(`:${port}`) && responseUrl.includes("hot-update");
}

function remoteHotUpdateResponsePredicate(event) {
  return hotUpdateResponsePredicate({ aliasPath: remoteAliasPaths.remote, name: "remote", port: remotePort }, event);
}

function remoteAssetBaseUrl() {
  return productionHijackAliasRemotes ? `${remoteAliasOrigin()}${remoteAliasPaths.remote}` : remoteRuntimeUrl;
}

function remoteRuntimeAssetBaseUrl() {
  return productionHijackRuntimePublicPath
    ? `${remoteAliasOrigin()}${remoteAliasPaths.remoteRuntimePublicPath}`
    : remoteAssetBaseUrl();
}

function remoteLazyChunkResponsePredicate(event) {
  const responseUrl = event.params.response.url;
  return responseUrl === `${remoteRuntimeAssetBaseUrl()}/remote-lazy-asset-panel.remote-bundle.js`;
}

function remoteLazySvgResponsePredicate(event) {
  const responseUrl = event.params.response.url;
  return responseUrl === `${remoteRuntimeAssetBaseUrl()}/assets/remote-lazy-asset.svg`;
}

function assertProductionHijackIsolationHeaders(events) {
  if (!expectedProductionHijackCoep) return {};

  const documentResponse = latestResponse(events, (event) => {
    const responseUrl = new URL(event.params.response.url);
    return event.params.type === "Document" && responseUrl.origin === hostUrl;
  });
  if (!documentResponse) {
    throw new Error(`Webpack production-hijack isolation document response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Opener-Policy") !== "same-origin") {
    throw new Error(`Webpack production-hijack document missed COOP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }
  if (responseHeader(documentResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Webpack production-hijack document missed COEP: ${JSON.stringify(responseAssertionSummary(documentResponse), null, 2)}`);
  }

  const remoteEntryTargets = [
    { aliasPath: remoteAliasPaths.remote, name: "remote", port: remotePort },
    { aliasPath: remoteAliasPaths.widget, name: "widget", port: widgetPort },
    { aliasPath: remoteAliasPaths.vanilla, name: "vanilla", port: vanillaPort },
    { aliasPath: remoteAliasPaths.vue, name: "vue", port: vuePort },
    { aliasPath: remoteAliasPaths.svelte, name: "svelte", port: sveltePort },
  ];
  const remoteEntryResponses = {};
  for (const target of remoteEntryTargets) {
    const response = latestResponse(events, (event) => targetResponsePredicate(target, event));
    if (!response) {
      throw new Error(`Webpack production-hijack ${target.name} remoteEntry response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
    }
    if (responseHeader(response.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
      throw new Error(`Webpack production-hijack ${target.name} remoteEntry missed CORP: ${JSON.stringify(responseAssertionSummary(response), null, 2)}`);
    }
    if (responseHeader(response.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
      throw new Error(`Webpack production-hijack ${target.name} remoteEntry missed COEP: ${JSON.stringify(responseAssertionSummary(response), null, 2)}`);
    }
    remoteEntryResponses[target.name] = responseAssertionSummary(response);
  }

  const remoteHotUpdateResponse = latestResponse(events, remoteHotUpdateResponsePredicate);
  if (!remoteHotUpdateResponse) {
    throw new Error(`Webpack production-hijack remote hot-update response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteHotUpdateResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Webpack production-hijack remote hot-update missed CORP: ${JSON.stringify(responseAssertionSummary(remoteHotUpdateResponse), null, 2)}`);
  }
  if (responseHeader(remoteHotUpdateResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Webpack production-hijack remote hot-update missed COEP: ${JSON.stringify(responseAssertionSummary(remoteHotUpdateResponse), null, 2)}`);
  }

  const allRemoteHotUpdateResponses = {};
  if (productionHijackAllRemoteHmr) {
    const leafHotUpdateTargets = [
      { aliasPath: remoteAliasPaths.widget, name: "widget", port: widgetPort },
      { aliasPath: remoteAliasPaths.vanilla, name: "vanilla", port: vanillaPort },
      { aliasPath: remoteAliasPaths.vue, name: "vue", port: vuePort },
      { aliasPath: remoteAliasPaths.svelte, name: "svelte", port: sveltePort },
    ];
    for (const target of leafHotUpdateTargets) {
      const response = latestResponse(events, (event) => hotUpdateResponsePredicate(target, event));
      if (!response) {
        throw new Error(`Webpack production-hijack ${target.name} hot-update response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
      }
      if (responseHeader(response.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
        throw new Error(`Webpack production-hijack ${target.name} hot-update missed CORP: ${JSON.stringify(responseAssertionSummary(response), null, 2)}`);
      }
      if (responseHeader(response.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
        throw new Error(`Webpack production-hijack ${target.name} hot-update missed COEP: ${JSON.stringify(responseAssertionSummary(response), null, 2)}`);
      }
      allRemoteHotUpdateResponses[target.name] = responseAssertionSummary(response);
    }
  }

  const remoteLazyChunkResponse = latestResponse(events, remoteLazyChunkResponsePredicate);
  if (!remoteLazyChunkResponse) {
    throw new Error(`Webpack production-hijack remote lazy chunk response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteLazyChunkResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Webpack production-hijack remote lazy chunk missed CORP: ${JSON.stringify(responseAssertionSummary(remoteLazyChunkResponse), null, 2)}`);
  }
  if (responseHeader(remoteLazyChunkResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Webpack production-hijack remote lazy chunk missed COEP: ${JSON.stringify(responseAssertionSummary(remoteLazyChunkResponse), null, 2)}`);
  }

  const remoteLazySvgResponse = latestResponse(events, remoteLazySvgResponsePredicate);
  if (!remoteLazySvgResponse) {
    throw new Error(`Webpack production-hijack remote lazy SVG response was missing: ${JSON.stringify(summarizeNetwork(events), null, 2)}`);
  }
  if (responseHeader(remoteLazySvgResponse.params.response, "Cross-Origin-Resource-Policy") !== "cross-origin") {
    throw new Error(`Webpack production-hijack remote lazy SVG missed CORP: ${JSON.stringify(responseAssertionSummary(remoteLazySvgResponse), null, 2)}`);
  }
  if (responseHeader(remoteLazySvgResponse.params.response, "Cross-Origin-Embedder-Policy") !== expectedProductionHijackCoep) {
    throw new Error(`Webpack production-hijack remote lazy SVG missed COEP: ${JSON.stringify(responseAssertionSummary(remoteLazySvgResponse), null, 2)}`);
  }

  return {
    document: responseAssertionSummary(documentResponse),
    remoteLazyChunk: responseAssertionSummary(remoteLazyChunkResponse),
    remoteLazySvg: responseAssertionSummary(remoteLazySvgResponse),
    remoteEntries: remoteEntryResponses,
    remoteHotUpdate: responseAssertionSummary(remoteHotUpdateResponse),
    remoteHotUpdates: allRemoteHotUpdateResponses,
  };
}

async function waitForReady(page, expectedHost = currentHostCopy, expectedRemote = currentRemoteCopy, expectedLeafRemotes = {}) {
  const expectedWidget = expectedLeafRemotes.widget ?? currentWidgetCopy;
  const expectedVanilla = expectedLeafRemotes.vanilla ?? currentVanillaCopy;
  const expectedVue = expectedLeafRemotes.vue ?? currentVueCopy;
  const expectedSvelte = expectedLeafRemotes.svelte ?? currentSvelteCopy;

  await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(expectedHost.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-action")?.innerText === ${JSON.stringify(expectedHost.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(expectedRemote.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expectedRemote.action)}`, 30000);
  await page.waitFor(`getComputedStyle(document.querySelector(".remote-panel")).borderTopColor === ${JSON.stringify(expectedRemote.remotePanelBorder)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(expectedWidget.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(expectedWidget.action)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(expectedWidget.workerResult)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(expectedWidget.lazyMetric)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-portal-action")?.innerText === ${JSON.stringify(expectedWidget.portalAction)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText === ${JSON.stringify(
      expectedWidget.shadowAction
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(
      expectedWidget.shadowBackend
    )}`,
    30000
  );
  await page.waitFor(`getComputedStyle(document.querySelector(".widget-panel")).borderTopColor === ${JSON.stringify(expectedWidget.widgetPanelBorder)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(expectedVanilla.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(expectedVanilla.action)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(
      expectedVanilla.shadowAction
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(
      expectedVanilla.shadowBackend
    )}`,
    30000
  );
  await page.waitFor(`getComputedStyle(document.querySelector(".vanilla-remote-panel")).borderTopColor === ${JSON.stringify(expectedVanilla.panelBorder)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText === ${JSON.stringify(
      expectedVue.heading
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText === ${JSON.stringify(
      expectedVue.action
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText === ${JSON.stringify(
      expectedVue.shadowAction
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(
      expectedVue.shadowBackend
    )}`,
    30000
  );
  await page.waitFor(
    `getComputedStyle(document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector(".vue-remote-panel")).borderTopColor === ${JSON.stringify(
      expectedVue.panelBorder
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText === ${JSON.stringify(
      expectedSvelte.heading
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText === ${JSON.stringify(
      expectedSvelte.action
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText === ${JSON.stringify(
      expectedSvelte.shadowAction
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(
      expectedSvelte.shadowBackend
    )}`,
    30000
  );
  await page.waitFor(
    `getComputedStyle(document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector(".svelte-remote-panel")).borderTopColor === ${JSON.stringify(
      expectedSvelte.panelBorder
    )}`,
    30000
  );
  await page.waitFor(`document.querySelector("#mf-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-event")?.innerText === "real backend federation event stream"`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(expectedVanilla.backend)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === ${JSON.stringify(
      expectedVue.backend
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === ${JSON.stringify(
      expectedSvelte.backend
    )}`,
    30000
  );
  await page.waitFor(
    `document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === ${JSON.stringify(
      expectedHost.iframeBackend
    )}`,
    30000
  );
  await page.waitFor(`document.querySelector("#mf-host-app-socket-status")?.innerText === ${JSON.stringify(hostAppSocketStatus)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-host-app-socket-origin")?.innerText === ${JSON.stringify(hostAppSocketOrigin)}`, 30000);
  await page.waitFor(`getComputedStyle(document.documentElement).backgroundColor === ${JSON.stringify(expectedHost.rootBackground)}`, 30000);
  await page.waitFor(`getComputedStyle(document.querySelector(".host-panel")).borderTopColor === ${JSON.stringify(expectedHost.hostPanelBorder)}`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    bodyText: document.body.innerText,
    crossOriginIsolated: window.crossOriginIsolated,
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
    hostPanelBorder: getComputedStyle(document.querySelector(".host-panel")).borderTopColor,
    importMapEntries: (() => {
      const script = document.querySelector("script[type='importmap'][data-mf-runtime-import-map]");
      if (!script) return null;
      return JSON.parse(script.textContent || "{}").imports || {};
    })(),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    queryRemoteParams: ["remote", "widget", "vanilla", "vue", "svelte"].filter((name) => new URLSearchParams(location.search).has(name)),
    remoteAction: document.querySelector("#mf-remote-action")?.innerText || "",
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText || "",
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText || "",
    remoteLazyAssetAction: document.querySelector("#mf-remote-lazy-asset-action")?.innerText || "",
    remoteLazyAssetBackend: document.querySelector("#mf-remote-lazy-asset-backend")?.innerText || "",
    remoteLazyAssetCaption: document.querySelector("#mf-remote-lazy-asset-caption")?.innerText || "",
    remoteLazyAssetImageAlt: document.querySelector("#mf-remote-lazy-asset-image")?.alt || "",
    remoteLazyAssetImageComplete: document.querySelector("#mf-remote-lazy-asset-image")?.complete === true,
    remoteLazyAssetImageNaturalWidth: document.querySelector("#mf-remote-lazy-asset-image")?.naturalWidth || 0,
    remoteLazyAssetImageSrc: document.querySelector("#mf-remote-lazy-asset-image")?.src || "",
    remoteLoads: window.__mfRemoteLoads || [],
    remoteOauthAction: document.querySelector("#mf-remote-oauth-action")?.innerText || "",
    remoteOauthHash: document.querySelector("#mf-remote-oauth-hash")?.innerText || "",
    remoteOauthQuery: document.querySelector("#mf-remote-oauth-query")?.innerText || "",
    remotePanelBorder: getComputedStyle(document.querySelector(".remote-panel")).borderTopColor,
    remotePortalAction: document.querySelector("#mf-remote-portal-action")?.innerText || "",
    remotePublicPath: window.__mfRemotePublicPath || "",
    remotePublicPathHistory: window.__mfRemotePublicPathHistory || [],
    rootBackground: getComputedStyle(document.documentElement).backgroundColor,
    runtimeConfig: window.__MF_RUNTIME_CONFIG__ || null,
    runtimeConfigEndpoint: window.__MF_RUNTIME_CONFIG_ENDPOINT__ || "",
    sameOriginIframeBackend: document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText || "",
    sharedArrayBufferAvailable: typeof SharedArrayBuffer === "function",
    scriptAttributes: Object.fromEntries(Array.from(document.scripts)
      .filter((script) => script.dataset.dynamicFederationRemote)
      .map((script) => [script.dataset.dynamicFederationRemote, {
        crossOrigin: script.crossOrigin || "",
        integrity: script.integrity || "",
        src: script.src || ""
      }])),
    scriptSrcs: Array.from(document.scripts).map((script) => script.src).filter(Boolean),
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText || "",
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText || "",
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText || "",
    svelteLoads: window.__mfSvelteLoads || [],
    sveltePanelBorder: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector(".svelte-remote-panel")
      ? getComputedStyle(document.querySelector("#mf-svelte-shadow-host").shadowRoot.querySelector(".svelte-remote-panel")).borderTopColor
      : "",
    svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText || "",
    svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText || "",
    title: document.title,
    url: location.href,
    urlHashHasAccessTokenSecret: location.hash.includes(${JSON.stringify(oauthAccessTokenSecret)}),
    urlPathname: location.pathname,
    urlSearchHasClientSecret: location.search.includes(${JSON.stringify(oauthClientSecret)}),
    urlSearchHasCodeSecret: location.search.includes(${JSON.stringify(oauthCodeSecret)}),
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText || "",
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText || "",
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText || "",
    vanillaLoads: window.__mfVanillaLoads || [],
    vanillaPanelBorder: getComputedStyle(document.querySelector(".vanilla-remote-panel")).borderTopColor,
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText || "",
    vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText || "",
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText || "",
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText || "",
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText || "",
    vueLoads: window.__mfVueLoads || [],
    vuePanelBorder: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector(".vue-remote-panel")
      ? getComputedStyle(document.querySelector("#mf-vue-shadow-host").shadowRoot.querySelector(".vue-remote-panel")).borderTopColor
      : "",
    vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText || "",
    vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText || "",
    widgetAction: document.querySelector("#mf-widget-action")?.innerText || "",
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText || "",
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText || "",
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText || "",
    widgetLoads: window.__mfWidgetLoads || [],
    widgetPanelBorder: getComputedStyle(document.querySelector(".widget-panel")).borderTopColor,
    widgetPortalAction: document.querySelector("#mf-widget-portal-action")?.innerText || "",
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText || "",
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText || "",
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText || ""
  }))()`);
}

async function clickRemoteOAuthStart(page) {
  await ensureInspectorOff(page);
  const startLink = await targetRect(page, "#mf-remote-oauth-start");
  if (!startLink) throw new Error("Webpack production-hijack remote OAuth start link missing");
  await clickAt(page, startLink.center.x, startLink.center.y);
}

async function waitForRemoteOAuthCallback(page, expectedHost, expectedRemote, expectedLeafRemotes = {}) {
  await page.waitFor(`location.pathname === "/remote-callback"`, 15000);
  await page.waitFor(`document.querySelector("#mf-remote-oauth-action")?.innerText === ${JSON.stringify(expectedRemote.oauthAction)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-oauth-query")?.innerText.includes("state=federation-state-ok")`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-oauth-hash")?.innerText.includes("plainHash=kept")`, 30000);
  await waitForReady(page, expectedHost, expectedRemote, expectedLeafRemotes);
}

async function openRemoteLazyAssetPanel(page, expectedRemote) {
  await page.waitFor(`document.querySelector("#mf-remote-lazy-asset-load")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetLoad)}`, 30000);
  const alreadyOpen = await page.evaluate(`Boolean(document.querySelector("#mf-remote-lazy-asset-panel"))`);
  if (!alreadyOpen) {
    const loadButton = await targetRect(page, "#mf-remote-lazy-asset-load");
    if (!loadButton) throw new Error("Webpack production-hijack remote lazy asset load button missing");
    await clickAt(page, loadButton.center.x, loadButton.center.y);
  }
  await page.waitFor(`document.querySelector("#mf-remote-lazy-asset-action")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetAction)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-lazy-asset-backend")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetBackend)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-lazy-asset-caption")?.innerText === ${JSON.stringify(expectedRemote.lazyAssetCaption)}`, 30000);
  await page.waitFor(
    `document.querySelector("#mf-remote-lazy-asset-image")?.complete === true && document.querySelector("#mf-remote-lazy-asset-image")?.naturalWidth > 0`,
    30000
  );
}

function assertRemoteOAuthRuntime(runtime, label, expectedRemote) {
  if (runtime.urlPathname !== "/remote-callback") {
    throw new Error(`Webpack production-hijack remote OAuth path mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.urlSearchHasCodeSecret || !runtime.urlSearchHasClientSecret || !runtime.urlHashHasAccessTokenSecret) {
    throw new Error(`Webpack production-hijack remote OAuth callback URL did not carry backend secrets during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  const expectedQueryParts = ["code=[redacted]", "client_secret=[redacted]", "state=federation-state-ok", "plain=kept"];
  const missingQueryParts = expectedQueryParts.filter((part) => !runtime.remoteOauthQuery.includes(part));
  if (missingQueryParts.length > 0) {
    throw new Error(`Webpack production-hijack remote OAuth query text mismatch during ${label}: ${JSON.stringify({ missingQueryParts, runtime }, null, 2)}`);
  }
  if (runtime.remoteOauthHash !== "access_token=[redacted]&plainHash=kept") {
    throw new Error(`Webpack production-hijack remote OAuth hash text mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteOauthAction !== expectedRemote.oauthAction) {
    throw new Error(`Webpack production-hijack remote OAuth action mismatch during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

function assertRuntime(runtime, label, expectedHost = currentHostCopy, expectedRemote = currentRemoteCopy, expectedLeafRemotes = {}) {
  const expectedWidget = expectedLeafRemotes.widget ?? currentWidgetCopy;
  const expectedVanilla = expectedLeafRemotes.vanilla ?? currentVanillaCopy;
  const expectedVue = expectedLeafRemotes.vue ?? currentVueCopy;
  const expectedSvelte = expectedLeafRemotes.svelte ?? currentSvelteCopy;

  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Webpack production-hijack preview URL was not the browser URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostHeading !== expectedHost.heading ||
    runtime.hostAction !== expectedHost.action ||
    runtime.rootBackground !== expectedHost.rootBackground ||
    runtime.hostPanelBorder !== expectedHost.hostPanelBorder
  ) {
    throw new Error(`Webpack production-hijack host state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.hostBackendEvent !== "real backend federation event stream" ||
    runtime.hostBackendSocket !== "real backend federation websocket" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.widgetShadowBackend !== expectedWidget.shadowBackend ||
    runtime.vanillaBackendProfile !== expectedVanilla.backend ||
    runtime.vanillaShadowBackend !== expectedVanilla.shadowBackend ||
    runtime.vueBackendProfile !== expectedVue.backend ||
    runtime.vueShadowBackend !== expectedVue.shadowBackend ||
    runtime.svelteBackendProfile !== expectedSvelte.backend ||
    runtime.svelteShadowBackend !== expectedSvelte.shadowBackend
  ) {
    throw new Error(`Webpack production-hijack backend state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostAppSocketStatus !== hostAppSocketStatus ||
    runtime.hostAppSocketMessage !== hostAppSocketMessage ||
    runtime.hostAppSocketOrigin !== hostAppSocketOrigin
  ) {
    throw new Error(`Webpack production-hijack same-origin app WebSocket was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.remoteHeading !== expectedRemote.heading ||
    runtime.remoteAction !== expectedRemote.action ||
    runtime.remotePanelBorder !== expectedRemote.remotePanelBorder ||
    runtime.widgetHeading !== expectedWidget.heading ||
    runtime.widgetAction !== expectedWidget.action ||
    runtime.widgetWorkerResult !== expectedWidget.workerResult ||
    runtime.widgetLazyMetric !== expectedWidget.lazyMetric ||
    runtime.widgetPortalAction !== expectedWidget.portalAction ||
    runtime.widgetShadowAction !== expectedWidget.shadowAction ||
    runtime.widgetPanelBorder !== expectedWidget.widgetPanelBorder ||
    runtime.vanillaHeading !== expectedVanilla.heading ||
    runtime.vanillaAction !== expectedVanilla.action ||
    runtime.vanillaShadowAction !== expectedVanilla.shadowAction ||
    runtime.vanillaPanelBorder !== expectedVanilla.panelBorder ||
    runtime.vueHeading !== expectedVue.heading ||
    runtime.vueAction !== expectedVue.action ||
    runtime.vueShadowAction !== expectedVue.shadowAction ||
    runtime.vuePanelBorder !== expectedVue.panelBorder ||
    runtime.svelteHeading !== expectedSvelte.heading ||
    runtime.svelteAction !== expectedSvelte.action ||
    runtime.svelteShadowAction !== expectedSvelte.shadowAction ||
    runtime.sveltePanelBorder !== expectedSvelte.panelBorder
  ) {
    throw new Error(`Webpack production-hijack federated remote state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !runtime.remoteLoads.some(
      (load) => load.status === "loaded" && String(load.url).startsWith(`${aliasRemoteEntryUrl("remote")}?managed-alias=remote`)
    )
  ) {
    throw new Error(`Webpack production-hijack aliased remoteEntry was not used during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (productionHijackImportMapRuntime) {
    if (runtime.queryRemoteParams.length > 0) {
      throw new Error(`Webpack production-hijack import-map runtime used remote URL query params during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (runtime.runtimeConfigEndpoint) {
      throw new Error(`Webpack production-hijack import-map runtime exposed JSON config during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    if (runtime.runtimeConfig?.source !== "host-runtime-import-map") {
      throw new Error(`Webpack production-hijack import-map runtime source was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
    for (const [scope, expected] of Object.entries(expectedImportMapRemoteEntries())) {
      if (runtime.importMapEntries?.[expected.specifier] !== expected.url) {
        throw new Error(
          `Webpack production-hijack import map ${expected.specifier} mismatch during ${label}: ${JSON.stringify(
            { expected, runtime },
            null,
            2
          )}`
        );
      }
      if (runtime.runtimeConfig?.remotes?.[scope]?.entry !== expected.url) {
        throw new Error(
          `Webpack production-hijack import-map runtime config ${scope} mismatch during ${label}: ${JSON.stringify(
            { expected, runtime },
            null,
            2
          )}`
        );
      }
      const attributes = runtime.scriptAttributes?.[scope];
      if (!attributes || attributes.src !== expected.url) {
        throw new Error(
          `Webpack production-hijack import-map ${scope} script src was wrong during ${label}: ${JSON.stringify(
            { attributes, expected, runtime },
            null,
            2
          )}`
        );
      }
      const loads = runtime[expected.loads] ?? [];
      if (!loads.some((load) => load.status === "loaded" && load.url === expected.url)) {
        throw new Error(
          `Webpack production-hijack import-map ${scope} load record was missing during ${label}: ${JSON.stringify(
            { expected, loads, runtime },
            null,
            2
          )}`
        );
      }
    }
  }
  if (productionHijackRuntimePublicPath) {
    const expectedPublicPath = `${remoteRuntimeAssetBaseUrl()}/`;
    if (runtime.remotePublicPath !== expectedPublicPath) {
      throw new Error(
        `Webpack production-hijack remote runtime public path was wrong during ${label}: ${JSON.stringify(
          { expectedPublicPath, runtime },
          null,
          2
        )}`
      );
    }
    if (!runtime.remotePublicPathHistory.some((entry) => entry.publicPath === expectedPublicPath)) {
      throw new Error(
        `Webpack production-hijack remote runtime public path history missed the configured base during ${label}: ${JSON.stringify(
          { expectedPublicPath, runtime },
          null,
          2
        )}`
      );
    }
    if (managedAliasRemoteEntryUrl("remote").startsWith(expectedPublicPath)) {
      throw new Error(`Webpack production-hijack runtime public path did not differ from remoteEntry base during ${label}`);
    }
  }
  if (productionHijackCredentialRemotes) {
    const expectedScriptAttributes = {
      remoteFederation: managedAliasRemoteEntryUrl("remote"),
      svelteFederation: managedAliasRemoteEntryUrl("svelte"),
      vanillaFederation: managedAliasRemoteEntryUrl("vanilla"),
      vueFederation: managedAliasRemoteEntryUrl("vue"),
      widgetFederation: managedAliasRemoteEntryUrl("widget"),
    };
    for (const [scope, src] of Object.entries(expectedScriptAttributes)) {
      const attributes = runtime.scriptAttributes?.[scope];
      if (!attributes || attributes.src !== src || attributes.crossOrigin !== credentialCrossOrigin) {
        throw new Error(
          `Webpack production-hijack credentialed ${scope} script attributes were wrong during ${label}: ${JSON.stringify(
            { attributes, expectedCrossOrigin: credentialCrossOrigin, expectedSrc: src, runtime },
            null,
            2
          )}`
        );
      }
    }
  }
  if (productionHijackStaleRemoteEntrySri) {
    const expectedScriptAttributes = {
      remoteFederation: managedAliasRemoteEntryUrl("remote"),
      svelteFederation: managedAliasRemoteEntryUrl("svelte"),
      vanillaFederation: managedAliasRemoteEntryUrl("vanilla"),
      vueFederation: managedAliasRemoteEntryUrl("vue"),
      widgetFederation: managedAliasRemoteEntryUrl("widget"),
    };
    for (const [scope, src] of Object.entries(expectedScriptAttributes)) {
      const attributes = runtime.scriptAttributes?.[scope];
      if (!attributes || attributes.src !== src || attributes.integrity) {
        throw new Error(
          `Webpack production-hijack stale SRI ${scope} script attributes were wrong during ${label}: ${JSON.stringify(
            { attributes, expectedSrc: src, runtime },
            null,
            2
          )}`
        );
      }
    }
    const loadSets = [
      runtime.remoteLoads,
      runtime.vanillaLoads,
      runtime.vueLoads,
      runtime.svelteLoads,
      runtime.widgetLoads,
    ];
    if (!loadSets.every((loads) => Array.isArray(loads) && loads.some((load) => String(load.integrity || "").startsWith("sha384-")))) {
      throw new Error(`Webpack production-hijack stale SRI runtime did not attempt integrity-bearing remotes during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (productionHijackCacheBustedRemotes) {
    const expectedScriptAttributes = {
      remoteFederation: managedAliasRemoteEntryUrl("remote"),
      svelteFederation: managedAliasRemoteEntryUrl("svelte"),
      vanillaFederation: managedAliasRemoteEntryUrl("vanilla"),
      vueFederation: managedAliasRemoteEntryUrl("vue"),
      widgetFederation: managedAliasRemoteEntryUrl("widget"),
    };
    const expectedLoadSets = {
      remoteFederation: runtime.remoteLoads,
      svelteFederation: runtime.svelteLoads,
      vanillaFederation: runtime.vanillaLoads,
      vueFederation: runtime.vueLoads,
      widgetFederation: runtime.widgetLoads,
    };
    for (const [scope, expectedSrc] of Object.entries(expectedScriptAttributes)) {
      const attributes = runtime.scriptAttributes?.[scope];
      const loads = expectedLoadSets[scope] ?? [];
      if (!attributes || attributes.src !== expectedSrc) {
        throw new Error(
          `Webpack production-hijack cache-busted ${scope} script src was wrong during ${label}: ${JSON.stringify(
            { attributes, expectedSrc, runtime },
            null,
            2
          )}`
        );
      }
      if (!loads.some((load) => load.status === "loaded" && load.url === expectedSrc)) {
        throw new Error(
          `Webpack production-hijack cache-busted ${scope} load record was missing during ${label}: ${JSON.stringify(
            { expectedSrc, loads, runtime },
            null,
            2
          )}`
        );
      }
    }
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Webpack production-hijack overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteLazyAssetAction) {
    const expectedLazyAssetImageSrc = `${remoteRuntimeAssetBaseUrl()}/assets/remote-lazy-asset.svg`;
    if (
      runtime.remoteLazyAssetAction !== expectedRemote.lazyAssetAction ||
      runtime.remoteLazyAssetBackend !== expectedRemote.lazyAssetBackend ||
      runtime.remoteLazyAssetCaption !== expectedRemote.lazyAssetCaption ||
      runtime.remoteLazyAssetImageAlt !== expectedRemote.lazyAssetAlt ||
      !runtime.remoteLazyAssetImageComplete ||
      runtime.remoteLazyAssetImageNaturalWidth <= 0 ||
      runtime.remoteLazyAssetImageSrc !== expectedLazyAssetImageSrc
    ) {
      throw new Error(`Webpack production-hijack remote lazy asset state was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
  if (expectedProductionHijackCoep && (!runtime.crossOriginIsolated || !runtime.sharedArrayBufferAvailable)) {
    throw new Error(`Webpack production-hijack isolation runtime was wrong during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  for (const secret of runtimeSecrets) {
    if (runtime.bodyText.includes(secret)) {
      throw new Error(`Webpack production-hijack leaked ${secret} during ${label}: ${JSON.stringify(runtime, null, 2)}`);
    }
  }
}

function assertCacheBustedRemoteEntryBoundaries(network) {
  if (!productionHijackCacheBustedRemotes) return;

  const expectedEntries = {
    remote: managedAliasRemoteEntryUrl("remote"),
    svelte: managedAliasRemoteEntryUrl("svelte"),
    vanilla: managedAliasRemoteEntryUrl("vanilla"),
    vue: managedAliasRemoteEntryUrl("vue"),
    widget: managedAliasRemoteEntryUrl("widget"),
  };
  for (const [name, expectedUrl] of Object.entries(expectedEntries)) {
    const response = network.find((event) => event.method === "Network.responseReceived" && event.url === expectedUrl && event.status === 200);
    if (!response) {
      throw new Error(
        `Webpack production-hijack cache-busted ${name} remoteEntry did not load exactly: ${JSON.stringify(
          { expectedUrl, network },
          null,
          2
        )}`
      );
    }
  }

  const cacheTokenLeaks = network.filter((event) => {
    const url = event.url || "";
    if (!url.includes(productionHijackCacheSeed)) return false;
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/remoteEntry.js")) return false;
    if (parsed.origin === hostUrl && (parsed.pathname === "/" || parsed.pathname === "/remote-callback")) return false;
    if (
      parsed.origin === backendUrl &&
      parsed.pathname === "/oauth/start" &&
      (parsed.searchParams.get("callback") || "").startsWith(`${hostUrl}/remote-callback`)
    ) {
      return false;
    }
    return true;
  });
  if (cacheTokenLeaks.length > 0) {
    throw new Error(
      `Webpack production-hijack cache token leaked into non-entry resource requests: ${JSON.stringify(cacheTokenLeaks, null, 2)}`
    );
  }
}

function assertAllRemoteHmrNetwork(network) {
  if (!productionHijackAllRemoteHmr) return;

  const targets = [
    { aliasPath: remoteAliasPaths.widget, name: "widget", port: widgetPort },
    { aliasPath: remoteAliasPaths.vanilla, name: "vanilla", port: vanillaPort },
    { aliasPath: remoteAliasPaths.vue, name: "vue", port: vuePort },
    { aliasPath: remoteAliasPaths.svelte, name: "svelte", port: sveltePort },
  ];
  for (const target of targets) {
    const hotUpdate = network.find((event) => {
      if (event.method !== "Network.responseReceived" || event.status !== 200 || !event.url.includes("hot-update")) return false;
      if (productionHijackAliasRemotes) return event.url.startsWith(`${remoteAliasOrigin()}${target.aliasPath}/`);
      return event.url.includes(`:${target.port}`);
    });
    if (!hotUpdate) {
      throw new Error(`Webpack production-hijack ${target.name} hot-update assets did not load from the expected remote path: ${JSON.stringify(network, null, 2)}`);
    }

    const socketUrl = `ws://127.0.0.1:${target.port}/ws`;
    if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === socketUrl)) {
      throw new Error(
        `Webpack production-hijack ${target.name} HMR socket did not stay direct on the remote port: ${JSON.stringify(
          { expectedSocketUrl: socketUrl, network },
          null,
          2
        )}`
      );
    }
  }
}

async function prepareInspectorForSelection(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await ensureInspectorOn(page);
    await minimizeOverlayChat(page);
    const startedAt = Date.now();
    while (Date.now() - startedAt < 2000) {
      const disableInspector = await overlayButtonRect(page, ["Disable inspector"]);
      const minimize = await overlayButtonRect(page, ["Minimize"]);
      if (disableInspector && !minimize) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Webpack production-hijack inspector did not arm before selection");
}

async function reloadButtonRect(page) {
  return await page.evaluate(`(() => {
    for (const button of document.querySelectorAll("button")) {
      if (!button.innerText.includes("Reload")) continue;
      const rect = button.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      return {
        center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        text: button.innerText
      };
    }
    return null;
  })()`);
}

async function recoverCurrentStatusPage(page) {
  const status = await page.evaluate(`({
    hasOverlayHost: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    mentionsDevServerStatus: document.body?.innerText?.includes("Dev server is not") === true,
    text: document.body?.innerText || "",
    title: document.title,
    url: location.href
  })`);
  if (!status.url.startsWith(hostUrl) || !status.hasOverlayHost || !status.mentionsDevServerStatus) {
    throw new Error(`Expected current page to be the Enhance dev-server status page before post-recovery HMR: ${JSON.stringify(status, null, 2)}`);
  }
  const rect = await reloadButtonRect(page);
  if (!rect) throw new Error("Reload button was not present on the host dev-server status page before post-recovery HMR");
  await clickAt(page, rect.center.x, rect.center.y);
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await page.waitFor(`!document.body?.innerText?.includes("Dev server is not")`, 30000);
}

function assertProductionControlHtml(html, label) {
  if (!html.includes(currentHostCopy.heading) || !html.includes(currentHostCopy.action)) {
    throw new Error(`Webpack direct production host missed steady source during ${label}`);
  }
  if (html.includes(nextHostCopy.heading) || html.includes(nextHostCopy.action)) {
    throw new Error(`Webpack direct production host reflected the dev source edit during ${label}`);
  }
}

const page = await connectPreview(previewCdpPort, { autoAttachWorkers: false });
const expectedPostEditLeafRemotes = productionHijackAllRemoteHmr
  ? {
      svelte: nextSvelteCopy,
      vanilla: nextVanillaCopy,
      vue: nextVueCopy,
      widget: nextWidgetCopy,
    }
  : {};
try {
  await page.send("Network.enable").catch(() => {});
  await page.send("Network.setCacheDisabled", { cacheDisabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  page.events.length = 0;

  const rawHostResponse = await fetch(`${hostUrl}/?raw-csp=${Date.now()}`, { cache: "no-store" });
  const rawHostCsp = rawHostResponse.headers.get("content-security-policy") ?? "";
  const rawHostCoep = rawHostResponse.headers.get("cross-origin-embedder-policy") ?? "";
  const rawHostCoop = rawHostResponse.headers.get("cross-origin-opener-policy") ?? "";
  const directHtmlBeforeEdit = await rawHostResponse.text();
  const remoteEntryControlBefore = await fetchRemoteEntryControl();
  const editableHostAliasControls = await assertEditableHostAliasRoutes();
  const backendCorsControl = await assertBackendCorsForProductionOrigin();

  if (!rawHostCsp || rawHostCsp.includes("overlay.localhost") || rawHostCsp.includes("desktop.enhancelabs.ai")) {
    throw new Error(`Raw webpack production host CSP was not restrictive enough: ${rawHostCsp}`);
  }
  if (expectedProductionHijackCoep && rawHostCoop !== "same-origin") {
    throw new Error(`Raw webpack production host missed COOP for production-hijack isolation: ${rawHostCoop}`);
  }
  if (expectedProductionHijackCoep && rawHostCoep !== expectedProductionHijackCoep) {
    throw new Error(`Raw webpack production host missed COEP for production-hijack isolation: ${rawHostCoep}`);
  }
  assertProductionControlHtml(directHtmlBeforeEdit, "before source edit");
  if (remoteEntryControlBefore.status !== 200) {
    throw new Error(`Webpack production-hijack remoteEntry.js returned ${remoteEntryControlBefore.status}`);
  }

  const hostCredentialCookie = productionHijackCredentialRemotes ? await seedHostCredentialCookie(page) : null;

  if (productionHijackRecoverStatusPageBeforeHmr) {
    await recoverCurrentStatusPage(page);
  } else {
    await page.evaluate(`location.href = ${JSON.stringify(managedPreviewUrl())}`);
    await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  }
  await waitForReady(page);
  await clearOverlaySessionStores(page);
  await startFreshOverlaySession(page, {
    name: productionHijackRecoverStatusPageBeforeHmr ? "webpack-mf-production-hijack-post-recovery-hmr" : "webpack-mf-production-hijack",
  });
  await waitForReady(page);

  let runtime = await readRuntime(page);
  assertRuntime(runtime, "initial managed preview");

  writeUpdatedHostSource();
  await waitForReady(page, nextHostCopy);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after source edit", nextHostCopy);

  writeUpdatedRemoteSource();
  await waitForReady(page, nextHostCopy, nextRemoteCopy);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after remote source edit", nextHostCopy, nextRemoteCopy);

  if (productionHijackAllRemoteHmr) {
    writeUpdatedWidgetSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, { widget: nextWidgetCopy });

    writeUpdatedVanillaSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, {
      vanilla: nextVanillaCopy,
      widget: nextWidgetCopy,
    });

    writeUpdatedVueSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, {
      vanilla: nextVanillaCopy,
      vue: nextVueCopy,
      widget: nextWidgetCopy,
    });

    writeUpdatedSvelteSource();
    await waitForReady(page, nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);

    runtime = await readRuntime(page);
    assertRuntime(runtime, "after all leaf remote source edits", nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);
  }

  const directHtmlAfterEdit = await fetch(`${hostUrl}/?raw-after-edit=${Date.now()}`, { cache: "no-store" }).then((response) =>
    response.text()
  );
  assertProductionControlHtml(directHtmlAfterEdit, "after source edit");
  const remoteEntryControlAfter = await fetchRemoteEntryControl();
  const editableRemoteAlias = productionHijackAliasRemotes && productionHijackAllRemoteHmr;
  if (productionHijackAliasRemotes && !editableRemoteAlias && remoteEntryControlAfter.hash !== remoteEntryControlBefore.hash) {
    throw new Error(
      `Webpack production-hijack static production remote alias changed after dev edit: ${JSON.stringify(
        { after: remoteEntryControlAfter, before: remoteEntryControlBefore },
        null,
        2
      )}`
    );
  }

  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextHostCopy.heading, selector: "#mf-host-heading" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.action, selector: "#mf-remote-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
  await ensureInspectorOff(page);
  await openRemoteLazyAssetPanel(page, nextRemoteCopy);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.lazyAssetAction, selector: "#mf-remote-lazy-asset-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.lazyAssetCaption, selector: "#mf-remote-lazy-asset-caption" });

  if (productionHijackAllRemoteHmr) {
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.action, selector: "#mf-widget-action" });
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: nextWidgetCopy.workerResult, selector: "#mf-widget-worker-result" });
    await prepareInspectorForSelection(page);
    await selectShadowAndAssertFresh(page, {
      expectedText: nextWidgetCopy.shadowAction,
      hostSelector: "#mf-widget-shadow-host",
      selector: "#mf-widget-shadow-action",
    });
    await prepareInspectorForSelection(page);
    await selectAndAssertFresh(page, { expectedText: nextVanillaCopy.action, selector: "#mf-vanilla-action" });
    await prepareInspectorForSelection(page);
    await selectShadowAndAssertFresh(page, {
      expectedText: nextVanillaCopy.shadowAction,
      hostSelector: "#mf-vanilla-shadow-host",
      selector: "#mf-vanilla-shadow-action",
    });
    await prepareInspectorForSelection(page);
    await selectShadowAndAssertFresh(page, {
      expectedText: nextVueCopy.action,
      hostSelector: "#mf-vue-shadow-host",
      selector: "#mf-vue-action",
    });
    await prepareInspectorForSelection(page);
    await selectShadowAndAssertFresh(page, {
      expectedText: nextSvelteCopy.action,
      hostSelector: "#mf-svelte-shadow-host",
      selector: "#mf-svelte-action",
    });
  }

  const preOauthStore = await storeSummary(page);
  for (const secret of runtimeSecrets) {
    if (preOauthStore.allXml.includes(secret)) {
      throw new Error(`Webpack production-hijack pre-OAuth selected XML leaked ${secret}: ${JSON.stringify(preOauthStore, null, 2)}`);
    }
  }
  if (
    !preOauthStore.allXml.includes(nextHostCopy.heading) ||
    !preOauthStore.allXml.includes(nextRemoteCopy.action) ||
    !preOauthStore.allXml.includes(nextRemoteCopy.lazyAssetAction) ||
    !preOauthStore.allXml.includes(nextRemoteCopy.lazyAssetCaption)
  ) {
    throw new Error(`Webpack production-hijack pre-OAuth selected XML missed selected targets: ${JSON.stringify(preOauthStore, null, 2)}`);
  }
  if (productionHijackAllRemoteHmr) {
    const missingSelectedLeafRemoteText = [
      nextWidgetCopy.action,
      nextWidgetCopy.workerResult,
      nextWidgetCopy.shadowAction,
      nextVanillaCopy.action,
      nextVanillaCopy.shadowAction,
      nextVueCopy.action,
      nextSvelteCopy.action,
    ].filter((text) => !preOauthStore.allXml.includes(text));
    if (missingSelectedLeafRemoteText.length > 0) {
      throw new Error(
        `Webpack production-hijack pre-OAuth selected XML missed edited leaf remote targets: ${JSON.stringify(
          { missingSelectedLeafRemoteText, preOauthStore },
          null,
          2
        )}`
      );
    }
  }

  await clickRemoteOAuthStart(page);
  await waitForRemoteOAuthCallback(page, nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);
  runtime = await readRuntime(page);
  assertRuntime(runtime, "after remote OAuth callback", nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);
  assertRemoteOAuthRuntime(runtime, "after remote OAuth callback", nextRemoteCopy);

  await startFreshOverlaySession(page, { name: "webpack-mf-production-hijack-oauth" });
  await waitForRemoteOAuthCallback(page, nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);
  await clearComposer(page);
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "state=federation-state-ok", selector: "#mf-remote-oauth-query" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "plainHash=kept", selector: "#mf-remote-oauth-hash" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: nextRemoteCopy.oauthAction, selector: "#mf-remote-oauth-action" });
  await prepareInspectorForSelection(page);
  await selectAndAssertFresh(page, { expectedText: "real backend federation remote profile", selector: "#mf-remote-backend-profile" });
  await ensureInspectorOff(page);

  runtime = await readRuntime(page);
  assertRuntime(runtime, "after selection", nextHostCopy, nextRemoteCopy, expectedPostEditLeafRemotes);
  assertRemoteOAuthRuntime(runtime, "after selection", nextRemoteCopy);

  const store = await storeSummary(page);
  for (const secret of runtimeSecrets) {
    if (store.allXml.includes(secret)) {
      throw new Error(`Webpack production-hijack selected XML leaked ${secret}: ${JSON.stringify(store, null, 2)}`);
    }
  }
  if (
    !store.allXml.includes(nextRemoteCopy.oauthAction)
  ) {
    throw new Error(`Webpack production-hijack OAuth selected XML missed selected targets: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes("code=%5Bredacted%5D") && !store.allXml.includes("code=[redacted]")) {
    throw new Error(`Webpack production-hijack selected XML did not redact code: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes("client_secret=%5Bredacted%5D") && !store.allXml.includes("client_secret=[redacted]")) {
    throw new Error(`Webpack production-hijack selected XML did not redact client_secret: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.allXml.includes("access_token=%5Bredacted%5D") && !store.allXml.includes("access_token=[redacted]")) {
    throw new Error(`Webpack production-hijack selected XML did not redact access_token: ${JSON.stringify(store, null, 2)}`);
  }
  if (!store.includesPlain || !store.includesPlainHash) {
    throw new Error(`Webpack production-hijack selected XML did not preserve ordinary OAuth params: ${JSON.stringify(store, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  assertCacheBustedRemoteEntryBoundaries(network);
  assertAllRemoteHmrNetwork(network);
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Webpack production-hijack host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}${hostHmrPath}`)) {
    throw new Error(`Webpack production-hijack opened a direct browser-origin HMR socket: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${hostUrl.replace("http://", "ws://")}/ws?scope=host-app`)) {
    throw new Error(`Webpack production-hijack same-origin app WebSocket did not stay on the browser origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === `${backendUrl.replace("http://", "ws://")}/socket?scope=host`)) {
    throw new Error(`Webpack production-hijack backend WebSocket did not stay direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !network.some(
      (event) => event.method === "Network.responseReceived" && event.url.includes(remoteAliasPaths.remote) && event.url.includes("remoteEntry.js") && event.status === 200
    )
  ) {
    throw new Error(`Webpack production-hijack remoteEntry.js did not load from the configured alias: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackCdnRemotes &&
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.url.startsWith(`${cdnUrl}${remoteAliasPaths.remote}/`) &&
        event.url.includes("remoteEntry.js") &&
        event.status === 200
    )
  ) {
    throw new Error(`Webpack production-hijack remoteEntry.js did not load from the CDN alias origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackCdnRemotes &&
    network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.url.startsWith(`${hostUrl}${remoteAliasPaths.remote}/`) &&
        event.url.includes("remoteEntry.js")
    )
  ) {
    throw new Error(`Webpack production-hijack CDN run still loaded a remoteEntry.js from the host alias origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (productionHijackCredentialRemotes) {
    const credentialedRemoteEntryNames = [
      ["remote", remoteAliasPaths.remote],
      ["widget", remoteAliasPaths.widget],
      ["vanilla", remoteAliasPaths.vanilla],
      ["vue", remoteAliasPaths.vue],
      ["svelte", remoteAliasPaths.svelte],
    ];
    for (const [name, aliasPath] of credentialedRemoteEntryNames) {
      const response = network.find(
        (event) =>
          event.method === "Network.responseReceived" &&
          event.url.includes(aliasPath) &&
          event.url.includes("remoteEntry.js") &&
          event.url.includes("mf-credentials=required") &&
          event.status === 200
      );
      if (!response) {
        throw new Error(`Webpack production-hijack ${name} credentialed remoteEntry did not load: ${JSON.stringify(network, null, 2)}`);
      }
    }
  }
  if (
    !productionHijackAliasRemotes &&
    !network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}/remoteEntry.js`) && event.status === 200)
  ) {
    throw new Error(`Webpack production-hijack remoteEntry.js did not load from remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.url.startsWith(`${remoteRuntimeAssetBaseUrl()}/`) &&
        event.url.includes("hot-update")
    )
  ) {
    throw new Error(
      `Webpack production-hijack remote hot-update assets did not load from the configured runtime public path: ${JSON.stringify(
        network,
        null,
        2
      )}`
    );
  }
  if (
    !productionHijackAliasRemotes &&
    !network.some((event) => event.method === "Network.responseReceived" && event.url.includes(`:${remotePort}`) && event.url.includes("hot-update"))
  ) {
    throw new Error(`Webpack production-hijack remote hot-update assets did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.url === `${remoteRuntimeAssetBaseUrl()}/remote-lazy-asset-panel.remote-bundle.js` &&
        event.status === 200
    )
  ) {
    throw new Error(`Webpack production-hijack remote lazy chunk did not load from the runtime public path: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !network.some(
      (event) =>
        event.method === "Network.responseReceived" &&
        event.url === `${remoteRuntimeAssetBaseUrl()}/assets/remote-lazy-asset.svg` &&
        event.status === 200
    )
  ) {
    throw new Error(`Webpack production-hijack remote lazy SVG did not load from the runtime public path: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !productionHijackAliasRemotes &&
    !network.some((event) => event.method === "Network.responseReceived" && event.url === `${remoteAssetBaseUrl()}/remote-lazy-asset-panel.remote-bundle.js` && event.status === 200)
  ) {
    throw new Error(`Webpack production-hijack remote lazy chunk did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    !productionHijackAliasRemotes &&
    !network.some((event) => event.method === "Network.responseReceived" && event.url === `${remoteAssetBaseUrl()}/assets/remote-lazy-asset.svg` && event.status === 200)
  ) {
    throw new Error(`Webpack production-hijack remote lazy SVG did not load from the remote origin: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    !network.some((event) => event.method === "Network.webSocketCreated" && event.url === `ws://127.0.0.1:${remotePort}/ws`)
  ) {
    throw new Error(`Webpack production-hijack aliased remote HMR socket did not stay direct on the remote port: ${JSON.stringify(network, null, 2)}`);
  }
  if (
    productionHijackAliasRemotes &&
    network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes("desktop.enhancelabs.ai") && event.url.endsWith("/ws"))
  ) {
    throw new Error(`Webpack production-hijack aliased remote HMR socket was bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  const failedNetworkEvents = network.filter(
    (event) =>
      event.method === "Network.loadingFailed" &&
      !isExpectedLoadingFailure(event) &&
      !isExpectedObsoleteHotUpdateAbort(event, network)
  );
  if (failedNetworkEvents.length > 0) {
    throw new Error(
      `Webpack production-hijack had failed host/remote/backend network events: ${JSON.stringify(failedNetworkEvents, null, 2)}`
    );
  }

  const isolation = assertProductionHijackIsolationHeaders(page.events);
  const aliasCredentialSummary = productionHijackCredentialRemotes ? await fetchAliasCredentialSummary() : null;
  if (aliasCredentialSummary) assertAliasCredentialSummary(aliasCredentialSummary);

  console.log(
    JSON.stringify(
      {
        aliasCredentialSummary,
        backendUrl,
        backendCorsControl,
        browserPort,
        cdnPort,
        cdnUrl,
        editableHostAliasControls,
        hostCredentialCookie,
        hostDevUrl,
        hostPort,
        hostUrl,
        isolation,
        network,
        productionHijackAliasRemotes,
        productionHijackAllRemoteHmr,
        productionHijackCacheBustedRemotes,
        productionHijackCacheSeed,
        productionHijackCdnRemotes,
        productionHijackImportMapRuntime,
        productionHijackRuntimePublicPath,
        productionHijackRecoverStatusPageBeforeHmr,
        productionHijackStaleRemoteEntrySri,
        rawHostCoep,
        rawHostCoop,
        rawHostCsp,
        remoteAliasPaths,
        remoteRuntimeAssetBaseUrl: remoteRuntimeAssetBaseUrl(),
        remoteEntryControlAfter,
        remoteEntryControlBefore,
        remoteEntryStatus: remoteEntryControlBefore.status,
        remotePort,
        preOauthStore: { contextPills: preOauthStore.contextPills.length },
        runtime,
        store: { contextPills: store.contextPills.length },
      },
      null,
      2
    )
  );
} finally {
  restoreHostSource();
  restoreRemoteSource();
  restoreAllRemoteSources();
  page.close();
}
