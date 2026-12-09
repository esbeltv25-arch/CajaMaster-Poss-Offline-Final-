import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Capacitor } from "@capacitor/core";
import { compressImage } from "./imageUtils";
import { allowLeavingApp, leftAppDone } from "../services/userSession";

/**
 * Photo of an expense receipt (invoice, ticket, signed note…).
 * Kept readable but small: longest side 1200 px, JPEG 0.6 → usually 100–180 KB.
 */
const MAX_SIDE = 1200;
const QUALITY = 0.6;

export const compressReceipt = (blob: Blob) => compressImage(blob, MAX_SIDE, MAX_SIDE, QUALITY);

/** Rough size in KB of a data URL (for the hint under the thumbnail). */
export const dataUrlKb = (dataUrl: string) => Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4 / 1024);

/**
 * In the APK: opens the phone camera or the gallery with the Capacitor plugin.
 * Returns the compressed photo, or null if the user cancelled.
 * In a browser it returns undefined: the caller then uses a file input.
 */
export async function pickReceiptNative(from: "camera" | "gallery"): Promise<string | null | undefined> {
  if (!Capacitor.isNativePlatform()) return undefined;
  allowLeavingApp();
  try {
    const photo = await Camera.getPhoto({
      quality: 80,
      width: 1600,
      height: 1600,
      correctOrientation: true,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: from === "camera" ? CameraSource.Camera : CameraSource.Photos,
      saveToGallery: false,
    });
    if (!photo.dataUrl) return null;
    return await compressReceipt(await (await fetch(photo.dataUrl)).blob());
  } catch (err) {
    // Cancelled by the user, or no permission
    console.warn("[receiptPhoto] getPhoto:", err);
    return null;
  } finally {
    leftAppDone();
  }
}
