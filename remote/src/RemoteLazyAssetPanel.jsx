import React, { useEffect, useState } from "react";
import remoteLazyAssetUrl from "./remote-lazy-asset.svg";
import { remoteCopy } from "./copy.js";

let remoteLazyAssetHmrVersion = 0;
const remoteLazyAssetHmrListeners = new Set();

function emitRemoteLazyAssetHmrUpdate() {
  remoteLazyAssetHmrVersion += 1;
  window.__mfRemoteLazyAssetHmrUpdates = (window.__mfRemoteLazyAssetHmrUpdates || 0) + 1;
  for (const listener of remoteLazyAssetHmrListeners) listener(remoteLazyAssetHmrVersion);
}

function useRemoteLazyAssetHmrUpdate() {
  const [, setVersion] = useState(remoteLazyAssetHmrVersion);

  useEffect(() => {
    remoteLazyAssetHmrListeners.add(setVersion);
    return () => remoteLazyAssetHmrListeners.delete(setVersion);
  }, []);
}

export default function RemoteLazyAssetPanel({ backendOrigin }) {
  useRemoteLazyAssetHmrUpdate();

  const [backendLabel, setBackendLabel] = useState("loading remote lazy asset backend");

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/remote-lazy-asset`)
      .then((response) => response.json())
      .then((payload) => {
        if (active) setBackendLabel(payload.label);
      });

    return () => {
      active = false;
    };
  }, [backendOrigin]);

  return (
    <section className="remote-lazy-asset-panel" id="mf-remote-lazy-asset-panel">
      <button className="action" id="mf-remote-lazy-asset-action" data-testid="mf-remote-lazy-asset-action">
        {remoteCopy.lazyAssetAction}
      </button>
      <p className="data-row" id="mf-remote-lazy-asset-backend">
        {backendLabel}
      </p>
      <figure className="remote-lazy-asset-frame">
        <img
          alt={remoteCopy.lazyAssetAlt}
          data-testid="mf-remote-lazy-asset-image"
          height="48"
          id="mf-remote-lazy-asset-image"
          src={remoteLazyAssetUrl}
          width="48"
        />
        <figcaption id="mf-remote-lazy-asset-caption">{remoteCopy.lazyAssetCaption}</figcaption>
      </figure>
    </section>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css"], emitRemoteLazyAssetHmrUpdate);
}
