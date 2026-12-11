/**
 * Branded email bodies. Email clients ignore stylesheets, CSS variables and oklch(), so everything is
 * table layout with inline styles and hex colours converted from the tokens in DESIGN.md.
 */
const C = {
  paper: "#f9f5ed", // --color-paper
  ink: "#122229", // --color-ink
  harbor: "#00445a", // --color-harbor
  wash: "#d9ebf3", // --color-harbor-wash
  sun: "#c94905", // --color-sun (white text on it is 4.7:1)
  muted: "#4a5a62", // ink softened, 6.5:1 on paper
  line: "#b9c7cd",
  white: "#ffffff",
};
const HEAD = "Georgia,'Times New Roman',serif";
const BODY = "Arial,Helvetica,sans-serif";
const MONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Mail = { subject: string; text: string; html: string };

function shell(title: string, preheader: string, inner: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.paper};font-size:1px;line-height:1px;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper};"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;background:${C.white};border:1px solid ${C.line};border-radius:12px;">
<tr><td style="padding:20px 24px 16px 24px;font-family:${HEAD};font-size:22px;line-height:28px;font-weight:bold;color:${C.harbor};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="28" height="28" align="center" valign="middle" style="width:28px;height:28px;background:${C.harbor};border-radius:6px;font-family:${HEAD};font-size:18px;line-height:28px;font-weight:bold;color:${C.white};">L</td><td style="padding-left:10px;font-family:${HEAD};font-size:22px;line-height:28px;font-weight:bold;color:${C.harbor};">Lakbay</td></tr></table>
</td></tr>
${inner}
<tr><td style="padding:16px 24px 24px 24px;font-family:${BODY};font-size:12px;line-height:18px;color:${C.muted};">Lakbay, group trips with people you can trust.<br>You got this email because of activity on your Lakbay account.</td></tr>
</table></td></tr></table></body></html>`;
}

const perforation = `<tr><td style="padding:0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:2px dashed ${C.line};font-size:0;line-height:0;height:0;">&nbsp;</td></tr></table></td></tr>`;

const hello = (name: string | null) => (name?.trim() ? `Hi ${name.trim()},` : "Hi,");

export function codeMail(name: string | null, code: string): Mail {
  const a = code.slice(0, 3);
  const b = code.slice(3);
  const spaced = `${a} ${b}`;
  const cell = (d: string) => `<td style="font-family:${MONO};font-size:34px;line-height:40px;font-weight:bold;letter-spacing:4px;color:${C.harbor};padding:0 6px;">${esc(d)}</td>`;
  const inner = `<tr><td style="padding:0 24px 20px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.wash};border-radius:8px;"><tr><td style="padding:16px 20px;">
<div style="font-family:${HEAD};font-size:24px;line-height:30px;font-weight:bold;color:${C.ink};">Your sign-in code</div>
<div style="font-family:${BODY};font-size:15px;line-height:22px;color:${C.ink};padding-top:6px;">${esc(hello(name))} enter this code in Lakbay to continue.</div>
</td></tr></table></td></tr>
${perforation}
<tr><td align="center" style="padding:24px 24px 8px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border:2px solid ${C.harbor};border-radius:10px;background:${C.paper};"><tr><td style="padding:14px 12px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${cell(a)}${cell(b)}</tr></table></td></tr></table>
</td></tr>
<tr><td style="padding:12px 24px 0 24px;font-family:${BODY};font-size:14px;line-height:21px;color:${C.muted};text-align:center;">This code works for 10 minutes.<br>If you did not ask for it, you can ignore this email.</td></tr>`;
  return {
    subject: `${spaced} is your Lakbay code`,
    text: `${hello(name)}\n\nYour Lakbay code is ${code}.\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.`,
    html: shell("Your Lakbay code", `${spaced} is your Lakbay code. It works for 10 minutes.`, inner),
  };
}

/** A same-site path: one leading slash, not "//host" or "/\\host". Anything else is never mailed as a link. */
export function isLocalPath(href: unknown): href is string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\");
}

export function noticeMail(input: { name: string; title: string; body: string; url: string; cta?: string; rows?: [string, string][] }): Mail {
  const { name, title, body, url, cta = "Open Lakbay", rows = [] } = input;
  const rowHtml = rows
    .map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid ${C.line};font-family:${BODY};font-size:14px;line-height:20px;color:${C.muted};">${esc(k)}</td><td align="right" style="padding:8px 0 8px 12px;border-bottom:1px solid ${C.line};font-family:${BODY};font-size:14px;line-height:20px;font-weight:bold;color:${C.ink};">${esc(v)}</td></tr>`)
    .join("");
  const inner = `<tr><td style="padding:0 24px 20px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.wash};border-radius:8px;"><tr><td style="padding:16px 20px;">
<div style="font-family:${HEAD};font-size:24px;line-height:30px;font-weight:bold;color:${C.ink};">${esc(title)}</div>
<div style="font-family:${BODY};font-size:15px;line-height:22px;color:${C.ink};padding-top:6px;">${esc(hello(name))}</div>
</td></tr></table></td></tr>
${perforation}
<tr><td style="padding:20px 24px 0 24px;font-family:${BODY};font-size:15px;line-height:23px;color:${C.ink};">${esc(body)}</td></tr>
${rows.length ? `<tr><td style="padding:12px 24px 0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rowHtml}</table></td></tr>` : ""}
<tr><td align="center" style="padding:24px 24px 8px 24px;"><a href="${esc(url)}" style="display:inline-block;min-height:44px;line-height:44px;padding:0 28px;background:${C.sun};color:${C.white};font-family:${BODY};font-size:16px;font-weight:bold;text-decoration:none;border-radius:8px;">${esc(cta)}</a></td></tr>
<tr><td style="padding:8px 24px 0 24px;font-family:${BODY};font-size:12px;line-height:18px;color:${C.muted};text-align:center;word-break:break-all;">Button not working? Open ${esc(url)}</td></tr>`;
  const text = `${hello(name)}\n\n${body}\n${rows.map(([k, v]) => `\n${k}: ${v}`).join("")}${rows.length ? "\n" : ""}\n${url}`;
  return { subject: `Lakbay: ${title}`, text, html: shell(title, body, inner) };
}
