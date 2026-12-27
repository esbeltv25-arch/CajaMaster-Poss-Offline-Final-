import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Capacitor } from "@capacitor/core";
import { requestCameraPermission } from "../utils/nativeBridge";
import { getBarcodeDecoder, normalizeBarcode, scanFeedback } from "../services/barcodeScan";

/**
 * Camera barcode reader for products. In «continuous» mode (Caja) it stays open so several
 * products can be scanned in a row; otherwise it closes after the first code.
 * `onCode` may return a short message to show (e.g. «☕ Café añadido»).
 */
/**
 * The same code is counted again only after it has left the camera: this many decode attempts
 * in a row without it, and at least this long since it was last seen.
 */
const SAME_CODE_MISSES = 5;
const SAME_CODE_GAP_MS = 800;

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onCode,
  title = "Escanear código de barras",
  continuous = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCode: (code: string) => string | void;
  title?: string;
  continuous?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const busyRef = useRef(false);
  const lastTsRef = useRef(0);
  const candidateRef = useRef<{ code: string; ts: number } | null>(null);
  const lastAcceptedRef = useRef<{ code: string; ts: number; misses: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manual, setManual] = useState("");
  const [ready, setReady] = useState(false);
  // Latest props, read from stable callbacks (the camera must not restart on every render)
  const onCodeRef = useRef(onCode);
  const onCloseRef = useRef(onClose);
  const continuousRef = useRef(continuous);
  onCodeRef.current = onCode;
  onCloseRef.current = onClose;
  continuousRef.current = continuous;

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorchOn(false);
  }, []);

  const accept = useCallback(
    (raw: string, fromCamera = true) => {
      const code = normalizeBarcode(raw);
      if (!code) return;
      // Remembered so the camera does not add the same product again while it is still in view
      // (a code typed by hand does not change what the camera is looking at)
      if (fromCamera) lastAcceptedRef.current = { code, ts: performance.now(), misses: 0 };
      scanFeedback();
      const msg = onCodeRef.current(code);
      if (!continuousRef.current) {
        stop();
        onCloseRef.current();
        return;
      }
      setMessage(msg || `Código ${code}`);
      setTimeout(() => setMessage((m) => (m === (msg || `Código ${code}`) ? null : m)), 1800);
    },
    [stop]
  );

  const loop = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const now = performance.now();
    if (video && canvas && !busyRef.current && video.readyState >= 2 && video.videoWidth > 0 && now - lastTsRef.current > 110) {
      lastTsRef.current = now;
      busyRef.current = true;
      try {
        // Middle band of the image, where the guide is: faster and fewer false reads
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const sy = Math.round(vh * 0.2);
        const sh = Math.round(vh * 0.6);
        const scale = Math.min(1, 1000 / vw);
        const w = Math.round(vw * scale);
        const h = Math.round(sh * scale);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx?.drawImage(video, 0, sy, vw, sh, 0, 0, w, h);
        const decode = await getBarcodeDecoder();
        const code = await decode(canvas);
        const last = lastAcceptedRef.current;
        const sameAsLast = !!code && !!last && last.code === normalizeBarcode(code);
        if (last && !sameAsLast) last.misses++;
        if (sameAsLast && (last!.misses < SAME_CODE_MISSES || now - last!.ts < SAME_CODE_GAP_MS)) {
          // Same product still in front of the camera: count it again only after it leaves the box
          last!.ts = now;
          last!.misses = 0;
        } else if (code) {
          // Accept a code once it is read twice in a row (avoids rare misreads)
          const c = candidateRef.current;
          if (c && c.code === code && performance.now() - c.ts < 1500) {
            candidateRef.current = null;
            accept(code);
          } else {
            candidateRef.current = { code, ts: performance.now() };
          }
        }
      } catch {
        /* keep trying */
      } finally {
        busyRef.current = false;
      }
    }
    if (streamRef.current) rafRef.current = requestAnimationFrame(loop);
  }, [accept]);

  const start = useCallback(async () => {
    setError(null);
    setReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("La cámara no está disponible aquí. Escribe el código abajo.");
      return;
    }
    if (Capacitor.isNativePlatform()) {
      try {
        await requestCameraPermission();
      } catch {}
    }
    try {
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = s;
      const track = s.getVideoTracks()[0] as any;
      setTorchAvailable(Boolean(track?.getCapabilities?.()?.torch));
      const v = videoRef.current;
      if (v) {
        v.srcObject = s;
        v.muted = true;
        v.setAttribute("playsinline", "true");
        await v.play().catch(() => {});
      }
      setReady(true);
      // Load the decoder while the camera warms up
      getBarcodeDecoder().catch(() => setError("No se pudo cargar el lector de códigos."));
      rafRef.current = requestAnimationFrame(loop);
    } catch (err: any) {
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      setError(
        denied
          ? "Permiso de cámara denegado. Actívalo en los ajustes del teléfono, o escribe el código abajo."
          : "No se pudo abrir la cámara. Escribe el código abajo."
      );
    }
  }, [loop]);

  useEffect(() => {
    if (!isOpen) return;
    setMessage(null);
    setManual("");
    lastAcceptedRef.current = null;
    start();
    return () => stop();
  }, [isOpen, start, stop]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0] as any;
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
      setTorchOn(!torchOn);
    } catch {}
  };

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    const c = normalizeBarcode(manual);
    if (!c) return;
    setManual("");
    accept(c, false);
  };

  const close = () => {
    stop();
    onClose();
  };

  if (!isOpen) return null;
  return (
    <div id="barcode-scanner" className="fixed inset-0 z-[70] bg-black flex flex-col text-white">
      <div
        className="flex items-center justify-between gap-2 px-4 pb-3 bg-black/80"
        // Same margins as the rest of the app: status bar / camera hole + Ajustes → «Tamaño y márgenes»
        style={{ paddingTop: "max(calc(env(safe-area-inset-top, 0px) + var(--app-safe-top, 0px) + 0.65rem), 2.85rem)" }}
      >
        <h2 className="font-bold text-sm">{title}</h2>
        <button id="btn-barcode-close" onClick={close} className="px-3 py-1.5 rounded-xl bg-white/15 text-sm font-bold cursor-pointer">
          {continuous ? "Listo" : "Cerrar"}
        </button>
      </div>
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" muted playsInline />
        {/* Guide: put the barcode inside the box */}
        <div className="absolute inset-x-[8%] top-[30%] bottom-[30%] border-2 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
          <div className="absolute inset-x-3 top-1/2 h-0.5 bg-rose-500/80" />
        </div>
        <p className="absolute inset-x-0 top-[22%] text-center text-xs font-semibold text-white/90 px-6">
          {ready ? "Pon el código de barras dentro del recuadro" : error ? "" : "Abriendo la cámara…"}
        </p>
        {message && (
          <div id="barcode-message" className={`absolute inset-x-4 bottom-[18%] mx-auto max-w-sm rounded-2xl ${/^[⚠❓]/.test(message) ? "bg-amber-600" : "bg-emerald-600"} px-4 py-3 text-center text-sm font-bold shadow-lg`}>
            {message}
          </div>
        )}
        {error && (
          <div className="absolute inset-x-4 top-[40%] mx-auto max-w-sm rounded-2xl bg-rose-700/90 px-4 py-3 text-center text-sm font-semibold">
            {error}
          </div>
        )}
        {torchAvailable && (
          <button
            onClick={toggleTorch}
            className="absolute right-4 bottom-4 px-3 py-2 rounded-xl bg-white/20 text-xs font-bold cursor-pointer"
          >
            {torchOn ? "🔦 Apagar luz" : "🔦 Luz"}
          </button>
        )}
      </div>
      <form
        onSubmit={submitManual}
        className="flex gap-2 px-3 pt-3 bg-black/80"
        // Above the phone's navigation buttons, as in the rest of the app
        style={{ paddingBottom: "max(calc(env(safe-area-inset-bottom, 0px) + var(--app-safe-bottom, 0px) + 0.75rem), 1rem)" }}
      >
        <input
          id="barcode-manual"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          inputMode="numeric"
          placeholder="O escribe el código…"
          className="flex-1 min-w-0 rounded-xl bg-white/10 px-3 py-2.5 text-sm outline-none placeholder:text-white/50"
        />
        <button type="submit" className="px-4 rounded-xl bg-emerald-600 text-sm font-bold cursor-pointer">
          OK
        </button>
      </form>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
