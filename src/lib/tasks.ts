import { addDaysStr, fromYmd, shortDay, todayStr } from "./dates.ts";
import type { Task } from "./types";

// ───────── regras de "feito" ─────────
// O que já passou conta como feito, a não ser que esteja marcado "não fiz".
// Essa regra vale só aqui dentro: nada disso é escrito no Google Agenda.

/** momento em que o item termina (ms); null quando não tem data */
export function endMs(t: Task): number | null {
  if (!t.date) return null;
  const day = t.endDate ?? t.date;
  const time = t.endTime ?? t.startTime;
  if (time) {
    const [h, m] = time.split(":").map(Number);
    const d = fromYmd(day);
    // termina "antes" de começar: passou da meia-noite
    if (!t.endDate && t.endTime && t.startTime && t.endTime <= t.startTime) d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  // dia inteiro: termina à meia-noite do dia seguinte
  return fromYmd(addDaysStr(day, 1)).getTime();
}

export const isPast = (t: Task, now = Date.now()) => {
  const e = endMs(t);
  return e !== null && e <= now;
};

/** feito à mão, ou já passou sem "não fiz" */
export const isDone = (t: Task, now = Date.now()) => t.done || (!t.missed && isPast(t, now));

/** quando foi ao ar: a hora marcada à mão ou o fim do item */
export function doneTime(t: Task): string | null {
  if (t.done) return t.doneAt;
  if (t.missed) return null;
  const e = endMs(t);
  return e === null ? null : new Date(e).toISOString();
}

export type Status = "feito" | "nao_fiz" | "pendente" | "agendado";

export function statusOf(t: Task, now = Date.now()): Status {
  if (t.missed && !t.done) return "nao_fiz";
  if (isDone(t, now)) return "feito";
  return t.kind === "event" ? "agendado" : "pendente";
}

/** pendências: tarefas que ainda não foram feitas e o que ficou como "não fiz" (compromisso futuro não é pendência) */
export const isPendency = (t: Task, now = Date.now()) => {
  if (t.deletedAt) return false;
  const s = statusOf(t, now);
  return s === "nao_fiz" || s === "pendente";
};

/** em pauta: tudo que ainda não foi ao ar (tarefas, compromissos futuros e "não fiz") */
export const isOnAgenda = (t: Task, now = Date.now()) => !t.deletedAt && !isDone(t, now);

// ───────── ordem e grupos ─────────
export function sortKey(t: Task): string {
  // no mesmo dia, aniversário vem antes de tudo
  return `${t.date ?? "9999-99-99"} ${isBirthday(t) ? "00" : "01"} ${t.startTime ?? "99:99"} ${t.createdAt}`;
}

// ───────── aniversários ─────────
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
/** aniversário: tipo "birthday" do Google ou "aniversário"/"niver" no título */
export const isBirthday = (t: Pick<Task, "title" | "gcalEventType">) =>
  t.gcalEventType === "birthday" || /(^|[^a-z])(aniversario|niver)([^a-z]|$)/.test(fold(t.title ?? ""));
export const isBirthdayGroup = (g: { name: string } | null | undefined) => !!g && fold(g.name).trim() === "aniversario";
/** só leitura no Google: aniversários nativos não podem ser editados nem apagados pela API */
export const isGoogleReadOnly = (t: Pick<Task, "gcalEventType">) => !!t.gcalEventType && t.gcalEventType !== "default";

export function byWhen(a: Task, b: Task) {
  return sortKey(a) < sortKey(b) ? -1 : 1;
}

/** pendências em ordem */
export function pending(tasks: Task[], now = Date.now()) {
  return tasks.filter((t) => isPendency(t, now)).sort(byWhen);
}

export function bucketOf(t: Task, today = todayStr()): string {
  if (t.missed && !t.done) return "Não fiz";
  if (!t.date) return "Sem data";
  if (t.date < today) return "Ainda em curso";
  if (t.date === today) return "Hoje";
  if (t.date === addDaysStr(today, 1)) return "Amanhã";
  const d = fromYmd(today);
  const endOfWeek = addDaysStr(today, (7 - d.getDay()) % 7);
  if (t.date <= endOfWeek) return "Esta semana";
  if (t.date <= addDaysStr(today, 31)) return "Próximas semanas";
  return "Mais adiante";
}

export const BUCKET_ORDER = ["Não fiz", "Ainda em curso", "Hoje", "Amanhã", "Esta semana", "Próximas semanas", "Mais adiante", "Sem data"];

export function whenLabel(t: Task, today = todayStr()): string {
  const parts: string[] = [];
  if (t.date) {
    if (t.date === today) parts.push("hoje");
    else if (t.date === addDaysStr(today, 1)) parts.push("amanhã");
    else if (t.date === addDaysStr(today, -1)) parts.push("ontem");
    else parts.push(shortDay(t.date));
    if (t.endDate && t.endDate !== t.date) parts.push(`até ${shortDay(t.endDate)}`);
  }
  if (t.startTime) parts.push(t.endTime ? `${t.startTime.replace(":", "h")}–${t.endTime.replace(":", "h")}` : t.startTime.replace(":", "h"));
  return parts.join(" · ");
}

/** tarefas e compromissos que acontecem num dia */
export function onDay(tasks: Task[], day: string) {
  return tasks
    .filter((t) => !t.deletedAt && t.date && t.date <= day && (t.endDate ?? t.date) >= day)
    .sort(byWhen);
}

/** o que foi ao ar num dia (pela hora em que foi feito ou terminou) */
export function doneOnDay(tasks: Task[], day: string, now = Date.now()) {
  return tasks
    .filter((t) => {
      if (t.deletedAt || !isDone(t, now)) return false;
      const at = doneTime(t);
      return at !== null && localDay(at) === day;
    })
    .sort((a, b) => (doneTime(a)! < doneTime(b)! ? -1 : 1));
}

export function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function hhmm(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
}

/** título comparável: sem "✓", sem acento, sem caixa e sem espaços sobrando */
export function sameTitleKey(s: string) {
  return s
    .replace(/^✓\s*/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
