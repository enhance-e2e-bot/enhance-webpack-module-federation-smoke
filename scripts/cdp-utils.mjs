export const projectPath =
  "/Users/haziqnordin/Development/enhance-adversarial-smoke-fixtures/enhance-webpack-module-federation-smoke";
export const hostPort = Number(process.env.HOST_PORT ?? "4577");
export const remotePort = Number(process.env.REMOTE_PORT ?? "4578");
export const backendPort = Number(process.env.BACKEND_PORT ?? "8541");
export const hostUrl = `http://localhost:${hostPort}`;
export const remoteUrl = `http://localhost:${remotePort}`;
export const remoteLoopbackUrl = `http://127.0.0.1:${remotePort}`;
export const backendUrl = `http://localhost:${backendPort}`;
export const hostSourceMapSecret = "source-map-only-federation-host-secret-durable";
export const remoteSourceMapSecret = "source-map-only-federation-remote-secret-durable";
export const backendHostSecret = `backend-secret-federation-host-${backendPort}`;
export const backendRemoteSecret = `backend-secret-federation-remote-${backendPort}`;
export const backendFormSecret = `backend-secret-federation-form-${backendPort}`;
export const oauthCodeSecret = `federation-secret-code-${backendPort}`;
export const oauthClientSecret = `federation-client-secret-${backendPort}`;
export const oauthAccessTokenSecret = `federation-access-token-${backendPort}`;

export const currentHostCopy = {
  heading: "future federation host heading 2026-06-05",
  action: "Future federation host action 2026-06-05",
  duplicateFirst: "Future federation host duplicate first 2026-06-05",
  duplicateSecond: "Future federation host duplicate second 2026-06-05",
  generatedAction: "Future federation host generated action 2026-06-05",
  callbackAction: "Future federation OAuth action 2026-06-05",
  rootBackground: "rgb(242, 247, 244)",
  hostPanelBorder: "rgb(48, 111, 118)"
};

export const currentRemoteCopy = {
  heading: "future federation remote heading 2026-06-05",
  action: "Future federation remote action 2026-06-05",
  duplicateFirst: "Future federation remote duplicate first 2026-06-05",
  duplicateSecond: "Future federation remote duplicate second 2026-06-05",
  dialogAction: "Future federation remote dialog action 2026-06-05",
  popoverAction: "Future federation remote popover action 2026-06-05",
  portalAction: "Future federation remote portal action 2026-06-05",
  remotePanelBorder: "rgb(114, 84, 58)"
};

export const nextHostCopy = {
  heading: "resilient federation host heading 2026-06-05",
  action: "Resilient federation host action 2026-06-05",
  duplicateFirst: "Resilient federation host duplicate first 2026-06-05",
  duplicateSecond: "Resilient federation host duplicate second 2026-06-05",
  generatedAction: "Resilient federation host generated action 2026-06-05",
  callbackAction: "Resilient federation OAuth action 2026-06-05",
  rootBackground: "rgb(246, 244, 239)",
  hostPanelBorder: "rgb(88, 105, 62)"
};

export const nextRemoteCopy = {
  heading: "resilient federation remote heading 2026-06-05",
  action: "Resilient federation remote action 2026-06-05",
  duplicateFirst: "Resilient federation remote duplicate first 2026-06-05",
  duplicateSecond: "Resilient federation remote duplicate second 2026-06-05",
  dialogAction: "Resilient federation remote dialog action 2026-06-05",
  popoverAction: "Resilient federation remote popover action 2026-06-05",
  portalAction: "Resilient federation remote portal action 2026-06-05",
  remotePanelBorder: "rgb(68, 104, 133)"
};

export class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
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
      this.events.push(message);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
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
      backendFormSecret,
      hostSourceMapSecret,
      remoteSourceMapSecret,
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
