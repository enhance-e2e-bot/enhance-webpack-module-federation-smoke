import federation from "@originjs/vite-plugin-federation";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const remoteEntry = process.env.ORIGIN_VITE_REMOTE_ENTRY ?? `http://127.0.0.1:${remotePort}/assets/remoteEntry.js`;

export default defineConfig({
  root: rootDir,
  plugins: [
    react(),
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
});
