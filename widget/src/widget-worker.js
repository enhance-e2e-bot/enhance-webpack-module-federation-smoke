// source-map-only-federation-widget-secret-durable
import { widgetCopy } from "./copy.js";

self.addEventListener("message", async (event) => {
  const { backendOrigin } = event.data;
  const response = await fetch(`${backendOrigin}/api/widget-worker`);
  const payload = await response.json();
  self.postMessage({
    backendLabel: payload.label,
    label: `${widgetCopy.workerResult}: ${payload.label}`,
  });
});
