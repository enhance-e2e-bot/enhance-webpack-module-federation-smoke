import federation from "@originjs/vite-plugin-federation";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite5";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/origin-vite-remote-hmr";
const remotePanelPath = fileURLToPath(new URL("./src/RemotePanel.jsx", import.meta.url));
const originViteCoep = process.env.ORIGIN_VITE_COEP ?? process.env.PRODUCTION_HIJACK_COEP ?? "";

if (originViteCoep && !["credentialless", "require-corp"].includes(originViteCoep)) {
  throw new Error("ORIGIN_VITE_COEP must be credentialless or require-corp");
}

const isolationHeaders = originViteCoep
  ? {
      "Cross-Origin-Embedder-Policy": originViteCoep,
      "Cross-Origin-Resource-Policy": "cross-origin",
    }
  : {};

export default defineConfig({
  root: rootDir,
  plugins: [
    federation({
      name: "origin_vite_remote",
      filename: "remoteEntry.js",
      exposes: {
        "./RemotePanel": {
          import: remotePanelPath,
        },
      },
      shared: ["react", "react-dom"],
    }),
  ],
  build: {
    cssCodeSplit: false,
    target: "chrome89",
  },
  server: {
    headers: isolationHeaders,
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
});
