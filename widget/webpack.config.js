import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import { addPublicPathAliasMiddleware } from "../dev-server-public-path-alias.js";
import { devServerResourceIsolationHeaders } from "../dev-server-isolation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const widgetChunkFilename = isProductionStaticBuild ? "[name].[contenthash:8].widget-bundle.js" : "[name].widget-bundle.js";
const widgetAssetFilename = isProductionStaticBuild ? "assets/[name].[contenthash:8][ext]" : "assets/[name][ext]";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const widgetHmrHost = process.env.WIDGET_HMR_HOST;
const widgetPublicPathAlias = process.env.WIDGET_PUBLIC_PATH_ALIAS;
const strictReact18 = process.env.WIDGET_STRICT_REACT_18 === "1";
const { ModuleFederationPlugin } = webpack.container;

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./widget/src/index.jsx",
  output: {
    assetModuleFilename: widgetAssetFilename,
    chunkFilename: widgetChunkFilename,
    clean: true,
    filename: "widget-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "widgetFederation",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(widgetHmrHost ? { hostname: widgetHmrHost } : {}),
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
        aliasPath: widgetPublicPathAlias,
        middlewares,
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
      name: "widgetFederation",
      filename: "remoteEntry.js",
      exposes: {
        "./WidgetBadge": "./widget/src/WidgetBadge.jsx",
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
    }),
    new HtmlWebpackPlugin({ template: "./widget/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
