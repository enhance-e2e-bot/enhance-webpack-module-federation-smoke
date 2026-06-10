import federation from "@originjs/vite-plugin-federation";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite5";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/origin-vite-host-hmr";
const remoteEntry = process.env.ORIGIN_VITE_REMOTE_ENTRY ?? `http://127.0.0.1:${remotePort}/assets/remoteEntry.js`;
const originViteCoep = process.env.ORIGIN_VITE_COEP ?? process.env.PRODUCTION_HIJACK_COEP ?? "";

if (originViteCoep && !["credentialless", "require-corp"].includes(originViteCoep)) {
  throw new Error("ORIGIN_VITE_COEP must be credentialless or require-corp");
}

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' http://127.0.0.1:${remotePort} http://localhost:${remotePort}`,
  `style-src 'self' 'unsafe-inline' http://127.0.0.1:${remotePort} http://localhost:${remotePort}`,
  "img-src 'self' data:",
  `connect-src 'self' http://localhost:${backendPort} ws://localhost:${backendPort} http://127.0.0.1:${remotePort} ws://127.0.0.1:${remotePort} ws://127.0.0.1:${hostPort} ws://localhost:${hostPort}`,
  "worker-src 'self' blob:",
  `frame-src 'self' http://localhost:${backendPort} http://127.0.0.1:${backendPort}`,
].join("; ");

const isolationHeaders = originViteCoep
  ? {
      "Cross-Origin-Embedder-Policy": originViteCoep,
      "Cross-Origin-Opener-Policy": "same-origin",
    }
  : {};

export default defineConfig({
  root: rootDir,
  define: {
    "import.meta.env.VITE_BACKEND_PORT": JSON.stringify(String(backendPort)),
  },
  plugins: [
    federation({
      name: "origin_vite_host",
      remotes: {
        originViteRemote: {
          external: remoteEntry,
          externalType: "url",
          format: "esm",
          from: "vite",
        },
      },
      shared: ["react", "react-dom"],
    }),
  ],
  build: {
    target: "chrome89",
  },
  server: {
    headers: {
      ...isolationHeaders,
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
});
