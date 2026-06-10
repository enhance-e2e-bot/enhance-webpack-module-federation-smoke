import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const browserPort = process.env.BROWSER_PORT ?? process.env.HOST_URL_PORT ?? process.env.HOST_PORT ?? "4577";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/runtime-mf-host-hmr";
const hostPort = process.env.HOST_PORT ?? "4577";
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const remotePort = process.env.REMOTE_PORT ?? "4578";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remoteEntryUrl = process.env.RUNTIME_REMOTE_ENTRY_URL ?? `${originFor("http", "127.0.0.1", remotePort)}/remoteEntry.js`;
const widgetPort = process.env.WIDGET_PORT ?? "4579";
const widgetHmrHost = process.env.WIDGET_HMR_HOST;
const widgetEntryUrl = process.env.RUNTIME_WIDGET_ENTRY_URL ?? `${originFor("http", "127.0.0.1", widgetPort)}/remoteEntry.js`;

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

const hostOrigins = [...loopbackOrigins("http", browserPort), ...loopbackOrigins("http", hostPort)];
const remoteOrigins = [...loopbackOrigins("http", remotePort), ...loopbackOrigins("http", widgetPort)];
const backendOrigins = loopbackOrigins("http", backendPort);
const websocketOrigins = [
  ...loopbackOrigins("ws", hostPort),
  ...(hostHmrHost ? [originFor("ws", hostHmrHost, hostPort)] : []),
  ...loopbackOrigins("ws", remotePort),
  ...(remoteHmrHost ? [originFor("ws", remoteHmrHost, remotePort)] : []),
  ...loopbackOrigins("ws", widgetPort),
  ...(widgetHmrHost ? [originFor("ws", widgetHmrHost, widgetPort)] : []),
  ...loopbackOrigins("ws", backendPort),
];
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-eval' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
  `connect-src 'self' ${hostOrigins.join(" ")} ${remoteOrigins.join(" ")} ${backendOrigins.join(" ")} ${websocketOrigins.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${remoteOrigins.join(" ")}`,
  "font-src 'self' data:",
  `frame-src 'self' ${backendOrigins.join(" ")}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

export default {
  mode: isProductionStaticBuild ? "production" : "development",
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
    webSocketServer: {
      options: {
        path: hostHmrPath,
      },
      type: "ws",
    },
  },
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./runtime-host/src/index.jsx",
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.jsx?$/,
        use: {
          loader: "babel-loader",
          options: { presets: [["@babel/preset-react", { runtime: "automatic" }]] },
        },
      },
      { test: /\.css$/, use: ["style-loader", "css-loader"] },
    ],
  },
  output: {
    clean: true,
    filename: isProductionStaticBuild ? "[name].[contenthash:8].runtime-host-bundle.js" : "runtime-host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "runtimeHost",
  },
  plugins: [
    new HtmlWebpackPlugin({ template: "./runtime-host/public/index.html" }),
    new webpack.DefinePlugin({
      "window.__MF_BACKEND_ORIGIN__": JSON.stringify(originFor("http", "localhost", backendPort)),
      "window.__MF_REMOTE_ENTRY_URL__": JSON.stringify(remoteEntryUrl),
      "window.__MF_WIDGET_ENTRY_URL__": JSON.stringify(widgetEntryUrl),
    }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
