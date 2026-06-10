import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import { addPublicPathAliasMiddleware } from "../dev-server-public-path-alias.js";
import { devServerResourceIsolationHeaders } from "../dev-server-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const svelteChunkFilename = isProductionStaticBuild ? "[name].[contenthash:8].svelte-bundle.js" : "[name].svelte-bundle.js";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const svelteHmrHost = process.env.SVELTE_HMR_HOST;
const sveltePublicPathAlias = process.env.SVELTE_PUBLIC_PATH_ALIAS;
const { ModuleFederationPlugin } = webpack.container;

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./svelte/src/index.js",
  output: {
    chunkFilename: svelteChunkFilename,
    clean: true,
    filename: "svelte-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "svelteFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(svelteHmrHost ? { hostname: svelteHmrHost } : {}),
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
        aliasPath: sveltePublicPathAlias,
        middlewares,
      }),
    static: path.resolve(__dirname, "public"),
  },
  module: {
    rules: [
      {
        test: /\.(svelte|svelte\.js)$/,
        use: {
          loader: "svelte-loader",
          options: {
            compilerOptions: {
              dev: !isProductionStaticBuild,
            },
            hotReload: !isProductionStaticBuild,
          },
        },
      },
      {
        test: /node_modules\/svelte\/.*\.mjs$/,
        resolve: {
          fullySpecified: false,
        },
      },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "svelteFederation",
      filename: "remoteEntry.js",
      exposes: {
        "./SvelteIsland": "./svelte/src/SvelteIsland.js",
      },
      shared: {
        svelte: { singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new HtmlWebpackPlugin({ template: "./svelte/public/index.html" }),
  ],
  resolve: {
    conditionNames: ["svelte", "browser", "..."],
    extensions: [".mjs", ".js", ".svelte"],
    mainFields: ["svelte", "browser", "..."],
  },
};
