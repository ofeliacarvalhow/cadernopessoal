import { json, userClient } from "@/lib/server";
import { googleErrorMessage } from "@/lib/googleErrors";
import { googleClient } from "@/lib/googleClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** troca o refresh token guardado por um token de acesso novo do Google */
export async function POST(req: Request) {
  const { id, secret, secretHint } = googleClient();
  if (!id || !secret) return json({ error: "Faltam GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET na Vercel.", code: "server_config", reconnect: false }, 501);
  const ctx = await userClient(req);
  if (ctx instanceof Response) return ctx;

  const { data, error } = await ctx.sb.from("google_tokens").select("refresh_token").maybeSingle();
  if (error) {
    console.error("[google/token] leitura do refresh token falhou:", error.code, error.message);
    return json({ error: "Não consegui ler a conexão com o Google no banco.", code: "db", reconnect: false }, 500);
  }
  if (!data?.refresh_token) return json({ error: "O Google ainda não está conectado.", code: "no_refresh_token", reconnect: true }, 409);

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: data.refresh_token, grant_type: "refresh_token" }),
  });
  const body = (await r.json().catch(() => ({}))) as { error?: string; error_description?: string; access_token?: string; expires_in?: number };
  if (!r.ok || !body.access_token) {
    // registra o motivo real (sem tokens nem segredos) nos logs da Vercel
    console.error("[google/token] Google recusou:", r.status, body.error ?? "(sem código)", body.error_description ?? "", body.error === "invalid_client" ? `| ${secretHint}` : "");
    const info = googleErrorMessage(body.error, body.error_description);
    // token morto: apaga para o site pedir "Reconectar Google" em vez de insistir
    if (body.error === "invalid_grant" || body.error === "unauthorized_client") await ctx.sb.from("google_tokens").delete().eq("user_id", ctx.user.id);
    return json({ error: info.message, code: body.error ?? `http_${r.status}`, detail: body.error === "invalid_client" ? secretHint : (body.error_description ?? null), reconnect: info.reconnect }, info.reconnect ? 409 : 502);
  }
  return json({ access_token: body.access_token, expires_in: body.expires_in ?? 3600 });
}
