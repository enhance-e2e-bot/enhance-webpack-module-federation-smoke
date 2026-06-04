import {
  backendHostSecret,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  targetRect
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];

if (mode === "down") {
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.body?.innerText?.includes(${JSON.stringify(`Dev server is not reachable on ${hostUrl}`)})`, 20000);
  await page.waitFor(`Boolean(
    document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page") &&
    [...document.querySelectorAll("button")].some((button) => button.innerText.includes("Reload"))
  )`, 10000);
  const status = await page.evaluate(`({
    title: document.title,
    text: document.body.innerText,
    hasOverlayHost: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    mentionsConfiguredPort: document.body.innerText.includes(${JSON.stringify(hostUrl)}),
    mentionsDefaultPort: document.body.innerText.includes("5173"),
    reloadButton: [...document.querySelectorAll("button")].map((button) => button.innerText).find((text) => text.includes("Reload")) || ""
  })`);
  if (!status.hasOverlayHost || !status.mentionsConfiguredPort || status.mentionsDefaultPort || !status.reloadButton) {
    throw new Error(`Bad dev-server status page: ${JSON.stringify(status, null, 2)}`);
  }
  page.close();
  console.log(JSON.stringify({ status }, null, 2));
} else if (mode === "recover") {
  const rect = await targetRect(page, "button", 0);
  await clickAt(page, rect.center.x, rect.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-host-heading")?.innerText;
    return ${JSON.stringify(hostCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 20000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return ${JSON.stringify(remoteCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 20000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 20000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vanilla-heading")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 20000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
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
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowBackend)}`, 20000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(currentVueCopy.shadowBackend)}`, 20000);
  const recovered = await page.evaluate(`({
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    widgetDirectWorkerPolicy: document.querySelector("#mf-widget-direct-worker-policy")?.innerText,
    widgetWorkerScriptStatus: document.querySelector("#mf-widget-worker-script-status")?.innerText,
    widgetWorkerResult: document.querySelector("#mf-widget-worker-result")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
    widgetShadowAction: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText,
    widgetShadowBackend: document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-backend")?.innerText,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
    vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText,
    vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasStatusText: document.body.innerText.includes("Dev server is not reachable"),
    hasBackendSecret: document.body.innerText.includes(${JSON.stringify(backendHostSecret)})
  })`);
  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === recovered.widgetHeading);
  const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === recovered.vanillaHeading);
  const expectedVue = vueCopyOptions.find((copy) => copy.heading === recovered.vueHeading);
  if (recovered.hasStatusText || recovered.hasBackendSecret || !recovered.overlayPresent) {
    throw new Error(`Recovery failed: ${JSON.stringify(recovered, null, 2)}`);
  }
  if (
    !expectedWidget ||
    recovered.widgetDirectWorkerPolicy !== expectedWidget.directWorkerPolicy ||
    recovered.widgetWorkerScriptStatus !== expectedWidget.workerScriptStatus ||
    recovered.widgetWorkerResult !== expectedWidget.workerResult ||
    recovered.widgetLazyMetric !== expectedWidget.lazyMetric ||
    recovered.widgetShadowAction !== expectedWidget.shadowAction ||
    recovered.widgetShadowBackend !== expectedWidget.shadowBackend
  ) {
    throw new Error(`Recovered nested widget state mismatch: ${JSON.stringify(recovered, null, 2)}`);
  }
  if (
    !expectedVanilla ||
    recovered.vanillaAction !== expectedVanilla.action ||
    recovered.vanillaBackendProfile !== expectedVanilla.backend ||
    recovered.vanillaShadowAction !== expectedVanilla.shadowAction ||
    recovered.vanillaShadowBackend !== expectedVanilla.shadowBackend
  ) {
    throw new Error(`Recovered vanilla state mismatch: ${JSON.stringify(recovered, null, 2)}`);
  }
  if (
    !expectedVue ||
    recovered.vueAction !== expectedVue.action ||
    recovered.vueBackendProfile !== expectedVue.backend ||
    recovered.vueShadowAction !== expectedVue.shadowAction ||
    recovered.vueShadowBackend !== expectedVue.shadowBackend
  ) {
    throw new Error(`Recovered vue state mismatch: ${JSON.stringify(recovered, null, 2)}`);
  }
  page.close();
  console.log(JSON.stringify({ recovered }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown recovery mode ${mode}`);
}
