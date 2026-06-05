import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const widgetPort = Number(process.env.WIDGET_PORT ?? "4579");
const vanillaPort = Number(process.env.VANILLA_PORT ?? "4580");
const vuePort = Number(process.env.VUE_PORT ?? "4581");
const sveltePort = Number(process.env.SVELTE_PORT ?? "4582");
const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
const aliases = {
  remote: normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf"),
  svelte: normalizePathPrefix(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf"),
  vanilla: normalizePathPrefix(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf"),
  vue: normalizePathPrefix(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf"),
  widget: normalizePathPrefix(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf"),
};

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "VUE_PORT", port: vuePort },
    { name: "SVELTE_PORT", port: sveltePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function formatUrlHost(host) {
  if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
  return host;
}

function originFor(protocol, host, port) {
  return `${protocol}://${formatUrlHost(host)}:${port}`;
}

function loopbackOrigins(protocol, port) {
  return [originFor(protocol, "localhost", port), originFor(protocol, "127.0.0.1", port)];
}

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function aliasEntryUrl({ aliasPath, port }) {
  return `${originFor("http", "127.0.0.1", port)}${aliasPath}/remoteEntry.js`;
}

const runtimeConfig = {
  remotes: {
    remoteFederation: { entry: aliasEntryUrl({ aliasPath: aliases.remote, port: remotePort }) },
    svelteFederation: { entry: aliasEntryUrl({ aliasPath: aliases.svelte, port: sveltePort }) },
    vanillaFederation: { entry: aliasEntryUrl({ aliasPath: aliases.vanilla, port: vanillaPort }) },
    vueFederation: { entry: aliasEntryUrl({ aliasPath: aliases.vue, port: vuePort }) },
    widgetFederation: { entry: aliasEntryUrl({ aliasPath: aliases.widget, port: widgetPort }) },
  },
  secretSentinel: "production-runtime-config-secret-federation-durable",
  source: "production-static-runtime-config",
};

function hostCsp() {
  const hostOrigins = loopbackOrigins("http", hostPort);
  const remoteOrigins = [
    ...loopbackOrigins("http", remotePort),
    ...loopbackOrigins("http", widgetPort),
    ...loopbackOrigins("http", vanillaPort),
    ...loopbackOrigins("http", vuePort),
    ...loopbackOrigins("http", sveltePort),
  ];
  const backendOrigins = loopbackOrigins("http", backendPort);
  const websocketOrigins = [...loopbackOrigins("ws", hostPort), ...loopbackOrigins("ws", backendPort)];
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${remoteOrigins.join(" ")}`,
    `connect-src 'self' ${hostOrigins.join(" ")} ${remoteOrigins.join(" ")} ${backendOrigins.join(" ")} ${websocketOrigins.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${remoteOrigins.join(" ")}`,
    "font-src 'self' data:",
    `frame-src 'self' ${backendOrigins.join(" ")} http://127.0.0.1:${vanillaPort}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

function staticHeaders({ csp = "", cors = false } = {}) {
  return {
    ...(cors
      ? {
          "Access-Control-Allow-Headers": "content-type",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Origin": "*",
        }
      : {}),
    "Cache-Control": "no-store",
    ...(csp ? { "Content-Security-Policy": csp } : {}),
  };
}

function contentType(filePath) {
  const extension = path.extname(filePath);
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  if (extension === ".json") return "application/json";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function mapAlias(pathname, aliasPaths) {
  for (const aliasPath of aliasPaths) {
    const alias = normalizePathPrefix(aliasPath);
    if (!alias) continue;
    if (pathname === alias) return "/";
    if (pathname.startsWith(`${alias}/`)) return pathname.slice(alias.length) || "/";
  }
  return pathname;
}

function responseForFile({ aliasPaths = [], headers = {}, pathname, root, spaFallback = false }) {
  const mappedPathname = mapAlias(pathname, aliasPaths);
  const normalized = path.normalize(decodeURIComponent(mappedPathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  const relative = normalized.replace(/^\/+/, "") || "index.html";
  const candidate = path.resolve(root, relative);
  const rootPrefix = `${path.resolve(root)}${path.sep}`;
  const safeCandidate = candidate === path.resolve(root) || candidate.startsWith(rootPrefix);
  if (!safeCandidate) return new Response("Forbidden", { status: 403, headers });

  const filePath = existsSync(candidate) && statSync(candidate).isFile() ? candidate : spaFallback ? path.resolve(root, "index.html") : "";
  if (!filePath || !existsSync(filePath)) return new Response("Not found", { status: 404, headers });

  return new Response(Bun.file(filePath), {
    headers: {
      ...headers,
      "Content-Type": contentType(filePath),
    },
  });
}

function websocketFramePayload() {
  return {
    message: "real host same-origin /ws app socket",
    origin: originFor("http", "localhost", hostPort),
    path: "/ws",
  };
}

function createHostServer() {
  const root = path.resolve(projectRoot, "host/dist");
  const headers = staticHeaders({ csp: hostCsp() });
  return Bun.serve({
    fetch(request, server) {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      if (url.pathname === "/ws") {
        if (request.headers.get("Origin") !== originFor("http", "localhost", hostPort)) {
          return new Response("Forbidden", { status: 403, headers });
        }
        if (server.upgrade(request, { data: websocketFramePayload() })) return undefined;
        return new Response("upgrade failed", { status: 500, headers });
      }
      if (url.pathname === "/mf-runtime-config.js") {
        return new Response(
          `window.__MF_BACKEND_ORIGIN__ = ${JSON.stringify(originFor("http", "localhost", backendPort))};\nwindow.__MF_RUNTIME_CONFIG__ = ${JSON.stringify(runtimeConfig, null, 2)};\n`,
          {
            headers: {
              ...headers,
              "Content-Type": "text/javascript; charset=utf-8",
            },
          }
        );
      }
      if (url.pathname === "/mf-runtime-config.json") {
        return new Response(JSON.stringify(runtimeConfig, null, 2), {
          headers: {
            ...headers,
            "Content-Type": "application/json",
          },
        });
      }
      return responseForFile({ headers, pathname: url.pathname, root, spaFallback: true });
    },
    hostname: "127.0.0.1",
    port: hostPort,
    websocket: {
      open(socket) {
        socket.send(JSON.stringify(socket.data));
        socket.close();
      },
    },
  });
}

function createRemoteServer({ aliasPaths = [], name, port }) {
  const root = path.resolve(projectRoot, `${name}/dist`);
  const headers = staticHeaders({ cors: true });
  return Bun.serve({
    fetch(request) {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      return responseForFile({ aliasPaths, headers, pathname: url.pathname, root });
    },
    hostname: "127.0.0.1",
    port,
  });
}

const servers = [
  createHostServer(),
  createRemoteServer({ aliasPaths: [aliases.remote], name: "remote", port: remotePort }),
  createRemoteServer({ aliasPaths: [aliases.widget], name: "widget", port: widgetPort }),
  createRemoteServer({ aliasPaths: [aliases.vanilla, vanillaPathPrefix], name: "vanilla", port: vanillaPort }),
  createRemoteServer({ aliasPaths: [aliases.vue], name: "vue", port: vuePort }),
  createRemoteServer({ aliasPaths: [aliases.svelte], name: "svelte", port: sveltePort }),
];

console.log(
  JSON.stringify(
    {
      aliases,
      backendPort,
      hostPort,
      mode: "production-static",
      remotePort,
      sveltePort,
      vanillaPathPrefix,
      vanillaPort,
      vuePort,
      widgetPort,
    },
    null,
    2
  )
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const server of servers) server.stop(true);
    process.exit(0);
  });
}
