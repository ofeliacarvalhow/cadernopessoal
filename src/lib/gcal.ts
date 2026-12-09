"use client";

// Sincronização nos dois sentidos com o Google Agenda, em uma ou várias agendas.
// A agenda de outra conta entra quando é compartilhada com a conta do login
// ("Fazer alterações nos eventos"). Nada é criado duas vezes:
// - cada item daqui leva o próprio id em extendedProperties.private.hnId, e
//   antes de inserir procuramos um evento com esse id;
// - um mesmo evento visto em duas agendas (convite) entra uma vez só, pelo iCalUID.

import { errMsg } from "@/lib/errors";
import { suggestGroup } from "./classifier";
import { addDaysStr, addMinutes, fromYmd, pad, ymd } from "./dates";
import { gfetch, GoogleAuthError, useGoogleLink } from "./google";
import { blankTask, useStore } from "./store";
import { isGoogleReadOnly } from "./tasks";
import type { Profile, Task } from "./types";

const BASE = "https://www.googleapis.com/calendar/v3";
const DONE = "✓ ";

const evUrl = (cal: string, id?: string) =>
  `${BASE}/calendars/${encodeURIComponent(cal)}/events${id ? `/${encodeURIComponent(id)}` : ""}`;

interface GEvent {
  id: string;
  etag: string;
  iCalUID?: string;
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string };
  recurrence?: string[];
  status?: string;
  summary?: string;
  description?: string;
  updated?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
}

export interface GCalendar {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
  color: string;
  writable: boolean;
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";

// ───────── qual agenda é qual ─────────
const real = (cal: string | null | undefined, p: Profile) => (!cal || cal === "primary" ? (p.gcalPrimaryId ?? "primary") : cal);

export function syncedCalendars(p: Profile): string[] {
  const list = p.gcalCalendars?.length ? p.gcalCalendars : ["primary"];
  return Array.from(new Set(list.map((c) => real(c, p))));
}

export function defaultCalendar(p: Profile): string {
  const list = syncedCalendars(p);
  const d = real(p.gcalDefault, p);
  return list.includes(d) ? d : list[0];
}

export const calendarOf = (t: Task, p: Profile) => real(t.gcalCalendarId, p);

/** lista as agendas que a conta do login enxerga (inclusive as compartilhadas por outra conta) */
export async function listCalendars(): Promise<GCalendar[]> {
  const out: GCalendar[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ minAccessRole: "reader", maxResults: "250" });
    if (pageToken) q.set("pageToken", pageToken);
    const r = await gfetch(`${BASE}/users/me/calendarList?${q}`);
    if (r.status === 403 || r.status === 401) {
      throw new GoogleAuthError("Falta a permissão para ver a lista de agendas. Clique em Reconectar Google e autorize.", true);
    }
    if (!r.ok) throw new Error(`Google Agenda respondeu ${r.status}`);
    const d = await r.json();
    for (const c of d.items ?? []) {
      out.push({
        id: c.id,
        summary: c.summaryOverride ?? c.summary ?? c.id,
        primary: Boolean(c.primary),
        accessRole: c.accessRole,
        color: c.backgroundColor ?? "#3d7bff",
        writable: c.accessRole === "owner" || c.accessRole === "writer",
      });
    }
    pageToken = d.nextPageToken ?? "";
  } while (pageToken);

  // troca o apelido "primary" pelo id real da agenda principal, uma vez
  const primary = out.find((c) => c.primary);
  const st = useStore.getState();
  const p = st.profile;
  if (primary && p.gcalPrimaryId !== primary.id) {
    const swap = (c: string) => (c === "primary" ? primary.id : c);
    const tokens: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.gcalSyncTokens ?? {})) tokens[swap(k)] = v;
    st.updateProfile({
      gcalPrimaryId: primary.id,
      gcalCalendars: Array.from(new Set((p.gcalCalendars ?? []).map(swap))),
      gcalDefault: p.gcalDefault ? swap(p.gcalDefault) : p.gcalDefault,
      gcalSyncTokens: tokens,
    });
  }
  knownCalendars = out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.summary.localeCompare(b.summary));
  return knownCalendars;
}

/** última lista lida, para mostrar nomes na ficha */
export let knownCalendars: GCalendar[] = [];

// ───────── conversão ─────────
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

// ───────── sincronização ─────────
let running = false;

/** quanto do Google entra: um ano para trás e uns 12 meses para a frente */
const PAST_DAYS = 365;
const FUTURE_DAYS = 365;
export const horizonDate = (now = new Date()) => ymd(new Date(now.getTime() + FUTURE_DAYS * 864e5));

async function pullCalendar(cal: string, token: string | null, window?: { min: string; max: string }): Promise<{ events: GEvent[]; next: string | null }> {
  const events: GEvent[] = [];
  let syncToken = window ? null : token;
  let pageToken: string | undefined;
  let next: string | null = null;
  let pages = 0;
  for (;;) {
    const q = new URLSearchParams({ singleEvents: "true", showDeleted: "true", maxResults: "250" });
    if (syncToken) q.set("syncToken", syncToken);
    else {
      // com syncToken o Google não aceita limites de data; sem ele, limita os dois lados
      q.set("timeMin", window?.min ?? new Date(Date.now() - PAST_DAYS * 864e5).toISOString());
      q.set("timeMax", window?.max ?? new Date(Date.now() + FUTURE_DAYS * 864e5).toISOString());
      if (window) q.set("showDeleted", "false");
    }
    if (pageToken) q.set("pageToken", pageToken);
    const r = await gfetch(`${evUrl(cal)}?${q}`);
    if (r.status === 410) {
      // token de sincronização vencido: começa do zero nesta agenda
      syncToken = null;
      pageToken = undefined;
      events.length = 0;
      continue;
    }
    if (r.status === 404 || r.status === 403) throw new Error(`Sem acesso à agenda ${cal}. Ela ainda está compartilhada com esta conta?`);
    if (!r.ok) throw new Error(`Google Agenda respondeu ${r.status}`);
    const data = (await r.json()) as { items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string };
    events.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
    next = data.nextSyncToken ?? next;
    if (!pageToken || ++pages > 60) break;
  }
  return { events, next };
}

export async function syncGoogleCalendar(opts: { full?: boolean } = {}): Promise<string> {
  if (running) return "Já está sincronizando.";
  running = true;
  useStore.getState().setGcalStatus({ state: "syncing", msg: "Sincronizando…" });
  let pulled = 0;
  let pushed = 0;
  let removed = 0;
  let readOnly = 0;
  try {
    const p0 = useStore.getState().profile;
    const cals = syncedCalendars(p0);
    const tokens: Record<string, string> = {};
    const horizon = horizonDate();

    // ───── 1. puxa de todas as agendas ─────
    const all: Array<{ ev: GEvent; cal: string }> = [];
    for (const cal of cals) {
      const legacy = cal === real("primary", p0) ? p0.gcalSyncToken : null;
      const prev = opts.full ? null : (p0.gcalSyncTokens?.[cal] ?? legacy ?? null);
      const { events, next } = await pullCalendar(cal, prev);
      for (const ev of events) all.push({ ev, cal });
      if (next) tokens[cal] = next;
      // o limite de 12 meses andou: busca a faixa nova, que o token incremental não traz
      const old = p0.gcalHorizon;
      if (prev && old && old < horizon) {
        const w = await pullCalendar(cal, null, { min: fromYmd(old).toISOString(), max: fromYmd(horizon).toISOString() });
        for (const ev of w.events) all.push({ ev, cal });
      }
    }
    // eventos vivos primeiro: um evento movido de uma agenda para outra aparece
    // como cancelado na antiga e não pode ir para a lixeira por isso
    all.sort((a, b) => Number(a.ev.status === "cancelled") - Number(b.ev.status === "cancelled"));
    pulled = applyRemoteBatch(all, horizon);

    // itens importados além dos 12 meses saem só daqui (nada muda no Google)
    const far = useStore
      .getState()
      .tasks.filter((t) => t.gcalId && t.date && t.date > horizon && t.gcalSyncedAt === t.updatedAt && !t.deletedAt)
      .map((t) => t.id);
    useStore.getState().dropLocal(far);

    // ───── 2. envia para o Google ─────
    const done: Task[] = [];
    for (const t of [...useStore.getState().tasks]) {
      const p = useStore.getState().profile;
      const cal = t.gcalId ? calendarOf(t, p) : real(t.gcalCalendarId ?? defaultCalendar(p), p);
      // aniversário do Google: só leitura, nada daqui vai para lá
      if (isGoogleReadOnly(t)) continue;
      const needsDelete = t.gcalId && (t.deletedAt || !t.date);
      if (needsDelete) {
        const r = await gfetch(evUrl(cal, t.gcalId!), { method: "DELETE" });
        if (r.status === 403) {
          readOnly++;
          continue;
        }
        if (!r.ok && r.status !== 404 && r.status !== 410) continue;
        removed++;
        const cleared = { ...t, gcalId: null, gcalEtag: null, gcalSyncedAt: null };
        useStore.getState().putTaskRaw(cleared);
        if (t.deletedAt === new Date(0).toISOString()) useStore.getState().purgeTask(t.id);
        continue;
      }
      if (t.deletedAt || !t.date) continue;
      if (t.gcalId && t.gcalSyncedAt === t.updatedAt) continue;

      let ev: GEvent | null = null;
      if (t.gcalId) {
        const r = await gfetch(evUrl(cal, t.gcalId), { method: "PATCH", body: JSON.stringify(toGoogle(t)) });
        if (r.status === 403) {
          readOnly++;
          continue;
        }
        if (r.ok) ev = await r.json();
        else if (r.status !== 404 && r.status !== 410) continue;
      }
      if (!ev) {
        // procura antes de criar, para nunca duplicar
        const q = new URLSearchParams({ privateExtendedProperty: `hnId=${t.id}`, showDeleted: "false", maxResults: "1" });
        const found = await gfetch(`${evUrl(cal)}?${q}`);
        const existing = found.ok ? ((await found.json()).items?.[0] as GEvent | undefined) : undefined;
        const r = existing
          ? await gfetch(evUrl(cal, existing.id), { method: "PATCH", body: JSON.stringify(toGoogle(t)) })
          : await gfetch(evUrl(cal), { method: "POST", body: JSON.stringify(toGoogle(t)) });
        if (r.status === 403) {
          readOnly++;
          continue;
        }
        if (!r.ok) continue;
        ev = await r.json();
      }
      pushed++;
      const cur = useStore.getState().tasks.find((x) => x.id === t.id) ?? t;
      done.push({
        ...cur,
        gcalId: ev!.id,
        gcalEtag: ev!.etag,
        gcalCalendarId: cal,
        gcalIcalUid: ev!.iCalUID ?? cur.gcalIcalUid,
        gcalRecurringId: ev!.recurringEventId ?? cur.gcalRecurringId,
        gcalSyncedAt: t.updatedAt,
      });
    }
    useStore.getState().putTasksRaw(done);

    const at = new Date().toISOString();
    useStore.getState().updateProfile({ gcalSyncTokens: tokens, gcalSyncToken: null, gcalLastSync: at, gcalHorizon: horizon });
    let msg = `${cals.length} agenda${cals.length > 1 ? "s" : ""} · recebidos ${pulled} · enviados ${pushed} · removidos ${removed}`;
    if (readOnly) msg += ` · ${readOnly} sem permissão de edição`;
    useStore.getState().setGcalStatus({ state: "ok", msg });
    return msg;
  } catch (e) {
    const msg = errMsg(e);
    useStore.getState().setGcalStatus({ state: "erro", msg });
    if (e instanceof GoogleAuthError && e.needsReconnect) useGoogleLink.setState({ state: "reconnect", msg, code: null });
    throw e;
  } finally {
    running = false;
  }
}

/** aplica os eventos do Google de uma vez; devolve quantos mudaram algo aqui */
function applyRemoteBatch(list: Array<{ ev: GEvent; cal: string }>, horizon: string): number {
  const st = useStore.getState();
  const p = st.profile;
  const stamp = new Date().toISOString();
  // índices para não varrer a lista inteira a cada evento
  const cur = new Map(st.tasks.map((t) => [t.id, t]));
  const key = (id: string, cal: string) => `${cal}|${id}`;
  const byG = new Map<string, string>();
  const byIcal = new Map<string, Array<{ id: string; cal: string }>>();
  const index = (t: Task) => {
    if (t.gcalId) byG.set(key(t.gcalId, calendarOf(t, p)), t.id);
    if (t.gcalIcalUid && !t.deletedAt) byIcal.set(t.gcalIcalUid, [...(byIcal.get(t.gcalIcalUid) ?? []), { id: t.id, cal: calendarOf(t, p) }]);
  };
  st.tasks.forEach(index);
  const changed = new Map<string, Task>();
  const put = (t: Task) => {
    cur.set(t.id, t);
    changed.set(t.id, t);
    index(t);
  };

  for (const { ev, cal } of list) {
    // aniversários do Google entram (só leitura); fora do escritório, foco etc. ficam de fora
    if (ev.eventType && ev.eventType !== "default" && ev.eventType !== "birthday") continue;
    const evType = ev.eventType && ev.eventType !== "default" ? ev.eventType : null;
    const hnId = ev.extendedProperties?.private?.hnId;
    const gid = byG.get(key(ev.id, cal));
    const local = (hnId && cur.get(hnId)) || (gid ? cur.get(gid) : undefined);
    const here = (t: Task) => t.gcalId === ev.id && calendarOf(t, p) === cal;

    if (ev.status === "cancelled") {
      if (local && here(local) && !local.deletedAt) put({ ...local, deletedAt: stamp, gcalId: null, gcalEtag: null, gcalSyncedAt: null, updatedAt: stamp });
      continue;
    }
    if (!ev.start) continue;

    if (local) {
      if (local.gcalEtag === ev.etag && here(local)) continue;
      if (local.deletedAt) continue; // a lixeira vence: o envio apaga lá
      const dirty = local.gcalSyncedAt !== local.updatedAt;
      if (dirty && ev.updated && Date.parse(ev.updated) < Date.parse(local.updatedAt)) continue; // a versão daqui é mais nova
      const f = fromGoogle(ev);
      const doneAt = f.done ? (local.done ? local.doneAt : stamp) : null;
      put({
        ...local,
        ...f,
        doneAt,
        gcalId: ev.id,
        gcalEtag: ev.etag,
        gcalCalendarId: cal,
        gcalIcalUid: ev.iCalUID ?? local.gcalIcalUid,
        gcalRecurringId: ev.recurringEventId ?? local.gcalRecurringId ?? null,
        gcalEventType: evType,
        updatedAt: stamp,
        gcalSyncedAt: stamp,
      });
      continue;
    }

    const f = fromGoogle(ev);
    // além dos 12 meses não entra (o limite anda sozinho com o tempo)
    if (f.date && f.date > horizon) continue;
    // o mesmo evento já veio por outra agenda (por exemplo, um convite entre as duas contas)
    if (ev.iCalUID && (byIcal.get(ev.iCalUID) ?? []).some((x) => x.cal !== cal && !cur.get(x.id)?.deletedAt)) {
      // ocorrências de uma série têm o mesmo iCalUID: compara também o dia
      const same = (byIcal.get(ev.iCalUID) ?? []).some((x) => x.cal !== cal && cur.get(x.id)?.date === f.date);
      if (same || !ev.recurringEventId) continue;
    }

    const sug = suggestGroup(f.title ?? "", st.groups, st.profile.learning);
    put(
      blankTask({
        ...(hnId ? { id: hnId } : {}),
        kind: (ev.extendedProperties?.private?.hnKind as Task["kind"]) ?? "event",
        ...f,
        groupId: sug?.groupId ?? null,
        doneAt: f.done ? stamp : null,
        gcalId: ev.id,
        gcalEtag: ev.etag,
        gcalCalendarId: cal,
        gcalIcalUid: ev.iCalUID ?? null,
        gcalRecurringId: ev.recurringEventId ?? null,
        gcalEventType: evType,
        updatedAt: stamp,
        gcalSyncedAt: stamp,
      }),
    );
  }
  st.putTasksRaw([...changed.values()]);
  return changed.size;
}

/** muda um item de agenda (ex.: da conta principal para a secundária) */
export async function moveToCalendar(taskId: string, to: string) {
  const st = useStore.getState();
  const t = st.tasks.find((x) => x.id === taskId);
  if (!t) return;
  const from = calendarOf(t, st.profile);
  if (from === to) return;
  if (!t.gcalId) {
    st.updateTask(taskId, { gcalCalendarId: to });
    return;
  }
  let r = await gfetch(`${evUrl(from, t.gcalId)}/move?destination=${encodeURIComponent(to)}`, { method: "POST" });
  if (!r.ok) {
    // entre contas diferentes o Google às vezes recusa o "mover": cria lá e apaga daqui
    r = await gfetch(evUrl(to), { method: "POST", body: JSON.stringify(toGoogle(t)) });
    if (!r.ok) throw new Error(r.status === 403 ? "Sem permissão de edição na agenda de destino." : `Google Agenda respondeu ${r.status}`);
    await gfetch(evUrl(from, t.gcalId), { method: "DELETE" });
  }
  const ev = (await r.json()) as GEvent;
  const cur = useStore.getState().tasks.find((x) => x.id === taskId) ?? t;
  useStore.getState().putTaskRaw({ ...cur, gcalId: ev.id, gcalEtag: ev.etag, gcalCalendarId: to });
}

export function disconnectGoogleCalendar() {
  useStore.getState().updateProfile({ gcalSyncToken: null, gcalSyncTokens: {}, gcalLastSync: null });
  useStore.getState().setGcalStatus({ state: "off", msg: "" });
}
