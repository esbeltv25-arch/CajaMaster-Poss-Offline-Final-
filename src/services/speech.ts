/**
 * Reads text aloud in Spanish.
 * - APK: the phone's own voice engine (Android TextToSpeech, via @capacitor-community/text-to-speech).
 * - Browser / computer: the Web Speech API.
 * Long texts are split into sentences (Android limits the length of each utterance).
 */
import { Capacitor } from "@capacitor/core";
import { TextToSpeech } from "@capacitor-community/text-to-speech";

/** Turns an AI answer (markdown, emojis) into clean text to be read aloud. */
export function textForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\*\*|__|`|#{1,6}\s?/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\bCUP\b/g, "pesos cubanos")
    .replace(/\bUSD\b/g, "dólares")
    .replace(/\bMLC\b/g, "M L C")
    .replace(/(\d)\s?%/g, "$1 por ciento")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function chunks(text: string, max = 900): string[] {
  const sentences = text.split(/(?<=[.!?:;\n])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + " " + s).length > max && cur) {
      out.push(cur.trim());
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

let session = 0;

export function isSpeechAvailable(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Stops any reading in progress. */
export async function stopSpeaking(): Promise<void> {
  session++;
  try {
    if (Capacitor.isNativePlatform()) await TextToSpeech.stop();
    else if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch {
    /* nothing to stop */
  }
}

/**
 * Reads the text aloud. Resolves when it finishes or is stopped.
 * Throws a Spanish message if this device cannot read aloud.
 */
export async function speakText(text: string): Promise<void> {
  await stopSpeaking();
  const my = ++session;
  const parts = chunks(textForSpeech(text));
  if (!parts.length) return;

  if (Capacitor.isNativePlatform()) {
    let lang = "es-ES";
    try {
      const { supported } = await TextToSpeech.isLanguageSupported({ lang: "es-ES" });
      if (!supported) {
        const alt = await TextToSpeech.isLanguageSupported({ lang: "es-US" });
        lang = alt.supported ? "es-US" : "es";
      }
    } catch (e: any) {
      if (/not implemented|unimplemented/i.test(String(e?.message || e))) {
        throw new Error("La lectura en voz alta necesita la versión nueva de la app (APK). Instálala desde el enlace de descarga.");
      }
    }
    for (const p of parts) {
      if (my !== session) return;
      try {
        await TextToSpeech.speak({ text: p, lang, rate: 1.0, pitch: 1.0, volume: 1.0, category: "playback" });
      } catch (e: any) {
        if (my !== session) return; // stopped by the user
        if (/not implemented|unimplemented/i.test(String(e?.message || e))) {
          throw new Error("La lectura en voz alta necesita la versión nueva de la app (APK). Instálala desde el enlace de descarga.");
        }
        throw new Error("El teléfono no pudo leer el texto. Comprueba en Ajustes de Android → «Salida de texto a voz» que hay un motor de voz instalado.");
      }
    }
    return;
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    throw new Error("Este navegador no puede leer en voz alta.");
  }
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  const voice =
    voices.find((v) => /^es[-_]ES/i.test(v.lang)) || voices.find((v) => /^es/i.test(v.lang)) || undefined;
  for (const p of parts) {
    if (my !== session) return;
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = voice?.lang || "es-ES";
      if (voice) u.voice = voice;
      u.rate = 1;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      synth.speak(u);
    });
  }
}
