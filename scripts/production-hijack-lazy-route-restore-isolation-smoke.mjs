import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backendPort,
  browserPort,
  connectPreview,
  currentHostCopy,
  currentRemoteCopy,
  currentWidgetCopy,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  nextWidgetCopy,
  remoteLoopbackUrl,
  svelteLoopbackUrl,
  vanillaLoopbackBaseUrl,
  vueLoopbackUrl,
  widgetLoopbackUrl,
} from "./cdp-utils.mjs";

const previewCdpPort = Number(process.argv[2] ?? "55555");
if (!Number.isFinite(previewCdpPort)) throw new Error(`Invalid preview CDP port: ${process.argv[2]}`);
const restoreMode = process.argv[3] ?? "staged";
if (!["detached-simultaneous", "staged", "simultaneous"].includes(restoreMode)) {
  throw new Error(`Invalid restore mode: ${restoreMode}`);
}

const paths = {
  hostCopy: new URL("../host/src/copy.js", import.meta.url),
  hostStyles: new URL("../host/src/styles.css", import.meta.url),
  remoteCopy: new URL("../remote/src/copy.js", import.meta.url),
  remoteStyles: new URL("../remote/src/styles.css", import.meta.url),
  widgetCopy: new URL("../widget/src/copy.js", import.meta.url),
  widgetStyles: new URL("../widget/src/styles.css", import.meta.url),
};
const originalSources = Object.fromEntries(Object.entries(paths).map(([key, path]) => [key, readFileSync(path, "utf8")]));
const markerName = "__mfLazyRouteRestoreIsolationMarker";

function replaceRequired(source, from, to, label) {
  if (!source.includes(from)) throw new Error(`Fixture source did not contain ${label}: ${from}`);
  return source.replaceAll(from, to);
}

function replaceCopyValues({ currentCopy, keys, label, nextCopy, source }) {
  let updated = source;
  for (const key of keys) {
    const from =
      key === "workerResult" ? currentCopy[key].replace(": real backend federation widget worker", "") : currentCopy[key];
    const to = key === "workerResult" ? nextCopy[key].replace(": real backend federation widget worker", "") : nextCopy[key];
    updated = replaceRequired(updated, from, to, `${label} copy ${key}`);
  }
  return updated;
}

function colorToHex(rgb) {
  const channels = rgb.match(/\d+/g)?.map(Number) ?? [];
  if (channels.length !== 3) throw new Error(`Unsupported rgb color: ${rgb}`);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function writeOriginal(group) {
  for (const key of group) writeFileSync(paths[key], originalSources[key]);
}

function restoreSources() {
  writeOriginal(Object.keys(paths));
}

function resolvedSources() {
  return {
    hostCopy: replaceCopyValues({
      currentCopy: currentHostCopy,
      keys: ["heading", "action", "routeHeading", "routeAction"],
      label: "host",
      nextCopy: nextHostCopy,
      source: originalSources.hostCopy,
    }),
    hostStyles: replaceRequired(
      replaceRequired(originalSources.hostStyles, "#f0f6f1", "#f7f2eb", "host root background"),
      "#6f4b42",
      "#455e65",
      "host panel border"
    ),
    remoteCopy: replaceCopyValues({
      currentCopy: currentRemoteCopy,
      keys: ["heading", "action"],
      label: "remote",
      nextCopy: nextRemoteCopy,
      source: originalSources.remoteCopy,
    }),
    remoteStyles: replaceRequired(
      originalSources.remoteStyles,
      "#7b535b",
      colorToHex(nextRemoteCopy.remotePanelBorder),
      "remote panel border"
    ),
    widgetCopy: replaceCopyValues({
      currentCopy: currentWidgetCopy,
      keys: ["heading", "action", "workerResult", "lazyMetric", "shadowAction"],
      label: "widget",
      nextCopy: nextWidgetCopy,
      source: originalSources.widgetCopy,
    }),
    widgetStyles: replaceRequired(
      originalSources.widgetStyles,
      "#3f6f6c",
      colorToHex(nextWidgetCopy.widgetPanelBorder),
      "widget panel border"
    ),
  };
}

function writeResolved(group) {
  const sources = resolvedSources();
  for (const key of group) writeFileSync(paths[key], sources[key]);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function summarizeEvents(events) {
  return events
    .filter((event) => !String(event.params?.entry?.text || "").includes("Content Security Policy directive"))
    .filter((event) =>
      [
        "Log.entryAdded",
        "Network.loadingFailed",
        "Network.requestWillBeSent",
        "Page.frameNavigated",
        "Runtime.consoleAPICalled",
        "Runtime.exceptionThrown",
      ].includes(event.method)
    )
    .slice(-120)
    .map((event) => {
      if (event.method === "Network.requestWillBeSent") {
        return { method: event.method, type: event.params.type, url: event.params.request.url };
      }
      if (event.method === "Runtime.consoleAPICalled") {
        return {
          args: event.params.args?.map((arg) => arg.value || arg.description).filter(Boolean),
          method: event.method,
          type: event.params.type,
        };
      }
      return event;
    });
}

async function readState(page) {
  return await page.evaluate(`(() => ({
    href: location.href,
    marker: window[${JSON.stringify(markerName)}] || null,
    timeOrigin: performance.timeOrigin,
    host: document.querySelector("#mf-lazy-route-action")?.innerText,
    remote: document.querySelector("#mf-remote-action")?.innerText,
    widget: document.querySelector("#mf-widget-action")?.innerText,
    widgetLazyMetric: document.querySelector("#mf-widget-lazy-metric")?.innerText,
  }))()`);
}

async function waitForCopy(page, expected) {
  await page.waitFor(
    `document.querySelector("#mf-lazy-route-action")?.innerText === ${JSON.stringify(expected.host.routeAction)}`,
    25000
  );
  await page.waitFor(`document.querySelector("#mf-remote-action")?.innerText === ${JSON.stringify(expected.remote.action)}`, 25000);
  await page.waitFor(`document.querySelector("#mf-widget-action")?.innerText === ${JSON.stringify(expected.widget.action)}`, 25000);
  await page.waitFor(
    `document.querySelector("#mf-widget-lazy-metric")?.innerText === ${JSON.stringify(expected.widget.lazyMetric)}`,
    25000
  );
}

function assertMarker(state, baseline, label) {
  if (state.marker !== baseline.marker || state.timeOrigin !== baseline.timeOrigin) {
    throw new Error(`Marker changed after ${label}: ${JSON.stringify({ baseline, state }, null, 2)}`);
  }
}

async function setProductionRoute(page) {
  await page.evaluate(`(() => {
    const url = new URL(${JSON.stringify(`${hostUrl}/route-churn`)});
    url.searchParams.set("webpack-mf-production-hijack-restore-isolation", String(Date.now()));
    url.searchParams.set("remote", ${JSON.stringify(remoteLoopbackUrl)});
    url.searchParams.set("widget", ${JSON.stringify(widgetLoopbackUrl)});
    url.searchParams.set("vanilla", ${JSON.stringify(vanillaLoopbackBaseUrl)});
    url.searchParams.set("vue", ${JSON.stringify(vueLoopbackUrl)});
    url.searchParams.set("svelte", ${JSON.stringify(svelteLoopbackUrl)});
    location.href = url.toString();
  })()`);
  await page.waitFor(`location.href.includes("webpack-mf-production-hijack-restore-isolation")`, 20000);
}

const page = await connectPreview(previewCdpPort);
await page.send("Log.enable").catch(() => {});
try {
  restoreSources();
  await setProductionRoute(page);
  await waitForCopy(page, { host: currentHostCopy, remote: currentRemoteCopy, widget: currentWidgetCopy });
  const marker = `restore-isolation-${Date.now()}`;
  const baseline = await page.evaluate(`(() => {
    window[${JSON.stringify(markerName)}] = ${JSON.stringify(marker)};
    return { marker: window[${JSON.stringify(markerName)}], timeOrigin: performance.timeOrigin };
  })()`);

  writeResolved(Object.keys(paths));
  await waitForCopy(page, { host: nextHostCopy, remote: nextRemoteCopy, widget: nextWidgetCopy });
  const resolved = await readState(page);
  assertMarker(resolved, baseline, "resolved all");

  const steps =
    restoreMode === "simultaneous"
      ? [
          {
            group: Object.keys(paths),
            label: "simultaneous restore",
            expected: { host: currentHostCopy, remote: currentRemoteCopy, widget: currentWidgetCopy },
          },
        ]
      : restoreMode === "detached-simultaneous"
        ? [
            {
              group: Object.keys(paths),
              label: "detached simultaneous restore",
              expected: { host: currentHostCopy, remote: currentRemoteCopy, widget: currentWidgetCopy },
            },
          ]
      : [
          {
            group: ["hostCopy", "hostStyles"],
            label: "host restore",
            expected: { host: currentHostCopy, remote: nextRemoteCopy, widget: nextWidgetCopy },
          },
          {
            group: ["remoteCopy", "remoteStyles"],
            label: "remote restore",
            expected: { host: currentHostCopy, remote: currentRemoteCopy, widget: nextWidgetCopy },
          },
          {
            group: ["widgetCopy", "widgetStyles"],
            label: "widget restore",
            expected: { host: currentHostCopy, remote: currentRemoteCopy, widget: currentWidgetCopy },
          },
        ];

  const results = [{ label: "resolved all", state: resolved }];
  for (const step of steps) {
    let activePage = page;
    if (restoreMode === "detached-simultaneous") {
      page.close();
      activePage = await connectPreview(previewCdpPort);
      await activePage.send("Log.enable").catch(() => {});
    }
    writeOriginal(step.group);
    await waitForCopy(activePage, step.expected);
    const state = await readState(activePage);
    assertMarker(state, baseline, step.label);
    results.push({ label: step.label, state });
    if (activePage !== page) {
      page.events.push(...activePage.events);
      activePage.close();
    }
  }

  console.log(
    JSON.stringify(
      {
        backendPort,
        browserPort,
        events: summarizeEvents(page.events),
        restoreMode,
        sourceHash: sha256(JSON.stringify(originalSources)),
        steps: results,
      },
      null,
      2
    )
  );
} catch (error) {
  console.error(JSON.stringify({ events: summarizeEvents(page.events), state: await readState(page).catch(() => null) }, null, 2));
  throw error;
} finally {
  restoreSources();
  page.close();
}
