import { json, userClient } from "@/lib/server";
import { googleErrorMessage } from "@/lib/googleErrors";
import { googleClient } from "@/lib/googleClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Reconectar Google": troca o código que o Google devolveu (janela de consentimento)
 * por um refresh token novo e guarda no banco. O login do site não muda.
 */
export async function POST(req: Request) {
  const { id, secret, secretHint } = googleClient();
  if (!id || !secret) return json({ error: "Faltam GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na Vercel." }, 501);
  const ctx = await userClient(req);
  if (ctx instanceof Response) return ctx;

  const { code, redirectUri } = (await req.json().catch(() => ({}))) as { code?: string; redirectUri?: string };
  // o retorno só pode ser a página de retorno deste mesmo site
  const origin = req.headers.get("origin") ?? "";
  if (!code || !redirectUri || !origin || redirectUri !== `${origin}/google-retorno.html`) return json({ error: "Pedido inválido." }, 400);

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, code, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const body = (await r.json().catch(() => ({}))) as { error?: string; error_description?: string; access_token?: string; refresh_token?: string; expires_in?: number };
  if (!r.ok || !body.access_token) {
    console.error("[google/exchange] Google recusou:", r.status, body.error ?? "(sem código)", body.error_description ?? "", body.error === "invalid_client" ? `| ${secretHint}` : "");
    return json({ error: googleErrorMessage(body.error, body.error_description).message, code: body.error ?? null }, 502);
  }
  if (body.refresh_token) {
    const { error } = await ctx.sb
      .from("google_tokens")
      .upsert({ user_id: ctx.user.id, refresh_token: body.refresh_token, updated_at: new Date().toISOString() });
    if (error) {
      console.error("[google/exchange] não gravou o refresh token:", error.code, error.message);
      return json({ error: "O Google respondeu, mas não consegui guardar a conexão no banco." }, 500);
    }
  } else {
    console.warn("[google/exchange] o Google não mandou refresh token novo");
  }
  return json({ access_token: body.access_token, expires_in: body.expires_in ?? 3600, refreshed: Boolean(body.refresh_token) });
}
