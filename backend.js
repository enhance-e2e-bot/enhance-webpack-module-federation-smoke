const port = Number(process.env.BACKEND_PORT ?? "8541");
const hostPort = Number(process.env.HOST_PORT ?? "4577");
const browserPort = Number(process.env.BROWSER_PORT ?? process.env.HOST_URL_PORT ?? hostPort);
const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
const widgetPort = Number(process.env.WIDGET_PORT ?? "4579");
const vanillaPort = Number(process.env.VANILLA_PORT ?? "4580");
const vuePort = Number(process.env.VUE_PORT ?? "4581");
const sveltePort = Number(process.env.SVELTE_PORT ?? "4582");
const hostDevHost = process.env.HOST_DEV_HOST ?? "localhost";
const browserHost = process.env.BROWSER_HOST ?? "localhost";
const remoteRuntimeHost = process.env.REMOTE_RUNTIME_HOST ?? "localhost";
const widgetRuntimeHost = process.env.WIDGET_RUNTIME_HOST ?? "localhost";
const vanillaRuntimeHost = process.env.VANILLA_RUNTIME_HOST ?? "localhost";
const vueRuntimeHost = process.env.VUE_RUNTIME_HOST ?? "localhost";
const svelteRuntimeHost = process.env.SVELTE_RUNTIME_HOST ?? "localhost";
const backendCoep = process.env.BACKEND_COEP ?? "";

if (backendCoep && !["credentialless", "require-corp"].includes(backendCoep)) {
  throw new Error("BACKEND_COEP must be credentialless or require-corp");
}

function formatHost(host) {
  return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
}

function originFor(host, originPort) {
  return `http://${formatHost(host)}:${originPort}`;
}

const hostOrigin = originFor(hostDevHost, hostPort);
const browserOrigin = originFor(browserHost, browserPort);
const remoteOrigin = originFor(remoteRuntimeHost, remotePort);
const widgetOrigin = originFor(widgetRuntimeHost, widgetPort);
const vanillaOrigin = originFor(vanillaRuntimeHost, vanillaPort);
const vueOrigin = originFor(vueRuntimeHost, vuePort);
const svelteOrigin = originFor(svelteRuntimeHost, sveltePort);

function secret(name) {
  return `${name}-${port}`;
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || hostOrigin;
  const allowed = new Set([
    hostOrigin,
    browserOrigin,
    remoteOrigin,
    widgetOrigin,
    vanillaOrigin,
    vueOrigin,
    svelteOrigin,
    `http://127.0.0.1:${hostPort}`,
    `http://127.0.0.1:${browserPort}`,
    `http://127.0.0.1:${remotePort}`,
    `http://127.0.0.1:${widgetPort}`,
    `http://127.0.0.1:${vanillaPort}`,
    `http://127.0.0.1:${vuePort}`,
    `http://127.0.0.1:${sveltePort}`,
  ]);
  return {
    "Access-Control-Allow-Origin": allowed.has(origin) ? origin : hostOrigin,
    "Access-Control-Allow-Headers": "content-type, authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
  };
}

function json(request, payload) {
  return new Response(JSON.stringify(payload), {
    headers: {
      ...backendCrossOriginIsolationHeaders(),
      ...corsHeaders(request),
      "Content-Type": "application/json",
    },
  });
}

function html(body) {
  return new Response(body, {
    headers: {
      ...backendCrossOriginIsolationHeaders(),
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}

function backendCrossOriginIsolationHeaders() {
  if (!backendCoep) return {};
  return {
    "Cross-Origin-Embedder-Policy": backendCoep,
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
}

const server = Bun.serve({
  idleTimeout: 255,
  port,
  async fetch(request, server) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (url.pathname === "/api/host-profile") {
      return json(request, {
        label: "real backend federation host profile",
        detail: "real backend federation host detail",
        secret: secret("backend-secret-federation-host"),
      });
    }

    if (url.pathname === "/api/remote-profile") {
      return json(request, {
        label: "real backend federation remote profile",
        detail: "real backend federation remote detail",
        secret: secret("backend-secret-federation-remote"),
      });
    }

    if (url.pathname === "/api/remote-auth-session") {
      return json(request, {
        label: "real backend federation remote auth session",
        detail: "real backend federation remote auth detail",
        secret: secret("backend-secret-federation-remote-auth"),
      });
    }

    if (url.pathname === "/api/remote-capture-auth-session") {
      return json(request, {
        label: "real backend federation remote capture auth session",
        detail: "real backend federation remote capture auth detail",
        secret: secret("backend-secret-federation-remote-capture-auth"),
      });
    }

    if (url.pathname === "/api/remote-lazy-asset") {
      return json(request, {
        label: "real backend federation remote lazy asset",
        detail: "real backend federation remote lazy asset detail",
        secret: secret("backend-secret-federation-remote-lazy-asset"),
      });
    }

    if (url.pathname === "/api/widget-profile") {
      return json(request, {
        label: "real backend federation widget profile",
        detail: "real backend federation widget detail",
        secret: secret("backend-secret-federation-widget"),
      });
    }

    if (url.pathname === "/api/widget-worker") {
      return json(request, {
        label: "real backend federation widget worker",
        detail: "real backend federation widget worker detail",
        secret: secret("backend-secret-federation-widget-worker"),
      });
    }

    if (url.pathname === "/api/widget-shadow") {
      return json(request, {
        label: "real backend federation widget shadow",
        detail: "real backend federation widget shadow detail",
        secret: secret("backend-secret-federation-widget-shadow"),
      });
    }

    if (url.pathname === "/api/vanilla-profile") {
      return json(request, {
        label: "real backend federation vanilla profile",
        detail: "real backend federation vanilla detail",
        secret: secret("backend-secret-federation-vanilla"),
      });
    }

    if (url.pathname === "/api/vanilla-shadow") {
      return json(request, {
        label: "real backend federation vanilla shadow",
        detail: "real backend federation vanilla shadow detail",
        secret: secret("backend-secret-federation-vanilla-shadow"),
      });
    }

    if (url.pathname === "/api/vue-profile") {
      return json(request, {
        label: "real backend federation vue profile",
        detail: "real backend federation vue detail",
        secret: secret("backend-secret-federation-vue"),
      });
    }

    if (url.pathname === "/api/vue-shadow") {
      return json(request, {
        label: "real backend federation vue shadow",
        detail: "real backend federation vue shadow detail",
        secret: secret("backend-secret-federation-vue-shadow"),
      });
    }

    if (url.pathname === "/api/svelte-profile") {
      return json(request, {
        label: "real backend federation svelte profile",
        detail: "real backend federation svelte detail",
        secret: secret("backend-secret-federation-svelte"),
      });
    }

    if (url.pathname === "/api/svelte-shadow") {
      return json(request, {
        label: "real backend federation svelte shadow",
        detail: "real backend federation svelte shadow detail",
        secret: secret("backend-secret-federation-svelte-shadow"),
      });
    }

    if (url.pathname === "/api/iframe-profile") {
      return json(request, {
        label: "real backend federation iframe profile",
        detail: "real backend federation iframe detail",
        secret: secret("backend-secret-federation-iframe"),
      });
    }

    if (url.pathname === "/api/form" && request.method === "POST") {
      const body = await request.text();
      return json(request, {
        label: "real backend federation form post",
        body,
        hidden: secret("backend-secret-federation-form"),
      });
    }

    if (url.pathname === "/events") {
      const encoder = new TextEncoder();
      let heartbeat;
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode("data: real backend federation event stream\n\n"));
          heartbeat = setInterval(() => {
            controller.enqueue(encoder.encode("data: real backend federation event stream heartbeat\n\n"));
          }, 5000);
        },
        cancel() {
          clearInterval(heartbeat);
        },
      });
      return new Response(stream, {
        headers: {
          ...backendCrossOriginIsolationHeaders(),
          ...corsHeaders(request),
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
        },
      });
    }

    if (url.pathname === "/socket") {
      if (server.upgrade(request)) return;
      return new Response("upgrade failed", { status: 500, headers: corsHeaders(request) });
    }

    if (url.pathname === "/oauth/start") {
      const callback = url.searchParams.get("callback") ?? `${hostOrigin}/callback`;
      const redirect = new URL(callback);
      redirect.searchParams.set("code", secret("federation-secret-code"));
      redirect.searchParams.set("client_secret", secret("federation-client-secret"));
      redirect.searchParams.set("state", "federation-state-ok");
      redirect.searchParams.set("plain", "kept");
      redirect.hash = `access_token=${secret("federation-access-token")}&plainHash=kept`;
      return Response.redirect(redirect.toString(), 302);
    }

    if (url.pathname === "/oauth/provider-frame") {
      const clientSecret = url.searchParams.get("client_secret") ?? secret("federation-provider-frame-client-secret");
      return html(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Federation provider frame</title>
  </head>
  <body>
    <h1>Remote provider iframe</h1>
    <button id="mf-provider-frame-action">Provider iframe action 2026-06-05</button>
    <p id="mf-provider-frame-secret">${secret("backend-secret-federation-provider-frame")}</p>
    <p id="mf-provider-frame-client-secret">${clientSecret}</p>
    <script>
      window.parent.postMessage(
        {
          type: "mf-provider-frame-ready",
          label: "real backend federation provider iframe",
          secret: ${JSON.stringify(secret("backend-secret-federation-provider-frame"))}
        },
        ${JSON.stringify(browserOrigin)}
      );
    </script>
  </body>
</html>`);
    }

    if (url.pathname === "/oauth/provider-popup") {
      return html(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Federation provider popup</title>
  </head>
  <body>
    <h1>Remote provider popup</h1>
    <p id="mf-provider-popup-secret">${secret("backend-secret-federation-provider-popup")}</p>
    <button id="mf-provider-popup-complete">Complete provider popup</button>
    <script>
      window.__mfProviderPopupHadOpener = Boolean(window.opener);
      document.querySelector("#mf-provider-popup-complete").addEventListener("click", () => {
        window.__mfProviderPopupCompleted = true;
        if (!window.opener) {
          window.__mfProviderPopupCompletionBoundary = "opener unavailable";
          return;
        }
        window.opener.postMessage(
          {
            type: "mf-provider-popup-complete",
            label: "real backend federation provider popup",
            secret: ${JSON.stringify(secret("backend-secret-federation-provider-popup"))}
          },
          ${JSON.stringify(browserOrigin)}
        );
      });
    </script>
  </body>
</html>`);
    }

    return new Response("not found", { status: 404, headers: corsHeaders(request) });
  },
  websocket: {
    open(ws) {
      ws.send("real backend federation websocket");
    },
  },
});

console.log(JSON.stringify({ backendCoep: backendCoep || "none", port: server.port }));
