import { useEffect, useRef } from "react";
import { WedgeDetector, normalizeBarcode } from "../services/barcodeScan";

/**
 * Listens for a USB / Bluetooth barcode gun (it behaves like a very fast keyboard).
 * Works when nothing is focused, or when the focused field has `data-scan-target`
 * (e.g. the Caja search box). Other text fields are left alone, so typing in them
 * (or scanning into the product's barcode field) works as usual.
 *
 * Guns configured without the final Enter are also accepted: when a fast burst of at least
 * 6 characters stops for {@link NO_ENTER_IDLE_MS}, it is taken as a code.
 */
const NO_ENTER_IDLE_MS = 250;

export function useBarcodeGun(onScan: (code: string) => void, enabled = true) {
  const cb = useRef(onScan);
  cb.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    const det = new WedgeDetector();
    let idle: ReturnType<typeof setTimeout> | null = null;
    const emit = (code: string) => cb.current(normalizeBarcode(code));
    const onKey = (e: KeyboardEvent) => {
      if (idle) clearTimeout(idle);
      idle = null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const editable =
        !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (editable && !el!.hasAttribute("data-scan-target")) {
        det.reset();
        return;
      }
      const code = det.key(e.key, performance.now());
      if (code) {
        e.preventDefault();
        e.stopPropagation();
        emit(code);
      } else if (det.pending) {
        idle = setTimeout(() => {
          idle = null;
          const c = det.flush();
          if (c) emit(c);
        }, NO_ENTER_IDLE_MS);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      if (idle) clearTimeout(idle);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [enabled]);
}
