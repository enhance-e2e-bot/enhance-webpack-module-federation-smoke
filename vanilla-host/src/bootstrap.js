import React from "react";
import { createRoot } from "react-dom/client";
import RemotePanel from "remoteFederation/RemotePanel";
import { mountVanillaIsland } from "vanillaFederation/VanillaIsland";
import { vanillaHostCopy } from "./copy.js";
import "./styles.css";

// source-map-only-federation-vanilla-host-secret-durable

const backendOrigin = window.__MF_BACKEND_ORIGIN__;
const root = document.querySelector("#root");
let backendSocket;
let eventSource;
let appSocket;
let reactRemoteRoot;
let vanillaCleanup;

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function template() {
  const generated = `<button class="action secondary" id="mf-vanilla-host-generated-action" data-testid="mf-vanilla-host-generated-action">${escapeHtml(
    vanillaHostCopy.generatedAction
  )}</button>`;
  return `
    <main class="app-shell">
      <h1 id="mf-vanilla-host-heading">${escapeHtml(vanillaHostCopy.heading)}</h1>
      <section class="vanilla-host-panel" id="mf-vanilla-host-panel">
        <h2>Vanilla host</h2>
        <button class="action" id="mf-vanilla-host-action" data-testid="mf-vanilla-host-action">${escapeHtml(vanillaHostCopy.action)}</button>
        <div>${generated}</div>
        <p class="data-row" id="mf-vanilla-host-backend-profile">loading vanilla host backend profile</p>
        <p class="data-row" id="mf-vanilla-host-backend-event">loading vanilla host event stream</p>
        <p class="data-row" id="mf-vanilla-host-backend-socket">loading vanilla host websocket</p>
        <p class="data-row" id="mf-vanilla-host-app-socket">loading vanilla host same-origin websocket</p>
      </section>
      <section class="vanilla-host-adapter-grid" aria-label="vanilla host federation adapters">
        <section class="vanilla-host-adapter-panel" id="mf-vanilla-host-react-adapter-panel">
          <h2>React remote adapter</h2>
          <button class="action secondary" id="mf-vanilla-host-react-adapter-action" data-testid="mf-vanilla-host-react-adapter-action">${escapeHtml(
            vanillaHostCopy.reactAdapterAction
          )}</button>
          <div id="mf-vanilla-host-react-remote-mount">
            <p id="mf-vanilla-host-remote-fallback">loading React remote from vanilla host</p>
          </div>
        </section>
        <section class="vanilla-host-adapter-panel" id="mf-vanilla-host-vanilla-adapter-panel">
          <h2>Vanilla remote adapter</h2>
          <button class="action secondary" id="mf-vanilla-host-vanilla-adapter-action" data-testid="mf-vanilla-host-vanilla-adapter-action">${escapeHtml(
            vanillaHostCopy.vanillaAdapterAction
          )}</button>
          <div id="mf-vanilla-host-vanilla-remote-mount">
            <p id="mf-vanilla-host-vanilla-fallback">loading vanilla remote from vanilla host</p>
          </div>
        </section>
      </section>
    </main>
  `;
}

async function loadBackend() {
  const response = await fetch(`${backendOrigin}/api/host-profile`);
  const payload = await response.json();
  document.querySelector("#mf-vanilla-host-backend-profile").textContent = payload.label;
}

function connectBackendStreams() {
  eventSource = new EventSource(`${backendOrigin}/events`);
  eventSource.onmessage = (event) => {
    const target = document.querySelector("#mf-vanilla-host-backend-event");
    if (target) target.textContent = event.data;
  };

  backendSocket = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=vanilla-host`);
  backendSocket.onmessage = (event) => {
    const target = document.querySelector("#mf-vanilla-host-backend-socket");
    if (target) target.textContent = event.data;
  };

  appSocket = new WebSocket(`${location.origin.replace("http", "ws")}/vanilla-host-ws?scope=vanilla-host-app`);
  appSocket.onmessage = (event) => {
    const target = document.querySelector("#mf-vanilla-host-app-socket");
    if (target) target.textContent = event.data;
  };
}

function mountFederatedAdapters() {
  const reactTarget = document.querySelector("#mf-vanilla-host-react-remote-mount");
  reactRemoteRoot = createRoot(reactTarget);
  reactRemoteRoot.render(React.createElement(RemotePanel, { backendOrigin }));

  const vanillaTarget = document.querySelector("#mf-vanilla-host-vanilla-remote-mount");
  vanillaCleanup = mountVanillaIsland(vanillaTarget, { backendOrigin });
}

function cleanup() {
  backendSocket?.close();
  backendSocket = null;
  eventSource?.close();
  eventSource = null;
  appSocket?.close();
  appSocket = null;
  reactRemoteRoot?.unmount();
  reactRemoteRoot = null;
  vanillaCleanup?.();
  vanillaCleanup = null;
}

function render() {
  cleanup();
  root.innerHTML = template();
  void loadBackend();
  connectBackendStreams();
  mountFederatedAdapters();
}

render();

if (import.meta.webpackHot) {
  import.meta.webpackHot.accept(["./copy.js", "./styles.css"], render);
  import.meta.webpackHot.dispose(cleanup);
}
