import React, { useEffect, useState } from "react";
import { remoteCopy, remoteSourceMapSecret } from "./copy.js";
import "./styles.css";

export default function RemotePanel() {
  const [backendLabel, setBackendLabel] = useState("loading rspack remote backend");
  const [, setHotVersion] = useState(0);
  const backendOrigin = `http://localhost:${process.env.MF_BACKEND_PORT}`;

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/remote-profile`, { credentials: "include" })
      .then((response) => response.json())
      .then((payload) => {
        if (active) setBackendLabel(payload.label);
      });
    return () => {
      active = false;
    };
  }, [backendOrigin]);

  useEffect(() => {
    const bump = () => setHotVersion((value) => value + 1);
    window.addEventListener("rspack-remote-copy-update", bump);
    return () => window.removeEventListener("rspack-remote-copy-update", bump);
  }, []);

  return (
    <section className="rspack-remote-panel" data-source-secret={remoteSourceMapSecret}>
      <h2 id="rspack-remote-heading">{remoteCopy.heading}</h2>
      <button id="rspack-remote-action" className="rspack-action">
        {remoteCopy.action}
      </button>
      <p id="rspack-remote-backend" className="rspack-row">
        {backendLabel}
      </p>
    </section>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css"], () => {
    window.dispatchEvent(new Event("rspack-remote-copy-update"));
  });
}
