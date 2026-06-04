export const projectPath =
  "/Users/haziqnordin/Development/enhance-adversarial-smoke-fixtures/enhance-webpack-module-federation-smoke";
export const hostPort = Number(process.env.HOST_PORT ?? "4577");
export const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
export const widgetPort = Number(process.env.WIDGET_PORT ?? "4579");
export const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
export const hostUrl = `http://localhost:${hostPort}`;
export const remoteUrl = `http://localhost:${remotePort}`;
export const remoteLoopbackUrl = `http://127.0.0.1:${remotePort}`;
export const widgetUrl = `http://localhost:${widgetPort}`;
export const widgetLoopbackUrl = `http://127.0.0.1:${widgetPort}`;
export const backendUrl = `http://localhost:${backendPort}`;
export const hostSourceMapSecret = "source-map-only-federation-host-secret-durable";
export const remoteSourceMapSecret = "source-map-only-federation-remote-secret-durable";
export const widgetSourceMapSecret = "source-map-only-federation-widget-secret-durable";
export const backendHostSecret = `backend-secret-federation-host-${backendPort}`;
export const backendRemoteSecret = `backend-secret-federation-remote-${backendPort}`;
export const backendWidgetSecret = `backend-secret-federation-widget-${backendPort}`;
export const backendWidgetWorkerSecret = `backend-secret-federation-widget-worker-${backendPort}`;
export const backendFormSecret = `backend-secret-federation-form-${backendPort}`;
export const oauthCodeSecret = `federation-secret-code-${backendPort}`;
export const oauthClientSecret = `federation-client-secret-${backendPort}`;
export const oauthAccessTokenSecret = `federation-access-token-${backendPort}`;

export const currentHostCopy = {
  heading: "precise federation host heading 2026-06-05",
  action: "Precise federation host action 2026-06-05",
  duplicateFirst: "Precise federation host duplicate first 2026-06-05",
  duplicateSecond: "Precise federation host duplicate second 2026-06-05",
  generatedAction: "Precise federation host generated action 2026-06-05",
  callbackAction: "Precise federation OAuth action 2026-06-05",
  rootBackground: "rgb(244, 240, 248)",
  hostPanelBorder: "rgb(74, 96, 121)"
};

export const currentRemoteCopy = {
  heading: "polished federation remote heading 2026-06-05",
  action: "Polished federation remote action 2026-06-05",
  duplicateFirst: "Polished federation remote duplicate first 2026-06-05",
  duplicateSecond: "Polished federation remote duplicate second 2026-06-05",
  dialogAction: "Polished federation remote dialog action 2026-06-05",
  popoverAction: "Polished federation remote popover action 2026-06-05",
  portalAction: "Polished federation remote portal action 2026-06-05",
  remotePanelBorder: "rgb(79, 118, 95)"
};

export const currentWidgetCopy = {
  heading: "polished federation widget heading 2026-06-05",
  action: "Polished federation widget action 2026-06-05",
  duplicateFirst: "Polished federation widget duplicate first 2026-06-05",
  duplicateSecond: "Polished federation widget duplicate second 2026-06-05",
  portalAction: "Polished federation widget portal action 2026-06-05",
  directWorkerPolicy: "direct remote worker blocked by browser policy",
  workerScriptStatus: "direct worker script fetched from widget remote",
  workerResult: "Polished federation widget worker result 2026-06-05: real backend federation widget worker",
  lazyMetric: "Polished federation widget lazy metric 2026-06-05",
  widgetPanelBorder: "rgb(106, 87, 68)"
};

export const nextHostCopy = {
  heading: "steady federation host heading 2026-06-05",
  action: "Steady federation host action 2026-06-05",
  duplicateFirst: "Steady federation host duplicate first 2026-06-05",
  duplicateSecond: "Steady federation host duplicate second 2026-06-05",
  generatedAction: "Steady federation host generated action 2026-06-05",
  callbackAction: "Steady federation OAuth action 2026-06-05",
  rootBackground: "rgb(240, 246, 241)",
  hostPanelBorder: "rgb(111, 75, 66)"
};

export const nextRemoteCopy = {
  heading: "precise federation remote heading 2026-06-05",
  action: "Precise federation remote action 2026-06-05",
  duplicateFirst: "Precise federation remote duplicate first 2026-06-05",
  duplicateSecond: "Precise federation remote duplicate second 2026-06-05",
  dialogAction: "Precise federation remote dialog action 2026-06-05",
  popoverAction: "Precise federation remote popover action 2026-06-05",
  portalAction: "Precise federation remote portal action 2026-06-05",
  remotePanelBorder: "rgb(123, 83, 91)"
};

export const nextWidgetCopy = {
  heading: "precise federation widget heading 2026-06-05",
  action: "Precise federation widget action 2026-06-05",
  duplicateFirst: "Precise federation widget duplicate first 2026-06-05",
  duplicateSecond: "Precise federation widget duplicate second 2026-06-05",
  portalAction: "Precise federation widget portal action 2026-06-05",
  directWorkerPolicy: "direct remote worker blocked by browser policy",
  workerScriptStatus: "direct worker script fetched from widget remote",
  workerResult: "Precise federation widget worker result 2026-06-05: real backend federation widget worker",
  lazyMetric: "Precise federation widget lazy metric 2026-06-05",
  widgetPanelBorder: "rgb(63, 111, 108)"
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
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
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
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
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

export async function connectPreview(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith(hostUrl));
  if (!target) throw new Error(`Preview page target not found: ${JSON.stringify(targets)}`);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  await client.send("Network.enable").catch(() => {});
  await client.send("Page.enable").catch(() => {});
  await client.send("Target.setAutoAttach", { autoAttach: true, flatten: true, waitForDebuggerOnStart: true }).catch(() => {});
  await client.send("Input.setIgnoreInputEvents", { ignore: false }).catch(() => {});
  return client;
}

export async function clickAt(page, x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}

export async function overlayButtonRect(page, labels) {
  return await page.evaluate(`(() => {
    const labels = new Set(${JSON.stringify(labels)});
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    if (!root) return null;
    for (const button of root.querySelectorAll("button")) {
      const label = button.getAttribute("aria-label") || button.innerText || button.getAttribute("title") || "";
      const style = getComputedStyle(button);
      if (labels.has(label)) {
        const rect = button.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.pointerEvents === "none"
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
  const rect = await overlayButtonRect(page, ["Minimize"]);
  if (!rect) return;
  await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
  await new Promise((resolve) => setTimeout(resolve, 300));
}

export async function ensureInspectorOn(page) {
  const rect = await overlayButtonRect(page, ["Disable inspector"]);
  if (rect) return;
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
}

export async function ensureInspectorOff(page) {
  const rect = await overlayButtonRect(page, ["Disable inspector"]);
  if (rect) {
    await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
    await new Promise((resolve) => setTimeout(resolve, 300));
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

export async function storeSummary(page) {
  return await page.evaluate(`(() => {
    const secrets = ${JSON.stringify([
      backendHostSecret,
      backendRemoteSecret,
      backendWidgetSecret,
      backendWidgetWorkerSecret,
      backendFormSecret,
      hostSourceMapSecret,
      remoteSourceMapSecret,
      widgetSourceMapSecret,
      oauthCodeSecret,
      oauthClientSecret,
      oauthAccessTokenSecret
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

export async function startFreshOverlaySession(page, { name = "smoke" } = {}) {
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
  await page.waitFor(`new URL(location.href).searchParams.get("session") === ${JSON.stringify(session.session)}`, 10000);
  return session;
}

export async function selectAndAssertFresh(page, { selector, expectedText, index = 0, timeoutMs = 4000 }) {
  const rect = await targetRect(page, selector, index);
  if (!rect) throw new Error(`Missing target ${selector}`);
  const before = await storeSummary(page);
  const beforeIds = new Set(before.contextPills.map((pill) => pill.id));
  await clickAt(page, rect.center.x, rect.center.y);
  let store = null;
  let selectedPill = null;
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    store = await storeSummary(page);
    const newPills = store.contextPills.filter((pill) => !beforeIds.has(pill.id));
    selectedPill = newPills.at(-1) ?? null;
    if (selectedPill?.xml?.includes(expectedText)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!selectedPill?.xml?.includes(expectedText)) {
    throw new Error(
      `Newest selected XML missing ${expectedText}: ${JSON.stringify({ selector, rect, selectedPill, store }, null, 2)}`
    );
  }
  if (store.leakedSecrets.length > 0) {
    throw new Error(`Secret leaked into selected context: ${JSON.stringify(store, null, 2)}`);
  }
  return { rect, selectedPill, store };
}
