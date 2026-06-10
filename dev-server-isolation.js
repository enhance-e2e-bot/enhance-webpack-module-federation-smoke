const productionHijackCoep = process.env.PRODUCTION_HIJACK_COEP ?? "";

if (productionHijackCoep && !["credentialless", "require-corp"].includes(productionHijackCoep)) {
  throw new Error("PRODUCTION_HIJACK_COEP must be credentialless or require-corp");
}

export function devServerDocumentIsolationHeaders() {
  if (!productionHijackCoep) return {};
  return {
    "Cross-Origin-Embedder-Policy": productionHijackCoep,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
}

export function devServerResourceIsolationHeaders() {
  if (!productionHijackCoep) return {};
  return {
    "Cross-Origin-Embedder-Policy": productionHijackCoep,
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
}
