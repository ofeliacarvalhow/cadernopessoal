"use client";

// Google Fotos pelo Picker API: só as fotos que você escolher, sem acesso à biblioteca.
// Por padrão usa a conta do login. "Trocar conta" abre o seletor de contas do Google
// e pega uma permissão só para escolher fotos (vale 1 hora, fica só nesta aba).

import { googleToken } from "./google";
import { supabase } from "./supabase";

export interface PickedItem {
  id: string;
  createTime: string | null;
  type: string;
  baseUrl: string;
  mimeType: string;
  filename: string;
  /** vídeos: READY quando o Google terminou de processar */
  processing?: string | null;
}

const SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

let alt: { token: string; exp: number; email: string | null } | null = null;
const altValid = () => (alt && alt.exp > Date.now() ? alt : null);

/** conta usada agora para o Google Fotos: null = a do login */
export const photosAccount = () => (altValid() ? (altValid()!.email ?? "outra conta") : null);
export function resetPhotosAccount() {
  alt = null;
}

async function token(): Promise<string> {
  return altValid()?.token ?? (await googleToken());
}

async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const googleTok = await token();
  const r = await fetch("/api/photos/google", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ action, googleToken: googleTok, ...extra }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(body.error ?? "");
    if (r.status === 401 || r.status === 403 || /insufficient|scope/i.test(m))
      throw new Error(
        `O Google não deixou escolher fotos com esta conta (${m || r.status}). Clique em Reconectar Google e autorize o Google Fotos, ou use “trocar conta”.`,
      );
    throw new Error(m || `Falha (${r.status})`);
  }
  return body as T;
}

const secs = (s: string) => Math.max(2, parseFloat(s) || 5);

export type PickPhase =
  | { kind: "opening" }
  | { kind: "waiting"; uri: string; blocked: boolean; since: number }
  | { kind: "reading" }
  | { kind: "copying"; n: number; total: number; video?: boolean };

/**
 * Abre o seletor do Google Fotos; espera a escolha; devolve os itens.
 * A janela é aberta no clique (antes de qualquer await) para não ser bloqueada.
 * Se o navegador bloquear mesmo assim, a tela mostra um link para abrir à mão.
 */
export async function pickFromGooglePhotos(
  win: Window | null,
  onPhase: (p: PickPhase) => void,
  signal: { cancelled: boolean },
): Promise<{ sessionId: string; items: PickedItem[] }> {
  onPhase({ kind: "opening" });
  let s: { id: string; pickerUri: string; pollInterval: string };
  try {
    s = await call<{ id: string; pickerUri: string; pollInterval: string }>("create");
  } catch (e) {
    if (win && !win.closed) win.close();
    throw e;
  }
  const uri = `${s.pickerUri}/autoclose`;
  let blocked = !win;
  if (win && !win.closed) {
    try {
      win.location.href = uri;
    } catch {
      blocked = true;
    }
  } else blocked = true;
  const started = Date.now();
  onPhase({ kind: "waiting", uri, blocked, since: started });
  let interval = secs(s.pollInterval);
  for (;;) {
    if (signal.cancelled) {
      await call("delete", { sessionId: s.id }).catch(() => {});
      throw new Error("Cancelado.");
    }
    await new Promise((r) => setTimeout(r, interval * 1000));
    if (signal.cancelled) continue;
    const st = await call<{ mediaItemsSet: boolean; pollInterval: string }>("get", { sessionId: s.id });
    if (st.mediaItemsSet) break;
    interval = secs(st.pollInterval);
    if (Date.now() - started > 20 * 60_000) throw new Error("Tempo esgotado esperando a escolha no Google Fotos.");
  }
  onPhase({ kind: "reading" });
  const { items } = await call<{ items: PickedItem[] }>("list", { sessionId: s.id });
  return { sessionId: s.id, items };
}

export async function importPicked(item: PickedItem, photoId: string) {
  return call<{ path: string; thumbPath: string }>("import", { baseUrl: item.baseUrl, photoId, kind: item.type === "VIDEO" ? "video" : "photo", mimeType: item.mimeType, processing: item.processing ?? null });
}

export async function closePickerSession(sessionId: string) {
  await call("delete", { sessionId }).catch(() => {});
}

// ───────── trocar a conta do Google Fotos (Google Identity Services) ─────────
interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface GisWindow {
  google?: {
    accounts?: {
      oauth2: {
        initTokenClient(cfg: {
          client_id: string;
          scope: string;
          prompt?: string;
          callback: (r: TokenResponse) => void;
          error_callback?: (e: { type: string; message?: string }) => void;
        }): { requestAccessToken(): void };
      };
    };
  };
}

let gisReady: Promise<string> | null = null;
let clientIdCache: string | null = null;

/** carrega o script do Google e o ID do cliente antes do clique */
export function warmAccountPicker(): Promise<string> {
  if (!gisReady) {
    gisReady = (async () => {
      const r = await fetch("/api/google/client");
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.clientId) throw new Error(b.error ?? "Sem o ID do cliente do Google.");
      if (!(window as GisWindow).google?.accounts) {
        await new Promise<void>((ok, fail) => {
          const sc = document.createElement("script");
          sc.src = "https://accounts.google.com/gsi/client";
          sc.async = true;
          sc.onload = () => ok();
          sc.onerror = () => fail(new Error("Não carregou o seletor de contas do Google (bloqueador ou rede?)."));
          document.head.appendChild(sc);
        });
      }
      clientIdCache = b.clientId as string;
      return clientIdCache;
    })();
    gisReady.catch(() => {
      gisReady = null;
    });
  }
  return gisReady;
}

/**
 * Abre o seletor de contas do Google. Precisa ser chamado direto no clique,
 * com o script já carregado por warmAccountPicker.
 */
export function chooseAccount(onDone: (email: string | null) => void, onError: (msg: string) => void) {
  const g = (window as GisWindow).google;
  if (!g?.accounts || !clientIdCache) {
    warmAccountPicker()
      .then(() => onError("O seletor de contas acabou de carregar. Clique em “trocar conta” de novo."))
      .catch((e) => onError(e instanceof Error ? e.message : String(e)));
    return;
  }
  const client = g.accounts.oauth2.initTokenClient({
    client_id: clientIdCache,
    scope: `${SCOPE} email`,
    prompt: "select_account",
    callback: async (r) => {
      if (!r.access_token) return onError(r.error_description || r.error || "A conta não foi escolhida.");
      let email: string | null = null;
      try {
        const u = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${r.access_token}` } });
        email = (await u.json()).email ?? null;
      } catch {}
      alt = { token: r.access_token, exp: Date.now() + ((r.expires_in ?? 3600) - 120) * 1000, email };
      onDone(email);
    },
    error_callback: (e) =>
      onError(
        e.type === "popup_failed_to_open"
          ? "O navegador bloqueou a janela de contas. Permita pop-ups para este site e tente de novo."
          : e.type === "popup_closed"
            ? "A janela de contas foi fechada antes de escolher."
            : (e.message ?? e.type),
      ),
  });
  client.requestAccessToken();
}
