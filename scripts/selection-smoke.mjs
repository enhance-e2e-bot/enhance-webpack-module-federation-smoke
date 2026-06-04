import {
  backendUrl,
  clearComposer,
  clickAt,
  clickOverlayButton,
  connectPreview,
  ensureInspectorOff,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  storeSummary,
  targetRect
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const page = await connectPreview(port);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 15000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 15000);
await clearComposer(page);
await page.send("Page.reload", { ignoreCache: true });
await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 20000);
await page.waitFor(`document.querySelector("#mf-host-heading")?.innerText === ${JSON.stringify(nextHostCopy.heading)}`, 10000);
await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 10000);
await clearComposer(page);
await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);

async function select(selector, expectedText, index = 0) {
  const rect = await targetRect(page, selector, index);
  if (!rect) throw new Error(`Missing target ${selector}`);
  await clickAt(page, rect.center.x, rect.center.y);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const store = await storeSummary(page);
  if (!store.allXml.includes(expectedText)) {
    throw new Error(`Selected XML missing ${expectedText}: ${JSON.stringify({ selector, rect, store }, null, 2)}`);
  }
  if (store.leakedSecrets.length > 0) {
    throw new Error(`Secret leaked into selected context: ${JSON.stringify(store, null, 2)}`);
  }
  return { rect, store };
}

const selections = [];
selections.push(await select("#mf-host-action", nextHostCopy.action));
selections.push(await select("[data-testid='mf-host-duplicate-action']", nextHostCopy.duplicateSecond, 1));
selections.push(await select("#mf-host-generated-action", nextHostCopy.generatedAction));
selections.push(await select("#mf-host-backend-profile", "real backend federation host profile"));
selections.push(await select("#mf-remote-action", nextRemoteCopy.action));
selections.push(await select("[data-testid='mf-remote-duplicate-action']", nextRemoteCopy.duplicateSecond, 1));
selections.push(await select("#mf-remote-portal-action", nextRemoteCopy.portalAction));
selections.push(await select("#mf-remote-backend-profile", "real backend federation remote profile"));

const dialogButton = await targetRect(page, "#mf-remote-dialog-open");
await ensureInspectorOff(page);
await clickAt(page, dialogButton.center.x, dialogButton.center.y);
await new Promise((resolve) => setTimeout(resolve, 300));
await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
selections.push(await select("#mf-remote-dialog-action", nextRemoteCopy.dialogAction));
const dialogStillOpenAfterOverlayClick = await page.evaluate(`document.querySelector("#mf-remote-dialog")?.open === true`);
if (!dialogStillOpenAfterOverlayClick) throw new Error("Remote dialog dismissed while interacting with overlay controls");
await page.evaluate(`document.querySelector("#mf-remote-dialog")?.close()`);

await ensureInspectorOff(page);
const popoverOpen = await targetRect(page, "#mf-remote-popover-open");
await clickAt(page, popoverOpen.center.x, popoverOpen.center.y);
await new Promise((resolve) => setTimeout(resolve, 300));
await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
selections.push(await select("#mf-remote-popover-action", nextRemoteCopy.popoverAction));
const popoverStillOpenAfterOverlayClick = await page.evaluate(`document.querySelector("#mf-remote-popover")?.matches(":popover-open") === true`);
if (!popoverStillOpenAfterOverlayClick) throw new Error("Remote popover dismissed while interacting with overlay controls");

await ensureInspectorOff(page);
await page.evaluate(`location.href = ${JSON.stringify(`${backendUrl}/oauth/start?callback=`)} + encodeURIComponent(${JSON.stringify(`${hostUrl}/callback`)})`);
await page.waitFor(`document.querySelector("#mf-oauth-action")?.innerText === ${JSON.stringify(nextHostCopy.callbackAction)}`, 10000);
await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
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
