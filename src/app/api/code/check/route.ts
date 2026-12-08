import { bad, ids } from "@/lib/api";
import { checkCode } from "@/lib/mail";

export async function POST(request: Request) {
  const body = await ids(request, { email: /^[^\s@]+@[^\s@]+$/, code: /^\d{6}$/, token: /^\d+\.[0-9a-f]{64}$/ });
  if (!body) return bad();
  return Response.json({ result: checkCode(body.email, body.code, body.token) });
}
