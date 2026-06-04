process.env.HOST_HMR_HOST ??= "::1";
process.env.REMOTE_RUNTIME_HOST ??= "::1";
process.env.WIDGET_RUNTIME_HOST ??= "::1";
process.env.VANILLA_RUNTIME_HOST ??= "::1";
process.env.VUE_RUNTIME_HOST ??= "::1";
process.env.SVELTE_RUNTIME_HOST ??= "::1";
process.env.REMOTE_HMR_HOST ??= "::1";
process.env.WIDGET_HMR_HOST ??= "::1";
process.env.VANILLA_HMR_HOST ??= "::1";
process.env.VUE_HMR_HOST ??= "::1";
process.env.SVELTE_HMR_HOST ??= "::1";

await import("./dynamic-remote-smoke.mjs");
