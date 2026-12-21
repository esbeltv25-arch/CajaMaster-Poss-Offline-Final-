/**
 * Product barcodes (EAN-13, EAN-8, UPC, Code 128, Code 39, ITF and QR), read with the camera or
 * typed by a USB / Bluetooth barcode gun.
 *
 * Camera: the phone's own reader (BarcodeDetector, fast) when there is one; otherwise ZXing, which
 * is only downloaded the first time the scanner opens, so it does not slow down the app.
 * Everything works without internet.
 */
import type { Product } from "../types";

/** Cleans what a reader returns: no spaces or invisible characters. */
export function normalizeBarcode(raw: string): string {
  return String(raw || "")
    .replace(/[\u0000-\u001f\u007f​-‍﻿]/g, "")
    .trim();
}

/** The same product can be printed as UPC-A (12 digits) or EAN-13 (the same with a leading 0). */
function variants(code: string): string[] {
  const c = normalizeBarcode(code);
  const out = [c];
  if (/^\d{12}$/.test(c)) out.push("0" + c);
  if (/^0\d{12}$/.test(c)) out.push(c.slice(1));
  return out;
}

export function findProductByBarcode(products: Product[], code: string): Product | undefined {
  const wanted = new Set(variants(code));
  return (products || []).find((p) => p.barcode && variants(p.barcode).some((v) => wanted.has(v)));
}

/** Another product that already uses this code (to warn before saving a duplicate). */
export function barcodeOwner(products: Product[], code: string, exceptId?: string): Product | undefined {
  if (!normalizeBarcode(code)) return undefined;
  const wanted = new Set(variants(code));
  return (products || []).find(
    (p) => p.id !== exceptId && p.barcode && variants(p.barcode).some((v) => wanted.has(v))
  );
}

// ---------------------------------------------------------------------------
// Camera decoding
// ---------------------------------------------------------------------------
const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

type Decoder = (canvas: HTMLCanvasElement) => Promise<string | null>;
let decoderPromise: Promise<Decoder> | null = null;

async function nativeDecoder(): Promise<Decoder | null> {
  const BD = (globalThis as any).BarcodeDetector;
  if (!BD) return null;
  try {
    const supported: string[] = (await BD.getSupportedFormats?.()) || [];
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
    // Without 1D formats it is no use for products
    if (!formats.some((f) => f.startsWith("ean") || f.startsWith("upc") || f === "code_128")) return null;
    const detector = new BD({ formats });
    return async (canvas) => {
      const found = await detector.detect(canvas);
      return found && found[0] && found[0].rawValue ? String(found[0].rawValue) : null;
    };
  } catch {
    return null;
  }
}

async function zxingDecoder(): Promise<Decoder> {
  const Z = await import("@zxing/library");
  const hints = new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [
    Z.BarcodeFormat.EAN_13,
    Z.BarcodeFormat.EAN_8,
    Z.BarcodeFormat.UPC_A,
    Z.BarcodeFormat.UPC_E,
    Z.BarcodeFormat.CODE_128,
    Z.BarcodeFormat.CODE_39,
    Z.BarcodeFormat.ITF,
    Z.BarcodeFormat.QR_CODE,
  ]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  const reader = new Z.MultiFormatReader();
  reader.setHints(hints);
  return async (canvas) => {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const { width, height } = canvas;
    const img = ctx.getImageData(0, 0, width, height).data;
    // Luminance (grey) of each pixel
    const lum = new Uint8ClampedArray(width * height);
    for (let i = 0, j = 0; i < img.length; i += 4, j++) {
      lum[j] = (img[i] * 299 + img[i + 1] * 587 + img[i + 2] * 114) / 1000;
    }
    try {
      const source = new Z.RGBLuminanceSource(lum, width, height);
      const result = reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(source)));
      return result ? result.getText() : null;
    } catch {
      return null; // nothing found in this frame
    } finally {
      reader.reset();
    }
  };
}

/** Prepares the best decoder available (once). */
export function getBarcodeDecoder(): Promise<Decoder> {
  if (!decoderPromise) {
    decoderPromise = nativeDecoder().then((d) => d || zxingDecoder());
    decoderPromise.catch(() => (decoderPromise = null));
  }
  return decoderPromise;
}

/** Short beep and vibration when a code is read. */
export function scanFeedback() {
  try {
    navigator.vibrate?.(60);
  } catch {}
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.frequency.value = 1500;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + 0.09);
    osc.onended = () => ac.close?.();
  } catch {}
}

// ---------------------------------------------------------------------------
// USB / Bluetooth barcode guns ("keyboard" mode)
// ---------------------------------------------------------------------------
/**
 * A barcode gun types the code very fast (a few ms per character) and usually presses Enter
 * (or Tab) at the end. A person types much slower, so the speed tells them apart.
 *
 * - Bluetooth guns send in bursts: most gaps are tiny but now and then one is ~100-200 ms, so
 *   the average must be fast and no single gap may be longer than {@link maxSingleGapMs}.
 * - Some guns come configured without the final Enter: {@link flush} closes the code when the
 *   gun stops typing (called by a short timer after the last key).
 */
export class WedgeDetector {
  private buf = "";
  private times: number[] = [];
  constructor(
    private readonly maxGapMs = 45,
    private readonly minLength = 4,
    private readonly maxSingleGapMs = 220,
    /** Without Enter a longer code is required, so fast typing of a short word is never taken. */
    private readonly minLengthNoEnter = 6
  ) {}

  /** Feeds one key. Returns the code when Enter closes a fast burst, otherwise null. */
  key(k: string, now: number): string | null {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && now - last > 300) this.reset();
    if (k === "Enter" || k === "Tab") {
      const code = this.buf;
      const fast = this.isFast(now);
      this.reset();
      return fast && code.length >= this.minLength ? code : null;
    }
    if (k.length !== 1) return null; // Shift, arrows…
    this.buf += k;
    this.times.push(now);
    return null;
  }

  /** The gun stopped typing without Enter: returns the code if it was a fast burst. */
  flush(): string | null {
    const code = this.buf;
    const t = this.times;
    if (code.length < this.minLengthNoEnter || t.length < 2) return null;
    const gaps = t.slice(1).map((x, i) => x - t[i]);
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    if (avg > this.maxGapMs || Math.max(...gaps) > this.maxSingleGapMs) return null;
    this.reset();
    return code;
  }

  /** There are typed characters waiting (used to arm the "no Enter" timer). */
  get pending(): boolean {
    return this.buf.length > 0;
  }

  private isFast(now: number): boolean {
    const t = [...this.times, now];
    if (t.length < this.minLength) return false;
    const gaps = t.slice(1).map((x, i) => x - t[i]);
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return avg <= this.maxGapMs && Math.max(...gaps) <= this.maxSingleGapMs;
  }

  reset() {
    this.buf = "";
    this.times = [];
  }
}
