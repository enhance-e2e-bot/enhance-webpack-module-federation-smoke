import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const browserPort = Number(process.env.BROWSER_PORT ?? process.env.HOST_URL_PORT ?? hostPort);
const cdnPort = Number(process.env.CDN_PORT ?? "4583");
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const widgetPort = Number(process.env.WIDGET_PORT ?? "4579");
const vanillaPort = Number(process.env.VANILLA_PORT ?? "4580");
const vuePort = Number(process.env.VUE_PORT ?? "4581");
const sveltePort = Number(process.env.SVELTE_PORT ?? "4582");
const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
const productionStaticCacheMode = process.env.PRODUCTION_STATIC_CACHE_MODE ?? "no-store";
const productionStaticCoep = process.env.PRODUCTION_STATIC_COEP ?? "";
const productionHijackAllRemoteHmr = process.env.PRODUCTION_HIJACK_ALL_REMOTE_HMR === "1";
const productionStaticHostRemoteAliases = process.env.PRODUCTION_STATIC_HOST_REMOTE_ALIASES === "1";
const productionStaticMode = process.env.PRODUCTION_STATIC_MODE ?? "all";
const credentialCookieName = "mf_remote_entry_auth";
const credentialCookieValue = "mf-entry-credential-cookie-secret";
const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
const aliases = {
  remote: normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf"),
  remoteRuntimePublicPath: normalizePathPrefix(
    process.env.REMOTE_RUNTIME_PUBLIC_PATH_ALIAS ??
      (process.env.PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH === "1" ? "/cdn/runtime-public-remote-mf" : "")
  ),
  svelte: normalizePathPrefix(process.env.SVELTE_PUBLIC_PATH_ALIAS ?? "/cdn/svelte-mf"),
  vanilla: normalizePathPrefix(process.env.VANILLA_PUBLIC_PATH_ALIAS ?? "/cdn/vanilla-mf"),
  vue: normalizePathPrefix(process.env.VUE_PUBLIC_PATH_ALIAS ?? "/cdn/vue-mf"),
  widget: normalizePathPrefix(process.env.WIDGET_PUBLIC_PATH_ALIAS ?? "/cdn/widget-mf"),
};

assertChromeAllowedPorts({
  ports: [
    { name: "HOST_PORT", port: hostPort },
    { name: "BROWSER_PORT", port: browserPort },
    { name: "CDN_PORT", port: cdnPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "VUE_PORT", port: vuePort },
    { name: "SVELTE_PORT", port: sveltePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

if (productionStaticCoep && !["credentialless", "require-corp"].includes(productionStaticCoep)) {
  throw new Error("PRODUCTION_STATIC_COEP must be credentialless or require-corp");
}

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

function remoteEntryIntegrity(name) {
  const body = readFileSync(path.resolve(projectRoot, `${name}/dist/remoteEntry.js`));
  return `sha384-${createHash("sha384").update(body).digest("base64")}`;
}

function runtimeRemote({ aliasPath, name, port }) {
  return {
    entry: aliasEntryUrl({ aliasPath, port }),
    integrity: remoteEntryIntegrity(name),
  };
}

const runtimeConfig = {
  remotes: {
    remoteFederation: runtimeRemote({ aliasPath: aliases.remote, name: "remote", port: remotePort }),
    svelteFederation: runtimeRemote({ aliasPath: aliases.svelte, name: "svelte", port: sveltePort }),
    vanillaFederation: runtimeRemote({ aliasPath: aliases.vanilla, name: "vanilla", port: vanillaPort }),
    vueFederation: runtimeRemote({ aliasPath: aliases.vue, name: "vue", port: vuePort }),
    widgetFederation: runtimeRemote({ aliasPath: aliases.widget, name: "widget", port: widgetPort }),
  },
  secretSentinel: "production-runtime-config-secret-federation-durable",
  source: "production-static-runtime-config",
};
const bundleMarkers = {
  remote: ".remote-bundle.js",
  svelte: ".svelte-bundle.js",
  vanilla: ".vanilla-bundle.js",
  vue: ".vue-bundle.js",
  widget: ".widget-bundle.js",
};
const revalidationEvents = [];
const credentialEvents = [];

function hostCsp() {
  const hostOrigins = [...loopbackOrigins("http", browserPort), ...loopbackOrigins("http", hostPort)];
  const remoteOrigins = [
    ...loopbackOrigins("http", cdnPort),
    ...loopbackOrigins("http", remotePort),
    ...loopbackOrigins("http", widgetPort),
    ...loopbackOrigins("http", vanillaPort),
    ...loopbackOrigins("http", vuePort),
    ...loopbackOrigins("http", sveltePort),
  ];
  const backendOrigins = loopbackOrigins("http", backendPort);
  const websocketOrigins = [...loopbackOrigins("ws", browserPort), ...loopbackOrigins("ws", hostPort), ...loopbackOrigins("ws", backendPort)];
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
    ...crossOriginIsolationHeaders(cors ? "resource" : "document"),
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

function crossOriginIsolationHeaders(kind) {
  if (!productionStaticCoep) return {};
  return {
    "Cross-Origin-Embedder-Policy": productionStaticCoep,
    ...(kind === "document"
      ? {
          "Cross-Origin-Opener-Policy": "same-origin",
        }
      : {
          "Cross-Origin-Resource-Policy": "cross-origin",
        }),
  };
}

function credentialCorsHeaders(request) {
  return {
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Origin": request.headers.get("Origin") || originFor("http", "localhost", browserPort),
    ...crossOriginIsolationHeaders("resource"),
    Vary: "Origin",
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

function cacheControlForFile({ cacheMode, filePath }) {
  if (cacheMode === "long-cache" && /\.(css|js|svg)$/.test(filePath)) {
    return "public, max-age=31536000, immutable";
  }
  if (cacheMode === "revalidate" && /\.(css|js|svg)$/.test(filePath)) {
    return "public, no-cache, must-revalidate";
  }
  return "no-store";
}

function quotedEtag(body) {
  return `"mf-${createHash("sha256").update(body).digest("base64").replace(/[+/=]/g, "")}"`;
}

function staleRemoteEntryBody({ filePath, name }) {
  const marker = bundleMarkers[name];
  if (!marker) throw new Error(`Unknown remote bundle marker ${name}`);
  const body = readFileSync(filePath, "utf8");
  const stale = body.replaceAll(marker, `.stale-${name}${marker}`);
  if (stale === body) throw new Error(`remoteEntry did not contain chunk marker ${marker}`);
  return stale;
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

function responseForFile({
  aliasPaths = [],
  cacheMode = "no-store",
  headers = {},
  pathname,
  publicRoot = "",
  remoteName = "",
  request,
  requestUrl,
  root,
  serverName = "",
  spaFallback = false,
}) {
  const mappedPathname = mapAlias(pathname, aliasPaths);
  const normalized = path.normalize(decodeURIComponent(mappedPathname)).replace(/^(\.\.(\/|\\|$))+/, "");
  const relative = normalized.replace(/^\/+/, "") || "index.html";
  const candidate = path.resolve(root, relative);
  const rootPrefix = `${path.resolve(root)}${path.sep}`;
  const safeCandidate = candidate === path.resolve(root) || candidate.startsWith(rootPrefix);
  if (!safeCandidate) return new Response("Forbidden", { status: 403, headers });

  const publicCandidate = publicRoot ? path.resolve(publicRoot, relative) : "";
  const publicRootPrefix = publicRoot ? `${path.resolve(publicRoot)}${path.sep}` : "";
  const safePublicCandidate =
    publicRoot && (publicCandidate === path.resolve(publicRoot) || publicCandidate.startsWith(publicRootPrefix));
  if (publicRoot && !safePublicCandidate) return new Response("Forbidden", { status: 403, headers });

  const filePath =
    existsSync(candidate) && statSync(candidate).isFile()
      ? candidate
      : publicCandidate && existsSync(publicCandidate) && statSync(publicCandidate).isFile()
        ? publicCandidate
        : spaFallback
          ? path.resolve(root, "index.html")
          : "";
  if (!filePath || !existsSync(filePath)) return new Response("Not found", { status: 404, headers });

  const responseHeaders = {
    ...headers,
    "Cache-Control": cacheControlForFile({ cacheMode, filePath }),
    "Content-Type": contentType(filePath),
  };
  const credentialRequired =
    remoteName && path.basename(filePath) === "remoteEntry.js" && requestUrl?.searchParams.get("mf-credentials") === "required";
  if (credentialRequired) {
    Object.assign(responseHeaders, credentialCorsHeaders(request));
    const cookie = request?.headers.get("Cookie") || "";
    const cookieMatched = cookie
      .split(";")
      .map((value) => value.trim())
      .includes(`${credentialCookieName}=${credentialCookieValue}`);
    credentialEvents.push({
      cookieMatched,
      origin: request?.headers.get("Origin") || "",
      pathname: mappedPathname,
      remoteName,
      serverName,
      status: cookieMatched ? 200 : 403,
      url: requestUrl?.toString() || "",
    });
    if (!cookieMatched) {
      return new Response("Forbidden", {
        headers: responseHeaders,
        status: 403,
      });
    }
  }
  const revalidating = cacheMode === "revalidate" && /\.(css|js|svg)$/.test(filePath);
  let body = readFileSync(filePath);
  if (remoteName && path.basename(filePath) === "remoteEntry.js" && requestUrl?.searchParams.get("mf-entry") === "stale") {
    body = staleRemoteEntryBody({ filePath, name: remoteName });
    responseHeaders["X-Enhance-MF-Stale-Entry"] = remoteName;
  }

  if (revalidating) {
    const etag = quotedEtag(body);
    const requestCacheControl = request?.headers.get("Cache-Control") || "";
    const requestPragma = request?.headers.get("Pragma") || "";
    const ifNoneMatch = request?.headers.get("If-None-Match") || "";
    const lastModified = statSync(filePath).mtime.toUTCString();
    const ifModifiedSince = request?.headers.get("If-Modified-Since") || "";
    const etagMatched = ifNoneMatch.split(",").map((value) => value.trim()).includes(etag);
    const modifiedSinceMatched = Boolean(ifModifiedSince && Date.parse(ifModifiedSince) >= Date.parse(lastModified));
    const notModified = etagMatched || modifiedSinceMatched;
    responseHeaders.ETag = etag;
    responseHeaders["Last-Modified"] = lastModified;
    revalidationEvents.push({
      cacheControl: responseHeaders["Cache-Control"],
      etag,
      ifModifiedSince,
      ifNoneMatch,
      lastModified,
      pathname: mappedPathname,
      requestCacheControl,
      requestPragma,
      remoteName,
      serverName,
      status: notModified ? 304 : 200,
      url: requestUrl?.toString() || "",
    });
    if (notModified) {
      return new Response(null, {
        headers: responseHeaders,
        status: 304,
      });
    }
  }

  return new Response(body, {
    headers: {
      ...responseHeaders,
    },
  });
}

function hostRemoteAliasTarget(pathname) {
  const targets = [
    { aliasPaths: [aliases.remote, aliases.remoteRuntimePublicPath], name: "remote", port: remotePort },
    { aliasPaths: [aliases.widget], name: "widget", port: widgetPort },
    { aliasPaths: [aliases.vanilla], name: "vanilla", port: vanillaPort, targetBasePath: vanillaPathPrefix },
    { aliasPaths: [aliases.vue], name: "vue", port: vuePort },
    { aliasPaths: [aliases.svelte], name: "svelte", port: sveltePort },
  ];
  for (const target of targets) {
    for (const aliasPath of target.aliasPaths) {
      const alias = normalizePathPrefix(aliasPath);
      if (!alias) continue;
      if (pathname === alias || pathname.startsWith(`${alias}/`)) {
        return {
          ...target,
          matchedAliasPath: alias,
          suffix: pathname.slice(alias.length),
          targetBasePath: normalizePathPrefix(target.targetBasePath ?? "/"),
        };
      }
    }
  }
  return null;
}

async function proxyCdnAliasToDevRemote({ headers, request, target, url }) {
  const targetUrl = new URL(originFor("http", "127.0.0.1", target.port));
  targetUrl.pathname = `${target.targetBasePath}${target.suffix || ""}` || "/";
  targetUrl.search = url.search;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("Accept-Encoding");
  requestHeaders.set("Host", targetUrl.host);

  const response = await fetch(targetUrl, {
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    headers: requestHeaders,
    method: request.method,
    redirect: "manual",
  });
  const responseHeaders = new Headers(response.headers);
  responseHeaders.delete("Content-Encoding");
  responseHeaders.delete("Content-Length");
  responseHeaders.delete("Transfer-Encoding");
  for (const [name, value] of Object.entries(headers)) {
    responseHeaders.set(name, value);
  }
  responseHeaders.set("Cache-Control", "no-store");

  return new Response(response.body, {
    headers: responseHeaders,
    status: response.status,
    statusText: response.statusText,
  });
}

function websocketFramePayload(pathname) {
  return {
    message:
      pathname === "/vanilla-host-ws"
        ? "real vanilla host same-origin websocket"
        : "real host same-origin /ws app socket",
    origin: originFor("http", "localhost", browserPort),
    path: pathname,
  };
}

function createHostServer() {
  const root = path.resolve(
    projectRoot,
    productionStaticMode === "runtime-host-only"
      ? "runtime-host/dist"
      : productionStaticMode === "esm-runtime-host-only"
        ? "esm-runtime-host/dist"
        : productionStaticMode === "vanilla-host-only"
          ? "vanilla-host/dist"
          : "host/dist"
  );
  const publicRoot = path.resolve(
    projectRoot,
    productionStaticMode === "runtime-host-only"
      ? "runtime-host/public"
      : productionStaticMode === "esm-runtime-host-only"
        ? "esm-runtime-host/public"
        : productionStaticMode === "vanilla-host-only"
          ? "vanilla-host/public"
          : "host/public"
  );
  const headers = staticHeaders({ csp: hostCsp() });
  const resourceHeaders = staticHeaders({ cors: true });
  return Bun.serve({
    fetch(request, server) {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      if (url.pathname === "/favicon.ico") {
        return new Response(null, {
          headers: {
            ...headers,
            "Content-Type": "image/x-icon",
          },
          status: 204,
        });
      }
      if (url.pathname === "/ws" || url.pathname === "/vanilla-host-ws") {
        if (request.headers.get("Origin") !== originFor("http", "localhost", browserPort)) {
          return new Response("Forbidden", { status: 403, headers });
        }
        if (server.upgrade(request, { data: websocketFramePayload(url.pathname) })) return undefined;
        return new Response("upgrade failed", { status: 500, headers });
      }
      if (url.pathname === "/vanilla-host-runtime-config.js") {
        return new Response(
          `window.__MF_BACKEND_ORIGIN__ = ${JSON.stringify(originFor("http", "localhost", backendPort))};\nwindow.__MF_RUNTIME_CONFIG__ = ${JSON.stringify(
            {
              remotes: {
                remoteFederation: { entry: originFor("http", "127.0.0.1", remotePort) + "/remoteEntry.js" },
                vanillaFederation: {
                  entry: originFor("http", "127.0.0.1", vanillaPort) + `${vanillaPathPrefix.replace(/\/$/, "")}/remoteEntry.js`,
                },
                widgetFederation: { entry: originFor("http", "127.0.0.1", widgetPort) + "/remoteEntry.js" },
              },
              source: "production-static-vanilla-host-runtime-config",
            },
            null,
            2
          )};\n`,
          {
            headers: {
              ...headers,
              "Content-Type": "text/javascript; charset=utf-8",
            },
          }
        );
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
      if (url.pathname === "/__mf-revalidation-summary") {
        return new Response(JSON.stringify({ events: revalidationEvents }, null, 2), {
          headers: {
            ...headers,
            "Content-Type": "application/json",
          },
        });
      }
      if (url.pathname === "/__mf-credential-summary") {
        return new Response(JSON.stringify({ events: credentialEvents }, null, 2), {
          headers: {
            ...headers,
            "Content-Type": "application/json",
          },
        });
      }
      if (productionStaticHostRemoteAliases) {
        const target = hostRemoteAliasTarget(url.pathname);
        if (target) {
          return responseForFile({
            aliasPaths: target.aliasPaths,
            cacheMode: productionStaticCacheMode,
            headers: resourceHeaders,
            pathname: url.pathname,
            publicRoot: path.resolve(projectRoot, `${target.name}/public`),
            remoteName: target.name,
            request,
            requestUrl: url,
            root: path.resolve(projectRoot, `${target.name}/dist`),
            serverName: `host-alias:${target.name}`,
          });
        }
      }
      return responseForFile({
        headers,
        pathname: url.pathname,
        publicRoot,
        request,
        requestUrl: url,
        root,
        serverName: "host",
        spaFallback: true,
      });
    },
    hostname: "127.0.0.1",
    port: browserPort,
    websocket: {
      open(socket) {
        socket.send(socket.data.path === "/vanilla-host-ws" ? socket.data.message : JSON.stringify(socket.data));
        socket.close();
      },
    },
  });
}

function createRemoteServer({ aliasPaths = [], name, port }) {
  const root = path.resolve(projectRoot, `${name}/dist`);
  const publicRoot = path.resolve(projectRoot, `${name}/public`);
  const headers = staticHeaders({ cors: true });
  return Bun.serve({
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/__mf-credential-cookie") {
        if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: credentialCorsHeaders(request) });
        return new Response(JSON.stringify({ ok: true, remoteName: name }), {
          headers: {
            ...credentialCorsHeaders(request),
            "Cache-Control": "no-store",
            "Content-Type": "application/json",
            "Set-Cookie": `${credentialCookieName}=${credentialCookieValue}; Path=/; SameSite=Lax`,
          },
        });
      }
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      return responseForFile({
        aliasPaths,
        cacheMode: productionStaticCacheMode,
        headers,
        pathname: url.pathname,
        publicRoot,
        remoteName: name,
        request,
        requestUrl: url,
        root,
        serverName: name,
      });
    },
    hostname: "127.0.0.1",
    port,
  });
}

function createCdnAliasServer() {
  const headers = staticHeaders({ cors: true });
  return Bun.serve({
    fetch(request) {
      const url = new URL(request.url);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      const target = hostRemoteAliasTarget(url.pathname);
      if (!target) {
        return new Response("Not found", { status: 404, headers });
      }
      if (productionHijackAllRemoteHmr) {
        return proxyCdnAliasToDevRemote({ headers, request, target, url });
      }
      return responseForFile({
        aliasPaths: target.aliasPaths,
        cacheMode: productionStaticCacheMode,
        headers,
        pathname: url.pathname,
        publicRoot: path.resolve(projectRoot, `${target.name}/public`),
        remoteName: target.name,
        request,
        requestUrl: url,
        root: path.resolve(projectRoot, `${target.name}/dist`),
        serverName: `cdn-alias:${target.name}`,
      });
    },
    hostname: "127.0.0.1",
    port: cdnPort,
  });
}

if (!["all", "cdn-alias", "host-only", "runtime-host-only", "esm-runtime-host-only", "vanilla-host-only"].includes(productionStaticMode)) {
  throw new Error("PRODUCTION_STATIC_MODE must be all, cdn-alias, host-only, runtime-host-only, esm-runtime-host-only, or vanilla-host-only");
}

const servers = [];
if (productionStaticMode !== "cdn-alias") {
  servers.push(createHostServer());
}
if (productionStaticMode === "all") {
  servers.push(
    createRemoteServer({ aliasPaths: [aliases.remote], name: "remote", port: remotePort }),
    createRemoteServer({ aliasPaths: [aliases.widget], name: "widget", port: widgetPort }),
    createRemoteServer({ aliasPaths: [aliases.vanilla, vanillaPathPrefix], name: "vanilla", port: vanillaPort }),
    createRemoteServer({ aliasPaths: [aliases.vue], name: "vue", port: vuePort }),
    createRemoteServer({ aliasPaths: [aliases.svelte], name: "svelte", port: sveltePort })
  );
}
if (productionStaticMode === "cdn-alias") {
  servers.push(createCdnAliasServer());
}

console.log(
  JSON.stringify(
    {
      aliases,
      backendPort,
      browserPort,
      cdnPort,
      coep: productionStaticCoep || "none",
      hostPort,
      hostRemoteAliases: productionStaticHostRemoteAliases,
      mode:
        productionStaticMode === "host-only"
          ? "production-static-host-only"
          : productionStaticMode === "runtime-host-only"
            ? "production-static-runtime-host-only"
            : productionStaticMode === "esm-runtime-host-only"
              ? "production-static-esm-runtime-host-only"
              : productionStaticMode === "vanilla-host-only"
                ? "production-static-vanilla-host-only"
                : productionStaticMode === "cdn-alias"
                  ? "production-static-cdn-alias"
                  : "production-static",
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

await new Promise(() => {});
