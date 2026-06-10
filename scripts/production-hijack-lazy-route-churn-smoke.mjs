import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendPort,
  browserPort,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  hostHmrPath,
  hostPort,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  projectPath,
  remoteLoopbackUrl,
  svelteLoopbackUrl,
  vanillaLoopbackBaseUrl,
  vueLoopbackUrl,
  widgetLoopbackUrl,
} from "./cdp-utils.mjs";

const previewCdpPort = Number(process.argv[2] ?? "55555");
if (!Number.isFinite(previewCdpPort)) throw new Error(`Invalid preview CDP port: ${process.argv[2]}`);

const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const hostStylesPath = new URL("../host/src/styles.css", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const remoteStylesPath = new URL("../remote/src/styles.css", import.meta.url);
const widgetCopyPath = new URL("../widget/src/copy.js", import.meta.url);
const widgetStylesPath = new URL("../widget/src/styles.css", import.meta.url);

const originalSources = {
  hostCopy: readFileSync(hostCopyPath, "utf8"),
  hostStyles: readFileSync(hostStylesPath, "utf8"),
  remoteCopy: readFileSync(remoteCopyPath, "utf8"),
  remoteStyles: readFileSync(remoteStylesPath, "utf8"),
  widgetCopy: readFileSync(widgetCopyPath, "utf8"),
  widgetStyles: readFileSync(widgetStylesPath, "utf8"),
};

const hostCopyKeys = ["heading", "action", "routeHeading", "routeAction"];
const remoteCopyKeys = ["heading", "action"];
const widgetCopyKeys = ["heading", "action", "workerResult", "lazyMetric", "shadowAction"];

process.on("exit", () => {
  restoreSources();
});

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let updated = source;
  for (const key of keys) {
    const from =
      key === "workerResult"
        ? currentCopy[key].replace(": real backend federation widget worker", "")
        : currentCopy[key];
    const to =
      key === "workerResult"
        ? nextCopy[key].replace(": real backend federation widget worker", "")
        : nextCopy[key];
    updated = replaceRequired(updated, from, to, `${label} copy ${key}`);
  }
  return updated;
}

function colorToHex(rgb) {
  const channels = rgb.match(/\d+/g)?.map(Number) ?? [];
  if (channels.length !== 3) throw new Error(`Unsupported rgb color: ${rgb}`);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function restoreSources() {
  writeFileSync(hostCopyPath, originalSources.hostCopy);
  writeFileSync(hostStylesPath, originalSources.hostStyles);
  writeFileSync(remoteCopyPath, originalSources.remoteCopy);
  writeFileSync(remoteStylesPath, originalSources.remoteStyles);
  writeFileSync(widgetCopyPath, originalSources.widgetCopy);
  writeFileSync(widgetStylesPath, originalSources.widgetStyles);
}

function writeResolvedSources() {
  const hostCopy = replaceCopyValues({
    currentCopy: currentHostCopy,
    keys: hostCopyKeys,
    label: "host",
    nextCopy: nextHostCopy,
    source: originalSources.hostCopy,
  });
  let hostStyles = originalSources.hostStyles;
  hostStyles = replaceRequired(hostStyles, "#f0f6f1", "#f7f2eb", "host root background");
  hostStyles = replaceRequired(hostStyles, "#6f4b42", "#455e65", "host panel border");

  const remoteCopy = replaceCopyValues({
    currentCopy: currentRemoteCopy,
    keys: remoteCopyKeys,
    label: "remote",
    nextCopy: nextRemoteCopy,
    source: originalSources.remoteCopy,
  });
  const remoteStyles = replaceRequired(
    originalSources.remoteStyles,
    "#7b535b",
    colorToHex(nextRemoteCopy.remotePanelBorder),
    "remote panel border"
  );

  const widgetCopy = replaceCopyValues({
    currentCopy: currentWidgetCopy,
    keys: widgetCopyKeys,
    label: "widget",
    nextCopy: nextWidgetCopy,
    source: originalSources.widgetCopy,
  });
  const widgetStyles = replaceRequired(
    originalSources.widgetStyles,
    "#3f6f6c",
    colorToHex(nextWidgetCopy.widgetPanelBorder),
    "widget panel border"
  );

  writeFileSync(hostCopyPath, hostCopy);
  writeFileSync(hostStylesPath, hostStyles);
  writeFileSync(remoteCopyPath, remoteCopy);
  writeFileSync(remoteStylesPath, remoteStyles);
  writeFileSync(widgetCopyPath, widgetCopy);
  writeFileSync(widgetStylesPath, widgetStyles);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function appendCacheBust(url, key) {
  const next = new URL(url);
  next.searchParams.set(key, String(Date.now()));
  return next.toString();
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
  const response = await fetch(appendCacheBust(`${hostUrl}/`, "raw-lazy-route-control"), { cache: "no-store" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Raw production host returned ${response.status}: ${html.slice(0, 300)}`);
  if (!html.includes("Module Federation Host Smoke")) {
    throw new Error(`Raw production host did not serve host HTML: ${html.slice(0, 300)}`);
  }
  const scripts = [];
  for (const src of scriptSources(html)) {
    const scriptResponse = await fetch(appendCacheBust(src, "raw-lazy-route-script-control"), { cache: "no-store" });
    const body = await scriptResponse.text();
    scripts.push({
      hash: sha256(body),
      hasResolvedCopy:
        body.includes(nextHostCopy.routeAction) ||
        body.includes(nextRemoteCopy.action) ||
        body.includes(nextWidgetCopy.lazyMetric),
      status: scriptResponse.status,
      url: src,
    });
  }
  return { htmlHash: sha256(html), scripts, status: response.status, url: response.url };
}

function assertRawHostUnchanged(before, after, label) {
  const beforeHashes = before.scripts.map((script) => script.hash).sort();
  const afterHashes = after.scripts.map((script) => script.hash).sort();
  if (before.htmlHash !== after.htmlHash || beforeHashes.length === 0 || JSON.stringify(beforeHashes) !== JSON.stringify(afterHashes)) {
    throw new Error(`Raw production host changed during ${label}: ${JSON.stringify({ after, before }, null, 2)}`);
  }
  if (after.scripts.some((script) => script.hasResolvedCopy)) {
    throw new Error(`Raw production host included editable lazy-route copy during ${label}: ${JSON.stringify(after, null, 2)}`);
  }
}

async function seedProductionHijackRouteUrl() {
  const page = await connectPreview(previewCdpPort);
  try {
    await page.evaluate(`(() => {
      const url = new URL(${JSON.stringify(`${hostUrl}/route-churn`)});
      url.searchParams.set("webpack-mf-production-hijack-lazy-route", String(Date.now()));
      url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
      url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
      url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
      url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
      url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
      history.replaceState(null, "", url.toString());
    })()`);
  } finally {
    page.close();
  }
}

function runLazyRoutePhase({ expectedMarker, expectedTimeOrigin, phase, state }) {
  const args = ["scripts/lazy-route-churn-smoke.mjs", String(previewCdpPort), state, phase];
  if (expectedMarker) args.push(expectedMarker);
  if (expectedTimeOrigin !== null && expectedTimeOrigin !== undefined) args.push(String(expectedTimeOrigin));
  const result = spawnSync("bun", args, {
    cwd: projectPath,
    encoding: "utf8",
    env: process.env,
  });
  if (result.status !== 0) {
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(`lazy-route-churn-smoke failed for ${state}/${phase}`);
  }
  const output = result.stdout.trim();
  const parsed = output ? JSON.parse(output) : {};
  return parsed;
}

let rawHostBefore;
let rawHostAfterResolved;
let rawHostAfterRestore;
let startResult;
let nextResult;
let restoredResult;

try {
  await seedProductionHijackRouteUrl();
  rawHostBefore = await fetchRawProductionHostControl();

  const currentSteadyResult = runLazyRoutePhase({ phase: "steady", state: "current" });
  startResult = runLazyRoutePhase({
    expectedMarker: `prod-lazy-route-${Date.now()}`,
    phase: "start",
    state: "current",
  });
  const marker = startResult.marker?.marker;
  const timeOrigin = startResult.marker?.timeOrigin;
  if (!marker || !Number.isFinite(timeOrigin)) {
    throw new Error(`Lazy route start did not return a stable marker: ${JSON.stringify(startResult, null, 2)}`);
  }

  writeResolvedSources();
  nextResult = runLazyRoutePhase({
    expectedMarker: marker,
    expectedTimeOrigin: timeOrigin,
    phase: "verify",
    state: "next",
  });
  const restoreMarker = nextResult.postSelectionSessionMarker?.marker ?? nextResult.hmrMarker?.marker;
  const restoreTimeOrigin = nextResult.postSelectionSessionMarker?.timeOrigin ?? nextResult.hmrMarker?.timeOrigin;
  if (!restoreMarker || !Number.isFinite(restoreTimeOrigin)) {
    throw new Error(`Lazy route next verify did not return a restore marker: ${JSON.stringify(nextResult, null, 2)}`);
  }
  rawHostAfterResolved = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterResolved, "resolved HMR edits");

  restoreSources();
  restoredResult = runLazyRoutePhase({
    expectedMarker: restoreMarker,
    expectedTimeOrigin: restoreTimeOrigin,
    phase: "verify",
    state: "current",
  });
  rawHostAfterRestore = await fetchRawProductionHostControl();
  assertRawHostUnchanged(rawHostBefore, rawHostAfterRestore, "source restore HMR edits");

  console.log(
    JSON.stringify(
      {
        backendPort,
        browserPort,
        currentSteady: {
          networkEvents: currentSteadyResult.network?.length ?? 0,
          phase: currentSteadyResult.phase,
          routeStatus: currentSteadyResult.runtime?.routeStatus,
          state: currentSteadyResult.state,
        },
        hostHmrPath,
        hostPort,
        hmrMarker: nextResult.hmrMarker,
        postSelectionSessionMarker: nextResult.postSelectionSessionMarker,
        nextVerify: {
          networkEvents: nextResult.network?.length ?? 0,
          phase: nextResult.phase,
          routeStatus: nextResult.runtime?.routeStatus,
          state: nextResult.state,
        },
        rawHostAfterResolved,
        rawHostAfterRestore,
        rawHostBefore,
        restoredVerify: {
          networkEvents: restoredResult.network?.length ?? 0,
          phase: restoredResult.phase,
          routeStatus: restoredResult.runtime?.routeStatus,
          state: restoredResult.state,
        },
        start: {
          marker: startResult.marker,
          phase: startResult.phase,
          routeStatus: startResult.runtime?.routeStatus,
          state: startResult.state,
        },
      },
      null,
      2
    )
  );
} finally {
  restoreSources();
}
