/**
 * Trip photos. Every upload goes through `savePhoto`, which returns the string kept on the trip.
 * Today that is a small JPEG data URL. To move to Supabase Storage, upload the file here and
 * return its public link instead; nothing else changes.
 */
export const MAX_PHOTOS = 5;
const MAX_SIDE = 1000;
const QUALITIES = [0.78, 0.68, 0.58, 0.48];
const MAX_BYTES = 150_000;

const bytesOf = (url: string) => Math.ceil(((url.length - url.indexOf(",") - 1) * 3) / 4);

export async function savePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not an image. Choose a JPG or PNG.`);
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} couldn't be read. Save it as JPG or PNG and try again.`);
  }
  let side = MAX_SIDE;
  for (let pass = 0; pass < 4; pass++) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't prepare photos.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of QUALITIES) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (bytesOf(url) <= MAX_BYTES) {
        bmp.close();
        return url;
      }
    }
    side = Math.round(side * 0.75);
  }
  bmp.close();
  throw new Error(`${file.name} is too detailed to shrink. Try a smaller photo.`);
}

/** The photo to show first: the cover is always the first one. */
export const coverOf = (photos: readonly string[]): string | null => photos[0] ?? null;

/** Move one photo to the front, making it the cover. */
export function makeCover(photos: string[], index: number): string[] {
  if (index <= 0 || index >= photos.length) return photos;
  return [photos[index], ...photos.slice(0, index), ...photos.slice(index + 1)];
}

/** A simple generated cover in the app's colors, as a data URL. Shapes hint at the place. */
export function sampleCover(kind: "sea" | "mountain" | "island" | "city"): string {
  const sky: Record<typeof kind, [string, string]> = {
    sea: ["#cfe3ea", "#f5ead0"],
    mountain: ["#d9e4ea", "#f0e6d2"],
    island: ["#cde5e8", "#f6e7c9"],
    city: ["#dde3e8", "#f0e4d0"],
  };
  const [a, b] = sky[kind];
  const shapes: Record<typeof kind, string> = {
    sea: `<path d="M0 230 Q100 200 200 230 T400 230 T600 230 V400 H0Z" fill="#2f6b86"/><path d="M0 270 Q100 245 200 270 T400 270 T600 270 V400 H0Z" fill="#1d4a63"/><circle cx="460" cy="90" r="34" fill="#e0773c"/>`,
    mountain: `<path d="M0 300 L150 130 L240 230 L360 90 L600 300 V400 H0Z" fill="#3f6f7a"/><path d="M0 340 L180 220 L320 310 L470 200 L600 330 V400 H0Z" fill="#1d4a63"/><circle cx="90" cy="80" r="30" fill="#e0773c"/>`,
    island: `<path d="M0 250 Q150 232 300 250 T600 250 V400 H0Z" fill="#2f6b86"/><path d="M180 250 Q250 150 330 250Z" fill="#3b7a5a"/><rect x="262" y="170" width="6" height="60" fill="#1d4a63"/><circle cx="470" cy="85" r="32" fill="#e0773c"/>`,
    city: `<rect x="90" y="170" width="70" height="230" fill="#3f6f7a"/><rect x="180" y="120" width="80" height="280" fill="#1d4a63"/><rect x="280" y="190" width="70" height="210" fill="#3f6f7a"/><rect x="370" y="150" width="90" height="250" fill="#2f6b86"/><circle cx="520" cy="80" r="28" fill="#e0773c"/>`,
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/>${shapes[kind]}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Which sample cover suits a place. */
export function kindFor(destination: string): "sea" | "mountain" | "island" | "city" {
  if (/pulag|sagada|banaue|baguio|mountain/i.test(destination)) return "mountain";
  if (/batanes|camiguin|nido|coron|bohol|island/i.test(destination)) return "island";
  if (/tagaytay|manila|city/i.test(destination)) return "city";
  return "sea";
}
