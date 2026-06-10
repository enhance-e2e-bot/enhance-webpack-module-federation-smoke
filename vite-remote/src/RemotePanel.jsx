import React, { useEffect, useState } from "react";
import { remoteCopy as initialRemoteCopy } from "./copy.js";
import "./remote.css";

let currentRemoteCopy = initialRemoteCopy;
const remoteCopyListeners = new Set();

function summarizeUpdatePayload(payload) {
  return {
    type: payload?.type,
    updates:
      payload?.updates?.map((update) => ({
        acceptedPath: update.acceptedPath,
        explicitImportRequired: update.explicitImportRequired,
        path: update.path,
        type: update.type,
      })) ?? [],
  };
}

function recordRemoteHmr(kind, detail = {}) {
  if (typeof window === "undefined") return;
  const diagnostics = (window.__viteRemoteHmrDiagnostics ??= []);
  diagnostics.push({
    detail,
    kind,
    moduleUrl: import.meta.url,
    timeOrigin: performance.timeOrigin,
    timestamp: Date.now(),
  });
  window.__viteRemoteCopyState = {
    acceptCount: window.__viteRemoteCopyState?.acceptCount ?? 0,
    heading: currentRemoteCopy.heading,
    listenerCount: remoteCopyListeners.size,
  };
}

if (import.meta.hot) {
  recordRemoteHmr("registered-copy-accept", {
    heading: currentRemoteCopy.heading,
  });
  import.meta.hot.on("vite:beforeUpdate", (payload) => {
    recordRemoteHmr("vite-before-update", summarizeUpdatePayload(payload));
  });
  import.meta.hot.on("vite:afterUpdate", (payload) => {
    recordRemoteHmr("vite-after-update", summarizeUpdatePayload(payload));
  });
  import.meta.hot.on("vite:error", (payload) => {
    recordRemoteHmr("vite-error", {
      message: payload?.err?.message,
    });
  });
  import.meta.hot.accept("./copy.js", (module) => {
    currentRemoteCopy = module.remoteCopy;
    if (typeof window !== "undefined") {
      window.__viteRemoteCopyState = {
        acceptCount: (window.__viteRemoteCopyState?.acceptCount ?? 0) + 1,
        heading: currentRemoteCopy.heading,
        listenerCount: remoteCopyListeners.size,
      };
    }
    recordRemoteHmr("copy-accept", {
      heading: currentRemoteCopy.heading,
      listenerCount: remoteCopyListeners.size,
    });
    for (const listener of remoteCopyListeners) listener(currentRemoteCopy);
  });
}

function useRemoteCopy() {
  const [copy, setCopy] = useState(currentRemoteCopy);

  useEffect(() => {
    remoteCopyListeners.add(setCopy);
    recordRemoteHmr("copy-listener-mounted", {
      heading: currentRemoteCopy.heading,
      listenerCount: remoteCopyListeners.size,
    });
    return () => remoteCopyListeners.delete(setCopy);
  }, []);

  return copy;
}

export default function RemotePanel({ backendUrl }) {
  const remoteCopy = useRemoteCopy();
  const [remoteBackend, setRemoteBackend] = useState("loading remote backend");
  const [providerFrameStatus, setProviderFrameStatus] = useState("waiting for provider iframe");
  const [providerPopupStatus, setProviderPopupStatus] = useState("waiting for provider popup");
  const backendPort = new URL(backendUrl).port;
  const providerFrameClientSecret = `federation-provider-frame-client-secret-${backendPort}`;
  const providerFrameSrc = `${backendUrl}/oauth/provider-frame?client_secret=${encodeURIComponent(providerFrameClientSecret)}&plain=kept`;

  useEffect(() => {
    let active = true;
    fetch(`${backendUrl}/api/remote-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (active) setRemoteBackend(payload.label);
      });

    return () => {
      active = false;
    };
  }, [backendUrl]);

  useEffect(() => {
    function handleMessage(event) {
      if (event.origin !== backendUrl) return;
      if (event.data?.type === "mf-provider-frame-ready") {
        setProviderFrameStatus(event.data.label);
      }
      if (event.data?.type === "mf-provider-popup-complete") {
        setProviderPopupStatus(event.data.label);
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [backendUrl]);

  function openProviderPopup() {
    setProviderPopupStatus("vite provider popup opened");
    window.open(`${backendUrl}/oauth/provider-popup?plain=kept`, "vite-provider-popup", "popup,width=520,height=420");
  }

  return (
    <section className="remote-panel">
      <h2 id="vite-remote-heading">{remoteCopy.heading}</h2>
      <button id="vite-remote-action" type="button">
        {remoteCopy.action}
      </button>
      <p id="vite-remote-backend">{remoteBackend}</p>
      <section className="provider-panel" id="vite-remote-provider-panel">
        <button id="vite-remote-provider-action" type="button">
          {remoteCopy.providerAction}
        </button>
        <p id="vite-remote-provider-frame-status">{providerFrameStatus}</p>
        <iframe
          aria-label={remoteCopy.providerFrameLabel}
          id="vite-remote-provider-frame"
          src={providerFrameSrc}
          title={remoteCopy.providerFrameLabel}
        />
        <button id="vite-remote-provider-popup-open" onClick={openProviderPopup} type="button">
          {remoteCopy.providerPopupOpen}
        </button>
        <p id="vite-remote-provider-popup-status">{providerPopupStatus}</p>
      </section>
    </section>
  );
}
