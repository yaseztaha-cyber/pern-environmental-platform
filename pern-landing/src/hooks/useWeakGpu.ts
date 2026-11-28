import { useState } from "react";

/** Detects software renderers, old Intel iGPUs, and low-memory devices. */
export function isWeakGpu(): boolean {
  try {
    if (typeof document === "undefined") return false;
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return true;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    if (/swiftshader|software|basic render|llvmpipe|angle \(google/i.test(renderer))
      return true;
    // Intel HD 4xxx–6xxx / UHD 6xx integrated graphics
    if (/intel/i.test(renderer) && /(hd graphics|uhd graphics)\s*(4|5|6)/i.test(renderer))
      return true;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    if (mem && mem <= 4) return true;
  } catch {
    return false;
  }
  return false;
}

/** Stable per-mount weak-GPU flag (computed once, safe to use in Canvas props). */
export function useWeakGpu(): boolean {
  const [weak] = useState(() => isWeakGpu());
  return weak;
}
