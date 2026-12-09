import { test } from "node:test";
import assert from "node:assert/strict";
import { byWhen, isBirthday, isDone, isPendency, statusOf, sameTitleKey } from "../src/lib/tasks.ts";
import { shortDay } from "../src/lib/dates.ts";
import { cutRecurrence, untilBefore } from "../src/lib/recurrence.ts";
import type { Task } from "../src/lib/types.ts";

const base: Task = {
  id: "1", kind: "event", title: "Métodos Estatísticos", description: "", groupId: null,
  date: null, startTime: null, endTime: null, endDate: null, recurrence: "none",
  done: false, doneAt: null, missed: false, howItWent: "", deletedAt: null,
  gcalId: null, gcalEtag: null, gcalCalendarId: null, gcalIcalUid: null, gcalRecurringId: null, gcalEventType: null,
  gcalSyncedAt: null, createdAt: "2025-01-01T00:00:00Z", updatedAt: "2025-01-01T00:00:00Z",
};
// terça, 8/12/2026, 10h
const NOW = new Date(2026, 11, 8, 10, 0).getTime();

test("o que já passou conta como feito", () => {
  const t = { ...base, date: "2025-12-09", startTime: "14:00", endTime: "15:40" };
  assert.equal(isDone(t, NOW), true);
  assert.equal(statusOf(t, NOW), "feito");
  assert.equal(isPendency(t, NOW), false);
});

test("não fiz tira do feito e vira pendência", () => {
  const t = { ...base, date: "2025-12-09", startTime: "14:00", missed: true };
  assert.equal(isDone(t, NOW), false);
  assert.equal(statusOf(t, NOW), "nao_fiz");
  assert.equal(isPendency(t, NOW), true);
});

test("compromisso futuro não é pendência; tarefa futura é", () => {
  const ev = { ...base, date: "2026-12-20", startTime: "09:00" };
  assert.equal(isPendency(ev, NOW), false);
  assert.equal(statusOf(ev, NOW), "agendado");
  assert.equal(isPendency({ ...ev, kind: "task" }, NOW), true);
});

test("hoje só conta como feito depois que termina", () => {
  const t = { ...base, date: "2026-12-08", startTime: "09:00", endTime: "09:50" };
  assert.equal(isDone(t, NOW), true);
  assert.equal(isDone({ ...t, startTime: "11:00", endTime: "12:00" }, NOW), false);
  assert.equal(isDone({ ...t, startTime: null, endTime: null }, NOW), false); // dia inteiro: só amanhã
});

test("data de outro ano mostra o ano", () => {
  const y = new Date().getFullYear();
  assert.match(shortDay(`${y - 1}-12-09`), new RegExp(`/${y - 1}$`));
  assert.doesNotMatch(shortDay(`${y}-03-02`), /\/\d{4}$/);
});

test("nome igual ignora ✓, acento e caixa", () => {
  assert.equal(sameTitleKey("✓ Métodos  Estatísticos"), sameTitleKey("metodos estatisticos"));
});

test("este e os próximos: UNTIL logo antes da ocorrência", () => {
  const lines = ["RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=30", "EXDATE;TZID=America/Sao_Paulo:20260310T140000"];
  const cut = cutRecurrence(lines, { dateTime: "2026-04-07T14:00:00-03:00" }, { dateTime: "2026-03-03T14:00:00-03:00" });
  assert.deepEqual(cut, ["RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20260407T165959Z", lines[1]]);
  // na primeira ocorrência, a série inteira sai
  assert.equal(cutRecurrence(lines, { dateTime: "2026-03-03T14:00:00-03:00" }, { dateTime: "2026-03-03T14:00:00-03:00" }), null);
  // dia inteiro usa data
  assert.equal(untilBefore({ date: "2026-03-01" }), "20260228");
});

test("aniversário: pelo título ou pelo tipo do Google, e vem primeiro no dia", () => {
  assert.equal(isBirthday({ title: "Aniversário do Verissimo", gcalEventType: null }), true);
  assert.equal(isBirthday({ title: "niver da Ana", gcalEventType: null }), true);
  assert.equal(isBirthday({ title: "Verissimo", gcalEventType: "birthday" }), true);
  assert.equal(isBirthday({ title: "Universo", gcalEventType: null }), false);
  const aula = { ...base, id: "a", title: "Aula", date: "2026-12-09", startTime: "08:00" };
  const niver = { ...base, id: "b", title: "Aniversário do Verissimo", date: "2026-12-09" };
  assert.deepEqual([aula, niver].sort(byWhen).map((t) => t.id), ["b", "a"]);
});
