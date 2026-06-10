import { init, loadRemote } from "@module-federation/runtime";
import React, { Suspense, lazy, useEffect, useState } from "react";
import * as ReactDom from "react-dom";
import * as ReactDomClient from "react-dom/client";
import { createRoot } from "react-dom/client";
import * as ReactJsxRuntime from "react/jsx-runtime";
import { esmRuntimeHostCopy } from "./copy.js";
import "./styles.css";

const backendOrigin = window.__MF_BACKEND_ORIGIN__;
const viteRemoteEntryUrl = window.__MF_VITE_REMOTE_ENTRY_URL__;

window.__MF_ESM_RUNTIME_HOST_LOADS__ = window.__MF_ESM_RUNTIME_HOST_LOADS__ || [];
window.__mfCspViolations = window.__mfCspViolations || [];
window.addEventListener("securitypolicyviolation", (event) => {
  window.__mfCspViolations.push({
    blockedURI: event.blockedURI,
    effectiveDirective: event.effectiveDirective,
    violatedDirective: event.violatedDirective,
  });
});

async function installViteReactRefreshPreamble() {
  if (window.__vite_plugin_react_preamble_installed__) return;
  const remoteOrigin = new URL(viteRemoteEntryUrl).origin;
  const RefreshRuntime = await import(/* webpackIgnore: true */ `${remoteOrigin}/@react-refresh`);
  RefreshRuntime.default.injectIntoGlobalHook(window);
  window.$RefreshReg$ = () => {};
  window.$RefreshSig$ = () => (type) => type;
  window.__vite_plugin_react_preamble_installed__ = true;
}

const runtime = init({
  name: "esmRuntimeHost",
  remotes: [
    {
      entry: viteRemoteEntryUrl,
      entryGlobalName: "vite_remote",
      name: "vite_remote",
      type: "module",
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
    "react-dom/client": {
      lib: () => ReactDomClient,
      shareConfig: { requiredVersion: false, singleton: true },
      version: ReactDom.version,
    },
    "react/jsx-runtime": {
      lib: () => ReactJsxRuntime,
      shareConfig: { requiredVersion: false, singleton: true },
      version: React.version,
    },
  },
});

const RemotePanel = lazy(async () => {
  window.__MF_ESM_RUNTIME_HOST_LOADS__.push({ at: Date.now(), status: "loading", url: viteRemoteEntryUrl });
  await installViteReactRefreshPreamble();
  const module = await loadRemote("vite_remote/RemotePanel");
  window.__MF_ESM_RUNTIME_HOST_LOADS__.push({
    at: Date.now(),
    keys: Object.keys(module || {}),
    status: "loaded",
    url: viteRemoteEntryUrl,
  });
  if (!module) throw new Error("Vite module remote did not load");
  return module.default ? module : { default: module };
});

function HostBackendRows() {
  const [profile, setProfile] = useState("loading ESM runtime host profile");
  const [socket, setSocket] = useState("loading ESM runtime host socket");

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/host-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (active) setProfile(payload.label);
      });

    const ws = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=esm-runtime-vite-host`);
    ws.onmessage = (message) => setSocket(message.data);

    return () => {
      active = false;
      ws.close();
    };
  }, []);

  return (
    <section aria-label="ESM runtime host backend rows" className="host-panel">
      <p className="data-row" id="mf-esm-runtime-host-backend-profile">
        {profile}
      </p>
      <p className="data-row" id="mf-esm-runtime-host-backend-socket">
        {socket}
      </p>
    </section>
  );
}

function App() {
  return (
    <main
      className="esm-runtime-host-shell"
      data-smoke-root="esm-runtime-vite-federation"
      id="mf-esm-runtime-host-shell"
      style={{
        "--esm-runtime-host-bg": esmRuntimeHostCopy.rootBackground,
        "--esm-runtime-host-border": esmRuntimeHostCopy.panelBorder,
      }}
    >
      <p className="eyebrow">ESM Runtime Module Federation</p>
      <section className="host-panel">
        <h1 id="mf-esm-runtime-host-heading">{esmRuntimeHostCopy.heading}</h1>
        <button id="mf-esm-runtime-host-action" type="button">
          {esmRuntimeHostCopy.action}
        </button>
        <p className="data-row" id="mf-esm-runtime-host-config-source">
          vite remote entry {viteRemoteEntryUrl}
        </p>
      </section>
      <HostBackendRows />
      <Suspense fallback={<p id="mf-esm-runtime-remote-fallback">loading ESM runtime remote</p>}>
        <RemotePanel backendUrl={backendOrigin} />
      </Suspense>
    </main>
  );
}

function render() {
  const rootElement = document.querySelector("#root");
  if (!rootElement.__esmRuntimeHostRoot) {
    rootElement.__esmRuntimeHostRoot = createRoot(rootElement);
  }
  rootElement.__esmRuntimeHostRoot.render(<App runtime={runtime} />);
}

render();

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css"], render);
}
