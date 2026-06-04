import {
  backendUrl,
  clearComposer,
  clickAt,
  clickOverlayButton,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  ensureInspectorOff,
  nextHostCopy,
  nextRemoteCopy,
  remoteLoopbackUrl,
  storeSummary,
  targetRect
} from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "55555");
const mode = process.argv[3] ?? "down";
const page = await connectPreview(port);
const hostCopyOptions = [currentHostCopy, nextHostCopy];
const remoteCopyOptions = [currentRemoteCopy, nextRemoteCopy];

async function select(selector, expectedText) {
  const rect = await targetRect(page, selector);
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

if (mode === "down") {
  await page.evaluate(`(() => {
    const url = new URL(location.href);
    url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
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

  await clearComposer(page);
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  const selections = [];
  selections.push(await select("#mf-host-action", expectedHost.action));
  selections.push(await select("#mf-remote-error-action", "Reload remote"));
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
  await page.waitFor(`document.querySelector("#mf-remote-backend-socket")?.innerText === "real backend federation websocket"`, 15000);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const runtime = await page.evaluate(`(() => ({
    url: location.href,
    title: document.title,
    hostHeading: document.querySelector("#mf-host-heading")?.innerText,
    remoteHeading: document.querySelector("#mf-remote-heading")?.innerText,
    remoteAction: document.querySelector("#mf-remote-action")?.innerText,
    hostBackendSocket: document.querySelector("#mf-host-backend-socket")?.innerText,
    remoteBackendProfile: document.querySelector("#mf-remote-backend-profile")?.innerText,
    remoteBackendSocket: document.querySelector("#mf-remote-backend-socket")?.innerText,
    remoteLoads: window.__mfRemoteLoads || [],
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
  if (!runtime.overlayPresent || runtime.remoteErrorPanelPresent || runtime.bodyHasDevServerStatus || !expectedRemote) {
    throw new Error(`Remote did not recover cleanly: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!runtime.remoteLoads.some((load) => load.status === "loaded" && load.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Recovered remote load was not recorded: ${JSON.stringify(runtime, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.status === 200 && event.url === `${remoteLoopbackUrl}/remoteEntry.js`)) {
    throw new Error(`Did not observe recovered remoteEntry response: ${JSON.stringify(network, null, 2)}`);
  }
  if (!network.some((event) => event.method === "Network.responseReceived" && event.url === `${backendUrl}/api/remote-profile`)) {
    throw new Error(`Recovered remote backend traffic was not direct: ${JSON.stringify(network, null, 2)}`);
  }

  await clearComposer(page);
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  const selection = await select("#mf-remote-action", expectedRemote.action);
  await ensureInspectorOff(page);
  page.close();
  console.log(JSON.stringify({ runtime, selection: selection.rect }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown outage mode ${mode}`);
}
