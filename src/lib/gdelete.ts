"use client";

// Apagar de verdade: daqui e do Google Agenda.
// - vários itens de uma vez;
// - numa série do Google: só este, este e os próximos, ou a série toda;
// - tudo com o mesmo nome, inclusive o que é anterior ao período importado.
// Antes de apagar, monta um plano (quantos, de quais agendas, se dá para editar)
// para a tela mostrar e pedir confirmação.

import { DEMO } from "./config";
import { calendarOf, knownCalendars, listCalendars, syncedCalendars, type GCalendar } from "./gcal";
import { gfetch } from "./google";
import { cutRecurrence } from "./recurrence";
import { useStore } from "./store";
import { isGoogleReadOnly, sameTitleKey } from "./tasks";
import type { Task } from "./types";

const BASE = "https://www.googleapis.com/calendar/v3";
const evUrl = (cal: string, id?: string) => `${BASE}/calendars/${encodeURIComponent(cal)}/events${id ? `/${encodeURIComponent(id)}` : ""}`;

export type DeleteScope = "one" | "following" | "series" | "name";

interface Op {
  cal: string;
  eventId: string;
  /** delete = apaga o evento (ou a série inteira, se for a principal); cut = encurta a série */
  kind: "delete" | "cut";
  recurrence?: string[];
}

export interface DeletePlan {
  scope: DeleteScope;
  title: string;
  ops: Op[];
  /** itens daqui que saem, com a agenda de cada um (null = só daqui) */
  local: Array<{ id: string; cal: string | null }>;
  byCalendar: Array<{ cal: string; name: string; events: number; series: number; writable: boolean | null }>;
  onlyHere: number;
  /** quantos itens aparecem na lista daqui */
  total: number;
  /** aniversários do Google: só leitura, ficam onde estão */
  skippedReadOnly?: number;
}

async function calendarsInfo(): Promise<GCalendar[]> {
  if (DEMO) return [];
  if (knownCalendars.length) return knownCalendars;
  try {
    return await listCalendars();
  } catch {
    return [];
  }
}

function summarize(plan: Omit<DeletePlan, "byCalendar" | "onlyHere" | "total">, cals: GCalendar[], seriesIds: Set<string>): DeletePlan {
  const by = new Map<string, { events: number; series: number }>();
  for (const op of plan.ops) {
    const b = by.get(op.cal) ?? { events: 0, series: 0 };
    if (seriesIds.has(`${op.cal}|${op.eventId}`)) b.series++;
    else b.events++;
    by.set(op.cal, b);
  }
  // itens daqui que estão numa agenda mas não geram operação (ex.: ocorrências de uma série apagada)
  for (const l of plan.local) if (l.cal && !by.has(l.cal)) by.set(l.cal, { events: 0, series: 0 });
  return {
    ...plan,
    byCalendar: [...by.entries()].map(([cal, n]) => {
      const c = cals.find((x) => x.id === cal);
      return { cal, name: c?.summary ?? cal, ...n, writable: c ? c.writable : null };
    }),
    onlyHere: plan.local.filter((l) => !l.cal).length,
    total: plan.local.length,
  };
}

/** monta o plano: nada é apagado aqui */
export async function planDelete(taskIds: string[], scope: DeleteScope): Promise<DeletePlan> {
  const all = useStore.getState().tasks.filter((t) => taskIds.includes(t.id));
  const ro = all.filter((t) => isGoogleReadOnly(t)).map((t) => t.id);
  const plan = await planInner(
    taskIds.filter((id) => !ro.includes(id)),
    scope,
  );
  if (scope === "name") plan.local = plan.local.filter((l) => !isGoogleReadOnly(useStore.getState().tasks.find((t) => t.id === l.id) ?? { gcalEventType: null }));
  plan.total = plan.local.length;
  plan.skippedReadOnly = ro.length;
  return plan;
}

async function planInner(taskIds: string[], scope: DeleteScope): Promise<DeletePlan> {
  const st = useStore.getState();
  const p = st.profile;
  const tasks = st.tasks.filter((t) => taskIds.includes(t.id));
  const cals = await calendarsInfo();
  const calOf = (t: Task) => (t.gcalId ? calendarOf(t, p) : null);
  const ops: Op[] = [];
  const local: DeletePlan["local"] = [];
  const seriesIds = new Set<string>();
  const first = tasks[0];

  if (scope === "one" || !first || (scope !== "name" && !first.gcalRecurringId)) {
    for (const t of tasks) {
      local.push({ id: t.id, cal: calOf(t) });
      if (t.gcalId && !DEMO) ops.push({ cal: calOf(t)!, eventId: t.gcalId, kind: "delete" });
    }
    return summarize({ scope: "one", title: first?.title ?? "", ops, local }, cals, seriesIds);
  }

  if (scope === "series" || scope === "following") {
    const cal = calOf(first)!;
    const rid = first.gcalRecurringId!;
    const sameSeries = st.tasks.filter((t) => t.gcalRecurringId === rid && calOf(t) === cal);
    let kind: Op["kind"] = "delete";
    let recurrence: string[] | undefined;
    let from = "";
    if (scope === "following") {
      from = first.date ?? "";
      const [mr, ir] = await Promise.all([gfetch(evUrl(cal, rid)), gfetch(evUrl(cal, first.gcalId!))]);
      if (!mr.ok || !ir.ok) throw new Error(`Não consegui ler a série no Google (${mr.ok ? ir.status : mr.status}).`);
      const master = await mr.json();
      const inst = await ir.json();
      const cut = cutRecurrence(master.recurrence ?? [], inst.originalStartTime ?? inst.start, master.start);
      if (cut) {
        kind = "cut";
        recurrence = cut;
      }
    }
    ops.push({ cal, eventId: rid, kind, recurrence });
    if (kind === "delete") seriesIds.add(`${cal}|${rid}`);
    for (const t of sameSeries) if (kind === "delete" || (t.date ?? "") >= from) local.push({ id: t.id, cal });
    return summarize({ scope: kind === "delete" ? "series" : "following", title: first.title, ops, local }, cals, seriesIds);
  }

  // ───── tudo com este nome ─────
  const key = sameTitleKey(first.title);
  for (const t of st.tasks) if (!t.deletedAt && sameTitleKey(t.title) === key) local.push({ id: t.id, cal: calOf(t) });
  if (!DEMO) {
    for (const cal of syncedCalendars(p)) {
      const found: Array<{ id: string; recurring: boolean; master?: string }> = [];
      let pageToken = "";
      let pages = 0;
      do {
        // sem limite de datas: acha também o que é anterior ao período importado
        const q = new URLSearchParams({ q: first.title.replace(/^✓\s*/, ""), singleEvents: "false", showDeleted: "false", maxResults: "250" });
        if (pageToken) q.set("pageToken", pageToken);
        const r = await gfetch(`${evUrl(cal)}?${q}`);
        if (!r.ok) throw new Error(r.status === 404 || r.status === 403 ? `Sem acesso à agenda ${cal}.` : `Google Agenda respondeu ${r.status}`);
        const d = await r.json();
        for (const ev of d.items ?? []) {
          if (ev.eventType && ev.eventType !== "default") continue;
          if (sameTitleKey(ev.summary ?? "") !== key) continue;
          found.push({ id: ev.id, recurring: Boolean(ev.recurrence?.length), master: ev.recurringEventId });
        }
        pageToken = d.nextPageToken ?? "";
      } while (pageToken && ++pages < 20);
      const masters = new Set(found.filter((f) => f.recurring).map((f) => f.id));
      for (const f of found) {
        if (f.master && masters.has(f.master)) continue; // exceção de uma série que já vai sair inteira
        ops.push({ cal, eventId: f.id, kind: "delete" });
        if (f.recurring) seriesIds.add(`${cal}|${f.id}`);
      }
    }
  }
  return summarize({ scope: "name", title: first.title, ops, local }, cals, seriesIds);
}

export interface DeleteResult {
  removedHere: number;
  removedThere: number;
  /** agendas que não deixaram apagar */
  blocked: Array<{ cal: string; name: string; n: number; reason: string }>;
}

/** executa o plano confirmado */
export async function runDelete(plan: DeletePlan, onProgress?: (done: number, total: number) => void): Promise<DeleteResult> {
  const failedCals = new Map<string, { n: number; reason: string }>();
  let there = 0;
  let i = 0;
  for (const op of plan.ops) {
    onProgress?.(++i, plan.ops.length);
    if (failedCals.get(op.cal)?.reason === "só leitura") {
      failedCals.get(op.cal)!.n++;
      continue;
    }
    const r =
      op.kind === "cut"
        ? await gfetch(evUrl(op.cal, op.eventId), { method: "PATCH", body: JSON.stringify({ recurrence: op.recurrence }) })
        : await gfetch(evUrl(op.cal, op.eventId), { method: "DELETE" });
    if (r.ok || r.status === 404 || r.status === 410) {
      there++;
      continue;
    }
    const reason = r.status === 403 ? "só leitura" : `erro ${r.status}`;
    const f = failedCals.get(op.cal) ?? { n: 0, reason };
    f.n++;
    failedCals.set(op.cal, f);
  }
  // o que não saiu do Google fica aqui também, para não sumir de um lado só
  const keep = (l: { cal: string | null }) => l.cal !== null && failedCals.has(l.cal);
  const ids = plan.local.filter((l) => !keep(l)).map((l) => l.id);
  useStore.getState().dropLocal(ids);
  const names = new Map(plan.byCalendar.map((b) => [b.cal, b.name]));
  return {
    removedHere: ids.length,
    removedThere: there,
    blocked: [...failedCals.entries()].map(([cal, f]) => ({ cal, name: names.get(cal) ?? cal, ...f })),
  };
}
