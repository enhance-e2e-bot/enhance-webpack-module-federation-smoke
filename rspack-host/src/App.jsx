import React, { Suspense, useEffect, useState } from "react";
import { hostCopy, hostSourceMapSecret } from "./copy.js";
import "./styles.css";

const RemotePanel = React.lazy(() => import("rspackRemoteFederation/RemotePanel"));

function useBackendProfile() {
  const [label, setLabel] = useState("loading rspack host backend");
  const backendOrigin = `http://localhost:${process.env.MF_BACKEND_PORT}`;

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/host-profile`, { credentials: "include" })
      .then((response) => response.json())
      .then((payload) => {
        if (active) setLabel(payload.label);
      });
    return () => {
      active = false;
    };
  }, [backendOrigin]);

  return label;
}

function useBackendSocket() {
  const [status, setStatus] = useState("opening rspack backend socket");
  const backendOrigin = `ws://localhost:${process.env.MF_BACKEND_PORT}`;

  useEffect(() => {
    const socket = new WebSocket(`${backendOrigin}/socket?scope=rspack-host`);
    socket.addEventListener("message", (event) => setStatus(String(event.data)));
    return () => socket.close();
  }, [backendOrigin]);

  return status;
}

export function App() {
  const backendLabel = useBackendProfile();
  const backendSocket = useBackendSocket();
  const [, setHotVersion] = useState(0);

  useEffect(() => {
    const bump = () => setHotVersion((value) => value + 1);
    window.addEventListener("rspack-host-copy-update", bump);
    return () => window.removeEventListener("rspack-host-copy-update", bump);
  }, []);

  return (
    <main className="rspack-shell" data-source-secret={hostSourceMapSecret}>
      <section className="rspack-band">
        <p className="rspack-kicker">Rspack Module Federation</p>
        <h1 id="rspack-host-heading">{hostCopy.heading}</h1>
        <button id="rspack-host-action" className="rspack-action">
          {hostCopy.action}
        </button>
        <p id="rspack-host-backend" className="rspack-row">
          {backendLabel}
        </p>
        <p id="rspack-host-socket" className="rspack-row">
          {backendSocket}
        </p>
      </section>
      <Suspense fallback={<p id="rspack-remote-fallback">loading rspack remote</p>}>
        <RemotePanel />
      </Suspense>
    </main>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css"], () => {
    window.dispatchEvent(new Event("rspack-host-copy-update"));
  });
}
