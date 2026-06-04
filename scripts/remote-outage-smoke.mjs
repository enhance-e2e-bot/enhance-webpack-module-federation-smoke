import {
  backendUrl,
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOn,
  ensureInspectorOff,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  widgetLoopbackUrl,
  targetRect
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];

if (mode === "down") {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
    url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    hostAction: document.querySelector("#mf-host-action")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remotePanelPresent: Boolean(document.querySelector("#mf-remote-panel")),
    remoteErrorHeading: document.querySelector("#mf-remote-error-heading")?.innerText,
    remoteErrorAction: document.querySelector("#mf-remote-error-action")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.bodyHasDevServerStatus || runtime.remotePanelPresent) {
    throw new Error(`Unexpected remote outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  const expectedHost = hostCopyOptions.find((copy) => copy.heading === runtime.hostHeading);
  if (!expectedHost || runtime.hostBackendProfile !== "real backend federation host profile") {
    throw new Error(`Host did not survive remote outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "error" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Remote outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "remote-down" });
  await page.waitFor(`document.querySelector("#mf-remote-error-action")?.innerText === "Reload remote"`, 20000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-error-action", expectedText: "Reload remote" }));
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-remote-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`(() => {
    const directWorkerPolicy = document.querySelector("#mf-widget-direct-worker-policy")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.directWorkerPolicy, nextWidgetCopy.directWorkerPolicy])}.includes(directWorkerPolicy);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerScriptStatus = document.querySelector("#mf-widget-worker-script-status")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.workerScriptStatus, nextWidgetCopy.workerScriptStatus])}.includes(workerScriptStatus);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerResult = document.querySelector("#mf-widget-worker-result")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.workerResult, nextWidgetCopy.workerResult])}.includes(workerResult);
  })()`, 20000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText;
    return ${JSON.stringify([currentWidgetCopy.shadowAction, nextWidgetCopy.shadowAction])}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
    widgetLoads: window.__mfWidgetLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    remoteErrorPanelPresent: Boolean(document.querySelector("#mf-remote-error-panel")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const network = page.events
    .filter((event) =>
      event.method === "Network.webSocketCreated" ||
      event.method === "Network.requestWillBeSent" ||
      event.method === "Network.responseReceived" ||
      event.method === "Network.loadingFailed"
    )
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return !url.startsWith("data:image/");
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") return { method: event.method, type: event.params.type, url: event.params.request.url };
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          type: event.params.type,
          status: event.params.response.status,
          url: event.params.response.url
        };
      }
      return {
        method: event.method,
        type: event.params.type,
        errorText: event.params.errorText,
        requestId: event.params.requestId
      };
    });

  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  const expectedWidget = [currentWidgetCopy, nextWidgetCopy].find((copy) => copy.heading === runtime.widgetHeading);
  if (!runtime.overlayPresent || runtime.remoteErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedRemote || !expectedWidget) {
    throw new Error(`Remote did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetWorkerResult !== expectedWidget.workerResult || runtime.widgetLazyMetric !== expectedWidget.lazyMetric) {
    throw new Error(`Recovered nested widget worker/lazy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetShadowAction !== expectedWidget.shadowAction || runtime.widgetShadowBackend !== expectedWidget.shadowBackend) {
    throw new Error(`Recovered nested widget shadow mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.widgetDirectWorkerPolicy !== expectedWidget.directWorkerPolicy ||
    runtime.widgetWorkerScriptStatus !== expectedWidget.workerScriptStatus
  ) {
    throw new Error(`Recovered nested widget direct worker policy mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Did not observe recovered remoteEntry response: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Did not observe recovered widget remoteEntry response: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
    throw new Error(`Recovered remote backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-profile`)) {
    throw new Error(`Recovered widget backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-worker`)) {
    throw new Error(`Recovered widget worker backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/widget-shadow`)) {
    throw new Error(`Recovered widget shadow backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "remote-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return heading === ${JSON.stringify(currentRemoteCopy.heading)} || heading === ${JSON.stringify(nextRemoteCopy.heading)};
  })()`, 25000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selection = await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expectedRemote.action });
  await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: expectedWidget.action });
  await selectAndAssertFresh(page, { selector: "#mf-widget-direct-worker-policy", expectedText: expectedWidget.directWorkerPolicy });
  await selectAndAssertFresh(page, { selector: "#mf-widget-worker-result", expectedText: expectedWidget.workerResult });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-action",
    expectedText: expectedWidget.shadowAction
  });
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selection: selection.rect }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
