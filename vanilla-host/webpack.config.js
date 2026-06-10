import HtmlWebpackPlugin from "html-webpack-plugin";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProductionStaticBuild = process.env.WEBPACK_PRODUCTION_STATIC === "1";
const backendPort = process.env.BACKEND_PORT ?? "8541";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/mf-host-hmr";
const hostPort = process.env.HOST_PORT ?? "4577";
const remotePort = process.env.REMOTE_PORT ?? "4578";
const remoteRuntimeHost = process.env.REMOTE_RUNTIME_HOST ?? "127.0.0.1";
const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
const vanillaPort = process.env.VANILLA_PORT ?? "4580";
const vanillaRuntimeHost = process.env.VANILLA_RUNTIME_HOST ?? "127.0.0.1";
const widgetPort = process.env.WIDGET_PORT ?? "4579";
const widgetRuntimeHost = process.env.WIDGET_RUNTIME_HOST ?? "127.0.0.1";
const { ModuleFederationPlugin } = webpack.container;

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

const hostOrigins = loopbackOrigins("http", hostPort);
const remoteOrigins = [...loopbackOrigins("http", remotePort), ...loopbackOrigins("http", widgetPort), ...loopbackOrigins("http", vanillaPort)];
const backendOrigins = loopbackOrigins("http", backendPort);
const websocketOrigins = [
  ...loopbackOrigins("ws", hostPort),
  ...(hostHmrHost ? [originFor("ws", hostHmrHost, hostPort)] : []),
  ...loopbackOrigins("ws", remotePort),
  ...loopbackOrigins("ws", widgetPort),
  ...loopbackOrigins("ws", vanillaPort),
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

function remoteEntryUrl({ host, port, pathPrefix = "" }) {
  return `${originFor("http", host, port)}${pathPrefix.replace(/\/$/, "")}/remoteEntry.js`;
}

const runtimeConfig = {
  remotes: {
    remoteFederation: { entry: remoteEntryUrl({ host: remoteRuntimeHost, port: remotePort }) },
    vanillaFederation: { entry: remoteEntryUrl({ host: vanillaRuntimeHost, pathPrefix: vanillaPathPrefix, port: vanillaPort }) },
    widgetFederation: { entry: remoteEntryUrl({ host: widgetRuntimeHost, port: widgetPort }) },
  },
  source: "vanilla-host-runtime-config",
};

function websocketFrame(payload) {
  const body = Buffer.from(payload);
  if (body.length > 125) throw new Error("Fixture websocket payload must stay small");
  return Buffer.concat([Buffer.from([0x81, body.length]), body]);
}

function installOriginCheckedAppSocket(devServer) {
  const server = devServer.server;
  if (!server) throw new Error("webpack dev server did not expose an HTTP server for vanilla host app websocket");
  if (server.__enhanceMfVanillaHostAppSocketInstalled) return;
  server.__enhanceMfVanillaHostAppSocketInstalled = true;
  server.on("upgrade", (request, socket) => {
    const url = new URL(request.url || "/", `http://localhost:${hostPort}`);
    if (url.pathname !== "/vanilla-host-ws") return;

    if (request.headers.origin !== `http://localhost:${hostPort}`) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const key = request.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash("sha1")
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "",
        "",
      ].join("\r\n")
    );
    socket.write(websocketFrame("real vanilla host same-origin websocket"));
  });
}

function installRuntimeConfigScript(devServer) {
  if (!devServer.app) throw new Error("webpack dev server did not expose an app for vanilla host runtime config");
  if (devServer.app.__enhanceMfVanillaHostRuntimeConfigInstalled) return;
  devServer.app.__enhanceMfVanillaHostRuntimeConfigInstalled = true;
  devServer.app.get("/vanilla-host-runtime-config.js", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/javascript");
    response.end(
      `window.__MF_BACKEND_ORIGIN__ = ${JSON.stringify(originFor("http", "localhost", backendPort))};\nwindow.__MF_RUNTIME_CONFIG__ = ${JSON.stringify(
        runtimeConfig,
        null,
        2
      )};\n`
    );
  });
}

export default {
  mode: isProductionStaticBuild ? "production" : "development",
  devtool: isProductionStaticBuild ? false : "eval-source-map",
  entry: "./vanilla-host/src/index.js",
  output: {
    clean: true,
    filename: "vanilla-host-bundle.js",
    path: path.resolve(__dirname, "dist"),
    publicPath: "auto",
    uniqueName: "vanillaHostFederation",
  },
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
    setupMiddlewares: (middlewares, devServer) => {
      installRuntimeConfigScript(devServer);
      installOriginCheckedAppSocket(devServer);
      return middlewares;
    },
    static: path.resolve(__dirname, "public"),
    webSocketServer: {
      options: {
        path: hostHmrPath,
      },
      type: "ws",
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
      name: "vanillaHostFederation",
      remotes: {
        remoteFederation: `remoteFederation@${remoteEntryUrl({ host: remoteRuntimeHost, port: remotePort })}`,
        vanillaFederation: `vanillaFederation@${remoteEntryUrl({ host: vanillaRuntimeHost, pathPrefix: vanillaPathPrefix, port: vanillaPort })}`,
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
      "process.env.MF_VANILLA_PORT": JSON.stringify(vanillaPort),
      "process.env.MF_WIDGET_PORT": JSON.stringify(widgetPort),
    }),
    new HtmlWebpackPlugin({ template: "./vanilla-host/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
