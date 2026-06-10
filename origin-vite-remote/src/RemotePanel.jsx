import React, { useEffect, useState } from "react";
import { remoteCopy } from "./copy.js";
import "./remote.css";

export default function RemotePanel({ backendUrl }) {
  const [remoteBackend, setRemoteBackend] = useState("loading remote backend");
  const [providerFrameStatus, setProviderFrameStatus] = useState("waiting for provider iframe");
  const [providerPopupStatus, setProviderPopupStatus] = useState("waiting for provider popup");
  const backendPort = new URL(backendUrl).port;
  const providerFrameClientSecret = `origin-vite-provider-frame-client-secret-${backendPort}`;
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
    setProviderPopupStatus("originjs vite provider popup opened");
    window.open(`${backendUrl}/oauth/provider-popup?plain=kept`, "origin-vite-provider-popup", "popup,width=520,height=420");
  }

  return (
    <section className="remote-panel">
      <h2 id="origin-vite-remote-heading">{remoteCopy.heading}</h2>
      <button id="origin-vite-remote-action" type="button">
        {remoteCopy.action}
      </button>
      <p id="origin-vite-remote-backend">{remoteBackend}</p>
      <section className="provider-panel" id="origin-vite-remote-provider-panel">
        <button id="origin-vite-remote-provider-action" type="button">
          {remoteCopy.providerAction}
        </button>
        <p id="origin-vite-remote-provider-frame-status">{providerFrameStatus}</p>
        <iframe
          aria-label={remoteCopy.providerFrameLabel}
          id="origin-vite-remote-provider-frame"
          src={providerFrameSrc}
          title={remoteCopy.providerFrameLabel}
        />
        <button id="origin-vite-remote-provider-popup-open" onClick={openProviderPopup} type="button">
          {remoteCopy.providerPopupOpen}
        </button>
        <p id="origin-vite-remote-provider-popup-status">{providerPopupStatus}</p>
      </section>
    </section>
  );
}
