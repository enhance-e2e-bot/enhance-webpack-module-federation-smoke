import {
  clearComposer,
  clickAt,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentVanillaCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  minimizeOverlayChat,
  nextHostCopy,
  nextRemoteCopy,
  nextVanillaCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  targetRect,
  vanillaLoopbackBaseUrl,
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];

if (mode === "down") {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
    history.replaceState(null, "", url.toString());
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 20000);
  await page.waitFor(`document.querySelector("#mf-host-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-socket")?.innerText === "real backend federation websocket"`, 15000);

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    hostBackendProfile: document.querySelector("#mf-host-backend-profile")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    widgetBackendProfile: document.querySelector("#mf-widget-backend-profile")?.innerText,
    vanillaPanelPresent: Boolean(document.querySelector("#mf-vanilla-panel")),
    vanillaErrorHeading: document.querySelector("#mf-vanilla-error-heading")?.innerText,
    vanillaErrorAction: document.querySelector("#mf-vanilla-error-action")?.innerText,
    vanillaLoads: window.__mfVanillaLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedHost = hostCopyOptions.find((copy) => copy.heading === runtime.hostHeading);
  const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === runtime.remoteHeading);
  const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === runtime.widgetHeading);
  if (
    !runtime.overlayPresent ||
    runtime.hasEnhanceStatusPage ||
    runtime.bodyHasDevServerStatus ||
    runtime.vanillaPanelPresent ||
    !expectedHost ||
    !expectedRemote ||
    !expectedWidget
  ) {
    throw new Error(`Unexpected vanilla outage state: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.hostBackendProfile !== "real backend federation host profile" ||
    runtime.remoteBackendProfile !== "real backend federation remote profile" ||
    runtime.widgetBackendProfile !== "real backend federation widget profile"
  ) {
    throw new Error(`Host/remote/widget did not survive vanilla outage: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.vanillaLoads.some((load) => load.status === "error" && load.url === `${vanillaLoopbackBaseUrl}/remoteEntry.js`)) {
    throw new Error(`Vanilla outage did not record failed dynamic remote load: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "vanilla-down" });
  await page.waitFor(`document.querySelector("#mf-vanilla-error-action")?.innerText === "Reload vanilla"`, 20000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  const selections = [];
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-host-action", expectedText: expectedHost.action }));
  selections.push(await selectAndAssertFresh(page, { selector: "#mf-vanilla-error-action", expectedText: "Reload vanilla" }));
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selections: selections.length }, null, 2));
} else if (mode === "recover") {
  const action = await targetRect(page, "#mf-vanilla-error-action");
  await clickAt(page, action.center.x, action.center.y);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vanilla-heading")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await page.waitFor(`(() => {
    const shadowAction = document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.shadowAction))}.includes(shadowAction);
  })()`, 20000);
  await page.waitFor(`document.querySelector("#mf-vanilla-backend-profile")?.innerText === ${JSON.stringify(currentVanillaCopy.backend)}`, 20000);
  await page.waitFor(`document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText === ${JSON.stringify(currentVanillaCopy.shadowBackend)}`, 20000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    widgetHeading: document.querySelector("#mf-widget-heading")?.innerText,
    vanillaHeading: document.querySelector("#mf-vanilla-heading")?.innerText,
    vanillaAction: document.querySelector("#mf-vanilla-action")?.innerText,
    vanillaBackendProfile: document.querySelector("#mf-vanilla-backend-profile")?.innerText,
    vanillaShadowAction: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText,
    vanillaShadowBackend: document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-backend")?.innerText,
    vanillaLoads: window.__mfVanillaLoads || [],
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    vanillaErrorPanelPresent: Boolean(document.querySelector("#mf-vanilla-error-panel")),
    bodyHasDevServerStatus: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-federation")
  }))()`);

  const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === runtime.vanillaHeading);
  if (!runtime.overlayPresent || runtime.vanillaErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedVanilla) {
    throw new Error(`Vanilla did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.vanillaAction !== expectedVanilla.action ||
    runtime.vanillaBackendProfile !== expectedVanilla.backend ||
    runtime.vanillaShadowAction !== expectedVanilla.shadowAction ||
    runtime.vanillaShadowBackend !== expectedVanilla.shadowBackend
  ) {
    throw new Error(`Recovered vanilla state mismatch: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.vanillaLoads.some((load) => load.status === "loaded" && load.url === `${vanillaLoopbackBaseUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered vanilla load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }

  await startFreshOverlaySession(page, { name: "vanilla-recover" });
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vanilla-heading")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 25000);
  await clearComposer(page);
  await ensureInspectorOn(page);
  await minimizeOverlayChat(page);
  await selectAndAssertFresh(page, { selector: "#mf-vanilla-action", expectedText: expectedVanilla.action });
  await selectAndAssertFresh(page, { selector: "#mf-vanilla-backend-profile", expectedText: expectedVanilla.backend });
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vanilla-shadow-host",
    selector: "#mf-vanilla-shadow-action",
    expectedText: expectedVanilla.shadowAction,
  });
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
