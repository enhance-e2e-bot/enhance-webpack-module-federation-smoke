export function configureRemotePublicPath() {
  const base = window.__MF_REMOTE_PUBLIC_PATH_BASE__;
  if (!base) return "";

  const url = new URL(base, window.location.href);
  const publicPath = url.toString().replace(/\/?$/, "/");
  __webpack_public_path__ = publicPath;
  window.__mfRemotePublicPath = publicPath;
  window.__mfRemotePublicPathHistory = window.__mfRemotePublicPathHistory || [];
  window.__mfRemotePublicPathHistory.push({ at: Date.now(), publicPath });
  return publicPath;
}
