import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const browserPort = Number(process.env.BROWSER_PORT ?? process.env.HOST_URL_PORT ?? hostPort);
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
const mode = process.env.VITE_STATIC_MODE ?? "all";

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function originFor(protocol, host, port) {
  return `${protocol}://${host}:${port}`;
}

function loopbackOrigins(protocol, port) {
  return [originFor(protocol, "localhost", port), originFor(protocol, "127.0.0.1", port)];
}

function contentType(filePath) {
  const extension = path.extname(filePath);
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js" || extension === ".mjs") return "text/javascript; charset=utf-8";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  if (extension === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function hostCsp() {
  const hostOrigins = loopbackOrigins("http", hostPort);
  const remoteOrigins = loopbackOrigins("http", remotePort);
  const backendOrigins = loopbackOrigins("http", backendPort);
  const backendSocketOrigins = loopbackOrigins("ws", backendPort);
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
    `connect-src 'self' ${hostOrigins.join(" ")} ${remoteOrigins.join(" ")} ${backendOrigins.join(" ")} ${backendSocketOrigins.join(" ")}`,
    `style-src 'self' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
    "img-src 'self' data:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    `frame-src 'self' ${backendOrigins.join(" ")}`,
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

function resolveFile({ pathname, root, spaFallback }) {
  const normalized = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  const relative = normalized.replace(/^\/+/, "") || "index.html";
  const candidate = path.resolve(root, relative);
  const rootPath = path.resolve(root);
  const rootPrefix = `${rootPath}${path.sep}`;
  if (candidate !== rootPath && !candidate.startsWith(rootPrefix)) {
    return { status: 403 };
  }
  if (existsSync(candidate) && statSync(candidate).isFile()) {
    return { filePath: candidate, status: 200 };
  }
  if (spaFallback) {
    return { filePath: path.resolve(root, "index.html"), status: 200 };
  }
  return { status: 404 };
}

function fileResponse({ filePath, headers }) {
  return new Response(Bun.file(filePath), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": contentType(filePath),
      ...headers,
    },
  });
}

function createStaticServer({ headers, port, root, spaFallback }) {
  return Bun.serve({
    port,
    fetch(request) {
      if (request.method === "OPTIONS") {
        return new Response(null, { headers, status: 204 });
      }
      const url = new URL(request.url);
      const result = resolveFile({ pathname: url.pathname, root, spaFallback });
      if (result.status === 403) return new Response("Forbidden", { headers, status: 403 });
      if (!result.filePath) return new Response("Not found", { headers, status: 404 });
      return fileResponse({ filePath: result.filePath, headers });
    },
  });
}

const hostServer = mode === "remote-only" ? null : createStaticServer({
  headers: { "Content-Security-Policy": hostCsp() },
  port: mode === "host-only" ? browserPort : hostPort,
  root: path.resolve(projectRoot, "vite-host/dist"),
  spaFallback: true,
});
const remoteServer = mode === "host-only" ? null : createStaticServer({
  headers: {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
  },
  port: remotePort,
  root: path.resolve(projectRoot, "vite-remote/dist"),
  spaFallback: false,
});

console.log(
  JSON.stringify({
    backendPort,
    browserPort,
    hostPort: hostServer?.port ?? null,
    mode,
    remotePort: remoteServer?.port ?? null,
    server: "vite-production-static",
  })
);

function stop() {
  hostServer?.stop(true);
  remoteServer?.stop(true);
}

process.on("SIGINT", () => {
  stop();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stop();
  process.exit(0);
});
