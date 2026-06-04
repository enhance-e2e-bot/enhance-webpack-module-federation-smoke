import {
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  targetRect,
  vueLoopbackUrl,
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
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(currentVanillaCopy.backend)}`, 20000);

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vueHostPresent: Boolean(document.querySelector("#mf-vue-shadow-host")),
    vueErrorHeading: document.querySelector("#mf-vue-error-heading")?.innerText,
    vueErrorAction: document.querySelector("#mf-vue-error-action")?.innerText,
    vueLoads: window.__mfVueLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedHost = hostCopyOptions.find((copy) => copy.heading === runtime.hostHeading);
  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === runtime.widgetHeading);
  const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === runtime.vanillaHeading);
  if (
    !runtime.overlayPresent ||
    runtime.hasEnhanceStatusPage ||
    runtime.bodyHasDevServerStatus ||
    runtime.vueHostPresent ||
    !expectedHost ||
    !expectedRemote ||
    !expectedWidget ||
    !expectedVanilla
  ) {
    throw new Error(`Unexpected vue outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend
  ) {
    throw new Error(`Host/remote/widget/vanilla did not survive vue outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.vueLoads.some((load) => load.status === "error" && load.url === `${vueLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Vue outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "vue-down" });
  await page.waitFor(`document.querySelector("#mf-vue-error-action")?.innerText === "Reload vue"`, 20000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vue-error-action", expectedText: "Reload vue" }));
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-vue-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === ${JSON.stringify(currentVueCopy.backend)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText === ${JSON.stringify(currentVueCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    vueAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-action")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    vueShadowAction: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText,
    vueShadowBackend: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-backend")?.innerText,
    vueLoads: window.__mfVueLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    vueErrorPanelPresent: Boolean(document.querySelector("#mf-vue-error-panel")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedVue = vueCopyOptions.find((copy) => copy.heading === runtime.vueHeading);
  if (!runtime.overlayPresent || runtime.vueErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedVue) {
    throw new Error(`Vue did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.vueAction !== expectedVue.action ||
    runtime.vueBackendProfile !== expectedVue.backend ||
    runtime.vueShadowAction !== expectedVue.shadowAction ||
    runtime.vueShadowBackend !== expectedVue.shadowBackend
  ) {
    throw new Error(`Recovered vue state mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.vueLoads.some((load) => load.status === "loaded" && load.url === `${vueLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered vue load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "vue-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-action",
    expectedText: expectedVue.action,
  });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-backend-profile",
    expectedText: expectedVue.backend,
  });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-shadow-action",
    expectedText: expectedVue.shadowAction,
  });
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
