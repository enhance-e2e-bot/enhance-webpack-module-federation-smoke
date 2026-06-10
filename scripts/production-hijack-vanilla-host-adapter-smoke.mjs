import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  browserPort,
  currentRemoteCopy,
  currentVanillaCopy,
  currentVanillaHostCopy,
  currentWidgetCopy,
  hostPort,
  hostUrl,
  nextRemoteCopy,
  nextVanillaCopy,
  nextVanillaHostCopy,
  nextWidgetCopy,
  remotePort,
  vanillaPort,
  widgetPort,
  backendPort,
  connectPreview,
} from "./cdp-utils.mjs";
import { assertChromeAllowedPorts } from "./chrome-blocked-ports.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vanillaHostCopyPath = path.resolve(projectRoot, "vanilla-host/src/copy.js");
const vanillaHostStylesPath = path.resolve(projectRoot, "vanilla-host/src/styles.css");
const remoteCopyPath = path.resolve(projectRoot, "remote/src/copy.js");
const remoteStylesPath = path.resolve(projectRoot, "remote/src/styles.css");
const widgetCopyPath = path.resolve(projectRoot, "widget/src/copy.js");
const widgetStylesPath = path.resolve(projectRoot, "widget/src/styles.css");
const vanillaCopyPath = path.resolve(projectRoot, "vanilla/src/copy.js");
const vanillaStylesPath = path.resolve(projectRoot, "vanilla/src/styles.css");
const originalVanillaHostCopy = readFileSync(vanillaHostCopyPath, "utf8");
const originalVanillaHostStyles = readFileSync(vanillaHostStylesPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");
const originalRemoteStyles = readFileSync(remoteStylesPath, "utf8");
const originalWidgetCopy = readFileSync(widgetCopyPath, "utf8");
const originalWidgetStyles = readFileSync(widgetStylesPath, "utf8");
const originalVanillaCopy = readFileSync(vanillaCopyPath, "utf8");
const originalVanillaStyles = readFileSync(vanillaStylesPath, "utf8");
const vanillaHostCopyKeys = ["heading", "action", "generatedAction", "reactAdapterAction", "vanillaAdapterAction"];
const remoteCopyKeys = [
  "heading",
  "action",
  "duplicateFirst",
  "duplicateSecond",
  "dialogAction",
  "lazyAssetAction",
  "lazyAssetCaption",
  "oauthAction",
  "oauthStart",
  "popoverAction",
  "portalAction",
  "providerAction",
  "providerPopupOpen",
];
const widgetCopyKeys = ["heading", "action", "duplicateFirst", "duplicateSecond", "portalAction", "lazyMetric", "shadowAction"];
const leafRemoteCopyKeys = ["heading", "action", "shadowAction"];

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "WIDGET_PORT", port: widgetPort },
    { name: "VANILLA_PORT", port: vanillaPort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(rawUrl, key) {
  const url = new URL(rawUrl);
  url.searchParams.set(key, String(Date.now()));
  return url.toString();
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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-vanilla-host-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw vanilla production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Vanilla Module Federation Host Smoke")) {
    throw new Error(`Raw vanilla production host did not serve vanilla-host HTML: ${html.slice(0, 300)}`);
  }

  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-vanilla-host-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: hash(body),
      hasSteadyHostHeading: body.includes(currentVanillaHostCopy.heading),
      hasUpdatedHostHeading: body.includes(nextVanillaHostCopy.heading),
      status: scriptResponse.status,
      url: src,
    });
  }

  return {
    htmlHash: hash(html),
    scripts,
    status: response.status,
    url: response.url,
  };
}

function assertRawHostUnchanged(before, after, label) {
  if (before.htmlHash !== after.htmlHash) {
    throw new Error(`Raw vanilla production host HTML changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (before.scripts.length === 0 || after.scripts.length === 0) {
    throw new Error(`Raw vanilla production host scripts missing during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw vanilla production host script hashes changed during ${label}: ${JSON.stringify({ before, after }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasUpdatedHostHeading)) {
    throw new Error(`Raw vanilla production host included editable host copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let updated = source;
  for (const key of keys) {
    updated = replaceRequired(updated, currentCopy[key], nextCopy[key], `${label} copy ${key}`);
  }
  return updated;
}

function writeUpdatedVanillaHostSource() {
  const nextVanillaHostCopySource = replaceCopyValues({
    currentCopy: currentVanillaHostCopy,
    keys: vanillaHostCopyKeys,
    label: "vanilla host",
    nextCopy: nextVanillaHostCopy,
    source: originalVanillaHostCopy,
  });
  let nextVanillaHostStyles = originalVanillaHostStyles;
  nextVanillaHostStyles = replaceRequired(nextVanillaHostStyles, "#f3f7ef", "#f8f2e8", "vanilla host root background");
  nextVanillaHostStyles = replaceRequired(nextVanillaHostStyles, "#6d735f", "#5c607a", "vanilla host panel border");

  writeFileSync(vanillaHostCopyPath, nextVanillaHostCopySource);
  writeFileSync(vanillaHostStylesPath, nextVanillaHostStyles);
}

function writeUpdatedRemoteSource() {
  const nextRemoteCopySource = replaceCopyValues({
    currentCopy: currentRemoteCopy,
    keys: remoteCopyKeys,
    label: "remote",
    nextCopy: nextRemoteCopy,
    source: originalRemoteCopy,
  });
  const nextRemoteStyles = replaceRequired(originalRemoteStyles, "#7b535b", "#435680", "remote panel border");

  writeFileSync(remoteCopyPath, nextRemoteCopySource);
  writeFileSync(remoteStylesPath, nextRemoteStyles);
}

function writeUpdatedWidgetSource() {
  let nextWidgetCopySource = replaceCopyValues({
    currentCopy: currentWidgetCopy,
    keys: widgetCopyKeys,
    label: "widget",
    nextCopy: nextWidgetCopy,
    source: originalWidgetCopy,
  });
  nextWidgetCopySource = replaceRequired(
    nextWidgetCopySource,
    currentWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    nextWidgetCopy.workerResult.replace(": real backend federation widget worker", ""),
    "widget copy workerResult"
  );
  const nextWidgetStyles = replaceRequired(originalWidgetStyles, "#3f6f6c", "#704668", "widget panel border");

  writeFileSync(widgetCopyPath, nextWidgetCopySource);
  writeFileSync(widgetStylesPath, nextWidgetStyles);
}

function writeUpdatedVanillaSource() {
  const nextVanillaCopySource = replaceCopyValues({
    currentCopy: currentVanillaCopy,
    keys: leafRemoteCopyKeys,
    label: "vanilla",
    nextCopy: nextVanillaCopy,
    source: originalVanillaCopy,
  });
  const nextVanillaStyles = replaceRequired(originalVanillaStyles, "#546a88", "#694b7a", "vanilla panel border");

  writeFileSync(vanillaCopyPath, nextVanillaCopySource);
  writeFileSync(vanillaStylesPath, nextVanillaStyles);
}

function restoreVanillaHostSource() {
  writeFileSync(vanillaHostCopyPath, originalVanillaHostCopy);
  writeFileSync(vanillaHostStylesPath, originalVanillaHostStyles);
}

function restoreRemoteSource() {
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  writeFileSync(remoteStylesPath, originalRemoteStyles);
}

function restoreWidgetSource() {
  writeFileSync(widgetCopyPath, originalWidgetCopy);
  writeFileSync(widgetStylesPath, originalWidgetStyles);
}

function restoreVanillaSource() {
  writeFileSync(vanillaCopyPath, originalVanillaCopy);
  writeFileSync(vanillaStylesPath, originalVanillaStyles);
}

function restoreSources() {
  restoreVanillaHostSource();
  restoreRemoteSource();
  restoreWidgetSource();
  restoreVanillaSource();
}

async function runVanillaHostSmoke(args, label) {
  const child = Bun.spawn(["bun", "scripts/vanilla-host-adapter-smoke.mjs", String(previewCdpPort), ...args], {
    cwd: projectRoot,
    env: process.env,
    stderr: "inherit",
    stdout: "inherit",
  });
  const exitCode = await child.exited;
  if (exitCode !== 0) throw new Error(`Vanilla host adapter smoke failed during ${label} with exit ${exitCode}`);
}

async function applySequentialUpdates() {
  const page = await connectPreview(previewCdpPort);
  try {
    writeUpdatedVanillaHostSource();
    await page.waitFor(`document.querySelector("#mf-vanilla-host-heading")?.innerText === ${JSON.stringify(nextVanillaHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-vanilla-host-action")?.innerText === ${JSON.stringify(nextVanillaHostCopy.action)}`, 30000);

    writeUpdatedRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(nextRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(nextRemoteCopy.action)}`, 30000);

    writeUpdatedWidgetSource();
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(nextWidgetCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(nextWidgetCopy.workerResult)}`, 30000);

    writeUpdatedVanillaSource();
    await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(nextVanillaCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(nextVanillaCopy.action)}`, 30000);
    await page.waitFor(
      `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(
        nextVanillaCopy.shadowAction
      )}`,
      30000
    );
  } finally {
    page.close();
  }
}

async function applySequentialRestores() {
  const page = await connectPreview(previewCdpPort);
  try {
    restoreVanillaHostSource();
    await page.waitFor(`document.querySelector("#mf-vanilla-host-heading")?.innerText === ${JSON.stringify(currentVanillaHostCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-vanilla-host-action")?.innerText === ${JSON.stringify(currentVanillaHostCopy.action)}`, 30000);

    restoreRemoteSource();
    await page.waitFor(`document.querySelector("#mf-remote-heading")?.innerText === ${JSON.stringify(currentRemoteCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(currentRemoteCopy.action)}`, 30000);

    restoreWidgetSource();
    await page.waitFor(`document.querySelector("#mf-widget-heading")?.innerText === ${JSON.stringify(currentWidgetCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-widget-worker-result")?.innerText === ${JSON.stringify(currentWidgetCopy.workerResult)}`, 30000);

    restoreVanillaSource();
    await page.waitFor(`document.querySelector("#mf-vanilla-heading")?.innerText === ${JSON.stringify(currentVanillaCopy.heading)}`, 30000);
    await page.waitFor(`document.querySelector("#mf-vanilla-action")?.innerText === ${JSON.stringify(currentVanillaCopy.action)}`, 30000);
    await page.waitFor(
      `document.querySelector("#mf-vanilla-shadow-host")?.shadowRoot?.querySelector("#mf-vanilla-shadow-action")?.innerText === ${JSON.stringify(
        currentVanillaCopy.shadowAction
      )}`,
      30000
    );
  } finally {
    page.close();
  }
}

let rawHostBefore;
let rawHostAfterEdit;
let rawHostAfterRestore;

try {
  rawHostBefore = await fetchRawProductionHostControl();
  await runVanillaHostSmoke(["current", "reload"], "initial production-hijack check");

  await applySequentialUpdates();
  await runVanillaHostSmoke(["next", "preserve"], "production-hijack source edit");
  rawHostAfterEdit = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterEdit, "source edit");

  await applySequentialRestores();
  await runVanillaHostSmoke(["current", "preserve"], "production-hijack source restore");
  rawHostAfterRestore = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "source restore");

  console.log(
    JSON.stringify(
      {
        browserPort,
        hostPort,
        productionHijackVanillaHostAdapter: true,
        rawHostAfterEdit,
        rawHostAfterRestore,
        rawHostBefore,
        remotePort,
        vanillaPort,
        widgetPort,
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
}
