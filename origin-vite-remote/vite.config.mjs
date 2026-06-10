import federation from "@originjs/vite-plugin-federation";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const remotePanelPath = fileURLToPath(new URL("./src/RemotePanel.jsx", import.meta.url));

export default defineConfig({
  root: rootDir,
  plugins: [
    react(),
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
});
