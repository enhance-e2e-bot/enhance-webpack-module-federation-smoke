import { connectDashboard, hostPort, hostUrl, projectPath } from "./cdp-utils.mjs";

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
  (playground) => playground.host?.projectPath === projectPath && playground.host?.devServerUrl === hostUrl
);
const expectedName = `Webpack Module Federation Smoke ${hostPort}`;

let playgroundId = existing?.playgroundId;
let createResult = null;
if (!playgroundId || existing?.name !== expectedName) {
  createResult = await dashboard.evaluate(`window.enhanceDesktop.createLocalPlayground({
    name: ${JSON.stringify(expectedName)},
    projectPath: ${JSON.stringify(projectPath)},
    devServerUrl: ${JSON.stringify(hostUrl)}
  })`);
  playgroundId = createResult.playgroundId;
}

const jumpResult = await dashboard.evaluate(`window.enhanceDesktop.jumpIn(${JSON.stringify(playgroundId)})`);
const status = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)})`);
const chromeStatus = await dashboard.evaluate(`window.enhanceDesktop.chromeStatus(${JSON.stringify(playgroundId)})`);
dashboard.close();

console.log(JSON.stringify({ reused: Boolean(existing), createResult, playgroundId, jumpResult, status, chromeStatus }, null, 2));
