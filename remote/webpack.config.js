import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import { addPublicPathAliasMiddleware } from "../dev-server-public-path-alias.js";
import { devServerResourceIsolationHeaders } from "../dev-server-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const remoteChunkFilename = isProductionStaticBuild ? "[name].[contenthash:8].remote-bundle.js" : "[name].remote-bundle.js";
const remoteAssetFilename = isProductionStaticBuild ? "assets/[name].[contenthash:8][ext]" : "assets/[name][ext]";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
let remoteLazyAssetChunkMode = process.env.REMOTE_LAZY_ASSET_CHUNK_MODE === "fail" ? "fail" : "ok";
const remotePublicPathAlias = process.env.REMOTE_PUBLIC_PATH_ALIAS;
const remoteRuntimePublicPathAlias =
  process.env.REMOTE_RUNTIME_PUBLIC_PATH_ALIAS ??
  (process.env.PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH === "1" ? "/cdn/runtime-public-remote-mf" : "");
const remoteExposeMode = process.env.REMOTE_EXPOSE_MODE ?? "normal";
const strictReact18 = process.env.REMOTE_STRICT_REACT_18 === "1";
const widgetLoaderMode = process.env.REMOTE_WIDGET_LOADER_MODE === "manual" ? "manual" : "federated";
const widgetPort = process.env.WIDGET_PORT ?? "4579";
const { ModuleFederationPlugin } = webpack.container;
const exposesByMode = {
  "missing-panel": { "./UnexpectedPanel": "./remote/src/RemotePanel.jsx" },
  "named-only": { "./RemotePanel": "./remote/src/RemotePanelNamedOnly.jsx" },
  normal: { "./RemotePanel": "./remote/src/RemotePanel.jsx" },
};
const exposes = exposesByMode[remoteExposeMode] ?? exposesByMode.normal;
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
const dynamicWidget = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  Promise.resolve().then(async () => {
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_WIDGET_URL__ || params.get("widget") || await readRuntimeRemoteEntry("widgetFederation"), "http://localhost:${widgetPort}");
  const remoteEntryIntegrity = readRuntimeRemoteIntegrity("widgetFederation", "widgetIntegrity", "__MF_WIDGET_INTEGRITY__");
  const remoteEntryCrossOrigin = readRuntimeRemoteCrossOrigin("widgetFederation", "widgetCrossOrigin", "__MF_WIDGET_CROSS_ORIGIN__");
  const expectedCrossOrigin = expectedRemoteEntryCrossOrigin(remoteEntryIntegrity, remoteEntryCrossOrigin);
  window.__mfWidgetLoads = window.__mfWidgetLoads || [];
  window.__mfWidgetLoads.push({ status: "loading", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='widgetFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.widgetFederation;
    if (!container) {
      window.__mfWidgetLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
      reject(new Error("widget container missing " + remoteEntryUrl));
      return;
    }
    window.__mfWidgetLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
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
      reject(new Error("widget remoteEntry integrity mismatch " + remoteEntryUrl));
      return;
    }
    if (expectedCrossOrigin && existing.crossOrigin !== expectedCrossOrigin) {
      reject(new Error("widget remoteEntry crossOrigin mismatch " + remoteEntryUrl));
      return;
    }
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("widget remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.widgetFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  applyRemoteEntryAttributes(script, remoteEntryIntegrity, remoteEntryCrossOrigin);
  script.async = true;
  script.src = remoteEntryUrl;
  script.dataset.dynamicFederationRemote = "widgetFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfWidgetLoads.push({ status: "error", url: remoteEntryUrl, integrity: remoteEntryIntegrity, crossOrigin: expectedCrossOrigin, at: Date.now() });
    reject(new Error("widget remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
  }).catch(reject);
})`;

function addRemoteLazyAssetChunkFailureMiddleware({ middlewares }) {
  middlewares.unshift({
    middleware(request, response, next) {
      const requestUrl = new URL(request.url || "/", "http://localhost");
      if (requestUrl.pathname === "/__mf-control/lazy-asset-chunk") {
        const mode = requestUrl.searchParams.get("mode");
        if (mode !== "ok" && mode !== "fail") {
          response.statusCode = 400;
          response.setHeader("Cache-Control", "no-store");
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify({ error: "mode must be ok or fail", mode: remoteLazyAssetChunkMode }));
          return;
        }

        remoteLazyAssetChunkMode = mode;
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ mode: remoteLazyAssetChunkMode }));
        return;
      }

      if (remoteLazyAssetChunkMode === "fail" && requestUrl.pathname === "/remote-lazy-asset-panel.remote-bundle.js") {
        response.statusCode = 404;
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Content-Type", "text/plain; charset=utf-8");
        response.end("remote lazy asset chunk missing");
        return;
      }

      next();
    },
    name: "remote-lazy-asset-chunk-failure",
  });
  return middlewares;
}

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./remote/src/index.jsx",
  output: {
    assetModuleFilename: remoteAssetFilename,
    chunkFilename: remoteChunkFilename,
    clean: true,
    filename: "remote-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "remoteFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(remoteHmrHost ? { hostname: remoteHmrHost } : {}),
      },
    },
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      ...devServerResourceIsolationHeaders(),
    },
    historyApiFallback: true,
    hot: true,
    setupMiddlewares: (middlewares) =>
      addPublicPathAliasMiddleware({
        aliasPath: remotePublicPathAlias,
        middlewares: addPublicPathAliasMiddleware({
          aliasPath: remoteRuntimePublicPathAlias,
          middlewares: addRemoteLazyAssetChunkFailureMiddleware({ middlewares }),
        }),
      }),
    static: path.resolve(__dirname, "public"),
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
      { test: /\.svg$/, type: "asset/resource" },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "remoteFederation",
      filename: "remoteEntry.js",
      exposes,
      remotes: widgetLoaderMode === "manual" ? {} : { widgetFederation: dynamicWidget },
      shared: {
        react: strictReact18
          ? { singleton: true, strictVersion: true, requiredVersion: "^18.2.0" }
          : { singleton: true, requiredVersion: false },
        "react-dom": strictReact18
          ? { singleton: true, strictVersion: true, requiredVersion: "^18.2.0" }
          : { singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
      "process.env.MF_WIDGET_PORT": JSON.stringify(widgetPort),
      "process.env.MF_WIDGET_LOADER_MODE": JSON.stringify(widgetLoaderMode),
    }),
    new HtmlWebpackPlugin({ template: "./remote/public/index.html" }),
  ],
  resolve: {
    alias:
      widgetLoaderMode === "manual"
        ? {
            "./RemoteWidgetBoundary.jsx$": path.resolve(__dirname, "src/RemoteManualWidgetBoundary.jsx"),
          }
        : {},
    extensions: [".js", ".jsx"],
  },
};
