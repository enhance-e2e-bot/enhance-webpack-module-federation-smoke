import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import widgetAssetUrl from "./widget-badge.svg";
import { widgetCopy } from "./copy";
import "./styles.css";

const directWorkerBlockedPolicy = "direct remote worker blocked by browser policy";
const directWorkerConstructedPolicy = "direct remote worker constructed from widget remote";
const directWorkerScriptFetched = "direct worker script fetched from widget remote";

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
  const [profile, setProfile] = useState("loading widget profile");
  const [detail, setDetail] = useState("loading widget detail");
  const [socket, setSocket] = useState("loading widget socket");
  const [directWorkerPolicy, setDirectWorkerPolicy] = useState("checking direct worker policy");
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

    import("./widget-lazy-metric").then(({ widgetMetric }) => {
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
