/** An image ready to be sent: its base64 data and an address that shows it. */
export interface PreparedImage {
  data: string;
  preview: string;
}

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 1600;

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Drawn again at no more than MAX_SIDE: smaller to send, and without the camera data a photo carries. Null where the browser cannot draw. */
const redraw = async (file: File): Promise<string | null> => {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  }
};

/** Throws an Error with the sentence to show. The server checks the kind and the size again. */
export const prepareImage = async (file: File): Promise<PreparedImage> => {
  if (!ACCEPTED.includes(file.type)) throw new Error("Only PNG, JPEG and WebP images are accepted");
  const preview = (await redraw(file)) ?? (await toDataUrl(file));
  const data = preview.slice(preview.indexOf(",") + 1);
  if ((data.length / 4) * 3 > MAX_BYTES) throw new Error("The image is larger than 4 MB");
  return { data, preview };
};

/** A file ready to be sent: the server reads the words out of it. */
export interface PreparedFile {
  name: string;
  size: number;
  data: string;
}

const FILE_NAMES = /\.(pdf|docx|xlsx|txt|csv)$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Images and files of one question, counted together. The server holds the same limit. */
export const MAX_ATTACHMENTS = 20;
/** What the picker offers. */
export const ATTACHABLE = "image/png,image/jpeg,image/webp,.pdf,.docx,.xlsx,.txt,.csv";

/** Throws an Error with the sentence to show. The server checks the kind, the size and the content again. */
export const prepareFile = async (file: File): Promise<PreparedFile> => {
  if (!FILE_NAMES.test(file.name)) throw new Error("Only PDF, Word (.docx), Excel (.xlsx), text and CSV files are accepted");
  if (file.size > MAX_FILE_BYTES) throw new Error("The file is larger than 5 MB");
  const url = await toDataUrl(file);
  return { name: file.name, size: file.size, data: url.slice(url.indexOf(",") + 1) };
};
