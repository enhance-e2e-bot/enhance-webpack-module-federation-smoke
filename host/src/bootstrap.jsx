import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { hostCopy } from "./copy.js";
import "./styles.css";

const RemotePanel = lazy(() => import("remoteFederation/RemotePanel"));
const LazyFederationRoute = lazy(() => import("./LazyFederationRoute.jsx"));

const backendPort = process.env.MF_BACKEND_PORT;
const hostPort = process.env.MF_HOST_PORT;
const vanillaPort = process.env.MF_VANILLA_PORT;
const backendOrigin = `http://localhost:${backendPort}`;
const hostOrigin = `http://localhost:${hostPort}`;
const vanillaLoopbackOrigin = `http://127.0.0.1:${vanillaPort}`;

function maskEntries(params) {
  const sensitive = /^(code|client_secret|access_token)$/i;
  return Array.from(params.entries())
    .map(([key, value]) => `${key}=${sensitive.test(key) ? "[redacted]" : value}`)
    .join("&");
}

function navigate(path) {
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function usePathname() {
  const [pathname, setPathname] = useState(location.pathname);
  useEffect(() => {
    const sync = () => setPathname(location.pathname);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  return pathname;
}

function useBackendState() {
  const [profile, setProfile] = useState("loading host profile");
  const [detail, setDetail] = useState("loading host detail");
  const [event, setEvent] = useState("loading event");
  const [socket, setSocket] = useState("loading socket");

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/host-profile`)
      .then((response) => response.json())
      .then((payload) => {
        if (!active) return;
        setProfile(payload.label);
        setDetail(payload.detail);
      });

    const events = new EventSource(`${backendOrigin}/events`);
    events.onmessage = (message) => setEvent(message.data);

    const ws = new WebSocket(`${backendOrigin.replace("http", "ws")}/socket?scope=host`);
    ws.onmessage = (message) => setSocket(message.data);

    return () => {
      active = false;
      events.close();
      ws.close();
    };
  }, []);

  return { detail, event, profile, socket };
}

function useSameOriginAppSocket() {
  const [state, setState] = useState({
    message: "loading host same-origin app websocket",
    origin: "loading host same-origin websocket origin",
    status: "opening host same-origin app websocket",
  });

  useEffect(() => {
    const ws = new WebSocket(`${location.origin.replace("http", "ws")}/ws?scope=host-app`);
    ws.onopen = () => {
      setState((current) => ({ ...current, status: "opened host same-origin app websocket" }));
    };
    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      setState({
        message: payload.message,
        origin: payload.origin,
        status: "received host same-origin app websocket",
      });
    };
    ws.onerror = () => {
      setState((current) => ({ ...current, status: "errored host same-origin app websocket" }));
    };
    ws.onclose = () => {
      setState((current) =>
        current.message === "real host same-origin /ws app socket"
          ? current
          : { ...current, status: "closed host same-origin app websocket" }
      );
    };
    return () => ws.close();
  }, []);

  return state;
}

function useHostServiceWorkerState(enabled) {
  const [state, setState] = useState({
    controller: "host service worker controller missing",
    owned: "host service worker owned response pending",
    registration: enabled ? "registering host service worker" : "host service worker disabled",
  });

  useEffect(() => {
    if (!enabled) return;
    if (!("serviceWorker" in navigator)) {
      setState({
        controller: "host service worker unavailable",
        owned: "host service worker owned response unavailable",
        registration: "host service worker unavailable",
      });
      return;
    }

    let active = true;
    async function sync() {
      const registration = await navigator.serviceWorker.register("/mf-host-sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const response = await fetch(`/mf-sw-owned?probe=${Date.now()}`, { cache: "no-store" });
      const owned = await response.text();
      if (!active) return;
      setState({
        controller: navigator.serviceWorker.controller
          ? "host service worker controller present"
          : "host service worker controller missing",
        owned,
        registration: `host service worker registered ${
          registration.active?.state || registration.waiting?.state || registration.installing?.state || "unknown"
        }`,
      });
    }

    function handleControllerChange() {
      void sync().catch((error) => {
        if (!active) return;
        setState((current) => ({
          ...current,
          owned: error instanceof Error ? error.message : String(error),
        }));
      });
    }

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
    void sync().catch((error) => {
      if (!active) return;
      setState({
        controller: navigator.serviceWorker.controller
          ? "host service worker controller present"
          : "host service worker controller missing",
        owned: error instanceof Error ? error.message : String(error),
        registration: "host service worker registration failed",
      });
    });

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, [enabled]);

  return state;
}

function HostServiceWorkerPanel() {
  const enabled = new URLSearchParams(location.search).get("mfServiceWorker") === "1";
  const state = useHostServiceWorkerState(enabled);

  if (!enabled) return null;

  return (
    <section className="host-panel service-worker-panel" id="mf-host-service-worker-panel">
      <h2>Service worker</h2>
      <button className="action secondary" id="mf-host-service-worker-action">
        {hostCopy.serviceWorkerAction}
      </button>
      <p className="data-row" id="mf-host-service-worker-registration">
        {state.registration}
      </p>
      <p className="data-row" id="mf-host-service-worker-controller">
        {state.controller}
      </p>
      <p className="data-row" id="mf-host-service-worker-owned">
        {state.owned}
      </p>
    </section>
  );
}

function HostPanel({ backend }) {
  const [formResult, setFormResult] = useState("");
  const [focusValue, setFocusValue] = useState("");
  const appSocket = useSameOriginAppSocket();
  const generatedHtml = `<button id="mf-host-generated-action" class="action secondary" data-testid="mf-host-generated-action">${hostCopy.generatedAction}</button>`;

  async function submitForm() {
    const response = await fetch(`${backendOrigin}/api/form`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "federation host form payload" }),
    });
    const payload = await response.json();
    setFormResult(`${payload.label} ${payload.body}`);
  }

  return (
    <section className="host-panel" id="mf-host-panel">
      <h2>Host</h2>
      <button className="action" id="mf-host-action" data-testid="mf-host-action">
        {hostCopy.action}
      </button>
      <ul className="action-list">
        <li>
          <button className="action mf-host-duplicate-action" data-testid="mf-host-duplicate-action">
            {hostCopy.duplicateFirst}
          </button>
        </li>
        <li>
          <button className="action mf-host-duplicate-action" data-testid="mf-host-duplicate-action">
            {hostCopy.duplicateSecond}
          </button>
        </li>
      </ul>
      <div dangerouslySetInnerHTML={{ __html: generatedHtml }} />
      <button className="action secondary" id="mf-host-form-action" onClick={submitForm}>
        Host form
      </button>
      <p className="data-row" id="mf-host-form-result">
        {formResult}
      </p>
      <div className="focus-row">
        <input id="mf-host-focus-probe" value={focusValue} onChange={(event) => setFocusValue(event.target.value)} />
        <button className="action secondary" id="mf-host-after-focus">
          After focus
        </button>
      </div>
      <p id="mf-host-focus-result">{focusValue}</p>
      <HostServiceWorkerPanel />
      <section className="rows" aria-label="host backend rows">
        <p className="data-row" id="mf-host-backend-profile">
          {backend.profile}
        </p>
        <p className="data-row" id="mf-host-backend-detail">
          {backend.detail}
        </p>
        <p className="data-row" id="mf-host-backend-event">
          {backend.event}
        </p>
        <p className="data-row" id="mf-host-backend-socket">
          {backend.socket}
        </p>
        <p className="data-row" id="mf-host-app-socket-status">
          {appSocket.status}
        </p>
        <p className="data-row" id="mf-host-app-socket-message">
          {appSocket.message}
        </p>
        <p className="data-row" id="mf-host-app-socket-origin">
          {appSocket.origin}
        </p>
      </section>
    </section>
  );
}

function HostIframePanel({ backendOrigin }) {
  const sameOriginSrcDoc = useMemo(() => {
    const action = escapeHtml(hostCopy.iframeAction);
    const backendUrl = `${backendOrigin}/api/iframe-profile`;
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { color: #172329; font-family: Inter, ui-sans-serif, system-ui, sans-serif; margin: 0; padding: 16px; }
      button { background: #244f63; border: 0; border-radius: 6px; color: white; font: inherit; min-height: 40px; padding: 0 14px; }
      .data-row { background: #edf4f5; border-radius: 6px; margin: 12px 0 0; padding: 10px 12px; }
    </style>
  </head>
  <body>
    <button id="mf-same-origin-iframe-action" data-testid="mf-same-origin-iframe-action">${action}</button>
    <p class="data-row" id="mf-same-origin-iframe-backend">loading same-origin iframe backend</p>
    <script>
      // source-map-only-federation-iframe-secret-durable
      fetch(${JSON.stringify(backendUrl)})
        .then((response) => response.json())
        .then((payload) => {
          document.querySelector("#mf-same-origin-iframe-backend").textContent = payload.label;
        });
    </script>
  </body>
</html>`;
  }, [backendOrigin, hostCopy.iframeAction]);
  const crossOriginFrameSrc = `${vanillaLoopbackOrigin}/cross-origin-frame.html?backend=${encodeURIComponent(backendOrigin)}`;

  return (
    <section className="host-panel" id="mf-iframe-panel">
      <h2>Iframe remotes</h2>
      <div className="iframe-grid">
        <iframe id="mf-same-origin-frame" title="Same origin federation frame" srcDoc={sameOriginSrcDoc} />
        <iframe
          aria-label={hostCopy.crossOriginFrameLabel}
          id="mf-cross-origin-frame"
          src={crossOriginFrameSrc}
          title={hostCopy.crossOriginFrameLabel}
        />
      </div>
    </section>
  );
}

function VanillaFederationPanel({ backendOrigin }) {
  const mountRef = useRef(null);
  const cleanupRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");

    import("vanillaFederation/VanillaIsland")
      .then((module) => {
        if (!active) return;
        cleanupRef.current?.();
        cleanupRef.current = module.mountVanillaIsland(mountRef.current, { backendOrigin });
      })
      .catch((caught) => {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : String(caught));
      });

    return () => {
      active = false;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [backendOrigin]);

  if (error) {
    return (
      <section className="host-panel remote-error-panel" id="mf-vanilla-error-panel">
        <h2 id="mf-vanilla-error-heading">Vanilla panel error</h2>
        <p className="data-row" id="mf-vanilla-error-detail">
          {error}
        </p>
        <button className="action danger" id="mf-vanilla-error-action" onClick={() => location.reload()}>
          Reload vanilla
        </button>
      </section>
    );
  }

  return (
    <section className="host-panel" id="mf-vanilla-host-panel">
      <h2>Vanilla remote</h2>
      <div id="mf-vanilla-mount" ref={mountRef}>
        <p id="mf-vanilla-fallback">loading vanilla federation panel</p>
      </div>
    </section>
  );
}

function VueFederationPanel({ backendOrigin }) {
  const mountRef = useRef(null);
  const cleanupRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");

    import("vueFederation/VueIsland")
      .then((module) => {
        if (!active) return;
        cleanupRef.current?.();
        cleanupRef.current = module.mountVueIsland(mountRef.current, { backendOrigin });
      })
      .catch((caught) => {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : String(caught));
      });

    return () => {
      active = false;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [backendOrigin]);

  if (error) {
    return (
      <section className="host-panel remote-error-panel" id="mf-vue-error-panel">
        <h2 id="mf-vue-error-heading">Vue panel error</h2>
        <p className="data-row" id="mf-vue-error-detail">
          {error}
        </p>
        <button className="action danger" id="mf-vue-error-action" onClick={() => location.reload()}>
          Reload vue
        </button>
      </section>
    );
  }

  return (
    <section className="host-panel" id="mf-vue-host-panel">
      <h2>Vue remote</h2>
      <div id="mf-vue-mount" ref={mountRef}>
        <p id="mf-vue-fallback">loading vue federation panel</p>
      </div>
    </section>
  );
}

function SvelteFederationPanel({ backendOrigin }) {
  const mountRef = useRef(null);
  const cleanupRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");

    import("svelteFederation/SvelteIsland")
      .then((module) => {
        if (!active) return;
        cleanupRef.current?.();
        cleanupRef.current = module.mountSvelteIsland(mountRef.current, { backendOrigin });
      })
      .catch((caught) => {
        if (!active) return;
        setError(caught instanceof Error ? caught.message : String(caught));
      });

    return () => {
      active = false;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [backendOrigin]);

  if (error) {
    return (
      <section className="host-panel remote-error-panel" id="mf-svelte-error-panel">
        <h2 id="mf-svelte-error-heading">Svelte panel error</h2>
        <p className="data-row" id="mf-svelte-error-detail">
          {error}
        </p>
        <button className="action danger" id="mf-svelte-error-action" onClick={() => location.reload()}>
          Reload svelte
        </button>
      </section>
    );
  }

  return (
    <section className="host-panel" id="mf-svelte-host-panel">
      <h2>Svelte remote</h2>
      <div id="mf-svelte-mount" ref={mountRef}>
        <p id="mf-svelte-fallback">loading svelte federation panel</p>
      </div>
    </section>
  );
}

class RemoteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { message: "" };
  }

  static getDerivedStateFromError(error) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error) {
    window.__mfRemoteBoundaryError = error instanceof Error ? error.message : String(error);
  }

  render() {
    if (this.state.message) {
      return (
        <section className="remote-panel remote-error-panel" id="mf-remote-error-panel">
          <h2 id="mf-remote-error-heading">Remote panel error</h2>
          <p className="data-row" id="mf-remote-error-detail">
            {this.state.message}
          </p>
          <button className="action danger" id="mf-remote-error-action" onClick={() => location.reload()}>
            Reload remote
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}

function Callback() {
  const query = useMemo(() => maskEntries(new URLSearchParams(location.search)), []);
  const hash = useMemo(() => maskEntries(new URLSearchParams(location.hash.slice(1))), []);
  return (
    <section className="host-panel">
      <h2>OAuth callback</h2>
      <p className="data-row" id="mf-oauth-query">
        {query}
      </p>
      <p className="data-row" id="mf-oauth-hash">
        {hash}
      </p>
      <button className="action" id="mf-oauth-action" data-testid="mf-oauth-action">
        {hostCopy.callbackAction}
      </button>
    </section>
  );
}

function App() {
  const backend = useBackendState();
  const pathname = usePathname();
  const route = pathname === "/callback" ? "callback" : pathname === "/route-churn" ? "route-churn" : "home";

  return (
    <main className="app-shell">
      <h1 id="mf-host-heading">{hostCopy.heading}</h1>
      <nav className="toolbar" aria-label="navigation">
        <button onClick={() => navigate("/")}>Home</button>
        <button onClick={() => navigate("/route-churn")}>Route churn</button>
        <a href={`${backendOrigin}/oauth/start?callback=${encodeURIComponent(`${hostOrigin}/callback`)}`}>OAuth</a>
      </nav>
      {route === "callback" ? <Callback /> : null}
      {route === "route-churn" ? (
        <Suspense fallback={<p id="mf-lazy-route-fallback">loading lazy federation route</p>}>
          <LazyFederationRoute backend={backend} backendOrigin={backendOrigin} copy={hostCopy} />
        </Suspense>
      ) : null}
      {route === "home" ? (
        <>
          <HostPanel backend={backend} />
          <HostIframePanel backendOrigin={backendOrigin} />
          <RemoteErrorBoundary>
            <Suspense fallback={<p id="mf-remote-fallback">loading remote federation panel</p>}>
              <RemotePanel backendOrigin={backendOrigin} />
            </Suspense>
          </RemoteErrorBoundary>
          <VanillaFederationPanel backendOrigin={backendOrigin} />
          <VueFederationPanel backendOrigin={backendOrigin} />
          <SvelteFederationPanel backendOrigin={backendOrigin} />
        </>
      ) : null}
    </main>
  );
}

const root = createRoot(document.getElementById("root"));

function renderApp() {
  root.render(<App />);
}

renderApp();

if (module.hot) {
  module.hot.accept(["./copy.js", "./styles.css", "./LazyFederationRoute.jsx"], renderApp);
}
