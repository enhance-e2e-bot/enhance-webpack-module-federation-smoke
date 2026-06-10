import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import { addPublicPathAliasMiddleware } from "../dev-server-public-path-alias.js";
import { devServerResourceIsolationHeaders } from "../dev-server-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const vueChunkFilename = isProductionStaticBuild ? "[name].[contenthash:8].vue-bundle.js" : "[name].vue-bundle.js";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const vueHmrHost = process.env.VUE_HMR_HOST;
const vuePublicPathAlias = process.env.VUE_PUBLIC_PATH_ALIAS;
const { ModuleFederationPlugin } = webpack.container;

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./vue/src/index.js",
  output: {
    chunkFilename: vueChunkFilename,
    clean: true,
    filename: "vue-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "vueFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(vueHmrHost ? { hostname: vueHmrHost } : {}),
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
        aliasPath: vuePublicPathAlias,
        middlewares,
      }),
    static: path.resolve(__dirname, "public"),
  },
  module: {
    rules: [
      {
        test: /\.css$/,
        oneOf: [{ resourceQuery: /raw/, type: "asset/source" }, { use: ["style-loader", "css-loader"] }],
      },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "vueFederation",
      filename: "remoteEntry.js",
      exposes: {
        "./VueIsland": "./vue/src/VueIsland.js",
      },
      shared: {
        vue: { singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new HtmlWebpackPlugin({ template: "./vue/public/index.html" }),
  ],
  resolve: { extensions: [".js"] },
};
