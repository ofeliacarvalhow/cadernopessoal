"use client";

// Duas formas de guardar os dados com a mesma interface:
// - DemoBackend: localStorage + IndexedDB, só neste navegador (sem variáveis de ambiente)
// - SupabaseBackend: banco com RLS e fotos num bucket privado

import { PHOTO_BUCKET } from "./config";
import { supabase } from "./supabase";
import type { DayNote, Group, Photo, Playlist, Profile, Task } from "./types";

export type Table = "groups" | "tasks" | "photos" | "playlists";

export interface Snapshot {
  groups: Group[];
  tasks: Task[];
  notes: DayNote[];
  photos: Photo[];
  playlists: Playlist[];
  profile: Profile | null;
}

export interface Backend {
  load(): Promise<Snapshot>;
  upsert(table: Table, row: Group | Task | Photo | Playlist): Promise<void>;
  remove(table: Table, id: string): Promise<void>;
  /** em lote (centenas de linhas por vez) */
  upsertMany(table: Table, rows: Array<Group | Task | Photo | Playlist>): Promise<void>;
  removeMany(table: Table, ids: string[]): Promise<void>;
  saveNote(note: DayNote): Promise<void>;
  saveProfile(p: Profile): Promise<void>;
  uploadFile(path: string, blob: Blob): Promise<void>;
  removeFiles(paths: string[]): Promise<void>;
  /** endereços para exibir as fotos (assinados por 1h no Supabase) */
  fileUrls(paths: string[]): Promise<Record<string, string>>;
}

// ───────────────────────── conversão camelCase ↔ snake_case ─────────────────────────
const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const toCamel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function rowOut(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) out[toSnake(k)] = v;
  return out;
}
function rowIn<T>(obj: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (k !== "user_id") out[toCamel(k)] = v;
  return out as T;
}

// ───────────────────────── Supabase ─────────────────────────
export class SupabaseBackend implements Backend {
  constructor(private userId: string) {}

  async load(): Promise<Snapshot> {
    const sb = supabase();
    const [g, t, n, p, pl, pr] = await Promise.all([
      sb.from("groups").select("*").order("position"),
      sb.from("tasks").select("*"),
      sb.from("day_notes").select("*"),
      sb.from("photos").select("*").order("date"),
      sb.from("playlists").select("*").order("position"),
      sb.from("profiles").select("*").maybeSingle(),
    ]);
    for (const r of [g, t, n, p, pl, pr]) if (r.error) throw r.error;
    return {
      groups: (g.data ?? []).map((r) => rowIn<Group>(r)),
      tasks: (t.data ?? []).map((r) => rowIn<Task>(r)),
      notes: (n.data ?? []).map((r) => rowIn<DayNote>(r)),
      photos: (p.data ?? []).map((r) => rowIn<Photo>(r)),
      playlists: (pl.data ?? []).map((r) => rowIn<Playlist>(r)),
      profile: pr.data ? rowIn<Profile>(pr.data) : null,
    };
  }

  async upsert(table: Table, row: Group | Task | Photo | Playlist) {
    const { error } = await supabase().from(table).upsert({ ...rowOut(row), user_id: this.userId });
    if (error) throw error;
  }

  async remove(table: Table, id: string) {
    const { error } = await supabase().from(table).delete().eq("id", id);
    if (error) throw error;
  }

  async upsertMany(table: Table, rows: Array<Group | Task | Photo | Playlist>) {
    for (let i = 0; i < rows.length; i += 400) {
      const chunk = rows.slice(i, i + 400).map((r) => ({ ...rowOut(r), user_id: this.userId }));
      const { error } = await supabase().from(table).upsert(chunk);
      if (error) throw error;
    }
  }

  async removeMany(table: Table, ids: string[]) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase().from(table).delete().in("id", ids.slice(i, i + 200));
      if (error) throw error;
    }
  }

  async saveNote(note: DayNote) {
    const { error } = await supabase()
      .from("day_notes")
      .upsert({ ...rowOut(note), user_id: this.userId }, { onConflict: "user_id,date" });
    if (error) throw error;
  }

  async saveProfile(p: Profile) {
    const { error } = await supabase()
      .from("profiles")
      .upsert({ ...rowOut(p), user_id: this.userId, updated_at: new Date().toISOString() });
    if (error) throw error;
  }

  async uploadFile(path: string, blob: Blob) {
    const { error } = await supabase()
      .storage.from(PHOTO_BUCKET)
      .upload(path, blob, { contentType: "image/webp", upsert: true, cacheControl: "3600" });
    if (error) throw error;
  }

  async removeFiles(paths: string[]) {
    if (!paths.length) return;
    const { error } = await supabase().storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw error;
  }

  async fileUrls(paths: string[]) {
    const out: Record<string, string> = {};
    const list = Array.from(new Set(paths.filter(Boolean)));
    for (let i = 0; i < list.length; i += 100) {
      const { data, error } = await supabase()
        .storage.from(PHOTO_BUCKET)
        .createSignedUrls(list.slice(i, i + 100), 3600);
      if (error) throw error;
      for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
    }
    return out;
  }
}

// ───────────────────────── demonstração ─────────────────────────
const LS_KEY = "horario-nobre:demo:v1";
const DB_NAME = "horario-nobre-demo";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const req = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(req ? (req as IDBRequest<T>).result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export class DemoBackend implements Backend {
  private data: Snapshot = { groups: [], tasks: [], notes: [], photos: [], playlists: [], profile: null };
  private urlCache: Record<string, string> = {};

  private flush() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(this.data));
    } catch {
      /* cota cheia: ignora no modo demo */
    }
  }

  async load(): Promise<Snapshot> {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) this.data = { ...this.data, ...JSON.parse(raw) };
    return structuredClone(this.data);
  }

  async upsert(table: Table, row: Group | Task | Photo | Playlist) {
    const list = this.data[table] as Array<{ id: string }>;
    const i = list.findIndex((r) => r.id === row.id);
    if (i >= 0) list[i] = structuredClone(row);
    else list.push(structuredClone(row));
    this.flush();
  }

  async upsertMany(table: Table, rows: Array<Group | Task | Photo | Playlist>) {
    for (const r of rows) await this.upsert(table, r);
  }

  async removeMany(table: Table, ids: string[]) {
    const gone = new Set(ids);
    (this.data[table] as Array<{ id: string }>) = (this.data[table] as Array<{ id: string }>).filter((r) => !gone.has(r.id));
    this.flush();
  }

  async remove(table: Table, id: string) {
    (this.data[table] as Array<{ id: string }>) = (this.data[table] as Array<{ id: string }>).filter((r) => r.id !== id);
    this.flush();
  }

  async saveNote(note: DayNote) {
    this.data.notes = this.data.notes.filter((n) => n.date !== note.date).concat(note);
    this.flush();
  }

  async saveProfile(p: Profile) {
    this.data.profile = structuredClone(p);
    this.flush();
  }

  async uploadFile(path: string, blob: Blob) {
    await idbDo("readwrite", (s) => s.put(blob, path));
    if (this.urlCache[path]) URL.revokeObjectURL(this.urlCache[path]);
    delete this.urlCache[path];
  }

  async removeFiles(paths: string[]) {
    for (const p of paths) await idbDo("readwrite", (s) => s.delete(p));
  }

  async fileUrls(paths: string[]) {
    const out: Record<string, string> = {};
    for (const p of paths) {
      if (!p) continue;
      if (!this.urlCache[p]) {
        const blob = (await idbDo<Blob>("readonly", (s) => s.get(p))) as Blob | undefined;
        if (blob) this.urlCache[p] = URL.createObjectURL(blob);
      }
      if (this.urlCache[p]) out[p] = this.urlCache[p];
    }
    return out;
  }
}
