import { init, loadRemote } from "@module-federation/runtime";
import React, { Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import * as ReactDom from "react-dom";
import { runtimeHostCopy } from "./copy.js";
import "./styles.css";

const backendOrigin = window.__MF_BACKEND_ORIGIN__;
const remoteEntryUrl = window.__MF_REMOTE_ENTRY_URL__;
const widgetEntryUrl = window.__MF_WIDGET_ENTRY_URL__;

window.__MF_WIDGET_URL__ = widgetEntryUrl;
window.__MF_RUNTIME_HOST_LOADS__ = window.__MF_RUNTIME_HOST_LOADS__ || [];
window.__mfCspViolations = window.__mfCspViolations || [];
window.addEventListener("securitypolicyviolation", (event) => {
  window.__mfCspViolations.push({
    blockedURI: event.blockedURI,
    effectiveDirective: event.effectiveDirective,
    violatedDirective: event.violatedDirective,
  });
});

const runtime = init({
  name: "runtimeHost",
  remotes: [
    {
      entry: remoteEntryUrl,
      entryGlobalName: "remoteFederation",
      name: "remoteFederation",
      type: "global",
    },
  ],
  shared: {
    react: {
      lib: () => React,
      shareConfig: { requiredVersion: false, singleton: true },
      version: React.version,
    },
    "react-dom": {
      lib: () => ReactDom,
      shareConfig: { requiredVersion: false, singleton: true },
      version: ReactDom.version,
    },
  },
});

const RemotePanel = lazy(async () => {
  window.__MF_RUNTIME_HOST_LOADS__.push({ at: Date.now(), status: "loading", url: remoteEntryUrl });
  const module = await loadRemote("remoteFederation/RemotePanel");
  window.__MF_RUNTIME_HOST_LOADS__.push({ at: Date.now(), status: "loaded", url: remoteEntryUrl });
  return module;
});

function HostBackendRows() {
  const [profile, setProfile] = useState("loading runtime host profile");
  const [detail, setDetail] = useState("loading runtime host detail");
  const [socket, setSocket] = useState("loading runtime host socket");

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/host-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setProfile(payload.label);
        setDetail(payload.detail);
      });

    const ws = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=runtime-host`);
    ws.onmessage = (message) => setSocket(message.data);

    return () => {
      active = false;
      ws.close();
    };
  }, []);

  return (
    <section className="runtime-host-rows" aria-label="runtime host backend rows">
      <p className="data-row" id="mf-runtime-host-backend-profile">
        {profile}
      </p>
      <p className="data-row" id="mf-runtime-host-backend-detail">
        {detail}
      </p>
      <p className="data-row" id="mf-runtime-host-backend-socket">
        {socket}
      </p>
    </section>
  );
}

function App() {
  return (
    <section
      className="runtime-host-shell"
      id="mf-runtime-host-shell"
      style={{
        "--runtime-host-border": runtimeHostCopy.panelBorder,
        "--runtime-host-bg": runtimeHostCopy.rootBackground,
      }}
    >
      <h1 id="mf-runtime-host-heading">{runtimeHostCopy.heading}</h1>
      <button className="action" id="mf-runtime-host-action" data-testid="mf-runtime-host-action">
        {runtimeHostCopy.action}
      </button>
      <p className="data-row" id="mf-runtime-host-config-source">
        runtime remote entry {remoteEntryUrl}
      </p>
      <HostBackendRows />
      <Suspense fallback={<p id="mf-runtime-remote-fallback">loading runtime remote</p>}>
        <RemotePanel backendOrigin={backendOrigin} />
      </Suspense>
    </section>
  );
}

function render() {
  const rootElement = document.querySelector("#root");
  if (!rootElement.__runtimeHostRoot) {
    rootElement.__runtimeHostRoot = createRoot(rootElement);
  }
  rootElement.__runtimeHostRoot.render(<App runtime={runtime} />);
}

render();

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css"], render);
}
