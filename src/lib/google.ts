"use client";

// Acesso ao Google (Agenda e Fotos), separado da sessão do site.
// - O token de acesso dura 1h. O servidor troca o refresh token guardado (tabela com RLS)
//   por um novo, em segundo plano: um pouco antes de vencer e ao voltar para a aba.
// - Se o Google recusar, o site continua aberto e mostra "Reconectar Google".
//   Nada aqui desloga do site.
// - "Reconectar Google" abre só a janela de consentimento do Google e guarda um refresh
//   token novo; o login do site fica como está.

import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { DEMO, GOOGLE_SCOPES } from "./config";
import { supabase } from "./supabase";

export class GoogleAuthError extends Error {
  constructor(
    msg: string,
    public needsReconnect = false,
  ) {
    super(msg);
  }
}

export type LinkState = "unknown" | "ok" | "renewing" | "reconnect" | "error" | "connecting";
export const useGoogleLink = create<{ state: LinkState; msg: string; code: string | null }>(() => ({ state: "unknown", msg: "", code: null }));
const link = (state: LinkState, msg = "", code: string | null = null) => useGoogleLink.setState({ state, msg, code });

let cached: { token: string; exp: number } | null = null;
let inflight: Promise<string> | null = null;
let renewTimer: ReturnType<typeof setTimeout> | undefined;

/** guarda o token e agenda a próxima renovação 5 min antes de vencer */
function remember(token: string, expiresInSec: number) {
  cached = { token, exp: Date.now() + (expiresInSec - 120) * 1000 };
  link("ok");
  clearTimeout(renewTimer);
  const wait = Math.max(30_000, (expiresInSec - 300) * 1000);
  renewTimer = setTimeout(() => void renewInBackground(), wait);
}

/** chamado logo depois do login com Google: guarda o refresh token e o token de acesso */
export async function captureProviderTokens(session: Session) {
  if (session.provider_token) remember(session.provider_token, 3000);
  if (session.provider_refresh_token) {
    await supabase()
      .from("google_tokens")
      .upsert({ user_id: session.user.id, refresh_token: session.provider_refresh_token, updated_at: new Date().toISOString() });
  }
}

async function fetchToken(): Promise<string> {
  const { data } = await supabase().auth.getSession();
  const s = data.session;
  // sem sessão do site: não é um problema do Google; quem cuida é o login
  if (!s) throw new GoogleAuthError("Sem sessão no site.");
  let r: Response;
  try {
    r = await fetch("/api/google/token", { method: "POST", headers: { Authorization: `Bearer ${s.access_token}` } });
  } catch {
    throw new GoogleAuthError("Sem conexão para falar com o Google. Tente quando a internet voltar.");
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reconnect = Boolean(body.reconnect) || r.status === 409 || r.status === 404;
    const shown = body.code === "invalid_client" && body.detail ? `${body.error} (${body.detail})` : body.error;
    link(reconnect ? "reconnect" : "error", shown ?? "Não consegui falar com o Google.", body.code ?? null);
    throw new GoogleAuthError(body.error ?? "Não consegui falar com o Google.", reconnect);
  }
  remember(body.access_token, body.expires_in ?? 3600);
  return body.access_token as string;
}

export async function googleToken(): Promise<string> {
  if (DEMO) throw new GoogleAuthError("No modo demonstração não há conexão com o Google.");
  if (cached && cached.exp > Date.now()) return cached.token;
  // várias chamadas ao mesmo tempo esperam a mesma renovação
  if (!inflight) inflight = fetchToken().finally(() => (inflight = null));
  return inflight;
}

/** renova sem incomodar: erros só mudam o estado (o botão "Reconectar Google" aparece) */
export async function renewInBackground() {
  if (DEMO || inflight) return;
  const st = useGoogleLink.getState().state;
  if (st === "reconnect" || st === "connecting") return;
  if (st !== "unknown") link("renewing");
  cached = null;
  try {
    await googleToken();
  } catch {
    /* o estado já diz o que houve */
  }
}

/** ao abrir e ao voltar para a aba: renova se faltar pouco para vencer */
export function startGoogleKeepAlive() {
  if (DEMO || typeof window === "undefined") return;
  const check = () => {
    if (document.visibilityState !== "visible") return;
    if (!cached || cached.exp - Date.now() < 10 * 60_000) void renewInBackground();
  };
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  check();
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

// ───────── Reconectar Google (só o Google, sem refazer o login do site) ─────────
let clientId: string | null = null;
export async function warmGoogleClient() {
  if (DEMO || clientId) return;
  try {
    const r = await fetch("/api/google/client");
    const b = await r.json();
    if (r.ok && b.clientId) clientId = b.clientId;
  } catch {}
}

const RETURN_KEY = "miravision:google-return";
const STATE_KEY = "miravision:google-state";
const redirectUri = () => `${location.origin}/google-retorno.html`;

/**
 * Abre a janela de consentimento do Google. Chame direto no clique: a janela abre antes de
 * qualquer await, senão o navegador bloqueia. Sem pop-up, segue na mesma aba e volta depois.
 */
export function reconnectGoogle() {
  if (DEMO) return;
  if (!clientId) {
    link("error", "Ainda carregando o Google. Clique de novo em um segundo.");
    void warmGoogleClient();
    return;
  }
  const state = crypto.randomUUID();
  localStorage.setItem(STATE_KEY, state);
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  const w = window.open(url, "miravision-google", "width=520,height=680");
  link("connecting", "Autorize na janela do Google…");
  // pop-up bloqueado: segue na mesma aba (a sessão do site continua guardada)
  if (!w) location.assign(url);
}

async function finishReconnect(msg: { code?: string | null; state?: string | null; error?: string | null }) {
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  if (msg.error) return link("reconnect", msg.error === "access_denied" ? "Você fechou ou recusou a janela do Google." : `Google: ${msg.error}`);
  if (!msg.code || !msg.state || msg.state !== expected) return link("reconnect", "A resposta do Google não confere. Tente de novo.");
  const { data } = await supabase().auth.getSession();
  if (!data.session) return link("reconnect", "Entre no site e tente de novo.");
  try {
    const r = await fetch("/api/google/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ code: msg.code, redirectUri: redirectUri() }),
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return link("reconnect", b.error ?? "Não consegui reconectar.", b.code ?? null);
    remember(b.access_token, b.expires_in ?? 3600);
  } catch {
    link("reconnect", "Sem conexão. Tente de novo quando a internet voltar.");
  }
}

/** escuta a resposta da janela do Google e confere se voltou de um redirecionamento */
export function listenGoogleReturn() {
  if (DEMO || typeof window === "undefined") return;
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "miravision-google") return;
    void finishReconnect(e.data);
  });
  const saved = localStorage.getItem(RETURN_KEY);
  if (saved) {
    localStorage.removeItem(RETURN_KEY);
    try {
      void finishReconnect(JSON.parse(saved));
    } catch {}
  }
}
