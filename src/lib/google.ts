"use client";

// Acesso ao Google (Agenda e Fotos) com o login do Supabase.
// O token de acesso dura 1h; o refresh token fica numa tabela protegida por RLS
// e só o servidor (com o segredo do cliente OAuth) troca por um token novo.

import type { Session } from "@supabase/supabase-js";
import { DEMO } from "./config";
import { supabase } from "./supabase";

let cached: { token: string; exp: number } | null = null;

export class GoogleAuthError extends Error {
  constructor(msg: string, public needsReconnect = false) {
    super(msg);
  }
}

/** chamado logo depois do login com Google: guarda o refresh token e o token de acesso */
export async function captureProviderTokens(session: Session) {
  if (session.provider_token) cached = { token: session.provider_token, exp: Date.now() + 50 * 60_000 };
  if (session.provider_refresh_token) {
    await supabase()
      .from("google_tokens")
      .upsert({ user_id: session.user.id, refresh_token: session.provider_refresh_token, updated_at: new Date().toISOString() });
  }
}

export async function googleToken(): Promise<string> {
  if (DEMO) throw new GoogleAuthError("No modo demonstração não há conexão com o Google.");
  if (cached && cached.exp > Date.now()) return cached.token;
  const { data } = await supabase().auth.getSession();
  const s = data.session;
  if (!s) throw new GoogleAuthError("Sessão expirada. Entre de novo.", true);
  const r = await fetch("/api/google/token", { method: "POST", headers: { Authorization: `Bearer ${s.access_token}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new GoogleAuthError(body.error ?? "Não consegui falar com o Google.", r.status === 404 || r.status === 409);
  }
  cached = { token: body.access_token, exp: Date.now() + (body.expires_in - 120) * 1000 };
  return cached.token;
}

export function forgetGoogleToken() {
  cached = null;
}

/** fetch na API do Google com o token; tenta uma vez de novo se o token venceu */
export async function gfetch(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await googleToken();
  const r = await fetch(url, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (r.status === 401 && retry) {
    forgetGoogleToken();
    return gfetch(url, init, false);
  }
  return r;
}
