import {
  backendRemoteSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendHostSecret,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  clickAt,
  clearComposer,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const expectedStatusUrl = process.env.RECOVERY_EXPECTED_STATUS_URL ?? hostDevUrl;
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];
const svelteCopyOptions = [currentSvelteCopy, nextSvelteCopy];
const forbiddenSentinels = [
  backendHostSecret,
  backendRemoteSecret,
  backendWidgetSecret,
  backendWidgetShadowSecret,
  backendWidgetWorkerSecret,
  backendVanillaSecret,
  backendVanillaShadowSecret,
  backendVueSecret,
  backendVueShadowSecret,
  backendSvelteSecret,
  backendSvelteShadowSecret,
  "source-map-only-federation-host-secret-durable",
  "source-map-only-federation-remote-secret-durable",
  "source-map-only-federation-widget-secret-durable",
  "source-map-only-federation-vanilla-secret-durable",
  "source-map-only-federation-vue-secret-durable",
  "source-map-only-federation-svelte-secret-durable",
];

async function reloadButtonRect(page) {
  return await page.evaluate(`(() => {
    for (const button of document.querySelectorAll("button")) {
      if (!button.innerText.includes("Reload")) continue;
      const rect = button.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      return {
        center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        text: button.innerText
      };
    }
    return null;
  })()`);
}

async function selectRecoveryTargets(page, expectedWidget, expectedVanilla, expectedVue, expectedSvelte) {
  await startFreshOverlaySession(page, { name: "mf-host-dev-server-recovery" });
  await clearComposer(page);
  await ensureInspectorOn(page);
  await selectAndAssertFresh(page, { expectedText: currentHostCopy.action, selector: "#mf-host-action", timeoutMs: 8000 });
  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.action, selector: "#mf-remote-action", timeoutMs: 8000 });
  await selectAndAssertFresh(page, { expectedText: expectedWidget.workerResult, selector: "#mf-widget-worker-result", timeoutMs: 8000 });
  await selectShadowAndAssertFresh(page, {
    expectedText: expectedWidget.shadowAction,
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-action",
    timeoutMs: 8000,
  });
  await selectAndAssertFresh(page, { expectedText: expectedVanilla.action, selector: "#mf-vanilla-action", timeoutMs: 8000 });
  await selectShadowAndAssertFresh(page, {
    expectedText: expectedVue.action,
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-action",
    timeoutMs: 8000,
  });
  await selectShadowAndAssertFresh(page, {
    expectedText: expectedSvelte.action,
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-action",
    timeoutMs: 8000,
  });
  await ensureInspectorOff(page);

  const store = await storeSummary(page);
  const missingSelections = [
    currentHostCopy.action,
    currentRemoteCopy.action,
    expectedWidget.workerResult,
    expectedWidget.shadowAction,
    expectedVanilla.action,
    expectedVue.action,
    expectedSvelte.action,
  ].filter((text) => !store.allXml.includes(text));
  const leakedSentinels = forbiddenSentinels.filter((secret) => store.allXml.includes(secret));
  if (missingSelections.length > 0 || leakedSentinels.length > 0) {
    throw new Error(
      `Host dev-server recovery selected XML mismatch: ${JSON.stringify({ leakedSentinels, missingSelections, store }, null, 2)}`
    );
  }
  return store;
}

if (mode === "down") {
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(
    `location.href.startsWith(${JSON.stringify(hostUrl)}) && document.body?.innerText?.includes("Dev server is not") && document.body?.innerText?.includes(${JSON.stringify(expectedStatusUrl)})`,
    20000
  );
  await page.waitFor(`Boolean(
    document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page") &&
    [...document.querySelectorAll("button")].some((button) => button.innerText.includes("Reload"))
  )`, 10000);
  const status = await page.evaluate(`({
    url: location.href,
    title: document.title,
    text: document.body.innerText,
    hasOverlayHost: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    mentionsDevServerStatus: document.body.innerText.includes("Dev server is not"),
    mentionsConfiguredPort: document.body.innerText.includes(${JSON.stringify(expectedStatusUrl)}),
    mentionsDefaultPort: document.body.innerText.includes("5173"),
    reloadButton: [...document.querySelectorAll("button")].map((button) => button.innerText).find((text) => text.includes("Reload")) || ""
  })`);
  if (
    !status.url.startsWith(hostUrl) ||
    !status.hasOverlayHost ||
    !status.mentionsDevServerStatus ||
    !status.mentionsConfiguredPort ||
    status.mentionsDefaultPort ||
    !status.reloadButton
  ) {
    throw new Error(`Bad dev-server status page: ${JSON.stringify(status, null, 2)}`);
  }
  page.close();
  console.log(JSON.stringify({ status }, null, 2));
} else if (mode === "recover") {
  const rect = await reloadButtonRect(page);
  if (!rect) throw new Error("Reload button was not present on the host dev-server status page");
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
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.heading))}.includes(heading);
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
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowBackend)}`, 20000);
  const recovered = await page.evaluate(`({
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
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
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText,
    svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    widgetBackendSocket: document.querySelector("#mf-widget-backend-socket")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasStatusText: document.body.innerText.includes("Dev server is not"),
    leakedSentinels: ${JSON.stringify(forbiddenSentinels)}.filter((secret) => document.body.innerText.includes(secret))
  })`);
  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === recovered.widgetHeading);
  const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === recovered.vanillaHeading);
  const expectedVue = vueCopyOptions.find((copy) => copy.heading === recovered.vueHeading);
  const expectedSvelte = svelteCopyOptions.find((copy) => copy.heading === recovered.svelteHeading);
  if (!recovered.url.startsWith(hostUrl) || recovered.hasStatusText || recovered.leakedSentinels.length > 0 || !recovered.overlayPresent) {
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
  if (
    !expectedSvelte ||
    recovered.svelteAction !== expectedSvelte.action ||
    recovered.svelteBackendProfile !== expectedSvelte.backend ||
    recovered.svelteShadowAction !== expectedSvelte.shadowAction ||
    recovered.svelteShadowBackend !== expectedSvelte.shadowBackend
  ) {
    throw new Error(`Recovered Svelte state mismatch: ${JSON.stringify(recovered, null, 2)}`);
  }
  const store = await selectRecoveryTargets(page, expectedWidget, expectedVanilla, expectedVue, expectedSvelte);
  page.close();
  console.log(JSON.stringify({ recovered, selectedContextPills: store.contextPills.length }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown recovery mode ${mode}`);
}
