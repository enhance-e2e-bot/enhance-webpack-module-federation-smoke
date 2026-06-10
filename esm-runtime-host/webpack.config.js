import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/esm-runtime-vite-host-hmr";
const hostPort = process.env.HOST_PORT ?? "4577";
const isProductionStatic = process.env.ESM_RUNTIME_PRODUCTION_STATIC === "1" || process.env.WEBPACK_PRODUCTION_STATIC === "1";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remotePort = process.env.REMOTE_PORT ?? "4578";

function formatUrlHost(host) {
  if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
  return host;
}

function originFor(protocol, host, port) {
  return `${protocol}://${formatUrlHost(host)}:${port}`;
}

function loopbackOrigins(protocol, port) {
  return [originFor(protocol, "localhost", port), originFor(protocol, "127.0.0.1", port)];
}

const hostOrigins = loopbackOrigins("http", hostPort);
const remoteOrigins = loopbackOrigins("http", remotePort);
const backendOrigins = loopbackOrigins("http", backendPort);
const websocketOrigins = [
  ...loopbackOrigins("ws", hostPort),
  ...(hostHmrHost ? [originFor("ws", hostHmrHost, hostPort)] : []),
  ...loopbackOrigins("ws", remotePort),
  ...(remoteHmrHost ? [originFor("ws", remoteHmrHost, remotePort)] : []),
  ...loopbackOrigins("ws", backendPort),
];
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-eval' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
  `connect-src 'self' ${hostOrigins.join(" ")} ${remoteOrigins.join(" ")} ${backendOrigins.join(" ")} ${websocketOrigins.join(" ")}`,
  `style-src 'self' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
  `img-src 'self' data: ${remoteOrigins.join(" ")}`,
  "font-src 'self' data:",
  `frame-src 'self' ${backendOrigins.join(" ")}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

export default {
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
  devtool: isProductionStatic ? false : "eval-source-map",
  entry: "./esm-runtime-host/src/index.jsx",
  mode: isProductionStatic ? "production" : "development",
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
    filename: "esm-runtime-host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "esmRuntimeHost",
  },
  plugins: [
    new HtmlWebpackPlugin({ template: "./esm-runtime-host/public/index.html" }),
    new webpack.DefinePlugin({
      "window.__MF_BACKEND_ORIGIN__": JSON.stringify(originFor("http", "localhost", backendPort)),
      "window.__MF_VITE_REMOTE_ENTRY_URL__": JSON.stringify(`${originFor("http", "127.0.0.1", remotePort)}/remoteEntry.js`),
    }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
