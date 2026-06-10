import { fileURLToPath } from "node:url";
import { federation } from "@module-federation/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/vite-host-hmr";
const remoteEntry = process.env.VITE_REMOTE_ENTRY ?? `http://127.0.0.1:${remotePort}/remoteEntry.js`;

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' http://127.0.0.1:${remotePort} http://localhost:${remotePort}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  `connect-src 'self' http://localhost:${backendPort} ws://localhost:${backendPort} http://127.0.0.1:${remotePort} ws://127.0.0.1:${remotePort} ws://127.0.0.1:${hostPort} ws://localhost:${hostPort}`,
  "worker-src 'self' blob:",
  `frame-src 'self' http://localhost:${backendPort} http://127.0.0.1:${backendPort}`,
].join("; ");

export default defineConfig({
  root: rootDir,
  define: {
    "import.meta.env.VITE_BACKEND_PORT": JSON.stringify(String(backendPort)),
  },
  plugins: [
    react(),
    federation({
      dts: false,
      name: "vite_host",
      filename: "remoteEntry.js",
      remotes: {
        viteRemote: {
          entry: remoteEntry,
          entryGlobalName: "vite_remote",
          name: "vite_remote",
          shareScope: "default",
          type: "module",
        },
      },
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
    }),
  ],
  server: {
    headers: {
      "Content-Security-Policy": csp,
    },
    hmr: {
      host: process.env.HOST_HMR_HOST ?? "127.0.0.1",
      path: hostHmrPath,
      port: hostPort,
      protocol: "ws",
    },
    origin: `http://localhost:${hostPort}`,
    port: hostPort,
    strictPort: true,
  },
  build: {
    target: "chrome89",
  },
});
