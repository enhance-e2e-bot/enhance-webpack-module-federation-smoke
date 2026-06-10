process.env.PRODUCTION_HIJACK_COEP = "require-corp";
process.env.PROVIDER_POPUP_EXPECT_OPENER_NULL = "1";

await import("./production-hijack-provider-auth-smoke.mjs");
