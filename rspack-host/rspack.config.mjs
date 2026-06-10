import * as rspack from "@rspack/core";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/rspack-host-hmr";
const hostPort = process.env.HOST_PORT ?? "4577";
const isProduction = process.env.RSPACK_PRODUCTION_STATIC === "1";
const remotePort = process.env.REMOTE_PORT ?? "4578";
const remoteRuntimeHost = process.env.REMOTE_RUNTIME_HOST ?? "127.0.0.1";
const { ModuleFederationPlugin } = rspack.container;

function originFor(protocol, host, port) {
  return `${protocol}://${host}:${port}`;
}

const hostOrigin = originFor("http", "localhost", hostPort);
const remoteOrigin = originFor("http", remoteRuntimeHost, remotePort);
const backendOrigin = originFor("http", "localhost", backendPort);
const csp = [
  "default-src 'self'",
  `script-src 'self' ${isProduction ? "" : "'unsafe-eval'"} 'unsafe-inline' ${remoteOrigin}`,
  `connect-src 'self' ${hostOrigin} ${remoteOrigin} ${backendOrigin} ${hostOrigin.replace("http://", "ws://")} ${remoteOrigin.replace(
    "http://",
    "ws://"
  )} ${backendOrigin.replace("http://", "ws://")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

export default {
  mode: isProduction ? "production" : "development",
  devtool: isProduction ? false : "eval-source-map",
  entry: "./rspack-host/src/entry.js",
  output: {
    clean: true,
    filename: isProduction ? "rspack-host-bundle.[contenthash].js" : "rspack-host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "rspackHostFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        pathname: hostHmrPath,
        ...(hostHmrHost ? { hostname: hostHmrHost } : {}),
      },
    },
    headers: {
      "Content-Security-Policy": csp,
    },
    historyApiFallback: true,
    hot: true,
    static: path.resolve(__dirname, "public"),
    webSocketServer: {
      type: "ws",
      options: {
        path: hostHmrPath,
      },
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
      name: "rspackHostFederation",
      remotes: {
        rspackRemoteFederation: `rspackRemoteFederation@${remoteOrigin}/remoteEntry.js`,
      },
      shared: {
        react: { eager: true, singleton: true, requiredVersion: false },
        "react-dom": { eager: true, singleton: true, requiredVersion: false },
      },
    }),
    new rspack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new rspack.HtmlRspackPlugin({ template: "./rspack-host/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
