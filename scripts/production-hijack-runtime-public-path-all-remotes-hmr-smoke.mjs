process.env.PRODUCTION_HIJACK_ALIAS_REMOTES = "1";
process.env.PRODUCTION_HIJACK_ALL_REMOTE_HMR = "1";
process.env.PRODUCTION_HIJACK_CDN_REMOTES = "1";
process.env.PRODUCTION_HIJACK_COEP = process.env.PRODUCTION_HIJACK_COEP ?? "require-corp";
process.env.PRODUCTION_HIJACK_RUNTIME_PUBLIC_PATH = "1";
process.env.PRODUCTION_STATIC_COEP = process.env.PRODUCTION_STATIC_COEP ?? "require-corp";
process.env.PRODUCTION_STATIC_HOST_REMOTE_ALIASES = "1";
process.env.REMOTE_RUNTIME_PUBLIC_PATH_ALIAS =
  process.env.REMOTE_RUNTIME_PUBLIC_PATH_ALIAS ?? "/cdn/runtime-public-remote-mf";

await import("./production-hijack-smoke.mjs");
