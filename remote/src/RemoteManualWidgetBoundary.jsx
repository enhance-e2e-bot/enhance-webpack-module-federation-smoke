import React, { useEffect, useState } from "react";

function resolveWidgetRemoteEntryUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = (window.__MF_WIDGET_URL__ || params.get("widget") || `http://localhost:${process.env.MF_WIDGET_PORT}`).trim().replace(/\/$/, "");
  const url = new URL(raw, window.location.href);
  if (url.pathname.endsWith("/remoteEntry.js")) return url.toString();
  url.pathname = url.pathname.replace(/\/$/, "") + "/remoteEntry.js";
  return url.toString();
}

function loadWidgetRemoteEntry(remoteEntryUrl) {
  window.__mfWidgetLoads = window.__mfWidgetLoads || [];
  window.__mfWidgetLoads.push({ status: "loading", url: remoteEntryUrl, integrity: "", crossOrigin: "", at: Date.now() });

  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-dynamic-federation-remote="widgetFederation"][src="${remoteEntryUrl}"]`);

    function resolveContainer() {
      const container = window.widgetFederation;
      if (!container) {
        window.__mfWidgetLoads.push({ status: "missing-container", url: remoteEntryUrl, at: Date.now() });
        reject(new Error(`widget container missing ${remoteEntryUrl}`));
        return;
      }
      window.__mfWidgetLoads.push({ status: "loaded", url: remoteEntryUrl, integrity: "", crossOrigin: "", at: Date.now() });
      resolve(container);
    }

    if (existing) {
      existing.addEventListener("load", resolveContainer, { once: true });
      existing.addEventListener("error", () => reject(new Error(`widget remoteEntry load failed ${remoteEntryUrl}`)), { once: true });
      if (window.widgetFederation) resolveContainer();
      return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.src = remoteEntryUrl;
    script.dataset.dynamicFederationRemote = "widgetFederation";
    script.onload = resolveContainer;
    script.onerror = () => {
      window.__mfWidgetLoads.push({ status: "error", url: remoteEntryUrl, integrity: "", crossOrigin: "", at: Date.now() });
      reject(new Error(`widget remoteEntry load failed ${remoteEntryUrl}`));
    };
    document.head.appendChild(script);
  });
}

async function loadWidgetBadge() {
  await __webpack_init_sharing__("default");
  const container = await loadWidgetRemoteEntry(resolveWidgetRemoteEntryUrl());
  if (!container.__enhanceMfManualInit) container.__enhanceMfManualInit = container.init(__webpack_share_scopes__.default);
  await container.__enhanceMfManualInit;
  const factory = await container.get("./WidgetBadge");
  return factory().default;
}

export default function RemoteManualWidgetBoundary({ backendOrigin }) {
  const [state, setState] = useState({ Component: null, error: null });

  useEffect(() => {
    let active = true;
    loadWidgetBadge()
      .then((Component) => {
        if (active) setState({ Component, error: null });
      })
      .catch((error) => {
        if (active) setState({ Component: null, error });
      });
    return () => {
      active = false;
    };
  }, []);

  if (state.error) throw state.error;
  if (!state.Component) return <p id="mf-widget-fallback">loading widget federation panel</p>;

  const Component = state.Component;
  return <Component backendOrigin={backendOrigin} />;
}
