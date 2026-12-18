"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";

export interface Receipt {
  name: string;
  /** Data URL: a JPEG of about 200 KB, or the PDF itself. */
  data: string | null;
  kind: "image" | "pdf";
  /** Bytes of what will be stored. */
  size: number;
}

const MAX_INPUT = 10 * 1024 * 1024;
const TARGET = 200 * 1024;
/** PDFs can't be shrunk and travel with the shared data, so they must be small. */
const MAX_PDF = 300 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"];

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const bytesOf = (dataUrl: string) => Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/** Shrink a photo to a JPEG data URL of roughly 200 KB with a canvas. */
async function shrink(file: File, what: string): Promise<string> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("This photo couldn't be read. Save it as JPG or PNG and try again.");
  }
  let maxSide = 1600;
  for (let pass = 0; pass < 5; pass++) {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser can't prepare photos. Upload a PDF instead.");
    ctx.fillStyle = "#fff"; // transparent PNG screenshots → white, not black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (bytesOf(url) <= TARGET) {
        bmp.close();
        return url;
      }
    }
    maxSide = Math.round(maxSide * 0.72);
  }
  bmp.close();
  throw new Error(`This photo is too detailed to shrink. Crop it to the ${what} and try again.`);
}

const readPdf = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    // Some browsers leave the type empty, which would make the viewer download instead of show it.
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;/, "data:application/pdf;"));
    reader.onerror = () => reject(new Error("This PDF couldn't be read. Try again."));
    reader.readAsDataURL(file);
  });

/** `what` names the document in error messages ("receipt", "ID"). */
export async function prepareReceipt(file: File, what = "receipt"): Promise<Receipt> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isImage = IMAGE_TYPES.includes(file.type) || (!file.type && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name));
  if (!isPdf && !isImage) throw new Error(`Choose a photo (JPG, PNG, WEBP) or a PDF of the ${what}.`);
  if (file.size > MAX_INPUT) throw new Error(`This file is ${kb(file.size)}. Choose one under 10 MB.`);
  if (file.size === 0) throw new Error(`This file is empty. Choose the ${what} again.`);
  if (isPdf) {
    if (file.size > MAX_PDF) throw new Error(`This PDF is ${kb(file.size)}. Choose one under 300 KB, or upload a screenshot instead.`);
    return { name: file.name, data: await readPdf(file), kind: "pdf", size: file.size };
  }
  const data = await shrink(file, what);
  const name = file.name.replace(/\.(heic|heif|png|webp|gif)$/i, ".jpg");
  return { name, data, kind: "image", size: bytesOf(data) };
}

/**
 * Receipt picker: a real file input (keyboard and screen reader native) under
 * a large label. Shows a preview, and lets you replace or remove the file.
 */
export function ReceiptUpload({
  value,
  onChange,
  error,
  onError,
  label = "Receipt",
  what = "receipt",
  hint = "A photo or screenshot (JPG, PNG, WEBP) up to 10 MB, or a PDF under 300 KB. Photos are shrunk to about 200 KB.",
  inputRef: outerRef,
}: {
  value: Receipt | null;
  onChange: (r: Receipt | null) => void;
  error: string | null;
  onError: (msg: string | null) => void;
  label?: string;
  /** Names the document in messages: "receipt" or "ID". */
  what?: string;
  hint?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const localRef = useRef<HTMLInputElement>(null);
  const ref = outerRef ?? localRef;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const pick = async (file: File | undefined) => {
    if (!file) return;
    onError(null);
    setBusy(true);
    setStatus(file.type === "application/pdf" ? "" : "Preparing your photo");
    try {
      const r = await prepareReceipt(file, what);
      onChange(r);
      setStatus(`${r.name} attached, ${r.kind === "pdf" ? "PDF" : kb(r.size)}.`);
    } catch (e) {
      onChange(null);
      onError(e instanceof Error ? e.message : "This file couldn't be used.");
      setStatus("");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <div>
      <p id={`${id}-label`} className="field-label">
        {label}
      </p>
      <p id={`${id}-hint`} className="-mt-1 mb-2 text-sm text-ink-3">
        {hint}
      </p>
      <label
        className={cx(
          "file-pick flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed bg-card px-4 py-5 text-center transition-colors",
          error ? "border-danger bg-danger-wash/40" : "border-line-3 hover:border-harbor hover:bg-harbor-wash/40",
          value && "sr-only",
        )}
      >
        <input
          ref={ref}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.pdf,.heic"
          className="sr-only"
          aria-labelledby={`${id}-label ${id}-cta`}
          aria-describedby={[error ? `${id}-error` : null, `${id}-hint`].filter(Boolean).join(" ")}
          aria-invalid={error ? true : false}
          tabIndex={value ? -1 : 0}
          disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])}
        />
        {busy ? (
          <>
            <span className="spinner size-6 animate-spin rounded-full border-2 border-harbor border-r-transparent" aria-hidden="true" />
            <span className="font-semibold text-ink-2">Preparing your {what}…</span>
          </>
        ) : (
          <>
            <Icon name="upload" size={26} className="text-harbor" />
            <span id={`${id}-cta`} className="font-semibold text-harbor-ink">
              Choose a photo or PDF
            </span>
            <span className="text-sm text-ink-3">From your gallery, files or camera</span>
          </>
        )}
      </label>

      {value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line-2 bg-card p-3">
          {value.kind === "image" && value.data ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local data URL preview, not a remote asset
            <img src={value.data} alt={`Preview of your ${what}`} width={64} height={80} className="h-20 w-16 flex-none rounded-sm border border-line object-cover" />
          ) : (
            <span className="grid h-20 w-16 flex-none place-items-center rounded-sm border border-line bg-paper-2 text-ink-2">
              <Icon name="file" size={28} />
            </span>
          )}
          <div className="min-w-0 flex-1 basis-40">
            <p className="font-semibold [overflow-wrap:anywhere]">{value.name}</p>
            <p className="text-sm text-ink-3">
              {value.kind === "pdf" ? `PDF, ${kb(value.size)}, ready to send` : `JPEG, ${kb(value.size)}, ready to send`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => ref.current?.click()}>
              Replace
            </Button>
            <Button
              size="sm"
              variant="quiet"
              onClick={() => {
                onChange(null);
                setStatus(`${what.charAt(0).toUpperCase()}${what.slice(1)} removed.`);
                requestAnimationFrame(() => ref.current?.focus());
              }}
            >
              Remove<span className="sr-only"> {value.name}</span>
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
          <Icon name="alert" size={16} className="mt-0.5" />
          <span>
            <span className="sr-only">Error: </span>
            {error}
          </span>
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {busy ? `Preparing your ${what}` : status}
      </p>
    </div>
  );
}
