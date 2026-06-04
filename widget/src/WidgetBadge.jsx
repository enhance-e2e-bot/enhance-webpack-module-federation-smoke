import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { widgetCopy } from "./copy";
import "./styles.css";

export default function WidgetBadge({ backendOrigin }) {
  const [profile, setProfile] = useState("loading widget profile");
  const [detail, setDetail] = useState("loading widget detail");
  const [socket, setSocket] = useState("loading widget socket");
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
      </section>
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
