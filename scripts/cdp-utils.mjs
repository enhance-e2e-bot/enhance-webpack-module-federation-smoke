export const projectPath =
  "/Users/haziqnordin/Development/enhance-adversarial-smoke-fixtures/enhance-webpack-module-federation-smoke";
export const hostHmrHost = process.env.HOST_HMR_HOST;
export const hostHmrPath = process.env.HOST_HMR_PATH ?? "/mf-host-hmr";
export const remoteHmrHost = process.env.REMOTE_HMR_HOST;
export const widgetHmrHost = process.env.WIDGET_HMR_HOST;
export const vanillaHmrHost = process.env.VANILLA_HMR_HOST;
export const vueHmrHost = process.env.VUE_HMR_HOST;
export const svelteHmrHost = process.env.SVELTE_HMR_HOST;
export const hostPort = Number(process.env.HOST_PORT ?? "4577");
export const browserPort = Number(process.env.BROWSER_PORT ?? process.env.HOST_URL_PORT ?? hostPort);
export const cdnPort = Number(process.env.CDN_PORT ?? "4583");
export const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
export const widgetPort = Number(process.env.WIDGET_PORT ?? "4579");
export const vanillaPort = Number(process.env.VANILLA_PORT ?? "4580");
export const vuePort = Number(process.env.VUE_PORT ?? "4581");
export const sveltePort = Number(process.env.SVELTE_PORT ?? "4582");
export const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
export const remoteRuntimeHost = process.env.REMOTE_RUNTIME_HOST;
export const widgetRuntimeHost = process.env.WIDGET_RUNTIME_HOST;
export const vanillaRuntimeHost = process.env.VANILLA_RUNTIME_HOST;
export const vueRuntimeHost = process.env.VUE_RUNTIME_HOST;
export const svelteRuntimeHost = process.env.SVELTE_RUNTIME_HOST;
export const browserHost = process.env.BROWSER_HOST ?? "localhost";
export const hostDevHost = process.env.HOST_DEV_HOST ?? "localhost";
export const hostUrl = httpUrlForHost(browserHost, browserPort);
export const hostDevUrl = httpUrlForHost(hostDevHost, hostPort);
export const cdnUrl = `http://localhost:${cdnPort}`;
export const remoteUrl = `http://localhost:${remotePort}`;
export const remoteLoopbackUrl = `http://127.0.0.1:${remotePort}`;
export const remoteIpv6Url = httpUrlForHost("::1", remotePort);
export const remoteRuntimeUrl = remoteRuntimeHost ? httpUrlForHost(remoteRuntimeHost, remotePort) : remoteLoopbackUrl;
export const widgetUrl = `http://localhost:${widgetPort}`;
export const widgetLoopbackUrl = `http://127.0.0.1:${widgetPort}`;
export const widgetIpv6Url = httpUrlForHost("::1", widgetPort);
export const widgetRuntimeUrl = widgetRuntimeHost ? httpUrlForHost(widgetRuntimeHost, widgetPort) : widgetLoopbackUrl;
export const vanillaUrl = `http://localhost:${vanillaPort}`;
export const vanillaLoopbackUrl = `http://127.0.0.1:${vanillaPort}`;
export const vanillaIpv6Url = httpUrlForHost("::1", vanillaPort);
export const vanillaRuntimeUrl = vanillaRuntimeHost ? httpUrlForHost(vanillaRuntimeHost, vanillaPort) : vanillaLoopbackUrl;
export const vanillaPathPrefix = process.env.VANILLA_PATH_PREFIX ?? "/vanilla-mf";
export const vanillaBaseUrl = `${vanillaUrl}${vanillaPathPrefix}`;
export const vanillaLoopbackBaseUrl = `${vanillaLoopbackUrl}${vanillaPathPrefix}`;
export const vanillaIpv6BaseUrl = `${vanillaIpv6Url}${vanillaPathPrefix}`;
export const vanillaRuntimeBaseUrl = `${vanillaRuntimeUrl}${vanillaPathPrefix}`;
export const vueUrl = `http://localhost:${vuePort}`;
export const vueLoopbackUrl = `http://127.0.0.1:${vuePort}`;
export const vueIpv6Url = httpUrlForHost("::1", vuePort);
export const vueRuntimeUrl = vueRuntimeHost ? httpUrlForHost(vueRuntimeHost, vuePort) : vueLoopbackUrl;
export const svelteUrl = `http://localhost:${sveltePort}`;
export const svelteLoopbackUrl = `http://127.0.0.1:${sveltePort}`;
export const svelteIpv6Url = httpUrlForHost("::1", sveltePort);
export const svelteRuntimeUrl = svelteRuntimeHost ? httpUrlForHost(svelteRuntimeHost, sveltePort) : svelteLoopbackUrl;
export const backendUrl = `http://localhost:${backendPort}`;
export const hostSourceMapSecret = "source-map-only-federation-host-secret-durable";
export const vanillaHostSourceMapSecret = "source-map-only-federation-vanilla-host-secret-durable";
export const remoteSourceMapSecret = "source-map-only-federation-remote-secret-durable";
export const widgetSourceMapSecret = "source-map-only-federation-widget-secret-durable";
export const vanillaSourceMapSecret = "source-map-only-federation-vanilla-secret-durable";
export const vueSourceMapSecret = "source-map-only-federation-vue-secret-durable";
export const svelteSourceMapSecret = "source-map-only-federation-svelte-secret-durable";
export const iframeSourceMapSecret = "source-map-only-federation-iframe-secret-durable";
export const backendHostSecret = `backend-secret-federation-host-${backendPort}`;
export const backendRemoteSecret = `backend-secret-federation-remote-${backendPort}`;
export const backendRemoteAuthSecret = `backend-secret-federation-remote-auth-${backendPort}`;
export const backendRemoteCaptureAuthSecret = `backend-secret-federation-remote-capture-auth-${backendPort}`;
export const backendRemoteLazyAssetSecret = `backend-secret-federation-remote-lazy-asset-${backendPort}`;
export const backendProviderFrameSecret = `backend-secret-federation-provider-frame-${backendPort}`;
export const backendProviderPopupSecret = `backend-secret-federation-provider-popup-${backendPort}`;
export const backendWidgetSecret = `backend-secret-federation-widget-${backendPort}`;
export const backendWidgetWorkerSecret = `backend-secret-federation-widget-worker-${backendPort}`;
export const backendWidgetShadowSecret = `backend-secret-federation-widget-shadow-${backendPort}`;
export const backendVanillaSecret = `backend-secret-federation-vanilla-${backendPort}`;
export const backendVanillaShadowSecret = `backend-secret-federation-vanilla-shadow-${backendPort}`;
export const backendVueSecret = `backend-secret-federation-vue-${backendPort}`;
export const backendVueShadowSecret = `backend-secret-federation-vue-shadow-${backendPort}`;
export const backendSvelteSecret = `backend-secret-federation-svelte-${backendPort}`;
export const backendSvelteShadowSecret = `backend-secret-federation-svelte-shadow-${backendPort}`;
export const backendIframeSecret = `backend-secret-federation-iframe-${backendPort}`;
export const backendFormSecret = `backend-secret-federation-form-${backendPort}`;
export const oauthCodeSecret = `federation-secret-code-${backendPort}`;
export const oauthClientSecret = `federation-client-secret-${backendPort}`;
export const oauthAccessTokenSecret = `federation-access-token-${backendPort}`;
export const providerFrameClientSecret = `federation-provider-frame-client-secret-${backendPort}`;
export const widgetProviderFrameClientSecret = `federation-widget-provider-frame-client-secret-${backendPort}`;
export const runtimeConfigSecret = "runtime-config-secret-federation-durable";
export const asyncRuntimeConfigSecret = "async-runtime-config-secret-federation-durable";
export const runtimeConfigFailureSecret = "runtime-config-failure-secret-federation-durable";
export const hostAppSocketMessage = "real host same-origin /ws app socket";
export const hostAppSocketOrigin = hostUrl;
export const hostAppSocketStatus = "received host same-origin app websocket";

export function formatUrlHost(host) {
  if (host.includes(":") && !host.startsWith("[")) return `[${host}]`;
  return host;
}

export function httpUrlForHost(host, port) {
  return `http://${formatUrlHost(host)}:${port}`;
}

export function wsUrlForHost(host, port, path = "/ws") {
  return `ws://${formatUrlHost(host)}:${port}${path}`;
}

export function hmrSocketUrls({ url, loopbackUrl, configuredHost, port, path = "/ws" }) {
  return [
    `${url.replace("http://", "ws://")}${path}`,
    `${loopbackUrl.replace("http://", "ws://")}${path}`,
    wsUrlForHost("::1", port, path),
    ...(configuredHost ? [wsUrlForHost(configuredHost, port, path)] : []),
  ];
}

export const currentHostCopy = {
  heading: "steady federation host heading 2026-06-05",
  action: "Steady federation host action 2026-06-05",
  duplicateFirst: "Steady federation host duplicate first 2026-06-05",
  duplicateSecond: "Steady federation host duplicate second 2026-06-05",
  generatedAction: "Steady federation host generated action 2026-06-05",
  serviceWorkerAction: "Steady federation host service worker action 2026-06-06",
  iframeAction: "Steady federation same-origin iframe action 2026-06-05",
  iframeBackend: "real backend federation iframe profile",
  crossOriginFrameLabel: "Cross origin federation frame",
  callbackAction: "Steady federation OAuth action 2026-06-05",
  routeHeading: "steady federation lazy route heading 2026-06-05",
  routeAction: "Steady federation lazy route action 2026-06-05",
  rootBackground: "rgb(240, 246, 241)",
  hostPanelBorder: "rgb(111, 75, 66)"
};

export const currentVanillaHostCopy = {
  heading: "steady vanilla federation host heading 2026-06-05",
  action: "Steady vanilla federation host action 2026-06-05",
  generatedAction: "Steady vanilla federation host generated action 2026-06-05",
  reactAdapterAction: "Steady vanilla host React adapter action 2026-06-05",
  vanillaAdapterAction: "Steady vanilla host vanilla adapter action 2026-06-05",
  rootBackground: "rgb(243, 247, 239)",
  panelBorder: "rgb(109, 115, 95)"
};

export const currentRemoteCopy = {
  heading: "precise federation remote heading 2026-06-05",
  action: "Precise federation remote action 2026-06-05",
  authAction: "Precise federation remote auth action 2026-06-05",
  authOpen: "Precise federation remote auth open 2026-06-05",
  captureAuthAction: "Precise federation remote capture auth action 2026-06-05",
  captureAuthOpen: "Precise federation remote capture auth open 2026-06-05",
  duplicateFirst: "Precise federation remote duplicate first 2026-06-05",
  duplicateSecond: "Precise federation remote duplicate second 2026-06-05",
  dialogAction: "Precise federation remote dialog action 2026-06-05",
  lazyAssetAction: "Precise federation remote lazy asset action 2026-06-05",
  lazyAssetAlt: "Remote federation lazy asset",
  lazyAssetBackend: "real backend federation remote lazy asset",
  lazyAssetCaption: "remote lazy asset loaded from federation remote",
  lazyAssetLoad: "Load remote lazy asset",
  lazyAssetPanelBorder: "rgb(106, 121, 80)",
  oauthAction: "Precise federation remote OAuth action 2026-06-05",
  oauthStart: "Precise federation remote OAuth start 2026-06-05",
  popoverAction: "Precise federation remote popover action 2026-06-05",
  portalAction: "Precise federation remote portal action 2026-06-05",
  providerAction: "Precise federation remote provider action 2026-06-05",
  providerFrameLabel: "Remote federation provider iframe",
  providerPanelBorder: "rgb(128, 103, 67)",
  providerPopupOpen: "Precise federation remote provider popup open 2026-06-05",
  remoteAuthBorder: "rgb(82, 111, 103)",
  remoteCaptureAuthBorder: "rgb(101, 84, 137)",
  remotePanelBorder: "rgb(123, 83, 91)"
};

export const currentWidgetCopy = {
  heading: "precise federation widget heading 2026-06-05",
  action: "Precise federation widget action 2026-06-05",
  duplicateFirst: "Precise federation widget duplicate first 2026-06-05",
  duplicateSecond: "Precise federation widget duplicate second 2026-06-05",
  portalAction: "Precise federation widget portal action 2026-06-05",
  directWorkerPolicy: "direct remote worker blocked by browser policy",
  workerScriptStatus: "direct worker script fetched from widget remote",
  workerResult: "Precise federation widget worker result 2026-06-05: real backend federation widget worker",
  lazyMetric: "Precise federation widget lazy metric 2026-06-05",
  providerAction: "Precise federation widget provider action 2026-06-06",
  providerFrameLabel: "Widget federation provider iframe",
  providerPanelBorder: "rgb(113, 88, 111)",
  providerPopupOpen: "Precise federation widget provider popup open 2026-06-06",
  shadowAction: "Precise federation widget shadow action 2026-06-05",
  shadowBackend: "real backend federation widget shadow",
  widgetPanelBorder: "rgb(63, 111, 108)"
};

export const currentVanillaCopy = {
  heading: "precise federation vanilla heading 2026-06-05",
  action: "Precise federation vanilla action 2026-06-05",
  shadowAction: "Precise federation vanilla shadow action 2026-06-05",
  backend: "real backend federation vanilla profile",
  shadowBackend: "real backend federation vanilla shadow",
  panelBorder: "rgb(84, 106, 136)"
};

export const currentVueCopy = {
  heading: "precise federation vue heading 2026-06-05",
  action: "Precise federation vue action 2026-06-05",
  shadowAction: "Precise federation vue shadow action 2026-06-05",
  backend: "real backend federation vue profile",
  shadowBackend: "real backend federation vue shadow",
  panelBorder: "rgb(95, 111, 68)"
};

export const currentSvelteCopy = {
  heading: "precise federation svelte heading 2026-06-05",
  action: "Precise federation svelte action 2026-06-05",
  shadowAction: "Precise federation svelte shadow action 2026-06-05",
  backend: "real backend federation svelte profile",
  shadowBackend: "real backend federation svelte shadow",
  panelBorder: "rgb(125, 98, 71)"
};

export const nextHostCopy = {
  heading: "resolved federation host heading 2026-06-05",
  action: "Resolved federation host action 2026-06-05",
  duplicateFirst: "Resolved federation host duplicate first 2026-06-05",
  duplicateSecond: "Resolved federation host duplicate second 2026-06-05",
  generatedAction: "Resolved federation host generated action 2026-06-05",
  serviceWorkerAction: "Resolved federation host service worker action 2026-06-06",
  iframeAction: "Resolved federation same-origin iframe action 2026-06-05",
  iframeBackend: "real backend federation iframe profile",
  crossOriginFrameLabel: "Cross origin federation frame",
  callbackAction: "Resolved federation OAuth action 2026-06-05",
  routeHeading: "resolved federation lazy route heading 2026-06-05",
  routeAction: "Resolved federation lazy route action 2026-06-05",
  rootBackground: "rgb(247, 242, 235)",
  hostPanelBorder: "rgb(69, 94, 101)"
};

export const nextVanillaHostCopy = {
  heading: "resolved vanilla federation host heading 2026-06-05",
  action: "Resolved vanilla federation host action 2026-06-05",
  generatedAction: "Resolved vanilla federation host generated action 2026-06-05",
  reactAdapterAction: "Resolved vanilla host React adapter action 2026-06-05",
  vanillaAdapterAction: "Resolved vanilla host vanilla adapter action 2026-06-05",
  rootBackground: "rgb(248, 242, 232)",
  panelBorder: "rgb(92, 96, 122)"
};

export const nextRemoteCopy = {
  heading: "resolved federation remote heading 2026-06-05",
  action: "Resolved federation remote action 2026-06-05",
  authAction: "Resolved federation remote auth action 2026-06-05",
  authOpen: "Resolved federation remote auth open 2026-06-05",
  captureAuthAction: "Resolved federation remote capture auth action 2026-06-05",
  captureAuthOpen: "Resolved federation remote capture auth open 2026-06-05",
  duplicateFirst: "Resolved federation remote duplicate first 2026-06-05",
  duplicateSecond: "Resolved federation remote duplicate second 2026-06-05",
  dialogAction: "Resolved federation remote dialog action 2026-06-05",
  lazyAssetAction: "Resolved federation remote lazy asset action 2026-06-05",
  lazyAssetAlt: "Remote federation lazy asset",
  lazyAssetBackend: "real backend federation remote lazy asset",
  lazyAssetCaption: "resolved remote lazy asset loaded from federation remote",
  lazyAssetLoad: "Load remote lazy asset",
  lazyAssetPanelBorder: "rgb(89, 109, 129)",
  oauthAction: "Resolved federation remote OAuth action 2026-06-05",
  oauthStart: "Resolved federation remote OAuth start 2026-06-05",
  popoverAction: "Resolved federation remote popover action 2026-06-05",
  portalAction: "Resolved federation remote portal action 2026-06-05",
  providerAction: "Resolved federation remote provider action 2026-06-05",
  providerFrameLabel: "Remote federation provider iframe",
  providerPanelBorder: "rgb(92, 106, 127)",
  providerPopupOpen: "Resolved federation remote provider popup open 2026-06-05",
  remoteAuthBorder: "rgb(74, 87, 128)",
  remoteCaptureAuthBorder: "rgb(114, 72, 124)",
  remotePanelBorder: "rgb(67, 86, 128)"
};

export const nextWidgetCopy = {
  heading: "resolved federation widget heading 2026-06-05",
  action: "Resolved federation widget action 2026-06-05",
  duplicateFirst: "Resolved federation widget duplicate first 2026-06-05",
  duplicateSecond: "Resolved federation widget duplicate second 2026-06-05",
  portalAction: "Resolved federation widget portal action 2026-06-05",
  directWorkerPolicy: "direct remote worker blocked by browser policy",
  workerScriptStatus: "direct worker script fetched from widget remote",
  workerResult: "Resolved federation widget worker result 2026-06-05: real backend federation widget worker",
  lazyMetric: "Resolved federation widget lazy metric 2026-06-05",
  providerAction: "Resolved federation widget provider action 2026-06-06",
  providerFrameLabel: "Widget federation provider iframe",
  providerPanelBorder: "rgb(95, 110, 132)",
  providerPopupOpen: "Resolved federation widget provider popup open 2026-06-06",
  shadowAction: "Resolved federation widget shadow action 2026-06-05",
  shadowBackend: "real backend federation widget shadow",
  widgetPanelBorder: "rgb(112, 70, 104)"
};

export const nextVanillaCopy = {
  heading: "resolved federation vanilla heading 2026-06-05",
  action: "Resolved federation vanilla action 2026-06-05",
  shadowAction: "Resolved federation vanilla shadow action 2026-06-05",
  backend: "real backend federation vanilla profile",
  shadowBackend: "real backend federation vanilla shadow",
  panelBorder: "rgb(105, 75, 122)"
};

export const nextVueCopy = {
  heading: "resolved federation vue heading 2026-06-05",
  action: "Resolved federation vue action 2026-06-05",
  shadowAction: "Resolved federation vue shadow action 2026-06-05",
  backend: "real backend federation vue profile",
  shadowBackend: "real backend federation vue shadow",
  panelBorder: "rgb(93, 78, 128)"
};

export const nextSvelteCopy = {
  heading: "resolved federation svelte heading 2026-06-05",
  action: "Resolved federation svelte action 2026-06-05",
  shadowAction: "Resolved federation svelte shadow action 2026-06-05",
  backend: "real backend federation svelte profile",
  shadowBackend: "real backend federation svelte shadow",
  panelBorder: "rgb(107, 82, 125)"
};

export class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.attachedSessions = new Set();
  }

  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify({ error: message.error, method: pending.method, params: pending.params })));
        else pending.resolve(message.result);
        return;
      }
      if (message.method === "Target.attachedToTarget") {
        const sessionId = message.params.sessionId;
        if (sessionId && !this.attachedSessions.has(sessionId)) {
          this.attachedSessions.add(sessionId);
          this.send("Network.enable", {}, sessionId)
            .then(() => this.send("Runtime.runIfWaitingForDebugger", {}, sessionId))
            .catch((error) => {
              this.events.push({
                method: "Harness.workerTargetInitFailed",
                params: { error: error.message, sessionId }
              });
            });
        }
      }
      this.events.push(message);
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { method, params, resolve, reject }));
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }

  async waitFor(expression, timeoutMs = 10000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const value = await this.evaluate(expression);
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${expression}`);
  }

  close() {
    this.ws?.close();
  }
}

export async function connectDashboard() {
  const targets = await (await fetch("http://127.0.0.1:9223/json/list")).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith("http://localhost:18100/"));
  if (!target) throw new Error(`Enhance dashboard target not found: ${JSON.stringify(targets)}`);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  return client;
}

export async function connectPreview(port, { autoAttachWorkers = true } = {}) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith(hostUrl));
  if (!target) throw new Error(`Preview page target not found: ${JSON.stringify(targets)}`);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  await client.send("Network.enable").catch(() => {});
  await client.send("Page.enable").catch(() => {});
  if (autoAttachWorkers) {
    await client.send("Target.setAutoAttach", { autoAttach: true, flatten: true, waitForDebuggerOnStart: true }).catch(() => {});
  }
  await client.send("Input.setIgnoreInputEvents", { ignore: false }).catch(() => {});
  return client;
}

export async function clickAt(page, x, y) {
  await page.send("Page.bringToFront");
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}

export async function overlayButtonRect(page, labels) {
  return await page.evaluate(`(() => {
    const labels = new Set(${JSON.stringify(labels)});
    const overlayHost = document.querySelector("enhance-overlay");
    const root = overlayHost?.shadowRoot;
    if (!root) return null;
    for (const button of root.querySelectorAll("button")) {
      const label = button.getAttribute("aria-label") || button.innerText || button.getAttribute("title") || "";
      const style = getComputedStyle(button);
      if (labels.has(label)) {
        const rect = button.getBoundingClientRect();
        const centerX = rect.x + rect.width / 2;
        const centerY = rect.y + rect.height / 2;
        const hit = document.elementFromPoint(centerX, centerY);
        const hitRoot = hit?.getRootNode?.();
        const hitOverlayHost = hitRoot?.host;
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.pointerEvents === "none" ||
          (hit !== overlayHost && hitOverlayHost !== overlayHost)
        ) {
          continue;
        }
        return { label, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }
    }
    return null;
  })()`);
}

export async function clickOverlayButton(page, labels) {
  let rect = null;
  const startedAt = Date.now();
  while (!rect && Date.now() - startedAt < 8000) {
    rect = await overlayButtonRect(page, labels);
    if (!rect) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!rect) throw new Error(`Overlay button not found: ${labels.join(", ")}`);
  await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
  await new Promise((resolve) => setTimeout(resolve, 300));
  return rect;
}

export async function minimizeOverlayChat(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rect = await overlayButtonRect(page, ["Minimize"]);
    if (!rect) return;
    await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
    const startedAt = Date.now();
    while (Date.now() - startedAt < 1200) {
      if (!(await overlayButtonRect(page, ["Minimize"]))) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Overlay chat did not minimize");
}

export async function ensureInspectorOn(page) {
  const rect = await overlayButtonRect(page, ["Disable inspector"]);
  if (rect) return;
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  const startedAt = Date.now();
  while (Date.now() - startedAt < 3000) {
    if (await overlayButtonRect(page, ["Disable inspector"])) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Inspector did not enable after the visible inspector control was clicked");
}

export async function ensureInspectorOff(page) {
  const rect = await overlayButtonRect(page, ["Disable inspector"]);
  if (rect) {
    await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
    const startedAt = Date.now();
    while (Date.now() - startedAt < 3000) {
      if (!(await overlayButtonRect(page, ["Disable inspector"]))) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Inspector stayed enabled after Disable inspector was clicked");
  }
}

export async function targetRect(page, selector, index = 0) {
  return await page.evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const node = nodes[${index}];
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "center" });
    const rect = node.getBoundingClientRect();
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const hit = document.elementFromPoint(center.x, center.y);
    return {
      selector: ${JSON.stringify(selector)},
      index: ${index},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      center,
      hit: hit ? {
        tag: hit.tagName,
        id: hit.id,
        text: hit.innerText || hit.textContent || hit.getAttribute("aria-label") || "",
        testId: hit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function shadowTargetRect(page, { hostSelector, selector, index = 0 }) {
  return await page.evaluate(`(() => {
    const host = document.querySelector(${JSON.stringify(hostSelector)});
    const root = host?.shadowRoot;
    const nodes = root ? [...root.querySelectorAll(${JSON.stringify(selector)})] : [];
    const node = nodes[${index}];
    if (!host || !root || !node) return null;
    host.scrollIntoView({ block: "center", inline: "center" });
    node.scrollIntoView({ block: "center", inline: "center" });
    const rect = node.getBoundingClientRect();
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const documentHit = document.elementFromPoint(center.x, center.y);
    const shadowHit = root.elementFromPoint(center.x, center.y);
    return {
      hostSelector: ${JSON.stringify(hostSelector)},
      selector: ${JSON.stringify(selector)},
      index: ${index},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      center,
      documentHit: documentHit ? {
        tag: documentHit.tagName,
        id: documentHit.id,
        text: documentHit.innerText || documentHit.textContent || documentHit.getAttribute("aria-label") || "",
        testId: documentHit.getAttribute("data-testid")
      } : null,
      shadowHit: shadowHit ? {
        tag: shadowHit.tagName,
        id: shadowHit.id,
        text: shadowHit.innerText || shadowHit.textContent || shadowHit.getAttribute("aria-label") || "",
        testId: shadowHit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function iframeTargetRect(page, { frameSelector, selector, index = 0 }) {
  return await page.evaluate(`(() => {
    const frame = document.querySelector(${JSON.stringify(frameSelector)});
    const frameDocument = frame?.contentDocument;
    const nodes = frameDocument ? [...frameDocument.querySelectorAll(${JSON.stringify(selector)})] : [];
    const node = nodes[${index}];
    if (!frame || !frameDocument || !node) return null;
    frame.scrollIntoView({ block: "center", inline: "center" });
    node.scrollIntoView({ block: "center", inline: "center" });
    const frameRect = frame.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    const center = {
      x: frameRect.x + frame.clientLeft + rect.x + rect.width / 2,
      y: frameRect.y + frame.clientTop + rect.y + rect.height / 2
    };
    const documentHit = document.elementFromPoint(center.x, center.y);
    const frameHit = frameDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      frameSelector: ${JSON.stringify(frameSelector)},
      selector: ${JSON.stringify(selector)},
      index: ${index},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      rect: { x: frameRect.x + rect.x, y: frameRect.y + rect.y, width: rect.width, height: rect.height },
      center,
      documentHit: documentHit ? {
        tag: documentHit.tagName,
        id: documentHit.id,
        text: documentHit.innerText || documentHit.textContent || documentHit.getAttribute("aria-label") || "",
        testId: documentHit.getAttribute("data-testid")
      } : null,
      frameHit: frameHit ? {
        tag: frameHit.tagName,
        id: frameHit.id,
        text: frameHit.innerText || frameHit.textContent || frameHit.getAttribute("aria-label") || "",
        testId: frameHit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function storeSummary(page) {
  return await page.evaluate(`(() => {
    const secrets = ${JSON.stringify([
      backendHostSecret,
      backendRemoteSecret,
      backendRemoteAuthSecret,
      backendRemoteCaptureAuthSecret,
      backendRemoteLazyAssetSecret,
      backendProviderFrameSecret,
      backendProviderPopupSecret,
      backendWidgetSecret,
      backendWidgetWorkerSecret,
      backendWidgetShadowSecret,
      backendVanillaSecret,
      backendVanillaShadowSecret,
      backendVueSecret,
      backendVueShadowSecret,
      backendSvelteSecret,
      backendSvelteShadowSecret,
      backendIframeSecret,
      backendFormSecret,
      runtimeConfigSecret,
      asyncRuntimeConfigSecret,
      runtimeConfigFailureSecret,
      hostSourceMapSecret,
      vanillaHostSourceMapSecret,
      remoteSourceMapSecret,
      widgetSourceMapSecret,
      vanillaSourceMapSecret,
      vueSourceMapSecret,
      svelteSourceMapSecret,
      iframeSourceMapSecret,
      oauthCodeSecret,
      oauthClientSecret,
      oauthAccessTokenSecret,
      providerFrameClientSecret,
      widgetProviderFrameClientSecret
    ])};
    function getActiveSessionId() {
      const sessionParam = new URLSearchParams(location.search).get("session") || "";
      if (sessionParam) {
        const separatorIndex = sessionParam.indexOf(":");
        return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
      }
      const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
      return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
    }
    const activeSessionId = getActiveSessionId();
    const activeKey = activeSessionId ? "enhance.session." + activeSessionId + ".pills.v1" : null;
    const key =
      activeKey ||
      Object.keys(localStorage).find((item) => item.startsWith("enhance.session.") && item.endsWith(".pills.v1"));
    const store = key ? JSON.parse(localStorage.getItem(key) || "null") : null;
    const contextPills = [];
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "contextPill") contextPills.push(node.attrs);
      for (const child of node.content || []) visit(child);
    }
    visit(store?.composerDoc);
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    const labels = root ? [...root.querySelectorAll(".context-pill-label")].map((node) => node.textContent || "") : [];
    const allXml = contextPills.map((pill) => pill.xml || "").join("\\n\\n");
    return {
      key,
      composerPillIds: store?.composerPillIds || [],
      contextPills,
      visibleLabels: labels,
      allXml,
      leakedSecrets: secrets.filter((secret) => allXml.includes(secret)),
      includesPlain: allXml.includes("plain=kept"),
      includesPlainHash: allXml.includes("plainHash=kept"),
      url: location.href
    };
  })()`);
}

export async function clearComposer(page) {
  await page.evaluate(`(() => {
    function getActiveSessionId() {
      const sessionParam = new URLSearchParams(location.search).get("session") || "";
      if (sessionParam) {
        const separatorIndex = sessionParam.indexOf(":");
        return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
      }
      const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
      return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
    }
    const activeSessionId = getActiveSessionId();
    const keys = activeSessionId
      ? ["enhance.session." + activeSessionId + ".pills.v1"]
      : Object.keys(localStorage).filter((key) => key.startsWith("enhance.session.") && key.endsWith(".pills.v1"));
    for (const key of keys) {
      const store = JSON.parse(localStorage.getItem(key) || "null");
      if (!store) continue;
      store.pills = {};
      store.composerPillIds = [];
      store.historyPillIds = [];
      store.composerDoc = { type: "doc", content: [{ type: "paragraph" }] };
      localStorage.setItem(key, JSON.stringify(store));
    }
  })()`);
}

export async function clearOverlaySessionStores(page) {
  await page.evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("enhance.session.") && key.endsWith(".pills.v1")) {
        localStorage.removeItem(key);
      }
    }
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("enhance-active-session-")) {
        sessionStorage.removeItem(key);
      }
    }
  })()`);
}

export async function startFreshOverlaySession(page, { name = "smoke" } = {}) {
  const previousTimeOrigin = await page.evaluate(`performance.timeOrigin`);
  const session = await page.evaluate(`(() => {
    const url = new URL(location.href);
    const playground = url.searchParams.get("playground") || "playground";
    const currentSession = url.searchParams.get("session") || "";
    const prefix = currentSession.includes(":") ? currentSession.slice(0, currentSession.indexOf(":")) : playground;
    const slug = ${JSON.stringify(name)}.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
    const nextSession = prefix + ":ses_" + slug + "_" + Date.now().toString(36);
    url.searchParams.set("session", nextSession);
    location.href = url.toString();
    return { url: url.toString(), session: nextSession };
  })()`);
  await page.waitFor(
    `new URL(location.href).searchParams.get("session") === ${JSON.stringify(session.session)} && performance.timeOrigin !== ${JSON.stringify(
      previousTimeOrigin
    )}`,
    10000
  );
  await page.waitFor(`document.readyState === "complete"`, 10000);
  return session;
}

export async function selectAndAssertFresh(page, { selector, expectedText, index = 0, timeoutMs = 4000 }) {
  const rect = await targetRect(page, selector, index);
  if (!rect) throw new Error(`Missing target ${selector}`);
  return await selectRectAndAssertFresh(page, { rect, expectedText, timeoutMs, label: selector });
}

export async function selectShadowAndAssertFresh(page, { hostSelector, selector, expectedText, index = 0, timeoutMs = 4000 }) {
  const rect = await shadowTargetRect(page, { hostSelector, selector, index });
  if (!rect) throw new Error(`Missing shadow target ${hostSelector} ${selector}`);
  return await selectRectAndAssertFresh(page, { rect, expectedText, timeoutMs, label: `${hostSelector} ${selector}` });
}

export async function selectIframeAndAssertFresh(page, { frameSelector, selector, expectedText, index = 0, timeoutMs = 4000 }) {
  const rect = await iframeTargetRect(page, { frameSelector, selector, index });
  if (!rect) throw new Error(`Missing iframe target ${frameSelector} ${selector}`);
  return await selectRectAndAssertFresh(page, { rect, expectedText, timeoutMs, label: `${frameSelector} ${selector}` });
}

async function selectRectAndAssertFresh(page, { rect, expectedText, timeoutMs, label }) {
  const before = await storeSummary(page);
  const beforeIds = new Set(before.contextPills.map((pill) => pill.id));
  const beforeXmlById = new Map(before.contextPills.map((pill) => [pill.id, pill.xml || ""]));
  await page.evaluate(`(() => {
    window.__enhanceSmokePointerEvents = [];
    window.addEventListener("pointerdown", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const entry = {
        defaultPreventedAtCapture: event.defaultPrevented,
        targetId: target?.id || "",
        targetTag: target?.tagName || "",
        targetText: target?.textContent || ""
      };
      window.__enhanceSmokePointerEvents.push(entry);
      setTimeout(() => {
        entry.defaultPreventedAfterPropagation = event.defaultPrevented;
      }, 0);
    }, { capture: true, once: true });
  })()`);
  await clickAt(page, rect.center.x, rect.center.y);
  let store = null;
  let selectedPill = null;
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    store = await storeSummary(page);
    const newPills = store.contextPills.filter((pill) => !beforeIds.has(pill.id));
    const refreshedPills = store.contextPills.filter((pill) => {
      if (!beforeIds.has(pill.id)) return false;
      if (!pill.xml?.includes(expectedText)) return false;
      return (beforeXmlById.get(pill.id) || "") !== pill.xml;
    });
    selectedPill = newPills.at(-1) ?? refreshedPills.at(-1) ?? null;
    if (selectedPill?.xml?.includes(expectedText)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!selectedPill?.xml?.includes(expectedText)) {
    const runtimeEvents = page.events
      .filter((event) => event.method === "Runtime.exceptionThrown" || event.method === "Runtime.consoleAPICalled")
      .slice(-30)
      .map((event) => {
        if (event.method === "Runtime.consoleAPICalled") {
          return {
            method: event.method,
            type: event.params.type,
            args: (event.params.args || []).map((arg) => arg.value ?? arg.description ?? arg.unserializableValue ?? "").filter(Boolean),
          };
        }
        return {
          method: event.method,
          text: event.params.exceptionDetails?.text,
          exception: event.params.exceptionDetails?.exception?.description || event.params.exceptionDetails?.exception?.value,
        };
      });
    const pointerEvents = await page.evaluate(`window.__enhanceSmokePointerEvents || []`).catch(() => []);
    throw new Error(
      `Newest selected XML missing ${expectedText}: ${JSON.stringify({ label, pointerEvents, rect, runtimeEvents, selectedPill, store }, null, 2)}`
    );
  }
  if (store.leakedSecrets.length > 0) {
    throw new Error(`Secret leaked into selected context: ${JSON.stringify(store, null, 2)}`);
  }
  return { rect, selectedPill, store };
}
