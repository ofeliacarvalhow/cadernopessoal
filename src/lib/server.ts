import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const serverDemo = !URL_ || !ANON;

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** cliente do Supabase com o login de quem chamou: todas as regras de RLS valem */
export async function userClient(req: Request): Promise<{ sb: SupabaseClient; user: User } | Response> {
  if (serverDemo) return json({ error: "Supabase não configurado." }, 501);
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return json({ error: "Sem login." }, 401);
  const sb = createClient(URL_, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return json({ error: "Login inválido." }, 401);
  const owner = await sb.rpc("is_owner");
  if (owner.error || owner.data !== true) return json({ error: "Canal privado." }, 403);
  return { sb, user: data.user };
}
