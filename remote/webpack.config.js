import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remoteExposeMode = process.env.REMOTE_EXPOSE_MODE ?? "normal";
const strictReact18 = process.env.REMOTE_STRICT_REACT_18 === "1";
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
  function readRuntimeRemoteEntry(scope) {
    const remote = window.__MF_RUNTIME_CONFIG__ && window.__MF_RUNTIME_CONFIG__.remotes && window.__MF_RUNTIME_CONFIG__.remotes[scope];
    if (typeof remote === "string") return remote;
    if (remote && typeof remote.entry === "string") return remote.entry;
    return "";
  }`;
const dynamicWidget = `promise new Promise((resolve, reject) => {
  const params = new URLSearchParams(window.location.search);
  ${dynamicRemoteEntryResolver}
  const remoteEntryUrl = resolveDynamicRemoteEntryUrl(window.__MF_WIDGET_URL__ || params.get("widget") || readRuntimeRemoteEntry("widgetFederation"), "http://localhost:${widgetPort}");
  window.__mfWidgetLoads = window.__mfWidgetLoads || [];
  window.__mfWidgetLoads.push({ status: "loading", url: remoteEntryUrl, at: Date.now() });
  const existing = document.querySelector("script[data-dynamic-federation-remote='widgetFederation'][src='" + remoteEntryUrl + "']");
  function resolveContainer() {
    const container = window.widgetFederation;
    if (!container) {
      window.__mfWidgetLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
      reject(new Error("widget container missing " + remoteEntryUrl));
      return;
    }
    window.__mfWidgetLoads.push({ status: "loaded", url: remoteEntryUrl, at: Date.now() });
    resolve({
      get: (request) => container.get(request),
      init: (shareScope) => {
        if (!container.__enhanceMfInit) container.__enhanceMfInit = container.init(shareScope);
        return container.__enhanceMfInit;
      },
    });
  }
  if (existing) {
    existing.addEventListener("load", resolveContainer, { once: true });
    existing.addEventListener("error", () => reject(new Error("widget remoteEntry load failed " + remoteEntryUrl)), { once: true });
    if (window.widgetFederation) resolveContainer();
    return;
  }
  const script = document.createElement("script");
  script.src = remoteEntryUrl;
  script.async = true;
  script.dataset.dynamicFederationRemote = "widgetFederation";
  script.onload = resolveContainer;
  script.onerror = () => {
    window.__mfWidgetLoads.push({ status: "error", url: remoteEntryUrl, at: Date.now() });
    reject(new Error("widget remoteEntry load failed " + remoteEntryUrl));
  };
  document.head.appendChild(script);
})`;

export default {
  mode: "development",
  devtool: "eval-source-map",
  entry: "./remote/src/index.jsx",
  output: {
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
    },
    historyApiFallback: true,
    hot: true,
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
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "remoteFederation",
      filename: "remoteEntry.js",
      exposes,
      remotes: {
        widgetFederation: dynamicWidget,
      },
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
    }),
    new HtmlWebpackPlugin({ template: "./remote/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
