import { request as httpRequest } from "node:http";

const credentialCookieName = "mf_remote_entry_auth";
const credentialCookieValue = "mf-entry-credential-cookie-secret";
const credentialEvents = [];

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function matchAlias(pathname, targets) {
  for (const target of targets) {
    const aliasPath = normalizePathPrefix(target.aliasPath);
    if (!aliasPath) continue;
    if (pathname !== aliasPath && !pathname.startsWith(`${aliasPath}/`)) continue;
    const suffix = pathname.slice(aliasPath.length);
    const targetBasePath = normalizePathPrefix(target.targetBasePath ?? "/");
    return {
      name: target.name,
      suffix,
      targetBasePath,
      targetOrigin: target.targetOrigin,
    };
  }
  return null;
}

function forwardHeader(response, name, value) {
  if (value === undefined) return;
  response.setHeader(name, value);
}

function cookieMatches(cookieHeader) {
  return String(cookieHeader || "")
    .split(";")
    .map((value) => value.trim())
    .includes(`${credentialCookieName}=${credentialCookieValue}`);
}

function writeJson(response, statusCode, body) {
  response.statusCode = statusCode;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify(body, null, 2));
}

function writeCredentialFailure(response) {
  response.statusCode = 403;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  setAliasIsolationHeaders(response);
  response.end("Forbidden");
}

function setAliasIsolationHeaders(response) {
  if (!process.env.PRODUCTION_HIJACK_COEP) return;
  response.setHeader("Cross-Origin-Embedder-Policy", process.env.PRODUCTION_HIJACK_COEP);
  response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
}

export function addFederatedAliasProxyMiddleware({ credentialGate = false, enabled, middlewares, targets }) {
  if (!enabled) return middlewares;
  middlewares.unshift({
    middleware(request, response, next) {
      const requestUrl = new URL(request.url || "/", "http://localhost");
      if (requestUrl.pathname === "/__mf-alias-credential-summary") {
        writeJson(response, 200, { events: credentialEvents });
        return;
      }

      const match = matchAlias(requestUrl.pathname, targets);
      if (!match) {
        next();
        return;
      }

      const credentialRequired =
        credentialGate && requestUrl.pathname.endsWith("/remoteEntry.js") && requestUrl.searchParams.get("mf-credentials") === "required";
      if (credentialRequired) {
        const cookieMatched = cookieMatches(request.headers.cookie);
        credentialEvents.push({
          cookieMatched,
          host: request.headers.host || "",
          method: request.method || "",
          origin: request.headers.origin || "",
          pathname: requestUrl.pathname,
          remoteName: match.name || "",
          status: cookieMatched ? 200 : 403,
          url: request.url || "",
        });
        if (!cookieMatched) {
          writeCredentialFailure(response);
          return;
        }
      }

      const targetUrl = new URL(match.targetOrigin);
      targetUrl.pathname = `${match.targetBasePath}${match.suffix || ""}` || "/";
      targetUrl.search = requestUrl.search;

      const proxyRequest = httpRequest(
        targetUrl,
        {
          headers: {
            ...request.headers,
            host: targetUrl.host,
          },
          method: request.method,
        },
        (proxyResponse) => {
          response.statusCode = proxyResponse.statusCode ?? 502;
          for (const [name, value] of Object.entries(proxyResponse.headers)) {
            forwardHeader(response, name, value);
          }
          setAliasIsolationHeaders(response);
          proxyResponse.pipe(response);
        }
      );

      proxyRequest.on("error", (error) => {
        response.statusCode = 502;
        response.setHeader("Content-Type", "text/plain; charset=utf-8");
        response.end(`alias proxy failed ${targetUrl.toString()}: ${error.message}`);
      });

      request.pipe(proxyRequest);
    },
    name: "federated-alias-proxy",
  });
  return middlewares;
}
