import { format, parseISO, addDays as dfAddDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isWithinInterval } from "date-fns";
import { ptBR } from "date-fns/locale";

export const pad = (n: number) => String(n).padStart(2, "0");

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(): string {
  return ymd(new Date());
}

/** "YYYY-MM-DD" → Date local à meia-noite */
export function fromYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysStr(s: string, n: number): string {
  return ymd(dfAddDays(fromYmd(s), n));
}

export function fmt(d: Date | string, pattern: string): string {
  const date = typeof d === "string" ? (d.length === 10 ? fromYmd(d) : parseISO(d)) : d;
  return format(date, pattern, { locale: ptBR });
}

/** "ter, 08/12"; com o ano quando não é o ano atual: "ter, 09/12/2025" */
export function shortDay(s: string): string {
  const other = s.slice(0, 4) !== String(new Date().getFullYear());
  return fmt(s, other ? "EEE, dd/MM/yyyy" : "EEE, dd/MM").replace(".", "");
}

/** "08/12" ou "09/12/2025" quando não é o ano atual (aceita data ou timestamp ISO) */
export function dayMonth(s: string): string {
  const y = s.length === 10 ? s.slice(0, 4) : String(new Date(s).getFullYear());
  return fmt(s, y !== String(new Date().getFullYear()) ? "dd/MM/yyyy" : "dd/MM");
}

/** "terça-feira, 8 de dezembro de 2026" */
export function longDay(s: string): string {
  const t = fmt(s, "EEEE, d 'de' MMMM 'de' yyyy");
  return t[0].toUpperCase() + t.slice(1);
}

export function timeOf(iso: string): string {
  return fmt(iso, "HH'h'mm");
}

export function weekRange(ref: Date) {
  return { start: startOfWeek(ref, { weekStartsOn: 1 }), end: endOfWeek(ref, { weekStartsOn: 1 }) };
}

export function monthRange(ref: Date) {
  return { start: startOfMonth(ref), end: endOfMonth(ref) };
}

export function inRange(iso: string, r: { start: Date; end: Date }) {
  const d = iso.length === 10 ? fromYmd(iso) : parseISO(iso);
  return isWithinInterval(d, r);
}

/** dia local de um timestamp ISO */
export function dayOfIso(iso: string): string {
  return ymd(parseISO(iso));
}

export function addMinutes(hhmm: string, min: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + min);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

/** relógio de transmissão HH:MM:SS:FF */
export function timecode(d: Date): string {
  const frames = Math.floor(d.getMilliseconds() / (1000 / 30));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}:${pad(frames)}`;
}

export const RECURRENCE_LABEL: Record<string, string> = {
  none: "não repete",
  daily: "todo dia",
  weekdays: "dias úteis",
  weekly: "toda semana",
  monthly: "todo mês",
  yearly: "todo ano",
};

/** próxima data de uma tarefa que repete */
export function nextOccurrence(date: string, rec: string): string {
  const d = fromYmd(date);
  switch (rec) {
    case "daily":
      return addDaysStr(date, 1);
    case "weekdays": {
      let n = dfAddDays(d, 1);
      while (n.getDay() === 0 || n.getDay() === 6) n = dfAddDays(n, 1);
      return ymd(n);
    }
    case "weekly":
      return addDaysStr(date, 7);
    case "monthly": {
      const n = new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
      if (n.getDate() !== d.getDate()) n.setDate(0); // 31 → último dia do mês
      return ymd(n);
    }
    case "yearly":
      return ymd(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()));
    default:
      return date;
  }
}
