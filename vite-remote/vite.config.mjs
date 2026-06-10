import { fileURLToPath } from "node:url";
import { federation } from "@module-federation/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/vite-remote-hmr";
const manifest =
  process.env.VITE_REMOTE_MANIFEST === "1"
    ? {
        disableAssetsAnalyze: false,
        fileName: "mf-manifest.json",
      }
    : false;

export default defineConfig({
  root: rootDir,
  plugins: [
    react(),
    federation({
      dts: false,
      exposes: {
        "./RemotePanel": "./src/RemotePanel.jsx",
      },
      filename: "remoteEntry.js",
      manifest,
      name: "vite_remote",
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
    }),
  ],
  server: {
    cors: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
    hmr: {
      host: process.env.REMOTE_HMR_HOST ?? "127.0.0.1",
      path: remoteHmrPath,
      port: remotePort,
      protocol: "ws",
    },
    origin: `http://127.0.0.1:${remotePort}`,
    port: remotePort,
    strictPort: true,
  },
  build: {
    target: "chrome89",
  },
});
