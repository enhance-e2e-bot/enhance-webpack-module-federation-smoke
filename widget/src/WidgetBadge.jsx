import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import widgetAssetUrl from "./widget-badge.svg";
import { widgetCopy } from "./copy.js";
import "./styles.css";

const directWorkerBlockedPolicy = "direct remote worker blocked by browser policy";
const directWorkerConstructedPolicy = "direct remote worker constructed from widget remote";
const directWorkerScriptFetched = "direct worker script fetched from widget remote";
const shadowBackendLoading = "loading widget shadow backend";
let widgetHmrVersion = 0;
const widgetHmrListeners = new Set();

function emitWidgetHmrUpdate() {
  widgetHmrVersion += 1;
  for (const listener of widgetHmrListeners) {
    listener(widgetHmrVersion);
  }
}

function useWidgetHmrUpdate() {
  const [, setVersion] = useState(widgetHmrVersion);

  useEffect(() => {
    widgetHmrListeners.add(setVersion);
    return () => {
      widgetHmrListeners.delete(setVersion);
    };
  }, []);
}

class FederationWidgetShadowCard extends HTMLElement {
  static get observedAttributes() {
    return ["action", "backend-origin"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.backendLabel = shadowBackendLoading;
  }

  connectedCallback() {
    this.loadBackend();
    this.render();
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (name === "backend-origin" && this.isConnected) this.loadBackend();
    this.render();
  }

  loadBackend() {
    const backendOrigin = this.getAttribute("backend-origin");
    if (!backendOrigin) return;
    fetch(`${backendOrigin}/api/widget-shadow`)
      .then((response) => response.json())
      .then((payload) => {
        this.backendLabel = payload.label;
        this.render();
      });
  }

  render() {
    if (!this.shadowRoot) return;
    const action = this.getAttribute("action") || "";
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
        }

        .shadow-card {
          border: 2px dashed #7b535b;
          border-radius: 8px;
          display: grid;
          gap: 10px;
          padding: 12px;
        }

        button {
          background: #405f6f;
          border: 0;
          border-radius: 6px;
          color: white;
          cursor: pointer;
          font: inherit;
          min-height: 38px;
          padding: 0 12px;
        }

        p {
          background: #f1f5f6;
          border-radius: 6px;
          margin: 0;
          padding: 10px 12px;
        }
      </style>
      <section class="shadow-card" id="mf-widget-shadow-card">
        <button id="mf-widget-shadow-action" data-testid="mf-widget-shadow-action">${action}</button>
        <p id="mf-widget-shadow-backend">${this.backendLabel}</p>
      </section>
    `;
  }
}

if (!customElements.get("mf-widget-shadow-card")) {
  customElements.define("mf-widget-shadow-card", FederationWidgetShadowCard);
}

function buildBlobWorkerSource(workerResult) {
  return `
self.onmessage = async (event) => {
  const response = await fetch(event.data.backendOrigin + "/api/widget-worker");
  const payload = await response.json();
  self.postMessage({ label: ${JSON.stringify(workerResult)} + ": " + payload.label });
};
`;
}

export default function WidgetBadge({ backendOrigin }) {
  useWidgetHmrUpdate();

  const [profile, setProfile] = useState("loading widget profile");
  const [detail, setDetail] = useState("loading widget detail");
  const [socket, setSocket] = useState("loading widget socket");
  const [directWorkerPolicy, setDirectWorkerPolicy] = useState("checking direct worker policy");
  const [providerFrameSrc, setProviderFrameSrc] = useState("");
  const [providerFrameStatus, setProviderFrameStatus] = useState("loading widget provider iframe");
  const [providerPopupStatus, setProviderPopupStatus] = useState("widget provider popup idle");
  const [workerScriptStatus, setWorkerScriptStatus] = useState("checking direct worker script");
  const [workerResult, setWorkerResult] = useState("loading widget worker");
  const [lazyMetric, setLazyMetric] = useState("loading widget lazy metric");
  const [portalHost, setPortalHost] = useState(null);

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/widget-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setProfile(payload.label);
        setDetail(payload.detail);
      });

    const ws = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=widget`);
    ws.onmessage = (message) => setSocket(message.data);

    const node = document.createElement("div");
    node.className = "widget-portal-zone";
    node.id = "mf-widget-portal-root";
    document.body.appendChild(node);
    setPortalHost(node);

    return () => {
      active = false;
      ws.close();
      node.remove();
    };
  }, [backendOrigin]);

  useEffect(() => {
    let active = true;
    let blobWorker = null;
    let blobWorkerUrl = null;

    import("./widget-lazy-metric.js").then(({ widgetMetric }) => {
      if (active) setLazyMetric(widgetMetric());
    });

    const directWorkerUrl = new URL("./widget-worker.js", import.meta.url);
    fetch(directWorkerUrl)
      .then((response) => {
        if (!response.ok) throw new Error(`status ${response.status}`);
        if (active) setWorkerScriptStatus(directWorkerScriptFetched);
      })
      .catch((error) => {
        if (active) setWorkerScriptStatus(`direct worker script fetch failed: ${error.message}`);
      });

    try {
      const directWorker = new Worker(directWorkerUrl, { name: "mf-widget-direct-worker", type: "module" });
      directWorker.terminate();
      if (active) setDirectWorkerPolicy(directWorkerConstructedPolicy);
    } catch {
      if (active) setDirectWorkerPolicy(directWorkerBlockedPolicy);
    }

    blobWorkerUrl = URL.createObjectURL(new Blob([buildBlobWorkerSource(widgetCopy.workerResult)], { type: "text/javascript" }));
    blobWorker = new Worker(blobWorkerUrl, { name: "mf-widget-blob-worker", type: "module" });
    blobWorker.onmessage = (message) => {
      if (active) setWorkerResult(message.data.label);
    };
    blobWorker.postMessage({ backendOrigin });

    return () => {
      active = false;
      blobWorker?.terminate();
      if (blobWorkerUrl) URL.revokeObjectURL(blobWorkerUrl);
    };
  }, [backendOrigin, widgetCopy.lazyMetric, widgetCopy.workerResult]);

  useEffect(() => {
    const backendUrl = new URL(backendOrigin);
    const providerFrameClientSecret = `federation-widget-provider-frame-client-secret-${backendUrl.port}`;
    const providerFrameUrl = new URL("/oauth/provider-frame", backendOrigin);
    providerFrameUrl.searchParams.set("client_secret", providerFrameClientSecret);
    providerFrameUrl.searchParams.set("plain", "kept");
    providerFrameUrl.searchParams.set("scope", "widget");

    function handleProviderMessage(event) {
      if (event.origin !== backendOrigin) return;
      if (event.data?.type === "mf-provider-frame-ready") {
        window.__mfWidgetProviderFrameMessages = (window.__mfWidgetProviderFrameMessages || 0) + 1;
        setProviderFrameStatus(event.data.label);
      }
      if (event.data?.type === "mf-provider-popup-complete") {
        window.__mfWidgetProviderPopupMessages = (window.__mfWidgetProviderPopupMessages || 0) + 1;
        setProviderPopupStatus(event.data.label);
      }
    }

    window.addEventListener("message", handleProviderMessage);
    setProviderFrameSrc(providerFrameUrl.toString());
    return () => window.removeEventListener("message", handleProviderMessage);
  }, [backendOrigin]);

  function openWidgetProviderPopup() {
    const providerPopupUrl = new URL("/oauth/provider-popup", backendOrigin);
    providerPopupUrl.searchParams.set("plain", "kept");
    providerPopupUrl.searchParams.set("scope", "widget");
    const popup = window.open(providerPopupUrl.toString(), "mf-widget-provider-popup", "popup,width=480,height=520");
    setProviderPopupStatus(popup ? "widget provider popup opened" : "widget provider popup blocked");
  }

  return (
    <section className="widget-panel" id="mf-widget-panel">
      <h3 id="mf-widget-heading">{widgetCopy.heading}</h3>
      <button className="action" id="mf-widget-action" data-testid="mf-widget-action">
        {widgetCopy.action}
      </button>
      <ul className="action-list">
        <li>
          <button className="action mf-widget-duplicate-action" data-testid="mf-widget-duplicate-action">
            {widgetCopy.duplicateFirst}
          </button>
        </li>
        <li>
          <button className="action mf-widget-duplicate-action" data-testid="mf-widget-duplicate-action">
            {widgetCopy.duplicateSecond}
          </button>
        </li>
      </ul>
      <section className="rows" aria-label="widget backend rows">
        <p className="data-row" id="mf-widget-backend-profile">
          {profile}
        </p>
        <p className="data-row" id="mf-widget-backend-detail">
          {detail}
        </p>
        <p className="data-row" id="mf-widget-backend-socket">
          {socket}
        </p>
        <p className="data-row" id="mf-widget-direct-worker-policy">
          {directWorkerPolicy}
        </p>
        <p className="data-row" id="mf-widget-worker-script-status">
          {workerScriptStatus}
        </p>
        <p className="data-row" id="mf-widget-worker-result">
          {workerResult}
        </p>
        <p className="data-row" id="mf-widget-lazy-metric">
          {lazyMetric}
        </p>
      </section>
      <figure className="widget-asset-frame">
        <img
          alt="Module Federation widget asset"
          data-testid="mf-widget-asset"
          height="32"
          id="mf-widget-asset"
          src={widgetAssetUrl}
          width="32"
        />
        <figcaption id="mf-widget-asset-caption">widget asset loaded from federation remote</figcaption>
      </figure>
      <section className="widget-provider-panel" id="mf-widget-provider-panel">
        <button className="action" id="mf-widget-provider-action" data-testid="mf-widget-provider-action">
          {widgetCopy.providerAction}
        </button>
        <p className="data-row" id="mf-widget-provider-frame-status">
          {providerFrameStatus}
        </p>
        {providerFrameSrc ? (
          <iframe
            aria-label={widgetCopy.providerFrameLabel}
            id="mf-widget-provider-frame"
            src={providerFrameSrc}
            title={widgetCopy.providerFrameLabel}
          />
        ) : null}
        <button className="action secondary" id="mf-widget-provider-popup-open" onClick={openWidgetProviderPopup}>
          {widgetCopy.providerPopupOpen}
        </button>
        <p className="data-row" id="mf-widget-provider-popup-status">
          {providerPopupStatus}
        </p>
      </section>
      <mf-widget-shadow-card
        action={widgetCopy.shadowAction}
        backend-origin={backendOrigin}
        id="mf-widget-shadow-host"
      ></mf-widget-shadow-card>
      {portalHost
        ? createPortal(
            <button className="action secondary" id="mf-widget-portal-action" data-testid="mf-widget:portal/action">
              {widgetCopy.portalAction}
            </button>,
            portalHost
          )
        : null}
    </section>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css", "./widget-lazy-metric.js"], emitWidgetHmrUpdate);
}
