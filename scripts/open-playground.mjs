import { browserPort, cdnUrl, connectDashboard, hostDevUrl, hostPort, hostUrl, projectPath } from "./cdp-utils.mjs";

const expectedName =
  browserPort === hostPort
    ? `${process.env.PLAYGROUND_NAME_PREFIX ?? "Webpack Module Federation Smoke"} ${hostPort}`
    : `${process.env.PLAYGROUND_NAME_PREFIX ?? "Webpack Module Federation Smoke"} ${browserPort}->${hostPort}`;
const proxiedOrigins = process.env.PRODUCTION_HIJACK_CDN_REMOTES === "1" ? [cdnUrl] : [];

const dashboard = await connectDashboard();
const bridgeCheck = await dashboard.evaluate(`({
  hasBridge: Boolean(window.enhanceDesktop),
  keys: Object.keys(window.enhanceDesktop || {}).sort()
})`);
if (!bridgeCheck.hasBridge) {
  throw new Error(`Enhance desktop bridge is missing: ${JSON.stringify(bridgeCheck)}`);
}

const existingLocal = await dashboard.evaluate("window.enhanceDesktop.getLocalPlaygrounds()");
const existing = existingLocal.find(
  (playground) => playground.host?.projectPath === projectPath && playground.host?.devServerUrl === hostDevUrl
);

let playgroundId = existing?.playgroundId;
let createResult = null;
const existingProxiedOrigins = existing?.host?.proxiedOrigins ?? [];
if (
  !playgroundId ||
  existing?.name !== expectedName ||
  JSON.stringify(existingProxiedOrigins) !== JSON.stringify(proxiedOrigins)
) {
  createResult = await dashboard.evaluate(`window.enhanceDesktop.createLocalPlayground({
    name: ${JSON.stringify(expectedName)},
    projectPath: ${JSON.stringify(projectPath)},
    devServerUrl: ${JSON.stringify(hostDevUrl)},
    hostUrl: ${JSON.stringify(hostUrl)},
    proxiedOrigins: ${JSON.stringify(proxiedOrigins)}
  })`);
  playgroundId = createResult.playgroundId;
}

const jumpResult = await dashboard.evaluate(`window.enhanceDesktop.jumpIn(${JSON.stringify(playgroundId)})`);
const status = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)})`);
const verifiedPreview = await waitForStableExpectedPreview({ dashboard, playgroundId });
dashboard.close();

console.log(
  JSON.stringify(
    {
      reused: Boolean(existing) && !createResult,
      createResult,
      playgroundId,
      jumpResult,
      status,
      chromeStatus: verifiedPreview.chromeStatus,
      verifiedPreview,
    },
    null,
    2
  )
);

async function waitForStableExpectedPreview({ dashboard, playgroundId }) {
  const timeoutMs = Number(process.env.OPEN_PLAYGROUND_VERIFY_TIMEOUT_MS ?? "8000");
  const stableMs = Number(process.env.OPEN_PLAYGROUND_VERIFY_STABLE_MS ?? "2000");
  const startedAt = Date.now();
  let stableStartedAt = 0;
  let lastState = null;

  while (Date.now() - startedAt < timeoutMs) {
    lastState = await readPreviewState({ dashboard, playgroundId });
    const expected = expectedPreviewState(lastState);
    if (expected.ok) {
      stableStartedAt ||= Date.now();
      if (Date.now() - stableStartedAt >= stableMs) {
        return { ...lastState, stableMs: Date.now() - stableStartedAt, verified: true };
      }
    } else {
      stableStartedAt = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Opened playground did not stay on the expected preview target: ${JSON.stringify(lastState, null, 2)}`);
}

async function readPreviewState({ dashboard, playgroundId }) {
  const local = await dashboard.evaluate(`(async () => {
    const playgrounds = await window.enhanceDesktop.getLocalPlaygrounds();
    return playgrounds.find((playground) => playground.playgroundId === ${JSON.stringify(playgroundId)}) || null;
  })()`);
  const chromeStatus = await dashboard.evaluate(`window.enhanceDesktop.chromeStatus(${JSON.stringify(playgroundId)})`);
  return {
    chromeStatus,
    expected: {
      devServerUrl: hostDevUrl,
      name: expectedName,
      projectPath,
      proxiedOrigins,
      urlPrefix: hostUrl,
    },
    playground: local
      ? {
          host: local.host,
          name: local.name,
          playgroundId: local.playgroundId,
        }
      : null,
  };
}

function expectedPreviewState(state) {
  const playground = state.playground;
  const chromeStatus = state.chromeStatus;
  const proxiedOriginsMatch =
    JSON.stringify(playground?.host?.proxiedOrigins ?? []) === JSON.stringify(proxiedOrigins);
  const ok =
    playground?.name === expectedName &&
    playground?.host?.projectPath === projectPath &&
    playground?.host?.devServerUrl === hostDevUrl &&
    proxiedOriginsMatch &&
    chromeStatus?.state === "connected" &&
    typeof chromeStatus.url === "string" &&
    chromeStatus.url.startsWith(`${hostUrl}/`);
  return { ok };
}
