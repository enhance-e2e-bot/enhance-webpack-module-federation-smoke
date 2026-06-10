import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import { addPublicPathAliasMiddleware } from "../dev-server-public-path-alias.js";
import { devServerResourceIsolationHeaders } from "../dev-server-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const vanillaChunkFilename = isProductionStaticBuild ? "[name].[contenthash:8].vanilla-bundle.js" : "[name].vanilla-bundle.js";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const vanillaHmrHost = process.env.VANILLA_HMR_HOST;
const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
const vanillaPublicPathAlias = process.env.VANILLA_PUBLIC_PATH_ALIAS;
const vanillaPublicPath = `${vanillaPathPrefix.replace(/\/$/, "")}/`;
const { ModuleFederationPlugin } = webpack.container;

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./vanilla/src/index.js",
  output: {
    chunkFilename: vanillaChunkFilename,
    clean: true,
    filename: "vanilla-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "vanillaFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(vanillaHmrHost ? { hostname: vanillaHmrHost } : {}),
      },
    },
    devMiddleware: {
      publicPath: vanillaPublicPath,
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
        aliasPath: vanillaPublicPathAlias,
        middlewares,
        targetBasePath: vanillaPathPrefix,
      }),
    static: path.resolve(__dirname, "public"),
  },
  module: {
    rules: [{ test: /\.css$/, use: ["style-loader", "css-loader"] }],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "vanillaFederation",
      filename: "remoteEntry.js",
      exposes: {
        "./VanillaIsland": "./vanilla/src/VanillaIsland.js",
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new HtmlWebpackPlugin({ template: "./vanilla/public/index.html" }),
  ],
  resolve: { extensions: [".js"] },
};
