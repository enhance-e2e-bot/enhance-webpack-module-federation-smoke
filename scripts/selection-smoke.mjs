import {
  backendUrl,
  clearComposer,
  clickAt,
  connectPreview,
  ensureInspectorOn,
  ensureInspectorOff,
  hostAppSocketMessage,
  hostUrl,
  minimizeOverlayChat,
  currentHostCopy,
  currentRemoteCopy,
  currentSvelteCopy,
  currentVanillaCopy,
  currentVueCopy,
  currentWidgetCopy,
  nextHostCopy,
  nextRemoteCopy,
  nextSvelteCopy,
  nextVanillaCopy,
  nextVueCopy,
  nextWidgetCopy,
  selectAndAssertFresh,
  selectIframeAndAssertFresh,
  selectShadowAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];
const widgetCopyOptions = [currentWidgetCopy, nextWidgetCopy];
const vanillaCopyOptions = [currentVanillaCopy, nextVanillaCopy];
const vueCopyOptions = [currentVueCopy, nextVueCopy];
const svelteCopyOptions = [currentSvelteCopy, nextSvelteCopy];

async function waitForFederationReady() {
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-host-heading")?.innerText;
    return ${JSON.stringify(hostCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-remote-heading")?.innerText;
    return ${JSON.stringify(remoteCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-widget-heading")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const action = document.querySelector("#mf-widget-shadow-host")?.shadowRoot?.querySelector("#mf-widget-shadow-action")?.innerText;
    return ${JSON.stringify(widgetCopyOptions.map((copy) => copy.shadowAction))}.includes(action);
  })()`, 15000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vanilla-heading")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const action = document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText;
    return ${JSON.stringify(vanillaCopyOptions.map((copy) => copy.shadowAction))}.includes(action);
  })()`, 15000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const action = document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-shadow-action")?.innerText;
    return ${JSON.stringify(vueCopyOptions.map((copy) => copy.shadowAction))}.includes(action);
  })()`, 15000);
  await page.waitFor(`(() => {
    const heading = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.heading))}.includes(heading);
  })()`, 15000);
  await page.waitFor(`(() => {
    const action = document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-shadow-action")?.innerText;
    return ${JSON.stringify(svelteCopyOptions.map((copy) => copy.shadowAction))}.includes(action);
  })()`, 15000);
  await page.waitFor(`(() => {
    const action = document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-action")?.innerText;
    return ${JSON.stringify(hostCopyOptions.map((copy) => copy.iframeAction))}.includes(action);
  })()`, 15000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
  await page.waitFor(
    `document.querySelector("#mf-host-app-socket-message")?.innerText === ${JSON.stringify(hostAppSocketMessage)}`,
    20000
  );
  await page.waitFor(`document.querySelector("#mf-same-origin-frame")?.contentDocument?.querySelector("#mf-same-origin-iframe-backend")?.innerText === "real backend federation iframe profile"`, 20000);
}

await waitForFederationReady();
await startFreshOverlaySession(page, { name: "selection" });
await waitForFederationReady();
const headings = await page.evaluate(`(() => ({
  host: document.querySelector("#mf-host-heading")?.innerText,
  remote: document.querySelector("#mf-remote-heading")?.innerText,
  widget: document.querySelector("#mf-widget-heading")?.innerText,
  vanilla: document.querySelector("#mf-vanilla-heading")?.innerText,
  vue: document.querySelector("#mf-vue-shadow-host")?.shadowRoot?.querySelector("#mf-vue-heading")?.innerText,
  svelte: document.querySelector("#mf-svelte-shadow-host")?.shadowRoot?.querySelector("#mf-svelte-heading")?.innerText
}))()`);
const expectedHost = hostCopyOptions.find((copy) => copy.heading === headings.host);
const expectedRemote = remoteCopyOptions.find((copy) => copy.heading === headings.remote);
const expectedWidget = widgetCopyOptions.find((copy) => copy.heading === headings.widget);
const expectedVanilla = vanillaCopyOptions.find((copy) => copy.heading === headings.vanilla);
const expectedVue = vueCopyOptions.find((copy) => copy.heading === headings.vue);
const expectedSvelte = svelteCopyOptions.find((copy) => copy.heading === headings.svelte);
if (!expectedHost || !expectedRemote || !expectedWidget || !expectedVanilla || !expectedVue || !expectedSvelte) {
  throw new Error(`Unexpected federation headings: ${JSON.stringify(headings)}`);
}
await clearComposer(page);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);

async function select(selector, expectedText, index = 0) {
  return await selectAndAssertFresh(page, { selector, expectedText, index });
}

const selections = [];
selections.push(await select("#mf-host-action", expectedHost.action));
selections.push(await select("[data-testid='mf-host-duplicate-action']", expectedHost.duplicateSecond, 1));
selections.push(await select("#mf-host-generated-action", expectedHost.generatedAction));
selections.push(await select("#mf-host-backend-profile", "real backend federation host profile"));
selections.push(await select("#mf-host-app-socket-message", hostAppSocketMessage));
selections.push(
  await selectIframeAndAssertFresh(page, {
    frameSelector: "#mf-same-origin-frame",
    selector: "#mf-same-origin-iframe-action",
    expectedText: expectedHost.iframeAction
  })
);
selections.push(
  await selectIframeAndAssertFresh(page, {
    frameSelector: "#mf-same-origin-frame",
    selector: "#mf-same-origin-iframe-backend",
    expectedText: expectedHost.iframeBackend
  })
);
const crossOriginSelection = await select("#mf-cross-origin-frame", expectedHost.crossOriginFrameLabel);
selections.push(crossOriginSelection);
const crossOriginForbiddenText = [
  "Cross-origin federation iframe action 2026-06-05",
  expectedHost.iframeBackend,
  "backend-secret-federation-iframe"
];
const crossOriginLeakedText = crossOriginForbiddenText.filter((text) => crossOriginSelection.selectedPill.xml.includes(text));
if (crossOriginLeakedText.length > 0) {
  throw new Error(`Cross-origin iframe internals leaked into selected XML: ${JSON.stringify({ crossOriginLeakedText, crossOriginSelection }, null, 2)}`);
}
selections.push(await select("#mf-remote-action", expectedRemote.action));
selections.push(await select("[data-testid='mf-remote-duplicate-action']", expectedRemote.duplicateSecond, 1));
selections.push(await select("#mf-remote-portal-action", expectedRemote.portalAction));
selections.push(await select("#mf-remote-backend-profile", "real backend federation remote profile"));
selections.push(await select("#mf-widget-action", expectedWidget.action));
selections.push(await select("[data-testid='mf-widget-duplicate-action']", expectedWidget.duplicateSecond, 1));
selections.push(await select("#mf-widget-portal-action", expectedWidget.portalAction));
selections.push(await select("#mf-widget-backend-profile", "real backend federation widget profile"));
selections.push(await select("#mf-widget-direct-worker-policy", expectedWidget.directWorkerPolicy));
selections.push(await select("#mf-widget-worker-script-status", expectedWidget.workerScriptStatus));
selections.push(await select("#mf-widget-worker-result", expectedWidget.workerResult));
selections.push(await select("#mf-widget-lazy-metric", expectedWidget.lazyMetric));
selections.push(await select("#mf-widget-asset-caption", "widget asset loaded from federation remote"));
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-action",
    expectedText: expectedWidget.shadowAction
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-widget-shadow-host",
    selector: "#mf-widget-shadow-backend",
    expectedText: expectedWidget.shadowBackend
  })
);
selections.push(await select("#mf-vanilla-action", expectedVanilla.action));
selections.push(await select("#mf-vanilla-backend-profile", expectedVanilla.backend));
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vanilla-shadow-host",
    selector: "#mf-vanilla-shadow-action",
    expectedText: expectedVanilla.shadowAction
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vanilla-shadow-host",
    selector: "#mf-vanilla-shadow-backend",
    expectedText: expectedVanilla.shadowBackend
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-action",
    expectedText: expectedVue.action
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-backend-profile",
    expectedText: expectedVue.backend
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-shadow-action",
    expectedText: expectedVue.shadowAction
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-vue-shadow-host",
    selector: "#mf-vue-shadow-backend",
    expectedText: expectedVue.shadowBackend
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-action",
    expectedText: expectedSvelte.action
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-backend-profile",
    expectedText: expectedSvelte.backend
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-shadow-action",
    expectedText: expectedSvelte.shadowAction
  })
);
selections.push(
  await selectShadowAndAssertFresh(page, {
    hostSelector: "#mf-svelte-shadow-host",
    selector: "#mf-svelte-shadow-backend",
    expectedText: expectedSvelte.shadowBackend
  })
);

const dialogButton = await targetRect(page, "#mf-remote-dialog-open");
await ensureInspectorOff(page);
await clickAt(page, dialogButton.center.x, dialogButton.center.y);
await new Promise((resolve) => setTimeout(resolve, 300));
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
selections.push(await select("#mf-remote-dialog-action", expectedRemote.dialogAction));
const dialogStillOpenAfterOverlayClick = await page.evaluate(`document.querySelector("#mf-remote-dialog")?.open === true`);
if (!dialogStillOpenAfterOverlayClick) throw new Error("Remote dialog dismissed while interacting with overlay controls");
await page.evaluate(`document.querySelector("#mf-remote-dialog")?.close()`);

await ensureInspectorOff(page);
const popoverOpen = await targetRect(page, "#mf-remote-popover-open");
await clickAt(page, popoverOpen.center.x, popoverOpen.center.y);
await new Promise((resolve) => setTimeout(resolve, 300));
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
selections.push(await select("#mf-remote-popover-action", expectedRemote.popoverAction));
const popoverStillOpenAfterOverlayClick = await page.evaluate(`document.querySelector("#mf-remote-popover")?.matches(":popover-open") === true`);
if (!popoverStillOpenAfterOverlayClick) throw new Error("Remote popover dismissed while interacting with overlay controls");

await ensureInspectorOff(page);
await page.evaluate(`location.href = ${JSON.stringify(`${backendUrl}/oauth/start?callback=`)} + encodeURIComponent(${JSON.stringify(`${hostUrl}/callback`)})`);
await page.waitFor(`document.querySelector("#mf-oauth-action")?.innerText === ${JSON.stringify(expectedHost.callbackAction)}`, 10000);
await ensureInspectorOn(page);
await minimizeOverlayChat(page);
selections.push(await select("#mf-oauth-query", "state=federation-state-ok"));
selections.push(await select("#mf-oauth-hash", "plainHash=kept"));
const oauthStore = await storeSummary(page);
if (!oauthStore.allXml.includes("code=%5Bredacted%5D") && !oauthStore.allXml.includes("code=[redacted]")) {
  throw new Error(`OAuth code was not redacted in context URL: ${JSON.stringify(oauthStore, null, 2)}`);
}
if (!oauthStore.allXml.includes("client_secret=%5Bredacted%5D") && !oauthStore.allXml.includes("client_secret=[redacted]")) {
  throw new Error(`OAuth client secret was not redacted in context URL: ${JSON.stringify(oauthStore, null, 2)}`);
}
if (!oauthStore.allXml.includes("access_token=%5Bredacted%5D") && !oauthStore.allXml.includes("access_token=[redacted]")) {
  throw new Error(`OAuth access token was not redacted in context URL: ${JSON.stringify(oauthStore, null, 2)}`);
}
if (!oauthStore.includesPlain || !oauthStore.includesPlainHash) {
  throw new Error(`OAuth ordinary params were not preserved: ${JSON.stringify(oauthStore, null, 2)}`);
}

await ensureInspectorOff(page);
await page.evaluate(`history.pushState(null, "", "/"); window.dispatchEvent(new PopStateEvent("popstate")); true`);
await page.waitFor(`Boolean(document.querySelector("#mf-host-focus-probe"))`, 5000);
await page.evaluate(`document.querySelector("#mf-host-focus-probe").focus()`);
await page.send("Input.insertText", { text: "federation focus smoke" });
await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
const focusProof = await page.evaluate(`({
  result: document.querySelector("#mf-host-focus-result")?.innerText,
  activeId: document.activeElement?.id,
  composerHasTypedText: Boolean(document.querySelector("enhance-overlay")?.shadowRoot?.textContent?.includes("federation focus smoke"))
})`);
if (focusProof.result !== "federation focus smoke" || focusProof.activeId !== "mf-host-after-focus" || focusProof.composerHasTypedText) {
  throw new Error(`Focus proof failed: ${JSON.stringify(focusProof)}`);
}

page.close();
console.log(JSON.stringify({ selections: selections.length, focusProof, oauthStore }, null, 2));
