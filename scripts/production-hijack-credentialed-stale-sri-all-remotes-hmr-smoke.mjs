process.env.PRODUCTION_HIJACK_ALIAS_REMOTES = "1";
process.env.PRODUCTION_HIJACK_ALL_REMOTE_HMR = "1";
process.env.PRODUCTION_HIJACK_COEP = process.env.PRODUCTION_HIJACK_COEP ?? "require-corp";
process.env.PRODUCTION_HIJACK_CREDENTIAL_REMOTES = "1";
process.env.PRODUCTION_HIJACK_STALE_REMOTE_ENTRY_SRI = "1";
process.env.PRODUCTION_STATIC_COEP = process.env.PRODUCTION_STATIC_COEP ?? "require-corp";
process.env.PRODUCTION_STATIC_HOST_REMOTE_ALIASES = "1";

await import("./production-hijack-smoke.mjs");
