/**
 * Checks for a transport ticket file. The organizer's screen and the /api/ticket route use the same ones.
 * A file chosen when emailing a ticket is only passed on to the email: it is never stored.
 * A file attached to a package is kept with the package, so it has a smaller limit.
 */

/** 4 MB. Leaves room under the platform's ~4.5 MB request body limit for the rest of the form. */
export const TICKET_MAX_BYTES = 4 * 1024 * 1024;

const KINDS: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

/** For the file picker's `accept`. */
export const TICKET_ACCEPT = "application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png";

const extOf = (name: string) => /\.([A-Za-z0-9]+)$/.exec(name.trim())?.[1].toLowerCase() ?? "";

/** What is wrong with the file (null = fine). Both the type and the name's extension must say PDF, JPG or PNG, and agree. */
export function ticketFileProblem(file: { name: string; type: string; size: number }): string | null {
  const wanted = KINDS[extOf(file.name)];
  if (!wanted || file.type.toLowerCase() !== wanted) return "Choose a PDF, JPG or PNG file.";
  if (file.size <= 0) return "That file is empty. Choose the ticket file again.";
  if (file.size > TICKET_MAX_BYTES) return "That file is over 4 MB. Choose a smaller file.";
  return null;
}

const SIGNATURES: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
  jpg: [0xff, 0xd8, 0xff],
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

/** The content starts the way the kind of file named by its extension does. */
export function ticketBytesMatch(name: string, bytes: Uint8Array): boolean {
  const sig = SIGNATURES[extOf(name)];
  return !!sig && sig.every((b, i) => bytes[i] === b);
}

/** A file name fit for an email attachment: no folders, no control or odd characters, at most 100 characters, extension kept. */
export function safeFileName(name: string): string {
  const last = name.split(/[\\/]/).pop() ?? "";
  const clean = last.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").trim();
  const ext = extOf(clean);
  const stem = (ext ? clean.slice(0, -(ext.length + 1)) : clean).replace(/^\.+/, "").trim();
  const tail = ext ? clean.slice(-(ext.length + 1)) : "";
  return `${(stem || "ticket").slice(0, 100 - tail.length)}${tail}`;
}

/** 500 KB. A package's ticket file lives in the shared record, so it stays small. */
export const PACKAGE_TICKET_MAX_BYTES = 500 * 1024;

/** What is wrong with a file meant to be attached to a package (null = fine). */
export function packageTicketProblem(file: { name: string; type: string; size: number }): string | null {
  const base = ticketFileProblem(file);
  if (base) return base;
  if (file.size > PACKAGE_TICKET_MAX_BYTES) return "That file is over 500 KB. Attach a smaller file, or email the ticket file by hand later.";
  return null;
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("The file could not be read."));
    r.readAsDataURL(file);
  });
}

/** The File for a data URL saved on a package. */
export async function fileFromDataUrl(name: string, type: string, data: string): Promise<File> {
  const blob = await (await fetch(data)).blob();
  return new File([blob], name, { type });
}
