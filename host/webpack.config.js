import HtmlWebpackPlugin from "html-webpack-plugin";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/mf-host-hmr";
const hostPort = process.env.HOST_PORT ?? "4577";
const remotePort = process.env.REMOTE_PORT ?? "4578";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remoteRuntimeHost = process.env.REMOTE_RUNTIME_HOST ?? "127.0.0.1";
const widgetPort = process.env.WIDGET_PORT ?? "4579";
const widgetHmrHost = process.env.WIDGET_HMR_HOST;
const widgetRuntimeHost = process.env.WIDGET_RUNTIME_HOST ?? "127.0.0.1";
const vanillaPort = process.env.VANILLA_PORT ?? "4580";
const vanillaHmrHost = process.env.VANILLA_HMR_HOST;
const vanillaRuntimeHost = process.env.VANILLA_RUNTIME_HOST ?? "127.0.0.1";
const vuePort = process.env.VUE_PORT ?? "4581";
const vueHmrHost = process.env.VUE_HMR_HOST;
const vueRuntimeHost = process.env.VUE_RUNTIME_HOST ?? "127.0.0.1";
const sveltePort = process.env.SVELTE_PORT ?? "4582";
const svelteHmrHost = process.env.SVELTE_HMR_HOST;
const svelteRuntimeHost = process.env.SVELTE_RUNTIME_HOST ?? "127.0.0.1";
const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
const hostIpv6CspSchemes = process.env.HOST_IPV6_CSP_SCHEMES === "1";
const runtimeConfigDelivery = process.env.RUNTIME_CONFIG_DELIVERY ?? "script";
const runtimeConfigJsonMode = process.env.RUNTIME_CONFIG_JSON_MODE ?? "ok";
const runtimeConfigJsonDelayMs = Number(process.env.RUNTIME_CONFIG_JSON_DELAY_MS ?? "0");
let runtimeConfigJsonVariant = process.env.RUNTIME_CONFIG_JSON_VARIANT ?? "default";
const { ModuleFederationPlugin } = webpack.container;

function formatUrlHost(host) {
  if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
  return host;
}

function originFor(protocol, host, port) {
  return `${protocol}://${formatUrlHost(host)}:${port}`;
}

function loopbackOrigins(protocol, port) {
  return [originFor(protocol, "localhost", port), originFor(protocol, "127.0.0.1", port), originFor(protocol, "::1", port)];
}

const hostOrigins = loopbackOrigins("http", hostPort);
const remoteOrigins = [
  ...loopbackOrigins("http", remotePort),
  ...loopbackOrigins("http", widgetPort),
  ...loopbackOrigins("http", vanillaPort),
  ...loopbackOrigins("http", vuePort),
  ...loopbackOrigins("http", sveltePort),
];
const backendOrigins = loopbackOrigins("http", backendPort);
const httpSchemeSources = hostIpv6CspSchemes ? ["http:"] : [];
const websocketSchemeSources = hostIpv6CspSchemes ? ["ws:"] : [];
const websocketOrigins = [
  ...loopbackOrigins("ws", hostPort),
  ...(hostHmrHost ? [originFor("ws", hostHmrHost, hostPort)] : []),
  ...loopbackOrigins("ws", remotePort),
  ...(remoteHmrHost ? [originFor("ws", remoteHmrHost, remotePort)] : []),
  ...loopbackOrigins("ws", widgetPort),
  ...(widgetHmrHost ? [originFor("ws", widgetHmrHost, widgetPort)] : []),
  ...loopbackOrigins("ws", vanillaPort),
  ...(vanillaHmrHost ? [originFor("ws", vanillaHmrHost, vanillaPort)] : []),
  ...loopbackOrigins("ws", vuePort),
  ...(vueHmrHost ? [originFor("ws", vueHmrHost, vuePort)] : []),
  ...loopbackOrigins("ws", sveltePort),
  ...(svelteHmrHost ? [originFor("ws", svelteHmrHost, sveltePort)] : []),
  ...loopbackOrigins("ws", backendPort),
];
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-eval' 'unsafe-inline' ${remoteOrigins.join(" ")} ${httpSchemeSources.join(" ")}`,
  `connect-src 'self' ${hostOrigins.join(" ")} ${remoteOrigins.join(" ")} ${backendOrigins.join(" ")} ${websocketOrigins.join(" ")} ${httpSchemeSources.join(" ")} ${websocketSchemeSources.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${remoteOrigins.join(" ")} ${httpSchemeSources.join(" ")}`,
  "font-src 'self' data:",
  `frame-src 'self' ${backendOrigins.join(" ")} http://127.0.0.1:${vanillaPort} ${originFor("http", "::1", vanillaPort)} ${httpSchemeSources.join(" ")}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");
const runtimeConfigSecret = "runtime-config-secret-federation-durable";
const asyncRuntimeConfigSecret = "async-runtime-config-secret-federation-durable";
const runtimeConfigFailureSecret = "runtime-config-failure-secret-federation-durable";
const runtimeConfig = {
  remotes: {
    remoteFederation: { entry: `${originFor("http", remoteRuntimeHost, remotePort)}/remoteEntry.js` },
    svelteFederation: { entry: `${originFor("http", svelteRuntimeHost, sveltePort)}/remoteEntry.js` },
    vanillaFederation: {
      entry: `${originFor("http", vanillaRuntimeHost, vanillaPort)}${vanillaPathPrefix}/remoteEntry.js`,
    },
    vueFederation: { entry: `${originFor("http", vueRuntimeHost, vuePort)}/remoteEntry.js` },
    widgetFederation: { entry: `${originFor("http", widgetRuntimeHost, widgetPort)}/remoteEntry.js` },
  },
  secretSentinel: runtimeConfigSecret,
  source: "host-runtime-config-script",
};
const asyncRuntimeConfig = {
  ...runtimeConfig,
  asyncSecretSentinel: asyncRuntimeConfigSecret,
  source: "host-runtime-config-json",
};
const cacheBustedRuntimeConfig = {
  ...asyncRuntimeConfig,
  remotes: {
    remoteFederation: { entry: `${originFor("http", remoteRuntimeHost, remotePort)}/remoteEntry.js?runtime-config=changed-remote` },
    svelteFederation: { entry: `${originFor("http", svelteRuntimeHost, sveltePort)}/remoteEntry.js?runtime-config=changed-svelte` },
    vanillaFederation: {
      entry: `${originFor("http", vanillaRuntimeHost, vanillaPort)}${vanillaPathPrefix}/remoteEntry.js?runtime-config=changed-vanilla`,
    },
    vueFederation: { entry: `${originFor("http", vueRuntimeHost, vuePort)}/remoteEntry.js?runtime-config=changed-vue` },
    widgetFederation: { entry: `${originFor("http", widgetRuntimeHost, widgetPort)}/remoteEntry.js?runtime-config=changed-widget` },
  },
  source: "host-runtime-config-json-cache-busted",
};
const missingWidgetRuntimeConfig = {
  ...asyncRuntimeConfig,
  remotes: {
    ...asyncRuntimeConfig.remotes,
    widgetFederation: { entry: `${originFor("http", widgetRuntimeHost, widgetPort)}/missing/remoteEntry.js?runtime-config=missing-widget` },
  },
  source: "host-runtime-config-json-missing-widget",
};
const missingRemotesRuntimeConfig = {
  ...asyncRuntimeConfig,
  remotes: {
    remoteFederation: { entry: `${originFor("http", remoteRuntimeHost, remotePort)}/missing/remoteEntry.js?runtime-config=missing-remote` },
    svelteFederation: { entry: `${originFor("http", svelteRuntimeHost, sveltePort)}/missing/remoteEntry.js?runtime-config=missing-svelte` },
    vanillaFederation: {
      entry: `${originFor("http", vanillaRuntimeHost, vanillaPort)}${vanillaPathPrefix}/missing/remoteEntry.js?runtime-config=missing-vanilla`,
    },
    vueFederation: { entry: `${originFor("http", vueRuntimeHost, vuePort)}/missing/remoteEntry.js?runtime-config=missing-vue` },
    widgetFederation: { entry: `${originFor("http", widgetRuntimeHost, widgetPort)}/remoteEntry.js?runtime-config=unused-widget` },
  },
  source: "host-runtime-config-json-missing-remotes",
};
const runtimeConfigEndpoint = "/mf-runtime-config.json";
const runtimeConfigScript =
  runtimeConfigDelivery === "async-json"
    ? `window.__MF_BACKEND_ORIGIN__ = ${JSON.stringify(originFor("http", "localhost", backendPort))};\nwindow.__MF_RUNTIME_CONFIG__ = { source: "host-runtime-config-endpoint", pending: true };\nwindow.__MF_RUNTIME_CONFIG_ENDPOINT__ = ${JSON.stringify(runtimeConfigEndpoint)};\n`
    : `window.__MF_BACKEND_ORIGIN__ = ${JSON.stringify(originFor("http", "localhost", backendPort))};\nwindow.__MF_RUNTIME_CONFIG__ = ${JSON.stringify(runtimeConfig, null, 2)};\n`;
const runtimeConfigFailureJson = JSON.stringify(
  {
    error: "runtime config request failed",
    secretSentinel: runtimeConfigFailureSecret,
    source: "host-runtime-config-json-error",
  },
  null,
  2
);
const runtimeConfigVariants = {
  "cache-busted": cacheBustedRuntimeConfig,
  default: asyncRuntimeConfig,
  "missing-remotes": missingRemotesRuntimeConfig,
  "missing-widget": missingWidgetRuntimeConfig,
};

function activeRuntimeConfigJson() {
  const config = runtimeConfigVariants[runtimeConfigJsonVariant];
  if (!config) throw new Error(`Unknown runtime config variant ${runtimeConfigJsonVariant}`);
  return JSON.stringify(config, null, 2);
}

function writeRuntimeConfigControlResponse(response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ mode: runtimeConfigJsonMode, variant: runtimeConfigJsonVariant }));
}

const dynamicRemoteEntryResolver = `function resolveDynamicRemoteEntryUrl(value, defaultBase) {
    const raw = (value || defaultBase).trim().replace(/\\/$/, "");
    const url = new URL(raw, window.location.href);
    if (url.pathname.endsWith("/remoteEntry.js")) return url.toString();
    url.pathname = url.pathname.replace(/\\/$/, "") + "/remoteEntry.js";
    return url.toString();
  }
  async function readRuntimeConfig() {
    if (window.__MF_RUNTIME_CONFIG__ && window.__MF_RUNTIME_CONFIG__.remotes) return window.__MF_RUNTIME_CONFIG__;
    if (!window.__MF_RUNTIME_CONFIG_ENDPOINT__) return window.__MF_RUNTIME_CONFIG__ || null;
    if (!window.__MF_RUNTIME_CONFIG_PROMISE__) {
      window.__MF_RUNTIME_CONFIG_PROMISE__ = fetch(window.__MF_RUNTIME_CONFIG_ENDPOINT__, { credentials: "same-origin" }).then((response) => {
        if (!response.ok) throw new Error("runtime config request failed " + response.status);
        return response.json();
      }).then((config) => {
        window.__MF_RUNTIME_CONFIG__ = config;
        window.__MF_RUNTIME_CONFIG_RESOLVED_AT__ = Date.now();
        return config;
      });
    }
    return await window.__MF_RUNTIME_CONFIG_PROMISE__;
  }
  async function readRuntimeRemoteEntry(scope) {
    const config = await readRuntimeConfig();
    const remote = config && config.remotes && config.remotes[scope];
    if (typeof remote === "string") return remote;
    if (remote && typeof remote.entry === "string") return remote.entry;
    return "";
  }
  function readRuntimeRemoteIntegrity(scope, paramName, globalName) {
    const config = window.__MF_RUNTIME_CONFIG__;
    const remote = config && config.remotes && config.remotes[scope];
    return window[globalName] || params.get(paramName) || (remote && typeof remote.integrity === "string" ? remote.integrity : "") || "";
  }
  function readRuntimeRemoteCrossOrigin(scope, paramName, globalName) {
    const config = window.__MF_RUNTIME_CONFIG__;
    const remote = config && config.remotes && config.remotes[scope];
    return window[globalName] || params.get(paramName) || (remote && typeof remote.crossOrigin === "string" ? remote.crossOrigin : "") || "";
  }
  function expectedRemoteEntryCrossOrigin(integrity, crossOrigin) {
    return crossOrigin || (integrity ? "anonymous" : "");
  }
  function applyRemoteEntryAttributes(script, integrity, crossOrigin) {
    if (integrity) script.integrity = integrity;
    const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(integrity, crossOrigin);
    if (expectedCrossOrigin) script.crossOrigin = expectedCrossOrigin;
  }`;
const dynamicRemote = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  Promise.resolve().then(async () => {
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_REMOTE_URL__ || params.get("remote") || await readRuntimeRemoteEntry("remoteFederation"), "http://localhost:${remotePort}");
  const remoteEntryIntegrity = readRuntimeRemoteIntegrity("remoteFederation", "remoteIntegrity", "__MF_REMOTE_INTEGRITY__");
  const remoteEntryCrossOrigin = readRuntimeRemoteCrossOrigin("remoteFederation", "remoteCrossOrigin", "__MF_REMOTE_CROSS_ORIGIN__");
  const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(remoteEntryIntegrity, remoteEntryCrossOrigin);
  window.__mfRemoteLoads = window.__mfRemoteLoads || [];
  window.__mfRemoteLoads.push({ status: "loading", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='remoteFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.remoteFederation;
    if (!container) {
      const missing = { status: "missing-container", url: remoteEntryUrl, at: Date.now() };
      window.__mfRemoteLoads.push(missing);
      reject(new Error("remote container missing " + remoteEntryUrl));
      return;
    }
    window.__mfRemoteLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    resolve({
      get: (request) => container.get(request),
      init: (shareScope) => {
        if (!container.__enhanceMfInit) container.__enhanceMfInit = container.init(shareScope);
        return container.__enhanceMfInit;
      },
    });
  }
  if (existing) {
    if (remoteEntryIntegrity && existing.integrity !== remoteEntryIntegrity) {
      reject(new Error("remoteEntry integrity mismatch " + remoteEntryUrl));
      return;
    }
    if (expectedCrossOrigin && existing.crossOrigin !== expectedCrossOrigin) {
      reject(new Error("remoteEntry crossOrigin mismatch " + remoteEntryUrl));
      return;
    }
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.remoteFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  applyRemoteEntryAttributes(script, remoteEntryIntegrity, remoteEntryCrossOrigin);
  script.async = true;
  script.src = remoteEntryUrl;
  script.dataset.dynamicFederationRemote = "remoteFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfRemoteLoads.push({ status: "error", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    reject(new Error("remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
  }).catch(reject);
})`;
const dynamicVanilla = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  Promise.resolve().then(async () => {
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_VANILLA_URL__ || params.get("vanilla") || await readRuntimeRemoteEntry("vanillaFederation"), "http://localhost:${vanillaPort}${vanillaPathPrefix}");
  const remoteEntryIntegrity = readRuntimeRemoteIntegrity("vanillaFederation", "vanillaIntegrity", "__MF_VANILLA_INTEGRITY__");
  const remoteEntryCrossOrigin = readRuntimeRemoteCrossOrigin("vanillaFederation", "vanillaCrossOrigin", "__MF_VANILLA_CROSS_ORIGIN__");
  const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(remoteEntryIntegrity, remoteEntryCrossOrigin);
  window.__mfVanillaLoads = window.__mfVanillaLoads || [];
  window.__mfVanillaLoads.push({ status: "loading", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='vanillaFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.vanillaFederation;
    if (!container) {
      window.__mfVanillaLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
      reject(new Error("vanilla container missing " + remoteEntryUrl));
      return;
    }
    window.__mfVanillaLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    resolve({
      get: (request) => container.get(request),
      init: (shareScope) => {
        if (!container.__enhanceMfInit) container.__enhanceMfInit = container.init(shareScope);
        return container.__enhanceMfInit;
      },
    });
  }
  if (existing) {
    if (remoteEntryIntegrity && existing.integrity !== remoteEntryIntegrity) {
      reject(new Error("vanilla remoteEntry integrity mismatch " + remoteEntryUrl));
      return;
    }
    if (expectedCrossOrigin && existing.crossOrigin !== expectedCrossOrigin) {
      reject(new Error("vanilla remoteEntry crossOrigin mismatch " + remoteEntryUrl));
      return;
    }
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("vanilla remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.vanillaFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  applyRemoteEntryAttributes(script, remoteEntryIntegrity, remoteEntryCrossOrigin);
  script.async = true;
  script.src = remoteEntryUrl;
  script.dataset.dynamicFederationRemote = "vanillaFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfVanillaLoads.push({ status: "error", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    reject(new Error("vanilla remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
  }).catch(reject);
})`;
const dynamicVue = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  Promise.resolve().then(async () => {
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_VUE_URL__ || params.get("vue") || await readRuntimeRemoteEntry("vueFederation"), "http://localhost:${vuePort}");
  const remoteEntryIntegrity = readRuntimeRemoteIntegrity("vueFederation", "vueIntegrity", "__MF_VUE_INTEGRITY__");
  const remoteEntryCrossOrigin = readRuntimeRemoteCrossOrigin("vueFederation", "vueCrossOrigin", "__MF_VUE_CROSS_ORIGIN__");
  const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(remoteEntryIntegrity, remoteEntryCrossOrigin);
  window.__mfVueLoads = window.__mfVueLoads || [];
  window.__mfVueLoads.push({ status: "loading", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='vueFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.vueFederation;
    if (!container) {
      window.__mfVueLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
      reject(new Error("vue container missing " + remoteEntryUrl));
      return;
    }
    window.__mfVueLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    resolve({
      get: (request) => container.get(request),
      init: (shareScope) => {
        if (!container.__enhanceMfInit) container.__enhanceMfInit = container.init(shareScope);
        return container.__enhanceMfInit;
      },
    });
  }
  if (existing) {
    if (remoteEntryIntegrity && existing.integrity !== remoteEntryIntegrity) {
      reject(new Error("vue remoteEntry integrity mismatch " + remoteEntryUrl));
      return;
    }
    if (expectedCrossOrigin && existing.crossOrigin !== expectedCrossOrigin) {
      reject(new Error("vue remoteEntry crossOrigin mismatch " + remoteEntryUrl));
      return;
    }
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("vue remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.vueFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  applyRemoteEntryAttributes(script, remoteEntryIntegrity, remoteEntryCrossOrigin);
  script.async = true;
  script.src = remoteEntryUrl;
  script.dataset.dynamicFederationRemote = "vueFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfVueLoads.push({ status: "error", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    reject(new Error("vue remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
  }).catch(reject);
})`;
const dynamicSvelte = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  Promise.resolve().then(async () => {
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_SVELTE_URL__ || params.get("svelte") || await readRuntimeRemoteEntry("svelteFederation"), "http://localhost:${sveltePort}");
  const remoteEntryIntegrity = readRuntimeRemoteIntegrity("svelteFederation", "svelteIntegrity", "__MF_SVELTE_INTEGRITY__");
  const remoteEntryCrossOrigin = readRuntimeRemoteCrossOrigin("svelteFederation", "svelteCrossOrigin", "__MF_SVELTE_CROSS_ORIGIN__");
  const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(remoteEntryIntegrity, remoteEntryCrossOrigin);
  window.__mfSvelteLoads = window.__mfSvelteLoads || [];
  window.__mfSvelteLoads.push({ status: "loading", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='svelteFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.svelteFederation;
    if (!container) {
      window.__mfSvelteLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
      reject(new Error("svelte container missing " + remoteEntryUrl));
      return;
    }
    window.__mfSvelteLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    resolve({
      get: (request) => container.get(request),
      init: (shareScope) => {
        if (!container.__enhanceMfInit) container.__enhanceMfInit = container.init(shareScope);
        return container.__enhanceMfInit;
      },
    });
  }
  if (existing) {
    if (remoteEntryIntegrity && existing.integrity !== remoteEntryIntegrity) {
      reject(new Error("svelte remoteEntry integrity mismatch " + remoteEntryUrl));
      return;
    }
    if (expectedCrossOrigin && existing.crossOrigin !== expectedCrossOrigin) {
      reject(new Error("svelte remoteEntry crossOrigin mismatch " + remoteEntryUrl));
      return;
    }
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("svelte remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.svelteFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  applyRemoteEntryAttributes(script, remoteEntryIntegrity, remoteEntryCrossOrigin);
  script.async = true;
  script.src = remoteEntryUrl;
  script.dataset.dynamicFederationRemote = "svelteFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfSvelteLoads.push({ status: "error", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    reject(new Error("svelte remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
  }).catch(reject);
})`;

function websocketFrame(payload) {
  const body = Buffer.from(payload);
  if (body.length > 125) throw new Error("Fixture websocket payload must stay small");
  return Buffer.concat([Buffer.from([0x81, body.length]), body]);
}

function installOriginCheckedAppSocket(devServer) {
  const server = devServer.server;
  if (!server || server.__enhanceMfAppSocketInstalled) return;
  server.__enhanceMfAppSocketInstalled = true;
  server.on("upgrade", (request, socket) => {
    const url = new URL(request.url || "/", `http://localhost:${hostPort}`);
    if (url.pathname !== "/ws") return;

    if (request.headers.origin !== `http://localhost:${hostPort}`) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const key = request.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    socket.on("error", (error) => {
      if (error.code === "EPIPE" || error.code === "ECONNRESET") return;
      throw error;
    });

    const accept = crypto
      .createHash("sha1")
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    const upgradeResponse = [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "",
      "",
    ].join("\r\n");
    const firstFrame = websocketFrame(
      JSON.stringify({
        message: "real host same-origin /ws app socket",
        origin: request.headers.origin,
        path: url.pathname,
      })
    );
    socket.write(Buffer.concat([Buffer.from(upgradeResponse), firstFrame]));
  });
}

function installRuntimeConfigScript(devServer) {
  if (!devServer.app || devServer.app.__enhanceMfRuntimeConfigInstalled) return;
  devServer.app.__enhanceMfRuntimeConfigInstalled = true;
  devServer.app.get("/mf-runtime-config-control", (_request, response) => {
    writeRuntimeConfigControlResponse(response);
  });
  devServer.app.post("/mf-runtime-config-control", (request, response) => {
    const url = new URL(request.url || "/", `http://localhost:${hostPort}`);
    const variant = url.searchParams.get("variant") || "";
    if (!Object.hasOwn(runtimeConfigVariants, variant)) {
      response.statusCode = 400;
      response.end(`Unknown runtime config variant ${variant}`);
      return;
    }
    runtimeConfigJsonVariant = variant;
    writeRuntimeConfigControlResponse(response);
  });
  devServer.app.get("/mf-runtime-config.js", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/javascript");
    response.end(runtimeConfigScript);
  });
  devServer.app.get(runtimeConfigEndpoint, (_request, response) => {
    const send = () => {
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Content-Type", "application/json");
      if (runtimeConfigJsonMode === "error") {
        response.statusCode = 500;
        response.end(runtimeConfigFailureJson);
        return;
      }
      if (runtimeConfigJsonMode === "invalid") {
        response.end('{"source":"host-runtime-config-json-invalid",');
        return;
      }
      response.end(activeRuntimeConfigJson());
    };
    if (runtimeConfigJsonDelayMs > 0) setTimeout(send, runtimeConfigJsonDelayMs);
    else send();
  });
}

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./host/src/index.jsx",
  output: {
    clean: true,
    filename: "host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(hostHmrHost ? { hostname: hostHmrHost } : {}),
        pathname: hostHmrPath,
      },
    },
    headers: {
      "Content-Security-Policy": contentSecurityPolicy,
    },
    historyApiFallback: true,
    hot: true,
    static: path.resolve(__dirname, "public"),
    setupMiddlewares: (middlewares, devServer) => {
      installRuntimeConfigScript(devServer);
      installOriginCheckedAppSocket(devServer);
      return middlewares;
    },
    webSocketServer: {
      options: {
        path: hostHmrPath,
      },
      type: "ws",
    },
  },
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: { presets: [["@babel/preset-react", { runtime: "automatic" }]] },
        },
      },
      { test: /\.css$/, use: ["style-loader", "css-loader"] },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "hostFederation",
      remotes: {
        remoteFederation: dynamicRemote,
        vanillaFederation: dynamicVanilla,
        vueFederation: dynamicVue,
        svelteFederation: dynamicSvelte,
      },
      shared: {
        react: { singleton: true, requiredVersion: false },
        "react-dom": { singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
      "process.env.MF_HOST_PORT": JSON.stringify(hostPort),
      "process.env.MF_REMOTE_PORT": JSON.stringify(remotePort),
      "process.env.MF_VANILLA_PORT": JSON.stringify(vanillaPort),
      "process.env.MF_VANILLA_PATH_PREFIX": JSON.stringify(vanillaPathPrefix),
      "process.env.MF_VUE_PORT": JSON.stringify(vuePort),
      "process.env.MF_SVELTE_PORT": JSON.stringify(sveltePort),
    }),
    new HtmlWebpackPlugin({ template: "./host/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
