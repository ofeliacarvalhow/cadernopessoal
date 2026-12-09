import { addDaysStr, fromYmd, shortDay, todayStr } from "./dates";
import type { Task } from "./types";

export function sortKey(t: Task): string {
  return `${t.date ?? "9999-99-99"} ${t.startTime ?? "99:99"} ${t.createdAt}`;
}

export function byWhen(a: Task, b: Task) {
  return sortKey(a) < sortKey(b) ? -1 : 1;
}

export function pending(tasks: Task[]) {
  return tasks.filter((t) => !t.deletedAt && !t.done).sort(byWhen);
}

export function bucketOf(t: Task, today = todayStr()): string {
  if (!t.date) return "Sem data";
  if (t.date < today) return "Atrasadas";
  if (t.date === today) return "Hoje";
  if (t.date === addDaysStr(today, 1)) return "Amanhã";
  const d = fromYmd(today);
  const endOfWeek = addDaysStr(today, (7 - d.getDay()) % 7);
  if (t.date <= endOfWeek) return "Esta semana";
  return "Mais adiante";
}

export const BUCKET_ORDER = ["Atrasadas", "Hoje", "Amanhã", "Esta semana", "Mais adiante", "Sem data"];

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

/** concluídas num dia (pela data de conclusão) */
export function doneOnDay(tasks: Task[], day: string) {
  return tasks
    .filter((t) => !t.deletedAt && t.done && t.doneAt && localDay(t.doneAt) === day)
    .sort((a, b) => (a.doneAt! < b.doneAt! ? -1 : 1));
}

export function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function hhmm(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
}
