import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "8541";
const hostPort = process.env.HOST_PORT ?? "4577";
const remotePort = process.env.REMOTE_PORT ?? "4578";
const { ModuleFederationPlugin } = webpack.container;

export default {
  mode: "development",
  devtool: "eval-source-map",
  entry: "./host/src/index.jsx",
  output: {
    clean: true,
    filename: "host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
  },
  devServer: {
    allowedHosts: "all",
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
      name: "hostFederation",
      remotes: {
        remoteFederation: `remoteFederation@http://localhost:${remotePort}/remoteEntry.js`,
      },
      shared: {
        react: { singleton: true, requiredVersion: false },
        "react-dom": { singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
      "process.env.MF_HOST_PORT": JSON.stringify(hostPort),
      "process.env.MF_REMOTE_PORT": JSON.stringify(remotePort),
    }),
    new HtmlWebpackPlugin({ template: "./host/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
