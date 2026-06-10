import React, { Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { hostCopy } from "./copy.js";
import "./styles.css";

const RemotePanel = React.lazy(() => import("originViteRemote/RemotePanel"));
const backendPort = Number(import.meta.env.VITE_BACKEND_PORT ?? "8541");
const backendUrl = `http://localhost:${backendPort}`;

class RemoteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <section className="remote-error-panel" id="origin-vite-remote-error-panel">
          <h2 id="origin-vite-remote-error-heading">Remote panel error</h2>
          <p id="origin-vite-remote-error-detail">{this.state.error.message}</p>
          <button id="origin-vite-remote-error-action" onClick={() => location.reload()} type="button">
            Reload remote
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}

function App() {
  const [hostBackend, setHostBackend] = useState("loading host backend");
  const [socketStatus, setSocketStatus] = useState("waiting for backend websocket");

  useEffect(() => {
    let active = true;
    fetch(`${backendUrl}/api/host-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (active) setHostBackend(payload.label);
      });

    const socket = new WebSocket(`ws://localhost:${backendPort}/socket?scope=origin-vite-host`);
    socket.addEventListener("message", (event) => {
      if (active) setSocketStatus(event.data);
    });

    return () => {
      active = false;
      socket.close();
    };
  }, []);

  return (
    <main className="shell" data-smoke-root="origin-vite-federation">
      <p className="eyebrow">OriginJS Vite Module Federation</p>
      <section className="panel host-panel">
        <h1 id="origin-vite-host-heading">{hostCopy.heading}</h1>
        <button id="origin-vite-host-action" type="button">
          {hostCopy.action}
        </button>
        <p id="origin-vite-host-backend">{hostBackend}</p>
        <p id="origin-vite-host-socket">{socketStatus}</p>
      </section>
      <RemoteErrorBoundary>
        <Suspense fallback={<p id="origin-vite-remote-fallback">loading originjs vite remote</p>}>
          <RemotePanel backendUrl={backendUrl} />
        </Suspense>
      </RemoteErrorBoundary>
    </main>
  );
}

const rootElement = document.getElementById("root");
const root = globalThis.__originViteFederationHostRoot ?? createRoot(rootElement);
globalThis.__originViteFederationHostRoot = root;
root.render(<App />);
