"use client";

import { googleToken } from "./google";
import { supabase } from "./supabase";

export interface PickedItem {
  id: string;
  createTime: string | null;
  type: string;
  baseUrl: string;
  mimeType: string;
  filename: string;
}

async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const googleTok = await googleToken();
  const r = await fetch("/api/photos/google", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ action, googleToken: googleTok, ...extra }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? `Falha (${r.status})`);
  return body as T;
}

const secs = (s: string) => Math.max(2, parseFloat(s) || 5);

/**
 * Abre o seletor do Google Fotos numa janela; espera a escolha; devolve os itens.
 * A janela precisa ser aberta no clique (antes de qualquer await) para não ser bloqueada.
 */
export async function pickFromGooglePhotos(win: Window | null, onStatus: (s: string) => void, signal: { cancelled: boolean }): Promise<{ sessionId: string; items: PickedItem[] }> {
  onStatus("abrindo o Google Fotos…");
  const s = await call<{ id: string; pickerUri: string; pollInterval: string }>("create");
  const url = `${s.pickerUri}/autoclose`;
  if (win && !win.closed) win.location.href = url;
  else window.open(url, "_blank");
  onStatus("escolha as fotos na janela do Google Fotos e toque em Concluído");
  const started = Date.now();
  let interval = secs(s.pollInterval);
  for (;;) {
    if (signal.cancelled) {
      await call("delete", { sessionId: s.id }).catch(() => {});
      throw new Error("Cancelado.");
    }
    await new Promise((r) => setTimeout(r, interval * 1000));
    const st = await call<{ mediaItemsSet: boolean; pollInterval: string }>("get", { sessionId: s.id });
    if (st.mediaItemsSet) break;
    interval = secs(st.pollInterval);
    if (Date.now() - started > 15 * 60_000) throw new Error("Tempo esgotado esperando a escolha.");
  }
  onStatus("lendo a seleção…");
  const { items } = await call<{ items: PickedItem[] }>("list", { sessionId: s.id });
  return { sessionId: s.id, items };
}

export async function importPicked(item: PickedItem, photoId: string) {
  return call<{ path: string; thumbPath: string }>("import", { baseUrl: item.baseUrl, photoId });
}

export async function closePickerSession(sessionId: string) {
  await call("delete", { sessionId }).catch(() => {});
}
