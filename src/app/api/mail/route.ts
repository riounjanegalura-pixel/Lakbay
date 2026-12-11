import { bad, tooMany } from "@/lib/api";
import { supabaseConfig } from "@/lib/db/sync";
import type { DbState } from "@/lib/db/types";
import { isLocalPath, noticeMail } from "@/lib/mail-html";
import { EMAILED, isSampleEmail, mailReady, sendMail } from "@/lib/mail";

const done = new Set<string>();

/**
 * Emails notices that are already in the shared data. The browser only names them, so it cannot choose
 * who is written to or what the email says.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const wanted = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string").slice(0, 20) : [];
  if (!wanted.length) return bad();
  const limited = tooMany(request, "mail", 60, 600_000);
  if (limited) return limited;
  const config = supabaseConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!mailReady() || !config) return Response.json({ sent: 0 });

  const res = await fetch(`${config.url}/rest/v1/lakbay_state?id=eq.main&select=data`, { headers: { apikey: config.key }, cache: "no-store" });
  const data = res.ok ? ((await res.json()) as { data: DbState }[])[0]?.data : undefined;
  if (!data) return Response.json({ sent: 0 });

  const origin = new URL(request.url).origin;
  let sent = 0;
  for (const n of data.notifications.filter((x) => wanted.includes(x.id) && !x.announcement && EMAILED.has(x.title) && isLocalPath(x.href))) {
    const user = data.users.find((u) => u.id === n.userId);
    const once = `${n.id}|${n.userId}|${n.createdAt}`;
    if (!user || isSampleEmail(user.email) || done.has(once)) continue;
    done.add(once);
    try {
      await sendMail({ to: user.email, ...noticeMail({ name: user.name, title: n.title, body: n.body, url: `${origin}${n.href}` }) });
      sent += 1;
    } catch (e) {
      done.delete(once);
      console.error(e);
    }
  }
  return Response.json({ sent });
}
