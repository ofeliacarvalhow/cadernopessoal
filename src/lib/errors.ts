// Transforma qualquer erro (inclusive os objetos do Supabase, que não são Error) em texto legível.

const HINTS: Record<string, string> = {
  "42P01": "As tabelas não existem no banco. Rode o arquivo supabase/schema.sql no SQL Editor do Supabase.",
  PGRST205: "As tabelas não existem no banco. Rode o arquivo supabase/schema.sql no SQL Editor do Supabase.",
  "42703": "Falta uma coluna nova no banco. Rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase.",
  PGRST204: "Falta uma coluna nova no banco. Rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase.",
  "42501": "O banco recusou o acesso. Confira se o seu e-mail está na tabela app_owner (passo do README).",
};

export function errMsg(e: unknown, fallback = "erro desconhecido"): string {
  if (!e) return fallback;
  if (typeof e === "string") return e;
  if (typeof e === "object") {
    const o = e as { code?: string; message?: string; details?: string; hint?: string; error_description?: string };
    const hint = o.code ? HINTS[o.code] : undefined;
    const base = o.message || o.error_description || o.details || "";
    if (hint) return `${hint} (${o.code}${base ? `: ${base}` : ""})`;
    if (base) return o.code ? `${base} (${o.code})` : base;
  }
  try {
    const s = JSON.stringify(e);
    if (s && s !== "{}") return s;
  } catch {}
  return String(e) === "[object Object]" ? fallback : String(e);
}
