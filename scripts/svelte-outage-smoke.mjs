import {
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  svelteLoopbackUrl,
  targetRect,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];
const svelteCopyOptions = [currentSvelteCopy, nextSvelteCopy];

if (mode === "down") {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(currentVanillaCopy.backend)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText === ${JSON.stringify(currentVueCopy.backend)}`, 20000);

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vueBackendProfile: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-backend-profile")?.innerText,
    svelteHostPresent: Boolean(document.querySelector("#mf-svelte-shadow-host")),
    svelteErrorHeading: document.querySelector("#mf-svelte-error-heading")?.innerText,
    svelteErrorAction: document.querySelector("#mf-svelte-error-action")?.innerText,
    svelteLoads: window.__mfSvelteLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedHost = hostCopyOptions.find((copy) => copy.heading === runtime.hostHeading);
  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === runtime.widgetHeading);
  const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === runtime.vanillaHeading);
  const expectedVue = vueCopyOptions.find((copy) => copy.heading === runtime.vueHeading);
  if (
    !runtime.overlayPresent ||
    runtime.hasEnhanceStatusPage ||
    runtime.bodyHasDevServerStatus ||
    runtime.svelteHostPresent ||
    !expectedHost ||
    !expectedRemote ||
    !expectedWidget ||
    !expectedVanilla ||
    !expectedVue
  ) {
    throw new Error(`Unexpected svelte outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile" ||
    runtime.vanillaBackendProfile !== currentVanillaCopy.backend ||
    runtime.vueBackendProfile !== currentVueCopy.backend
  ) {
    throw new Error(`Host/remote/widget/vanilla/vue did not survive svelte outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.svelteLoads.some((load) => load.status === "error" && load.url === `${svelteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Svelte outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "svelte-down" });
  await page.waitFor(`document.querySelector("#mf-svelte-error-action")?.innerText === "Reload svelte"`, 20000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-svelte-error-action", expectedText: "Reload svelte" }));
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-svelte-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText === ${JSON.stringify(currentSvelteCopy.backend)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText === ${JSON.stringify(currentSvelteCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vueHeading: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
    svelteHeading: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText,
    svelteAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-action")?.innerText,
    svelteBackendProfile: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-backend-profile")?.innerText,
    svelteShadowAction: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText,
    svelteShadowBackend: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-backend")?.innerText,
    svelteLoads: window.__mfSvelteLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    svelteErrorPanelPresent: Boolean(document.querySelector("#mf-svelte-error-panel")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedSvelte = svelteCopyOptions.find((copy) => copy.heading === runtime.svelteHeading);
  if (!runtime.overlayPresent || runtime.svelteErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedSvelte) {
    throw new Error(`Svelte did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.svelteAction !== expectedSvelte.action ||
    runtime.svelteBackendProfile !== expectedSvelte.backend ||
    runtime.svelteShadowAction !== expectedSvelte.shadowAction ||
    runtime.svelteShadowBackend !== expectedSvelte.shadowBackend
  ) {
    throw new Error(`Recovered svelte state mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.svelteLoads.some((load) => load.status === "loaded" && load.url === `${svelteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered svelte load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "svelte-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-action",
    expectedText: expectedSvelte.action,
  });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-backend-profile",
    expectedText: expectedSvelte.backend,
  });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-shadow-action",
    expectedText: expectedSvelte.shadowAction,
  });
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
