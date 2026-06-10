import * as rspack from "@rspack/core";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const isProduction = process.env.RSPACK_PRODUCTION_STATIC === "1";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/rspack-remote-hmr";
const { ModuleFederationPlugin } = rspack.container;

export default {
  mode: isProduction ? "production" : "development",
  devtool: isProduction ? false : "eval-source-map",
  entry: "./rspack-remote/src/entry.js",
  output: {
    clean: true,
    filename: isProduction ? "rspack-remote-bundle.[contenthash].js" : "rspack-remote-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "rspackRemoteFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        pathname: remoteHmrPath,
        ...(remoteHmrHost ? { hostname: remoteHmrHost } : {}),
      },
    },
    headers: {
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Origin": "*",
    },
    historyApiFallback: true,
    hot: true,
    static: path.resolve(__dirname, "public"),
    webSocketServer: {
      type: "ws",
      options: {
        path: remoteHmrPath,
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
      name: "rspackRemoteFederation",
      exposes: {
        "./RemotePanel": "./rspack-remote/src/RemotePanel.jsx",
      },
      filename: "remoteEntry.js",
      shared: {
        react: { eager: true, singleton: true, requiredVersion: false },
        "react-dom": { eager: true, singleton: true, requiredVersion: false },
      },
    }),
    new rspack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new rspack.HtmlRspackPlugin({ template: "./rspack-remote/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
