import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTask } from "../src/lib/parser.ts";
import { suggestGroup, learnChoice } from "../src/lib/classifier.ts";

// terça-feira, 8 de dezembro de 2026, 10h
const NOW = new Date(2026, 11, 8, 10, 0);

test("exemplo do enunciado", () => {
  const r = parseTask("gravar entrevista sexta das 14 às 16h", NOW);
  assert.equal(r.title, "Gravar entrevista");
  assert.equal(r.date, "2026-12-11");
  assert.equal(r.startTime, "14:00");
  assert.equal(r.endTime, "16:00");
});

test("amanhã com hora e minutos", () => {
  const r = parseTask("reunião de pauta amanhã 9h30", NOW);
  assert.equal(r.title, "Reunião de pauta");
  assert.equal(r.date, "2026-12-09");
  assert.equal(r.startTime, "09:30");
});

test("dia do mês e mês por extenso", () => {
  assert.equal(parseTask("dentista dia 15 às 10h", NOW).date, "2026-12-15");
  assert.equal(parseTask("dentista dia 3", NOW).date, "2027-01-03");
  const r = parseTask("entregar artigo 20 de janeiro", NOW);
  assert.equal(r.date, "2027-01-20");
  assert.equal(r.title, "Entregar artigo");
});

test("data com barra", () => {
  const r = parseTask("fechamento do jornal 12/12", NOW);
  assert.equal(r.date, "2026-12-12");
  assert.equal(r.title, "Fechamento do jornal");
});

test("faixa com hífen e duração", () => {
  const a = parseTask("edição 14h-16h30 quinta", NOW);
  assert.equal(a.startTime, "14:00");
  assert.equal(a.endTime, "16:30");
  assert.equal(a.date, "2026-12-10");
  const b = parseTask("podcast hoje às 15h por 2 horas", NOW);
  assert.equal(b.startTime, "15:00");
  assert.equal(b.endTime, "17:00");
  assert.equal(b.title, "Podcast");
});

test("repetição", () => {
  const a = parseTask("academia toda segunda 7h", NOW);
  assert.equal(a.recurrence, "weekly");
  assert.equal(a.date, "2026-12-14");
  assert.equal(a.startTime, "07:00");
  assert.equal(a.title, "Academia");
  assert.equal(parseTask("tomar remédio todo dia 8h", NOW).recurrence, "daily");
  assert.equal(parseTask("pagar aluguel todo mês dia 5", NOW).recurrence, "monthly");
});

test("próxima semana e sem data", () => {
  assert.equal(parseTask("ligar pra fonte semana que vem", NOW).date, "2026-12-14");
  assert.equal(parseTask("próxima terça revisar texto", NOW).date, "2026-12-15");
  assert.equal(parseTask("terça revisar texto", NOW).date, "2026-12-08");
  const r = parseTask("ler o livro do Bourdieu", NOW);
  assert.equal(r.date, null);
  assert.equal(r.title, "Ler o livro do Bourdieu");
});

test("hora que já passou vai para amanhã", () => {
  assert.equal(parseTask("café às 8h", NOW).date, "2026-12-09");
  assert.equal(parseTask("café às 3 da tarde", NOW).startTime, "15:00");
});

test("classificador sugere e aprende", () => {
  const groups = [
    { id: "g1", name: "Gravação" },
    { id: "g2", name: "Estudo" },
    { id: "g3", name: "Social" },
  ];
  assert.equal(suggestGroup("gravar entrevista", groups, {})?.groupId, "g1");
  assert.equal(suggestGroup("prova de cálculo", groups, {})?.groupId, "g2");
  assert.equal(suggestGroup("xpto qwerty", groups, {}), null);
  // corrige: "cinema" do Veterano vai para Gravação, não Social
  let learn = {};
  for (let i = 0; i < 2; i++) learn = learnChoice(learn, "cinema do veterano", "g1", "g3");
  assert.equal(suggestGroup("cinema do veterano", groups, learn)?.groupId, "g1");
  // aprende palavra nova
  learn = learnChoice(learn, "xpto qwerty", "g2", null);
  assert.equal(suggestGroup("xpto", groups, learn)?.groupId, "g2");
});
