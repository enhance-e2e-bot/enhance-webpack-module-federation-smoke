import { loadRemote } from "@module-federation/runtime";
import React, { Suspense, useEffect, useState } from "react";
import { hostCopy } from "./copy.js";

const RemotePanel = React.lazy(() =>
  loadRemote("vite_remote/RemotePanel").then((module) => {
    if (!module) throw new Error("Vite remote module did not load");
    return module;
  })
);

const backendPort = Number(import.meta.env.VITE_BACKEND_PORT ?? "8541");
const backendUrl = `http://localhost:${backendPort}`;

export default function App() {
  const [hostBackend, setHostBackend] = useState("loading host backend");
  const [socketStatus, setSocketStatus] = useState("waiting for backend websocket");

  useEffect(() => {
    let active = true;
    fetch(`${backendUrl}/api/host-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (active) setHostBackend(payload.label);
      });

    const socket = new WebSocket(`ws://localhost:${backendPort}/socket?scope=vite-host`);
    socket.addEventListener("message", (event) => {
      if (active) setSocketStatus(event.data);
    });

    return () => {
      active = false;
      socket.close();
    };
  }, []);

  return (
    <main className="shell" data-smoke-root="vite-federation">
      <p className="eyebrow">Vite Module Federation</p>
      <section className="panel host-panel">
        <h1 id="vite-host-heading">{hostCopy.heading}</h1>
        <button id="vite-host-action" type="button">
          {hostCopy.action}
        </button>
        <p id="vite-host-backend">{hostBackend}</p>
        <p id="vite-host-socket">{socketStatus}</p>
      </section>
      <Suspense fallback={<p id="vite-remote-fallback">loading vite remote</p>}>
        <RemotePanel backendUrl={backendUrl} />
      </Suspense>
    </main>
  );
}
