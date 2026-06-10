import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { configureRemotePublicPath } from "./configure-public-path.js";
import { remoteCopy } from "./copy.js";
import "./styles.css";

const RemoteLazyAssetPanel = lazy(() => import(/* webpackChunkName: "remote-lazy-asset-panel" */ "./RemoteLazyAssetPanel.jsx"));
const RemoteWidgetBoundary = lazy(() => import(/* webpackChunkName: "remote-widget-boundary" */ "./RemoteWidgetBoundary.jsx"));
let remoteHmrVersion = 0;
const remoteHmrListeners = new Set();

function emitRemoteHmrUpdate() {
  remoteHmrVersion += 1;
  for (const listener of remoteHmrListeners) listener(remoteHmrVersion);
}

function useRemoteHmrUpdate() {
  const [, setVersion] = useState(remoteHmrVersion);

  useEffect(() => {
    remoteHmrListeners.add(setVersion);
    return () => remoteHmrListeners.delete(setVersion);
  }, []);
}

function maskEntries(params) {
  const sensitive = /^(code|client_secret|access_token)$/i;
  return Array.from(params.entries())
    .map(([key, value]) => `${key}=${sensitive.test(key) ? "[redacted]" : value}`)
    .join("&");
}

const remoteOAuthCallbackSearchKeys = [
  "playground",
  "session",
  "remote",
  "widget",
  "vanilla",
  "vue",
  "svelte",
  "remoteIntegrity",
  "widgetIntegrity",
  "vanillaIntegrity",
  "vueIntegrity",
  "svelteIntegrity",
  "remoteCrossOrigin",
  "remotePublicPath",
  "widgetCrossOrigin",
  "vanillaCrossOrigin",
  "vueCrossOrigin",
  "svelteCrossOrigin",
];

function remoteOAuthCallbackUrl() {
  const url = new URL("/remote-callback", location.origin);
  const current = new URLSearchParams(location.search);
  const searchKeys =
    current.get("oauthCallbackConfig") === "runtime-config-only" ? ["playground", "session"] : remoteOAuthCallbackSearchKeys;

  for (const key of searchKeys) {
    const value = current.get(key);
    if (value) url.searchParams.set(key, value);
  }

  return url.toString();
}

class WidgetErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { message: "" };
  }

  static getDerivedStateFromError(error) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error) {
    window.__mfWidgetBoundaryError = error instanceof Error ? error.message : String(error);
  }

  render() {
    if (this.state.message) {
      return (
        <section className="widget-panel widget-error-panel" id="mf-widget-error-panel">
          <h3 id="mf-widget-error-heading">Widget panel error</h3>
          <p className="data-row" id="mf-widget-error-detail">
            {this.state.message}
          </p>
          <button className="action danger" id="mf-widget-error-action" onClick={() => location.reload()}>
            Reload widget
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}

function RemoteOAuthCallback() {
  const query = maskEntries(new URLSearchParams(location.search));
  const hash = maskEntries(new URLSearchParams(location.hash.slice(1)));

  return (
    <section className="remote-oauth-panel" id="mf-remote-oauth-panel">
      <h3>Remote OAuth callback</h3>
      <p className="data-row" id="mf-remote-oauth-query">
        {query}
      </p>
      <p className="data-row" id="mf-remote-oauth-hash">
        {hash}
      </p>
      <button className="action" id="mf-remote-oauth-action" data-testid="mf-remote-oauth-action">
        {remoteCopy.oauthAction}
      </button>
    </section>
  );
}

function RemoteClickAwayAuth({ backendOrigin }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState("remote auth panel closed");
  const openButtonRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    fetch(`${backendOrigin}/api/remote-auth-session`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setSession(payload.label);
      });

    function dismissOnOutsidePointer(event) {
      const target = event.target;
      if (openButtonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      window.__mfRemoteAuthDismissals = (window.__mfRemoteAuthDismissals || 0) + 1;
      setOpen(false);
    }

    document.addEventListener("pointerdown", dismissOnOutsidePointer);
    return () => {
      active = false;
      document.removeEventListener("pointerdown", dismissOnOutsidePointer);
    };
  }, [backendOrigin, open]);

  return (
    <div className="remote-auth-shell">
      <button
        className="action secondary"
        id="mf-remote-auth-open"
        onClick={() => {
          window.__mfRemoteAuthDismissals = window.__mfRemoteAuthDismissals || 0;
          setSession("loading remote auth session");
          setOpen(true);
        }}
        ref={openButtonRef}
      >
        {remoteCopy.authOpen}
      </button>
      {open ? (
        <section className="remote-auth-menu" id="mf-remote-auth-menu" ref={panelRef}>
          <button className="action" id="mf-remote-auth-action" data-testid="mf-remote-auth-action">
            {remoteCopy.authAction}
          </button>
          <p className="data-row" id="mf-remote-auth-backend">
            {session}
          </p>
        </section>
      ) : null}
    </div>
  );
}

function RemoteCaptureClickAwayAuth({ backendOrigin }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState("remote capture auth panel closed");
  const openButtonRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    fetch(`${backendOrigin}/api/remote-capture-auth-session`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setSession(payload.label);
      });

    function dismissOnOutsidePointer(event) {
      const target = event.target;
      if (openButtonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      window.__mfRemoteCaptureAuthDismissals = (window.__mfRemoteCaptureAuthDismissals || 0) + 1;
      setOpen(false);
    }

    document.addEventListener("pointerdown", dismissOnOutsidePointer, { capture: true });
    return () => {
      active = false;
      document.removeEventListener("pointerdown", dismissOnOutsidePointer, { capture: true });
    };
  }, [backendOrigin, open]);

  return (
    <div className="remote-auth-shell">
      <button
        className="action secondary"
        id="mf-remote-capture-auth-open"
        onClick={() => {
          window.__mfRemoteCaptureAuthDismissals = window.__mfRemoteCaptureAuthDismissals || 0;
          setSession("loading remote capture auth session");
          setOpen(true);
        }}
        ref={openButtonRef}
      >
        {remoteCopy.captureAuthOpen}
      </button>
      {open ? (
        <section className="remote-auth-menu remote-capture-auth-menu" id="mf-remote-capture-auth-menu" ref={panelRef}>
          <button className="action" id="mf-remote-capture-auth-action" data-testid="mf-remote-capture-auth-action">
            {remoteCopy.captureAuthAction}
          </button>
          <p className="data-row" id="mf-remote-capture-auth-backend">
            {session}
          </p>
        </section>
      ) : null}
    </div>
  );
}

function RemoteProviderAuth({ backendOrigin }) {
  const [frameSrc, setFrameSrc] = useState("");
  const [frameStatus, setFrameStatus] = useState("loading remote provider iframe");
  const [popupStatus, setPopupStatus] = useState("remote provider popup idle");

  useEffect(() => {
    const backendUrl = new URL(backendOrigin);
    const providerFrameClientSecret = `federation-provider-frame-client-secret-${backendUrl.port}`;
    const providerFrameUrl = new URL("/oauth/provider-frame", backendOrigin);
    providerFrameUrl.searchParams.set("client_secret", providerFrameClientSecret);
    providerFrameUrl.searchParams.set("plain", "kept");

    function handleProviderMessage(event) {
      if (event.origin !== backendOrigin) return;
      if (event.data?.type === "mf-provider-frame-ready") {
        window.__mfRemoteProviderFrameMessages = (window.__mfRemoteProviderFrameMessages || 0) + 1;
        setFrameStatus(event.data.label);
      }
      if (event.data?.type === "mf-provider-popup-complete") {
        window.__mfRemoteProviderPopupMessages = (window.__mfRemoteProviderPopupMessages || 0) + 1;
        setPopupStatus(event.data.label);
      }
    }

    window.addEventListener("message", handleProviderMessage);
    setFrameSrc(providerFrameUrl.toString());
    return () => window.removeEventListener("message", handleProviderMessage);
  }, [backendOrigin]);

  function openProviderPopup() {
    const providerPopupUrl = new URL("/oauth/provider-popup", backendOrigin);
    providerPopupUrl.searchParams.set("plain", "kept");
    const popup = window.open(providerPopupUrl.toString(), "mf-provider-popup", "popup,width=480,height=520");
    setPopupStatus(popup ? "remote provider popup opened" : "remote provider popup blocked");
  }

  return (
    <section className="remote-provider-panel" id="mf-remote-provider-panel">
      <button className="action" id="mf-remote-provider-action" data-testid="mf-remote-provider-action">
        {remoteCopy.providerAction}
      </button>
      <p className="data-row" id="mf-remote-provider-frame-status">
        {frameStatus}
      </p>
      {frameSrc ? (
        <iframe
          aria-label={remoteCopy.providerFrameLabel}
          id="mf-remote-provider-frame"
          src={frameSrc}
          title={remoteCopy.providerFrameLabel}
        />
      ) : null}
      <button className="action secondary" id="mf-remote-provider-popup-open" onClick={openProviderPopup}>
        {remoteCopy.providerPopupOpen}
      </button>
      <p className="data-row" id="mf-remote-provider-popup-status">
        {popupStatus}
      </p>
    </section>
  );
}

export default function RemotePanel({ backendOrigin }) {
  configureRemotePublicPath();
  useRemoteHmrUpdate();

  const [profile, setProfile] = useState("loading remote profile");
  const [detail, setDetail] = useState("loading remote detail");
  const [lazyAssetOpen, setLazyAssetOpen] = useState(false);
  const [socket, setSocket] = useState("loading remote socket");
  const [portalHost, setPortalHost] = useState(null);
  const remoteCallbackUrl = remoteOAuthCallbackUrl();
  const remoteOAuthStartUrl = `${backendOrigin}/oauth/start?callback=${encodeURIComponent(remoteCallbackUrl)}`;
  const isRemoteCallback = location.pathname === "/remote-callback";

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/remote-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setProfile(payload.label);
        setDetail(payload.detail);
      });

    const ws = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=remote`);
    ws.onmessage = (message) => setSocket(message.data);

    const node = document.createElement("div");
    node.className = "remote-portal-zone";
    node.id = "mf-remote-portal-root";
    document.body.appendChild(node);
    setPortalHost(node);

    return () => {
      active = false;
      ws.close();
      node.remove();
    };
  }, [backendOrigin]);

  return (
    <section className="remote-panel" id="mf-remote-panel">
      <h2 id="mf-remote-heading">{remoteCopy.heading}</h2>
      <button className="action" id="mf-remote-action" data-testid="mf-remote-action">
        {remoteCopy.action}
      </button>
      <a className="action secondary action-link" href={remoteOAuthStartUrl} id="mf-remote-oauth-start">
        {remoteCopy.oauthStart}
      </a>
      <RemoteClickAwayAuth backendOrigin={backendOrigin} />
      <RemoteCaptureClickAwayAuth backendOrigin={backendOrigin} />
      <RemoteProviderAuth backendOrigin={backendOrigin} />
      <button className="action secondary" id="mf-remote-lazy-asset-load" onClick={() => setLazyAssetOpen(true)}>
        {remoteCopy.lazyAssetLoad}
      </button>
      {lazyAssetOpen ? (
        <Suspense fallback={<p id="mf-remote-lazy-asset-fallback">loading remote lazy asset</p>}>
          <RemoteLazyAssetPanel backendOrigin={backendOrigin} />
        </Suspense>
      ) : null}
      {isRemoteCallback ? <RemoteOAuthCallback /> : null}
      <ul className="action-list">
        <li>
          <button className="action mf-remote-duplicate-action" data-testid="mf-remote-duplicate-action">
            {remoteCopy.duplicateFirst}
          </button>
        </li>
        <li>
          <button className="action mf-remote-duplicate-action" data-testid="mf-remote-duplicate-action">
            {remoteCopy.duplicateSecond}
          </button>
        </li>
      </ul>
      <button className="action secondary" id="mf-remote-dialog-open" onClick={() => document.querySelector("#mf-remote-dialog")?.showModal()}>
        Open remote dialog
      </button>
      <dialog id="mf-remote-dialog">
        <button className="action" id="mf-remote-dialog-action" data-testid="mf-remote-dialog-action">
          {remoteCopy.dialogAction}
        </button>
      </dialog>
      <button className="action secondary" popoverTarget="mf-remote-popover" id="mf-remote-popover-open">
        Open remote popover
      </button>
      <div popover="auto" id="mf-remote-popover">
        <button className="action" id="mf-remote-popover-action" data-testid="mf-remote-popover-action">
          {remoteCopy.popoverAction}
        </button>
      </div>
      <section className="rows" aria-label="remote backend rows">
        <p className="data-row" id="mf-remote-backend-profile">
          {profile}
        </p>
        <p className="data-row" id="mf-remote-backend-detail">
          {detail}
        </p>
        <p className="data-row" id="mf-remote-backend-socket">
          {socket}
        </p>
      </section>
      <WidgetErrorBoundary>
        <Suspense fallback={<p id="mf-widget-fallback">loading widget federation panel</p>}>
          <RemoteWidgetBoundary backendOrigin={backendOrigin} />
        </Suspense>
      </WidgetErrorBoundary>
      {portalHost
        ? createPortal(
            <button className="action danger" id="mf-remote-portal-action" data-testid="mf-remote:portal/action">
              {remoteCopy.portalAction}
            </button>,
            portalHost
          )
        : null}
    </section>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css", "./RemoteLazyAssetPanel.jsx"], emitRemoteHmrUpdate);
}
