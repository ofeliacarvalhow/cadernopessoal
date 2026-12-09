"use client";

// Bloco de notas livre, um texto só, igual em todos os aparelhos.
// - Cada tecla vai primeiro para este aparelho (localStorage): fechar o site ou
//   ficar sem internet não perde nada.
// - Depois de uma pausa na digitação, envia ao Supabase com controle de versão:
//   "grave a versão N+1 só se lá ainda for a N". Se outro aparelho gravou no meio,
//   nada é sobrescrito: a tela mostra os dois textos e você escolhe.

import { create } from "zustand";
import { DEMO } from "./config";
import { errMsg } from "./errors";
import { supabase } from "./supabase";

const KEY = "miravision:notepad:v1";
const SAVE_AFTER_MS = 900;

export type PadState = "carregando" | "salvo" | "salvando" | "offline" | "conflito" | "erro";

export interface PadConflict {
  theirs: string;
  theirVersion: number;
  theirAt: string | null;
}

interface Pad {
  body: string;
  /** versão do servidor em que este texto se baseia */
  base: number;
  /** há mudança daqui que ainda não chegou ao servidor */
  dirty: boolean;
  state: PadState;
  msg: string;
  conflict: PadConflict | null;
  savedAt: string | null;
}

export const useNotepad = create<Pad>(() => ({
  body: "",
  base: 0,
  dirty: false,
  state: "carregando",
  msg: "",
  conflict: null,
  savedAt: null,
}));

interface Row {
  body: string;
  version: number;
  updated_at: string;
}
const COLS = "body,version,updated_at";

const set = (p: Partial<Pad>) => useNotepad.setState(p);
const get = () => useNotepad.getState();

function readLocal(): Partial<Pad> | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}
function writeLocal() {
  const s = get();
  try {
    localStorage.setItem(KEY, JSON.stringify({ body: s.body, base: s.base, dirty: s.dirty, savedAt: s.savedAt, conflict: s.conflict }));
  } catch {}
}

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let pushing = false;

/** começa uma vez por aba: lê o que está neste aparelho e confere o servidor */
export function startNotepad() {
  if (started || typeof window === "undefined") return;
  started = true;
  const l = readLocal();
  if (l) set({ body: l.body ?? "", base: l.base ?? 0, dirty: !!l.dirty, savedAt: l.savedAt ?? null, conflict: l.conflict ?? null });
  if (DEMO) {
    set({ state: "salvo", dirty: false });
    return;
  }
  if (get().conflict) set({ state: "conflito" });
  void refresh();
  window.addEventListener("online", () => void refresh());
  window.addEventListener("offline", () => get().dirty && set({ state: "offline", msg: "" }));
  window.addEventListener("focus", () => void refresh());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refresh();
    // ao sair da aba, tenta mandar o que falta
    else if (get().dirty) void push();
  });
  setInterval(() => document.visibilityState === "visible" && void refresh(), 30_000);
}

/** cada tecla */
export function setBody(body: string) {
  set({ body, dirty: true, state: get().conflict ? "conflito" : online() ? "salvando" : "offline" });
  writeLocal();
  if (DEMO) {
    set({ dirty: false, state: "salvo", savedAt: new Date().toISOString() });
    writeLocal();
    return;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void push(), SAVE_AFTER_MS);
}

async function fetchRow(): Promise<Row | null> {
  const { data, error } = await supabase().from("notepad").select(COLS).maybeSingle();
  if (error) throw error;
  return (data as Row | null) ?? null;
}

function fail(e: unknown) {
  if (!online() || (e instanceof TypeError && /fetch|network/i.test(e.message))) {
    set({ state: "offline", msg: "" });
  } else {
    set({ state: "erro", msg: errMsg(e, "Não consegui salvar no servidor.") });
  }
  clearTimeout(retry);
  retry = setTimeout(() => void refresh(), 15_000);
}

/** compara com o servidor: puxa o texto novo, envia o daqui ou acusa conflito */
export async function refresh() {
  if (DEMO || pushing || get().conflict) return;
  if (!online()) {
    if (get().dirty) set({ state: "offline" });
    return;
  }
  try {
    const row = await fetchRow();
    const cur = get();
    const v = row?.version ?? 0;
    if (cur.dirty) {
      if (v === cur.base) return void (await push());
      if (row && row.body === cur.body) {
        set({ base: v, dirty: false, state: "salvo", savedAt: row.updated_at, msg: "" });
        writeLocal();
        return;
      }
      set({ state: "conflito", conflict: { theirs: row?.body ?? "", theirVersion: v, theirAt: row?.updated_at ?? null } });
      writeLocal();
      return;
    }
    if (row && v !== cur.base) set({ body: row.body, base: v });
    set({ state: "salvo", savedAt: row?.updated_at ?? cur.savedAt, msg: "" });
    writeLocal();
  } catch (e) {
    fail(e);
  }
}

async function push() {
  const s = get();
  if (DEMO || !s.dirty || s.conflict) return;
  if (!online()) return void set({ state: "offline" });
  if (pushing) {
    clearTimeout(timer);
    timer = setTimeout(() => void push(), SAVE_AFTER_MS);
    return;
  }
  pushing = true;
  const { body, base } = s;
  let saved: Row | null = null;
  try {
    const now = new Date().toISOString();
    if (base === 0) {
      const { data: auth } = await supabase().auth.getSession();
      const { data, error } = await supabase()
        .from("notepad")
        .insert({ user_id: auth.session?.user.id, body, version: 1, updated_at: now })
        .select(COLS)
        .maybeSingle();
      // 23505: já existe um texto lá (gravado por outro aparelho)
      if (error && error.code !== "23505") throw error;
      saved = (data as Row | null) ?? null;
    } else {
      const { data, error } = await supabase().from("notepad").update({ body, version: base + 1, updated_at: now }).eq("version", base).select(COLS);
      if (error) throw error;
      saved = ((data ?? [])[0] as Row | undefined) ?? null;
    }
  } catch (e) {
    pushing = false;
    return fail(e);
  }
  pushing = false;
  if (!saved) return void (await refresh()); // outro aparelho gravou no meio: refresh decide
  const cur = get();
  const more = cur.body !== body;
  set({ base: saved.version, dirty: more, state: more ? "salvando" : "salvo", savedAt: saved.updated_at, msg: "" });
  writeLocal();
  if (more) void push();
}

/** depois de um conflito: ficar com o daqui, com o do outro aparelho ou com os dois */
export function resolveConflict(choice: "mine" | "theirs" | "both") {
  const s = get();
  const c = s.conflict;
  if (!c) return;
  if (choice === "theirs") {
    set({ body: c.theirs, base: c.theirVersion, dirty: false, conflict: null, state: "salvo", savedAt: c.theirAt });
    writeLocal();
    return;
  }
  const body = choice === "mine" ? s.body : `${c.theirs.trimEnd()}\n\n──── escrito neste aparelho ────\n${s.body.trimStart()}`;
  set({ body, base: c.theirVersion, dirty: true, conflict: null, state: "salvando" });
  writeLocal();
  void push();
}

export function retryNow() {
  set({ msg: "" });
  void refresh();
}
