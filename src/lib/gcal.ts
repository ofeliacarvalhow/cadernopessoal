"use client";

// Sincronização nos dois sentidos com o Google Agenda (agenda principal).
// Cada item daqui leva o próprio id em extendedProperties.private.hnId, então
// nada é criado duas vezes: antes de inserir, procuramos um evento com esse id.

import { suggestGroup } from "./classifier";
import { addDaysStr, addMinutes, pad, ymd } from "./dates";
import { gfetch, GoogleAuthError } from "./google";
import { blankTask, useStore } from "./store";
import type { Task } from "./types";

const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const DONE = "✓ ";

interface GEvent {
  id: string;
  etag: string;
  status?: string;
  summary?: string;
  description?: string;
  updated?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";

function toGoogle(t: Task) {
  const body: Record<string, unknown> = {
    summary: (t.done ? DONE : "") + t.title,
    description: t.description || "",
    extendedProperties: { private: { hnId: t.id, hnKind: t.kind } },
  };
  const date = t.date!;
  if (!t.startTime) {
    body.start = { date };
    body.end = { date: addDaysStr(t.endDate ?? date, 1) };
  } else {
    let endDate = t.endDate ?? date;
    let endTime = t.endTime ?? addMinutes(t.startTime, 60);
    if (!t.endDate && endTime <= t.startTime) {
      if (t.endTime) endDate = addDaysStr(date, 1); // passa da meia-noite
      else endTime = addMinutes(t.startTime, 30);
    }
    body.start = { dateTime: `${date}T${t.startTime}:00`, timeZone: tz() };
    body.end = { dateTime: `${endDate}T${endTime}:00`, timeZone: tz() };
  }
  return body;
}

function stripHtml(s: string) {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function fromGoogle(ev: GEvent): Partial<Task> {
  let title = ev.summary?.trim() || "(sem título)";
  const done = title.startsWith(DONE.trim());
  if (done) title = title.replace(/^✓\s*/, "");
  const out: Partial<Task> = { title, description: stripHtml(ev.description ?? ""), done };
  if (ev.start?.date) {
    out.date = ev.start.date;
    const last = ev.end?.date ? addDaysStr(ev.end.date, -1) : ev.start.date;
    out.endDate = last > ev.start.date ? last : null;
    out.startTime = null;
    out.endTime = null;
  } else if (ev.start?.dateTime) {
    const s = new Date(ev.start.dateTime);
    const e = ev.end?.dateTime ? new Date(ev.end.dateTime) : new Date(s.getTime() + 3600e3);
    out.date = ymd(s);
    out.startTime = `${pad(s.getHours())}:${pad(s.getMinutes())}`;
    out.endTime = `${pad(e.getHours())}:${pad(e.getMinutes())}`;
    const ed = ymd(e);
    // termina à meia-noite do dia seguinte ou mais tarde: guarda a data final
    out.endDate = ed !== out.date && !(out.endTime === "00:00" && ed === addDaysStr(out.date, 1)) ? ed : null;
    if (out.endTime === "00:00" && !out.endDate) out.endTime = "23:59";
  }
  return out;
}

let running = false;

export async function syncGoogleCalendar(opts: { full?: boolean } = {}): Promise<string> {
  if (running) return "Já está sincronizando.";
  running = true;
  const st = useStore.getState();
  st.setGcalStatus({ state: "syncing", msg: "Sincronizando…" });
  let pulled = 0;
  let pushed = 0;
  let removed = 0;
  try {
    // ───── 1. puxa do Google ─────
    let syncToken = opts.full ? null : useStore.getState().profile.gcalSyncToken;
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;
    let pages = 0;
    for (;;) {
      const q = new URLSearchParams({ singleEvents: "true", showDeleted: "true", maxResults: "250" });
      if (syncToken) q.set("syncToken", syncToken);
      else q.set("timeMin", new Date(Date.now() - 365 * 864e5).toISOString());
      if (pageToken) q.set("pageToken", pageToken);
      const r = await gfetch(`${API}?${q}`);
      if (r.status === 410) {
        // token de sincronização vencido: começa do zero
        syncToken = null;
        pageToken = undefined;
        continue;
      }
      if (!r.ok) throw new Error(`Google Agenda respondeu ${r.status}`);
      const data = (await r.json()) as { items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string };
      for (const ev of data.items ?? []) pulled += applyRemote(ev);
      pageToken = data.nextPageToken;
      nextSyncToken = data.nextSyncToken ?? nextSyncToken;
      if (!pageToken || ++pages > 40) break;
    }

    // ───── 2. envia para o Google ─────
    for (const t of [...useStore.getState().tasks]) {
      const needsDelete = t.gcalId && (t.deletedAt || !t.date);
      if (needsDelete) {
        const r = await gfetch(`${API}/${encodeURIComponent(t.gcalId!)}`, { method: "DELETE" });
        if (!r.ok && r.status !== 404 && r.status !== 410) continue;
        removed++;
        const cleared = { ...t, gcalId: null, gcalEtag: null, gcalSyncedAt: null };
        if (t.deletedAt === new Date(0).toISOString()) {
          useStore.getState().putTaskRaw(cleared);
          useStore.getState().purgeTask(t.id);
        } else useStore.getState().putTaskRaw(cleared);
        continue;
      }
      if (t.deletedAt || !t.date) continue;
      if (t.gcalId && t.gcalSyncedAt === t.updatedAt) continue;

      let ev: GEvent | null = null;
      if (t.gcalId) {
        const r = await gfetch(`${API}/${encodeURIComponent(t.gcalId)}`, { method: "PATCH", body: JSON.stringify(toGoogle(t)) });
        if (r.ok) ev = await r.json();
        else if (r.status !== 404 && r.status !== 410) continue;
      }
      if (!ev) {
        // procura antes de criar, para nunca duplicar
        const q = new URLSearchParams({ privateExtendedProperty: `hnId=${t.id}`, showDeleted: "false", maxResults: "1" });
        const found = await gfetch(`${API}?${q}`);
        const existing = found.ok ? ((await found.json()).items?.[0] as GEvent | undefined) : undefined;
        const r = existing
          ? await gfetch(`${API}/${encodeURIComponent(existing.id)}`, { method: "PATCH", body: JSON.stringify(toGoogle(t)) })
          : await gfetch(API, { method: "POST", body: JSON.stringify(toGoogle(t)) });
        if (!r.ok) continue;
        ev = await r.json();
      }
      pushed++;
      const cur = useStore.getState().tasks.find((x) => x.id === t.id) ?? t;
      useStore.getState().putTaskRaw({ ...cur, gcalId: ev!.id, gcalEtag: ev!.etag, gcalSyncedAt: t.updatedAt });
    }

    const at = new Date().toISOString();
    useStore.getState().updateProfile({ gcalSyncToken: nextSyncToken ?? useStore.getState().profile.gcalSyncToken, gcalLastSync: at });
    const msg = `Recebidos ${pulled} · enviados ${pushed} · removidos ${removed}`;
    useStore.getState().setGcalStatus({ state: "ok", msg });
    return msg;
  } catch (e) {
    const msg = e instanceof GoogleAuthError ? e.message : e instanceof Error ? e.message : String(e);
    useStore.getState().setGcalStatus({ state: "erro", msg });
    throw e;
  } finally {
    running = false;
  }
}

/** aplica um evento do Google; devolve 1 se mudou algo aqui */
function applyRemote(ev: GEvent): number {
  const st = useStore.getState();
  if (ev.eventType && ev.eventType !== "default") return 0; // aniversários, fora do escritório etc.
  const hnId = ev.extendedProperties?.private?.hnId;
  const local = st.tasks.find((t) => (hnId && t.id === hnId) || t.gcalId === ev.id);
  const stamp = new Date().toISOString();

  if (ev.status === "cancelled") {
    if (local && local.gcalId === ev.id && !local.deletedAt) {
      st.putTaskRaw({ ...local, deletedAt: stamp, gcalId: null, gcalEtag: null, gcalSyncedAt: null, updatedAt: stamp });
      return 1;
    }
    return 0;
  }
  if (!ev.start) return 0;

  if (local) {
    if (local.gcalEtag === ev.etag && local.gcalId === ev.id) return 0;
    if (local.deletedAt) return 0; // a lixeira vence: o envio apaga lá
    const dirty = local.gcalSyncedAt !== local.updatedAt;
    if (dirty && ev.updated && Date.parse(ev.updated) < Date.parse(local.updatedAt)) return 0; // a versão daqui é mais nova
    const f = fromGoogle(ev);
    const doneAt = f.done ? (local.done ? local.doneAt : stamp) : null;
    st.putTaskRaw({ ...local, ...f, doneAt, gcalId: ev.id, gcalEtag: ev.etag, updatedAt: stamp, gcalSyncedAt: stamp });
    return 1;
  }

  const f = fromGoogle(ev);
  const sug = suggestGroup(f.title ?? "", st.groups, st.profile.learning);
  st.putTaskRaw(
    blankTask({
      ...(hnId ? { id: hnId } : {}),
      kind: (ev.extendedProperties?.private?.hnKind as Task["kind"]) ?? "event",
      ...f,
      groupId: sug?.groupId ?? null,
      doneAt: f.done ? stamp : null,
      gcalId: ev.id,
      gcalEtag: ev.etag,
      updatedAt: stamp,
      gcalSyncedAt: stamp,
    }),
  );
  return 1;
}

export function disconnectGoogleCalendar() {
  useStore.getState().updateProfile({ gcalSyncToken: null, gcalLastSync: null });
  useStore.getState().setGcalStatus({ state: "off", msg: "" });
}
