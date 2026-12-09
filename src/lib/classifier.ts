// Sugere um grupo para a tarefa a partir das palavras do título.
// Começa com listas de palavras por nome de grupo e aprende com cada escolha/correção.
// Tudo local, sem API de IA.

import { fold } from "./parser.ts";

export interface LearnState {
  counts?: Record<string, Record<string, number>>;
}

export interface GroupLike {
  id: string;
  name: string;
}

const STOP = new Set(
  "de da do das dos para pra pro com sem uma uns umas que por pelo pela nos nas num numa sobre ate entre como mais muito meu minha meus minhas seu sua the and and pra ao aos".split(" "),
);

/** sementes: nome do grupo (sem acento) → palavras típicas */
const SEEDS: Record<string, string[]> = {
  gravacao: ["gravar", "gravacao", "entrevista", "camera", "filmar", "filmagem", "podcast", "video", "audio", "estudio", "microfone", "take", "cena", "roteiro", "decupar", "decupagem", "edicao", "editar", "montagem", "corte", "luz", "set", "claquete", "externa", "cobertura"],
  producao: ["produzir", "producao", "roteiro", "pre", "orcamento", "locacao", "equipe", "convidado", "agendar", "reserva", "briefing", "pauta", "cronograma", "evento"],
  redacao: ["materia", "texto", "revisar", "revisao", "pauta", "apurar", "apuracao", "fonte", "jornal", "veterano", "publicar", "publicacao", "edicao", "reportagem", "nota", "manchete", "lead", "artigo", "coluna", "fechamento", "reuniao"],
  jornal: ["materia", "texto", "revisar", "pauta", "apurar", "fonte", "veterano", "publicar", "reportagem", "edicao", "fechamento"],
  trabalho: ["reuniao", "relatorio", "email", "cliente", "entregar", "entrega", "prazo", "apresentacao", "planilha", "projeto", "call", "proposta", "contrato", "freela", "midia", "lab"],
  estudo: ["prova", "aula", "estudar", "estudo", "ler", "leitura", "faculdade", "seminario", "trabalho", "artigo", "resumo", "fichamento", "tcc", "disciplina", "professor", "fgv", "cpdoc", "exercicio", "lista", "monografia", "biblioteca", "curso"],
  faculdade: ["prova", "aula", "estudar", "seminario", "leitura", "fichamento", "tcc", "disciplina", "professor", "fgv", "cpdoc"],
  pessoal: ["ligar", "mae", "pai", "vo", "familia", "aniversario", "niver", "presente", "cabelo", "unha", "documento", "banco", "passaporte"],
  saude: ["medico", "medica", "dentista", "consulta", "exame", "academia", "treino", "correr", "remedio", "terapia", "psicologa", "yoga", "pilates", "vacina", "farmacia"],
  casa: ["limpar", "lavar", "louca", "roupa", "arrumar", "mercado", "compras", "faxina", "cozinhar", "plantas", "regar", "lixo", "conserto"],
  financas: ["pagar", "conta", "boleto", "fatura", "aluguel", "imposto", "pix", "transferir", "salario", "orcamento", "cartao", "reembolso"],
  social: ["festa", "show", "cinema", "bar", "encontro", "jantar", "almoco", "cafe", "role", "aniversario", "viagem", "amigos", "amiga", "amigo", "filme", "teatro", "exposicao"],
  compras: ["comprar", "compra", "loja", "pedido", "encomenda", "mercado", "presente"],
  burocracia: ["documento", "cartorio", "rg", "cpf", "passaporte", "formulario", "matricula", "inscricao", "protocolo", "certidao", "renovar"],
};

export function stem(word: string): string {
  return word.length > 6 ? word.slice(0, 6) : word;
}

export function tokens(text: string): string[] {
  return fold(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

function seedFor(name: string): Set<string> {
  const key = fold(name).replace(/[^a-z]/g, "");
  const set = new Set<string>();
  for (const [k, words] of Object.entries(SEEDS)) {
    if (key === k || key.startsWith(k) || k.startsWith(key)) words.forEach((w) => set.add(stem(w)));
  }
  // o próprio nome do grupo também conta como palavra
  if (key.length >= 3) set.add(stem(key));
  return set;
}

export interface Suggestion {
  groupId: string;
  score: number;
  /** palavra que mais pesou */
  because: string;
}

export function suggestGroup(title: string, groups: GroupLike[], learn: LearnState): Suggestion | null {
  const toks = tokens(title);
  if (!toks.length || !groups.length) return null;
  // aniversário tem grupo próprio
  if (toks.some((t) => t === "aniversario" || t === "niver")) {
    const bg = groups.find((g) => fold(g.name).trim() === "aniversario");
    if (bg) return { groupId: bg.id, score: 99, because: "aniversário" };
  }
  const counts = learn.counts ?? {};
  // quantos grupos "conhecem" cada palavra (para dar mais peso a palavras específicas)
  const seeds = new Map(groups.map((g) => [g.id, seedFor(g.name)]));
  let best: Suggestion | null = null;
  for (const g of groups) {
    let score = 0;
    let because = "";
    let top = 0;
    for (const t of toks) {
      let w = 0;
      const learned = counts[g.id]?.[t] ?? 0;
      w += learned * 1.5;
      if (seeds.get(g.id)!.has(t)) w += 1;
      if (w <= 0) continue;
      // espalhamento: se a palavra aparece em muitos grupos, vale menos
      let spread = 0;
      for (const other of groups) {
        if ((counts[other.id]?.[t] ?? 0) > 0 || seeds.get(other.id)!.has(t)) spread++;
      }
      const v = w / Math.max(1, spread);
      score += v;
      if (v > top) { top = v; because = t; }
    }
    if (score > 0 && (!best || score > best.score)) best = { groupId: g.id, score, because };
  }
  return best && best.score >= 0.5 ? best : null;
}

/** registra a escolha final; se a sugestão estava errada, enfraquece o palpite */
export function learnChoice(
  learn: LearnState,
  title: string,
  chosenGroupId: string | null,
  suggestedGroupId: string | null,
): LearnState {
  const toks = Array.from(new Set(tokens(title)));
  if (!toks.length) return learn;
  const counts: Record<string, Record<string, number>> = JSON.parse(JSON.stringify(learn.counts ?? {}));
  if (chosenGroupId) {
    const c = (counts[chosenGroupId] ??= {});
    for (const t of toks) c[t] = Math.min(50, (c[t] ?? 0) + 1);
  }
  if (suggestedGroupId && suggestedGroupId !== chosenGroupId) {
    const c = (counts[suggestedGroupId] ??= {});
    for (const t of toks) {
      // pode ficar negativo para vencer uma palavra-semente que confundiu
      const v = Math.max(-3, (c[t] ?? 0) - 1);
      if (v === 0) delete c[t];
      else c[t] = v;
    }
  }
  return { ...learn, counts };
}

/** remove o aprendizado de um grupo apagado */
export function forgetGroup(learn: LearnState, groupId: string): LearnState {
  const counts = { ...(learn.counts ?? {}) };
  delete counts[groupId];
  return { ...learn, counts };
}
