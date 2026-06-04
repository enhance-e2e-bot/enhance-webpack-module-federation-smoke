function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

export function addPublicPathAliasMiddleware({ aliasPath, middlewares, targetBasePath = "/" }) {
  const aliasPrefix = normalizePathPrefix(aliasPath);
  if (!aliasPrefix) return middlewares;
  const targetPrefix = normalizePathPrefix(targetBasePath);
  middlewares.unshift({
    middleware(request, _response, next) {
      const requestUrl = new URL(request.url || "/", "http://localhost");
      if (requestUrl.pathname !== aliasPrefix && !requestUrl.pathname.startsWith(`${aliasPrefix}/`)) {
        next();
        return;
      }
      const suffix = requestUrl.pathname.slice(aliasPrefix.length);
      requestUrl.pathname = `${targetPrefix}${suffix || ""}` || "/";
      request.url = `${requestUrl.pathname}${requestUrl.search}`;
      next();
    },
    name: `public-path-alias:${aliasPrefix}`,
  });
  return middlewares;
}
