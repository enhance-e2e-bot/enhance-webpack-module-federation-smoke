import {
  backendUrl,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOn,
  ensureInspectorOff,
  minimizeOverlayChat,
  nextRemoteCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  targetRect,
  widgetLoopbackUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];

if (mode === "down") {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-widget-error-action")?.innerText === "Reload widget"`, 20000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    widgetPanelPresent: Boolean(document.querySelector("#mf-widget-panel")),
    widgetErrorHeading: document.querySelector("#mf-widget-error-heading")?.innerText,
    widgetErrorAction: document.querySelector("#mf-widget-error-action")?.innerText,
    widgetLoads: window.__mfWidgetLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  if (
    !runtime.overlayPresent ||
    runtime.hasEnhanceStatusPage ||
    runtime.bodyHasDevServerStatus ||
    runtime.widgetPanelPresent ||
    !expectedRemote
  ) {
    throw new Error(`Unexpected widget outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.remoteBackendProfile !== "real backend federation remote profile") {
    throw new Error(`Remote did not survive widget outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "error" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Widget outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "widget-down" });
  await page.waitFor(`document.querySelector("#mf-widget-error-action")?.innerText === "Reload widget"`, 20000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-remote-action", expectedText: expectedRemote.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-widget-error-action", expectedText: "Reload widget" }));
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-widget-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`(() => {
    const directWorkerPolicy = document.querySelector("#mf-widget-direct-worker-policy")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.directWorkerPolicy))}.includes(directWorkerPolicy);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerScriptStatus = document.querySelector("#mf-widget-worker-script-status")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.workerScriptStatus))}.includes(workerScriptStatus);
  })()`, 20000);
  await page.waitFor(`(() => {
    const workerResult = document.querySelector("#mf-widget-worker-result")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.workerResult))}.includes(workerResult);
  })()`, 20000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText === ${JSON.stringify(currentWidgetCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    widgetAction: document.querySelector("#mf-widget-action")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    widgetAssetSrc: document.querySelector("#mf-widget-asset")?.src || "",
    widgetAssetComplete: document.querySelector("#mf-widget-asset")?.complete === true,
    widgetAssetNaturalWidth: document.querySelector("#mf-widget-asset")?.naturalWidth || 0,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    widgetLoads: window.__mfWidgetLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    widgetErrorPanelPresent: Boolean(document.querySelector("#mf-widget-error-panel")),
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
          url: event.params.response.url,
        };
      }
      return {
        method: event.method,
        type: event.params.type,
        errorText: event.params.errorText,
        requestId: event.params.requestId,
      };
    });

  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === runtime.widgetHeading);
  if (!runtime.overlayPresent || runtime.widgetErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedWidget) {
    throw new Error(`Widget did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetWorkerResult !== expectedWidget.workerResult || runtime.widgetLazyMetric !== expectedWidget.lazyMetric) {
    throw new Error(`Widget worker/lazy did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (runtime.widgetShadowAction !== expectedWidget.shadowAction || runtime.widgetShadowBackend !== expectedWidget.shadowBackend) {
    throw new Error(`Widget shadow did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.widgetDirectWorkerPolicy !== expectedWidget.directWorkerPolicy ||
    runtime.widgetWorkerScriptStatus !== expectedWidget.workerScriptStatus
  ) {
    throw new Error(`Widget direct worker policy did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetAssetComplete || runtime.widgetAssetNaturalWidth <= 0 || !runtime.widgetAssetSrc.startsWith(`${widgetLoopbackUrl}/`)) {
    throw new Error(`Widget asset did not recover from widget origin: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.widgetLoads.some((load) => load.status === "loaded" && load.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered widget load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${widgetLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Did not observe recovered widget remoteEntry response: ${JSON.stringify(network, null, 2)}`);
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

  await startFreshOverlaySession(page, { name: "widget-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return heading === ${JSON.stringify(currentWidgetCopy.heading)} || heading === ${JSON.stringify(nextWidgetCopy.heading)};
  })()`, 25000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selection = await selectAndAssertFresh(page, { selector: "#mf-widget-action", expectedText: expectedWidget.action });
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
