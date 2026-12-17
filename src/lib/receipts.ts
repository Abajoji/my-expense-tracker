"use client";
/**
 * Receipt photos live in the private "receipts" Storage bucket under `<user id>/<transaction id>/`.
 * Storage policies only let a signed-in user read or write inside their own folder, and files are
 * only ever shown through short-lived signed URLs.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const RECEIPT_BUCKET = "receipts";
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";
const ALLOWED = RECEIPT_ACCEPT.split(",");

/** Shrinks large photos to at most 1600px JPEG to save space. Falls back to the original file. */
async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 800_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

export function receiptProblem(file: File): string | null {
  if (!ALLOWED.includes(file.type)) return "Receipts must be a photo (JPG, PNG, WebP, HEIC) or a PDF.";
  if (file.size > RECEIPT_MAX_BYTES * 3) return "That file is too large. Keep receipts under 5 MB.";
  return null;
}

export async function uploadReceipt(supabase: SupabaseClient, userId: string, txId: string, file: File) {
  const blob = await shrink(file);
  if (blob.size > RECEIPT_MAX_BYTES) throw new Error("That file is too large. Keep receipts under 5 MB.");
  const type = blob === file ? file.type : "image/jpeg";
  const ext = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : type === "image/webp" ? "webp" : type.startsWith("image/hei") ? "heic" : "jpg";
  const path = `${userId}/${txId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, blob, { contentType: type, upsert: false });
  if (error) throw error;
  return path;
}

export async function removeReceipt(supabase: SupabaseClient, path: string | null | undefined) {
  if (!path) return;
  await supabase.storage.from(RECEIPT_BUCKET).remove([path]);
}

/** Opens a receipt in a new tab using a 5-minute signed URL. */
export async function openReceipt(supabase: SupabaseClient, path: string) {
  const win = window.open("", "_blank");
  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 300);
  if (error || !data) {
    win?.close();
    throw error ?? new Error("Couldn't open the receipt");
  }
  if (win) {
    win.opener = null;
    win.location.href = data.signedUrl;
  } else window.location.href = data.signedUrl;
}

/** Removes every receipt the user has stored (used before account deletion). */
export async function removeAllReceipts(supabase: SupabaseClient, userId: string) {
  const bucket = supabase.storage.from(RECEIPT_BUCKET);
  for (let guard = 0; guard < 50; guard++) {
    const { data: folders } = await bucket.list(userId, { limit: 100 });
    if (!folders?.length) return;
    const paths: string[] = [];
    for (const f of folders) {
      const { data: files } = await bucket.list(`${userId}/${f.name}`, { limit: 100 });
      for (const x of files ?? []) paths.push(`${userId}/${f.name}/${x.name}`);
    }
    if (!paths.length) return;
    const { error } = await bucket.remove(paths);
    if (error) throw error;
  }
}
