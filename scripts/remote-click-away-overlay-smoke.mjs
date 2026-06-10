import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendHostSecret,
  backendPort,
  backendRemoteAuthSecret,
  backendRemoteCaptureAuthSecret,
  backendRemoteSecret,
  backendUrl,
  backendWidgetSecret,
  browserPort,
  clearComposer,
  clickAt,
  connectPreview,
  currentRemoteCopy,
  currentWidgetCopy,
  ensureInspectorOff,
  ensureInspectorOn,
  hostDevUrl,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  minimizeOverlayChat,
  overlayButtonRect,
  remotePort,
  remoteSourceMapSecret,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
  targetRect,
  widgetPort,
  widgetSourceMapSecret,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const updatedAuthAction = "Overlay-safe federation remote auth action 2026-06-06";
const updatedCaptureAuthAction = "Overlay-safe federation remote capture auth action 2026-06-06";
const updatedDialogAction = "Overlay-safe federation remote dialog action 2026-06-06";
const updatedPopoverAction = "Overlay-safe federation remote popover action 2026-06-06";
const productionHijackClickAway = process.env.PRODUCTION_HIJACK_CLICK_AWAY === "1";
const remoteAliasPath = normalizePathPrefix(process.env.REMOTE_PUBLIC_PATH_ALIAS ?? "/cdn/remote-mf");

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function normalizePathPrefix(value) {
  const raw = (value || "").trim();
  if (!raw) return "";
  const pathname = new URL(raw, "http://localhost").pathname;
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  return `/${parts.join("/")}`;
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function writeRemoteCopyReplacements(replacements) {
  let next = originalRemoteCopy;
  for (const replacement of replacements) {
    next = replaceRequired(next, replacement.from, replacement.to, replacement.label);
  }
  writeFileSync(remoteCopyPath, next);
}

function restoreRemoteCopy() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
}

function scriptSources(html) {
  const sources = [];
  const scriptPattern = /<script\b[^>]*\bsrc=(["'])(.*?)\1/gi;
  for (const match of html.matchAll(scriptPattern)) {
    sources.push(new URL(match[2], hostUrl).toString());
  }
  return sources;
}

async function fetchRawProductionHostControl() {
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-click-away-host-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) {
    throw new Error(`Raw click-away production host returned ${response.status}: ${html.slice(0, 300)}`);
  }
  if (!html.includes("Runtime Module Federation Host Smoke")) {
    throw new Error(`Raw click-away production host did not serve the runtime host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-click-away-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasUpdatedClickAwayText:
        body.includes(updatedAuthAction) ||
        body.includes(updatedCaptureAuthAction) ||
        body.includes(updatedDialogAction) ||
        body.includes(updatedPopoverAction),
      status: scriptResponse.status,
      url: src,
    });
  }

  return { htmlHash: hash(html), scripts, status: response.status, url: response.url };
}

async function fetchRawProductionRemoteEntryControl() {
  const url = `${hostUrl}${remoteAliasPath}/remoteEntry.js`;
  const response = await fetch(appendCacheBust(url, "raw-click-away-remote-entry-control"), { cache: "no-store" });
  const body = Buffer.from(await response.arrayBuffer());
  return { hash: hash(body), status: response.status, url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw click-away production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedClickAwayText)) {
    throw new Error(`Raw click-away production host included editable remote copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function assertRawRemoteEntryUnchanged(before, after, label) {
  if (before.status !== 200 || after.status !== 200 || before.hash !== after.hash) {
    throw new Error(`Raw click-away remoteEntry changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
}

function summarizeNetwork(events) {
  return events
    .filter((event) => {
      const url = event.params.url || event.params.request?.url || event.params.response?.url || "";
      return (
        event.method === "Network.webSocketCreated" ||
        url.includes("desktop.enhancelabs.ai") ||
        url.includes(`:${hostPort}`) ||
        url.includes(`:${remotePort}`) ||
        url.includes(`:${widgetPort}`) ||
        url.includes(`:${backendPort}`)
      );
    })
    .map((event) => {
      if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Network.responseReceived") {
        return {
          method: event.method,
          status: event.params.response.status,
          type: event.params.type,
          url: event.params.response.url,
        };
      }
      return {
        errorText: event.params.errorText,
        method: event.method,
        type: event.params.type,
      };
    });
}

async function waitForReady(page) {
  await page.waitFor(`location.href.startsWith(${JSON.stringify(hostUrl)})`, 10000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-heading")?.innerText?.includes("runtime federation host heading")`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-profile")?.innerText === "real backend federation host profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-runtime-host-backend-socket")?.innerText === "real backend federation websocket"`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-remote-backend-profile")?.innerText === "real backend federation remote profile"`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
  await page.waitFor(`document.querySelector("#mf-widget-backend-profile")?.innerText === "real backend federation widget profile"`, 30000);
  await page.waitFor(`Boolean(document.querySelector("enhance-overlay"))`, 30000);
}

async function readRuntime(page) {
  return await page.evaluate(`(() => ({
    authDismissals: window.__mfRemoteAuthDismissals || 0,
    authMenuOpen: Boolean(document.querySelector("#mf-remote-auth-menu")),
    bodyText: document.body.innerText,
    captureAuthDismissals: window.__mfRemoteCaptureAuthDismissals || 0,
    captureAuthMenuOpen: Boolean(document.querySelector("#mf-remote-capture-auth-menu")),
    cspViolations: window.__mfCspViolations || [],
    dialogOpen: Boolean(document.querySelector("#mf-remote-dialog")?.open),
    hasEnhanceStatusPage: Boolean(document.querySelector("enhance-overlay")?.hasAttribute("data-host-status-page")),
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    popoverOpen: Boolean(document.querySelector("#mf-remote-popover")?.matches(":popover-open")),
    remoteAuthAction: document.querySelector("#mf-remote-auth-action")?.innerText || "",
    remoteAuthBackend: document.querySelector("#mf-remote-auth-backend")?.innerText || "",
    remoteCaptureAuthAction: document.querySelector("#mf-remote-capture-auth-action")?.innerText || "",
    remoteCaptureAuthBackend: document.querySelector("#mf-remote-capture-auth-backend")?.innerText || "",
    remoteDialogAction: document.querySelector("#mf-remote-dialog-action")?.innerText || "",
    remotePopoverAction: document.querySelector("#mf-remote-popover-action")?.innerText || "",
    title: document.title,
    url: location.href
  }))()`);
}

function assertBaseRuntime(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error(`Click-away smoke escaped host URL during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage || runtime.cspViolations.length > 0) {
    throw new Error(`Click-away smoke overlay/CSP invariant failed during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (
    runtime.bodyText.includes(backendHostSecret) ||
    runtime.bodyText.includes(backendRemoteSecret) ||
    runtime.bodyText.includes(backendRemoteAuthSecret) ||
    runtime.bodyText.includes(backendRemoteCaptureAuthSecret) ||
    runtime.bodyText.includes(backendWidgetSecret) ||
    runtime.bodyText.includes(hostSourceMapSecret) ||
    runtime.bodyText.includes(remoteSourceMapSecret) ||
    runtime.bodyText.includes(widgetSourceMapSecret)
  ) {
    throw new Error(`Click-away smoke body leaked backend/source-map sentinels during ${label}: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function clickSelector(page, selector) {
  const rect = await targetRect(page, selector);
  if (!rect) throw new Error(`Missing target ${selector}`);
  await clickAt(page, rect.center.x, rect.center.y);
  return rect;
}

async function clickOverlayInspectControl(page) {
  await minimizeOverlayChat(page);
  const before = await overlayButtonRect(page, ["Disable inspector"]);
  if (before) {
    await ensureInspectorOff(page);
  }
  await ensureInspectorOn(page);
  const startedAt = Date.now();
  while (Date.now() - startedAt < 3000) {
    const disableInspector = await overlayButtonRect(page, ["Disable inspector"]);
    const minimize = await overlayButtonRect(page, ["Minimize"]);
    if (disableInspector && !minimize) {
      await page.evaluate(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Click-away smoke inspector did not arm before selection");
}

async function assertMenuState(page, expression, expected, label) {
  await page.waitFor(`${expression} === ${expected ? "true" : "false"}`, 5000);
  const runtime = await readRuntime(page);
  assertBaseRuntime(runtime, label);
  return runtime;
}

async function waitForHmrSettle(page) {
  await page.evaluate(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

async function openBubbleClickAwayMenu(page) {
  await clickSelector(page, "#mf-remote-auth-open");
  await page.waitFor(`Boolean(document.querySelector("#mf-remote-auth-menu"))`, 10000);
  await page.waitFor(`document.querySelector("#mf-remote-auth-backend")?.innerText === "real backend federation remote auth session"`, 10000);
  await page.waitFor(`(window.__mfRemoteAuthDismissals || 0) === 0`, 5000);
}

async function openCaptureClickAwayMenu(page) {
  await clickSelector(page, "#mf-remote-capture-auth-open");
  await page.waitFor(`Boolean(document.querySelector("#mf-remote-capture-auth-menu"))`, 10000);
  await page.waitFor(`document.querySelector("#mf-remote-capture-auth-backend")?.innerText === "real backend federation remote capture auth session"`, 10000);
  await page.waitFor(`(window.__mfRemoteCaptureAuthDismissals || 0) === 0`, 5000);
}

async function assertBubbleMenuSurvivesOverlay(page) {
  await openBubbleClickAwayMenu(page);
  await clickOverlayInspectControl(page);
  let runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-auth-menu"))`, true, "bubble overlay inspector click");
  if (runtime.authDismissals !== 0) {
    throw new Error(`Bubble click-away menu dismissed after overlay inspector click: ${JSON.stringify(runtime, null, 2)}`);
  }

  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.authAction, selector: "#mf-remote-auth-action", timeoutMs: 8000 });
  runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-auth-menu"))`, true, "bubble selection");
  if (runtime.authDismissals !== 0) {
    throw new Error(`Bubble click-away menu dismissed after inspector selection: ${JSON.stringify(runtime, null, 2)}`);
  }

  await ensureInspectorOff(page);
  runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-auth-menu"))`, true, "bubble overlay inspector off");
  if (runtime.authDismissals !== 0) {
    throw new Error(`Bubble click-away menu dismissed after overlay inspector-off click: ${JSON.stringify(runtime, null, 2)}`);
  }

  writeRemoteCopyReplacements([{ from: currentRemoteCopy.authAction, label: "auth action", to: updatedAuthAction }]);
  await page.waitFor(`document.querySelector("#mf-remote-auth-action")?.innerText === ${JSON.stringify(updatedAuthAction)}`, 30000);
  await waitForHmrSettle(page);
  await clickOverlayInspectControl(page);
  await selectAndAssertFresh(page, { expectedText: updatedAuthAction, selector: "#mf-remote-auth-action", timeoutMs: 8000 });
  restoreRemoteCopy();
  await page.waitFor(`document.querySelector("#mf-remote-auth-action")?.innerText === ${JSON.stringify(currentRemoteCopy.authAction)}`, 30000);
  await waitForHmrSettle(page);
  await ensureInspectorOff(page);

  await clickSelector(page, "#mf-runtime-host-heading");
  await page.waitFor(`!document.querySelector("#mf-remote-auth-menu")`, 5000);
  runtime = await readRuntime(page);
  if (runtime.authDismissals < 1) {
    throw new Error(`Real outside click did not dismiss bubble click-away menu: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function assertCaptureMenuSurvivesOverlay(page) {
  await openCaptureClickAwayMenu(page);
  await clickOverlayInspectControl(page);
  let runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-capture-auth-menu"))`, true, "capture overlay inspector click");
  if (runtime.captureAuthDismissals !== 0) {
    throw new Error(`Capture click-away menu dismissed after overlay inspector click: ${JSON.stringify(runtime, null, 2)}`);
  }

  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.captureAuthAction, selector: "#mf-remote-capture-auth-action", timeoutMs: 8000 });
  runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-capture-auth-menu"))`, true, "capture selection");
  if (runtime.captureAuthDismissals !== 0) {
    throw new Error(`Capture click-away menu dismissed after inspector selection: ${JSON.stringify(runtime, null, 2)}`);
  }

  await ensureInspectorOff(page);
  runtime = await assertMenuState(page, `Boolean(document.querySelector("#mf-remote-capture-auth-menu"))`, true, "capture overlay inspector off");
  if (runtime.captureAuthDismissals !== 0) {
    throw new Error(`Capture click-away menu dismissed after overlay inspector-off click: ${JSON.stringify(runtime, null, 2)}`);
  }

  writeRemoteCopyReplacements([{ from: currentRemoteCopy.captureAuthAction, label: "capture auth action", to: updatedCaptureAuthAction }]);
  await page.waitFor(`document.querySelector("#mf-remote-capture-auth-action")?.innerText === ${JSON.stringify(updatedCaptureAuthAction)}`, 30000);
  await waitForHmrSettle(page);
  await clickOverlayInspectControl(page);
  await selectAndAssertFresh(page, { expectedText: updatedCaptureAuthAction, selector: "#mf-remote-capture-auth-action", timeoutMs: 8000 });
  restoreRemoteCopy();
  await page.waitFor(
    `document.querySelector("#mf-remote-capture-auth-action")?.innerText === ${JSON.stringify(currentRemoteCopy.captureAuthAction)}`,
    30000
  );
  await waitForHmrSettle(page);
  await ensureInspectorOff(page);

  await clickSelector(page, "#mf-runtime-host-heading");
  await page.waitFor(`!document.querySelector("#mf-remote-capture-auth-menu")`, 5000);
  runtime = await readRuntime(page);
  if (runtime.captureAuthDismissals < 1) {
    throw new Error(`Real outside click did not dismiss capture click-away menu: ${JSON.stringify(runtime, null, 2)}`);
  }
}

async function assertNativeDialogSurvivesOverlay(page) {
  await clickSelector(page, "#mf-remote-dialog-open");
  await page.waitFor(`document.querySelector("#mf-remote-dialog")?.open === true`, 5000);
  await clickOverlayInspectControl(page);
  await assertMenuState(page, `document.querySelector("#mf-remote-dialog")?.open === true`, true, "dialog overlay inspector click");
  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.dialogAction, selector: "#mf-remote-dialog-action", timeoutMs: 8000 });
  await assertMenuState(page, `document.querySelector("#mf-remote-dialog")?.open === true`, true, "dialog selection");

  writeRemoteCopyReplacements([{ from: currentRemoteCopy.dialogAction, label: "dialog action", to: updatedDialogAction }]);
  await page.waitFor(`document.querySelector("#mf-remote-dialog-action")?.innerText === ${JSON.stringify(updatedDialogAction)}`, 30000);
  await waitForHmrSettle(page);
  await clickOverlayInspectControl(page);
  await selectAndAssertFresh(page, { expectedText: updatedDialogAction, selector: "#mf-remote-dialog-action", timeoutMs: 8000 });
  restoreRemoteCopy();
  await page.waitFor(`document.querySelector("#mf-remote-dialog-action")?.innerText === ${JSON.stringify(currentRemoteCopy.dialogAction)}`, 30000);
  await waitForHmrSettle(page);
  await ensureInspectorOff(page);
  await page.evaluate(`document.querySelector("#mf-remote-dialog")?.close()`);
  await page.waitFor(`document.querySelector("#mf-remote-dialog")?.open === false`, 5000);
}

async function assertNativePopoverSurvivesOverlay(page) {
  await clickSelector(page, "#mf-remote-popover-open");
  await page.waitFor(`document.querySelector("#mf-remote-popover")?.matches(":popover-open") === true`, 5000);
  await clickOverlayInspectControl(page);
  await assertMenuState(page, `document.querySelector("#mf-remote-popover")?.matches(":popover-open") === true`, true, "popover overlay inspector click");
  await selectAndAssertFresh(page, { expectedText: currentRemoteCopy.popoverAction, selector: "#mf-remote-popover-action", timeoutMs: 8000 });
  await assertMenuState(page, `document.querySelector("#mf-remote-popover")?.matches(":popover-open") === true`, true, "popover selection");

  writeRemoteCopyReplacements([{ from: currentRemoteCopy.popoverAction, label: "popover action", to: updatedPopoverAction }]);
  await page.waitFor(`document.querySelector("#mf-remote-popover-action")?.innerText === ${JSON.stringify(updatedPopoverAction)}`, 30000);
  await waitForHmrSettle(page);
  await clickOverlayInspectControl(page);
  await selectAndAssertFresh(page, { expectedText: updatedPopoverAction, selector: "#mf-remote-popover-action", timeoutMs: 8000 });
  restoreRemoteCopy();
  await page.waitFor(`document.querySelector("#mf-remote-popover-action")?.innerText === ${JSON.stringify(currentRemoteCopy.popoverAction)}`, 30000);
  await waitForHmrSettle(page);
  await ensureInspectorOff(page);
  await clickSelector(page, "#mf-runtime-host-heading");
  await page.waitFor(`document.querySelector("#mf-remote-popover")?.matches(":popover-open") === false`, 5000);
}

let page;

try {
  const rawHostBefore = productionHijackClickAway ? await fetchRawProductionHostControl() : null;
  const rawRemoteEntryBefore = productionHijackClickAway ? await fetchRawProductionRemoteEntryControl() : null;

  page = await connectPreview(previewCdpPort);
  await page.send("Network.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  page.events.length = 0;

  await page.evaluate(`location.href = ${JSON.stringify(`${hostUrl}/?remote-click-away-overlay=${Date.now()}`)}`);
  await waitForReady(page);
  await startFreshOverlaySession(page, { name: "remote-click-away-overlay-mf" });
  await waitForReady(page);
  await clearComposer(page);
  await minimizeOverlayChat(page);

  await assertBubbleMenuSurvivesOverlay(page);
  await assertCaptureMenuSurvivesOverlay(page);
  await assertNativeDialogSurvivesOverlay(page);
  await assertNativePopoverSurvivesOverlay(page);

  const runtime = await readRuntime(page);
  assertBaseRuntime(runtime, "final");
  const rawHostAfter = productionHijackClickAway ? await fetchRawProductionHostControl() : null;
  const rawRemoteEntryAfter = productionHijackClickAway ? await fetchRawProductionRemoteEntryControl() : null;
  if (productionHijackClickAway) {
    assertRawHostUnchanged(rawHostBefore, rawHostAfter, "remote click-away HMR");
    assertRawRemoteEntryUnchanged(rawRemoteEntryBefore, rawRemoteEntryAfter, "remote click-away HMR");
  }

  const store = await storeSummary(page);
  const selectedLeaks = [
    backendHostSecret,
    backendRemoteSecret,
    backendRemoteAuthSecret,
    backendRemoteCaptureAuthSecret,
    backendWidgetSecret,
    hostSourceMapSecret,
    remoteSourceMapSecret,
    widgetSourceMapSecret,
  ].filter((secret) => store.allXml.includes(secret));
  if (selectedLeaks.length > 0) {
    throw new Error(`Click-away selected XML leaked sentinels: ${JSON.stringify({ selectedLeaks, store }, null, 2)}`);
  }
  const expectedSelections = [
    updatedAuthAction,
    updatedCaptureAuthAction,
    updatedDialogAction,
    updatedPopoverAction,
  ];
  const missingSelections = expectedSelections.filter((text) => !store.allXml.includes(text));
  if (missingSelections.length > 0) {
    throw new Error(`Click-away selected XML missed selected targets: ${JSON.stringify({ missingSelections, store }, null, 2)}`);
  }

  const network = summarizeNetwork(page.events);
  if (
    !network.some(
      (event) =>
        event.method === "Network.webSocketCreated" &&
        event.url.includes("desktop.enhancelabs.ai") &&
        event.url.includes(hostHmrPath)
    )
  ) {
    throw new Error(`Click-away smoke host HMR socket was not bridged through Enhance: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${remotePort}/ws`))) {
    throw new Error(`Click-away smoke remote HMR socket did not stay direct on remote port ${remotePort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(`:${widgetPort}/ws`))) {
    throw new Error(`Click-away smoke widget HMR socket did not stay direct on widget port ${widgetPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url.includes(new URL(backendUrl).host))) {
    throw new Error(`Click-away smoke backend WebSocket was not direct on backend port ${backendPort}: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.url?.includes("hot-update") && event.url.includes(`:${remotePort}`))) {
    throw new Error(`Click-away smoke remote hot-update request was missing: ${JSON.stringify(network, null, 2)}`);
  }

  console.log(
    JSON.stringify(
      {
        browserPort,
        hostDevUrl,
        hostPort,
        network,
        productionHijackClickAway,
        rawHostAfter,
        rawHostBefore,
        rawRemoteEntryAfter,
        rawRemoteEntryBefore,
        remotePort,
        runtime,
        store: { contextPills: store.contextPills.length },
        widgetPort,
      },
      null,
      2
    )
  );
} finally {
  page?.close();
  restoreRemoteCopy();
}
