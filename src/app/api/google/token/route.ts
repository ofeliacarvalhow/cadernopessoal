import { json, userClient } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** troca o refresh token guardado por um token de acesso novo do Google */
export async function POST(req: Request) {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) return json({ error: "Faltam GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no servidor." }, 501);
  const ctx = await userClient(req);
  if (ctx instanceof Response) return ctx;

  const { data } = await ctx.sb.from("google_tokens").select("refresh_token").maybeSingle();
  if (!data?.refresh_token) return json({ error: "Conecte o Google de novo (saia e entre)." }, 404);

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: data.refresh_token, grant_type: "refresh_token" }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (body.error === "invalid_grant") {
      await ctx.sb.from("google_tokens").delete().eq("user_id", ctx.user.id);
      return json({ error: "O acesso ao Google expirou. Saia e entre de novo." }, 409);
    }
    return json({ error: "Google recusou a renovação do acesso." }, 502);
  }
  return json({ access_token: body.access_token, expires_in: body.expires_in ?? 3600 });
}
