// Entende frases em português como "gravar entrevista sexta das 14 às 16h".
// Sem IA: expressões regulares sobre o texto sem acentos, com posições preservadas.

export type ParsedRecurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly";

export interface ParseResult {
  title: string;
  date: string | null; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  endTime: string | null;
  recurrence: ParsedRecurrence;
  /** trechos reconhecidos, para mostrar o que foi entendido */
  recognized: string[];
}

const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
};
const WD = "(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?";
const MONTHS: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4,
  maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8,
  setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};
const MON = "(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)";
const NUMWORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };

/** remove acentos mantendo o mesmo comprimento (1 caractere → 1 caractere) */
export function fold(s: string): string {
  let out = "";
  for (const ch of s) {
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += (base[0] ?? ch).toLowerCase();
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};
const hm = (h: number, m: number) => `${pad(h)}:${pad(m)}`;
const validTime = (h: number, m: number) => h >= 0 && h <= 23 && m >= 0 && m <= 59;

function nextWeekday(today: Date, wd: number, forceNext: boolean): Date {
  let diff = (wd - today.getDay() + 7) % 7;
  if (forceNext && diff === 0) diff = 7;
  return addDays(today, diff);
}

export function parseTask(input: string, now: Date = new Date()): ParseResult {
  const original = input.replace(/\s+/g, " ").trim();
  // a busca acontece numa cópia sem acentos e minúscula, com as mesmas posições
  let work = fold(original);
  const cut: Array<[number, number]> = [];
  const recognized: string[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let date: Date | null = null;
  let start: string | null = null;
  let end: string | null = null;
  let recurrence: ParsedRecurrence = "none";
  let durationMin: number | null = null;
  let period: string | null = null;

  /** procura o padrão, marca o trecho para sair do título e devolve o match */
  function take(re: RegExp): RegExpExecArray | null {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(work))) {
      const s = m.index;
      const e = s + m[0].length;
      // trechos já usados são preenchidos com "\u0000" para não casar de novo
      work = work.slice(0, s) + "\u0000".repeat(e - s) + work.slice(e);
      cut.push([s, e]);
      recognized.push(original.slice(s, e).trim());
      return m;
    }
    return null;
  }

  // ── repetição ──
  let m: RegExpExecArray | null;
  if ((m = take(/\b(?:todos os dias|todo dia|diariamente|dia sim,? dia tambem)\b/))) recurrence = "daily";
  else if ((m = take(/\b(?:(?:em|nos) )?dias uteis\b|\bde segunda a sexta\b/))) recurrence = "weekdays";
  else if ((m = take(new RegExp(`\\b(?:tod[ao]s? (?:as |os )?)${WD}s?\\b`)))) {
    recurrence = "weekly";
    date = nextWeekday(today, WEEKDAYS[m[1]], false);
  } else if ((m = take(/\b(?:toda semana|todas as semanas|semanalmente)\b/))) recurrence = "weekly";
  else if ((m = take(/\b(?:todo mes|todos os meses|mensalmente)\b/))) recurrence = "monthly";
  else if ((m = take(/\b(?:todo ano|todos os anos|anualmente)\b/))) recurrence = "yearly";

  // ── datas ──
  if (!date) {
    if (take(/\bdepois de amanha\b/)) date = addDays(today, 2);
    else if (take(/\b(?:hoje(?: a noite| de noite)?|hj)\b/)) date = today;
    else if (take(/\b(?:amanha|amanh)\b/)) date = addDays(today, 1);
    else if (take(/\bontem\b/)) date = addDays(today, -1);
  }
  if (!date && (m = take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const d = +m[1], mo = +m[2];
    let y = m[3] ? +m[3] : today.getFullYear();
    if (y < 100) y += 2000;
    let cand = new Date(y, mo - 1, d);
    if (!m[3] && cand < today) cand = new Date(y + 1, mo - 1, d);
    if (cand.getMonth() === mo - 1) date = cand;
  }
  if (!date && (m = take(new RegExp(`\\b(?:(?:no |para o |pro )?dia )?(\\d{1,2}) de ${MON}(?: de (\\d{4}))?\\b`)))) {
    const d = +m[1], mo = MONTHS[m[2]];
    let y = m[3] ? +m[3] : today.getFullYear();
    let cand = new Date(y, mo - 1, d);
    if (!m[3] && cand < today) cand = new Date(y + 1, mo - 1, d);
    if (cand.getMonth() === mo - 1) date = cand;
  }
  if (!date && (m = take(/\b(?:(?:no|para o|pro|ate o|ate) )?dia (\d{1,2})\b/))) {
    const d = +m[1];
    let cand = new Date(today.getFullYear(), today.getMonth(), d);
    if (cand < today) cand = new Date(today.getFullYear(), today.getMonth() + 1, d);
    if (cand.getDate() === d) date = cand;
  }
  if (!date && (m = take(new RegExp(`\\b(?:(?:na|no|nesta|neste|nessa|nesse|essa|esse|esta|este|ate|ate a|ate o) )?(proxim[ao] )?${WD}( que vem)?\\b`)))) {
    // "sexta" numa sexta é hoje; "próxima sexta" / "sexta que vem" é sempre depois de hoje
    date = nextWeekday(today, WEEKDAYS[m[2]], Boolean(m[1] || m[3]));
  }
  if (!date && (m = take(/\b(?:em|daqui a|daqui|dentro de) (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) (dias?|semanas?)\b/))) {
    const n = /\d/.test(m[1]) ? +m[1] : NUMWORDS[m[1]];
    date = addDays(today, m[2].startsWith("semana") ? n * 7 : n);
  }
  if (!date && take(/\b(?:semana que vem|proxima semana)\b/)) date = nextWeekday(today, 1, true);
  if (!date && take(/\b(?:no |neste |nesse |este |esse )?fim de semana\b/)) date = nextWeekday(today, 6, false);

  // ── horários ──
  const T = "(\\d{1,2})(?:(?::|h)(\\d{2}))?";
  if ((m = take(new RegExp(`\\b(?:das?|de|entre) ${T}\\s*h?\\s*(?:as|a|ate|e|-)\\s*${T}\\s*(?:h|hs|horas)?\\b`)))) {
    const [h1, m1, h2, m2] = [+m[1], +(m[2] ?? 0), +m[3], +(m[4] ?? 0)];
    if (validTime(h1, m1) && validTime(h2, m2)) { start = hm(h1, m1); end = hm(h2, m2); }
  } else if ((m = take(new RegExp(`\\b${T}\\s*(?:h|hs)?\\s*(?:-|–|ate|as)\\s*(\\d{1,2})(?:(?::|h)(\\d{2})|\\s*(?:h|hs|horas))\\b`)))) {
    const [h1, m1, h2, m2] = [+m[1], +(m[2] ?? 0), +m[3], +(m[4] ?? 0)];
    if (validTime(h1, m1) && validTime(h2, m2)) { start = hm(h1, m1); end = hm(h2, m2); }
  }
  if (!start && take(/\b(?:ao |as |a )?meio[- ]dia(?: e meia)?\b/)) start = /e meia/.test(recognized[recognized.length - 1].toLowerCase()) ? "12:30" : "12:00";
  if (!start && take(/\b(?:a |as )?meia[- ]noite\b/)) start = "00:00";
  if (!start && (m = take(/\b(?:(?:as|a|ao|pelas|la pelas|por volta das|umas) )?(\d{1,2})(?::(\d{2})|h(\d{2})?|hs)(?:min)?\b/))) {
    const h = +m[1], mi = +(m[2] ?? m[3] ?? 0);
    if (validTime(h, mi)) start = hm(h, mi);
  }
  if (!start && (m = take(/\b(?:as|pelas|por volta das) (\d{1,2})(?: e (meia|\d{1,2}))?(?: (?:da|de) (manha|tarde|noite))?\b/))) {
    let h = +m[1];
    const mi = m[2] === "meia" ? 30 : m[2] ? +m[2] : 0;
    if (m[3] === "tarde" || m[3] === "noite") { if (h < 12) h += 12; }
    else if (!m[3] && h >= 1 && h <= 6) h += 12; // "às 3" quase sempre é à tarde
    if (validTime(h, mi)) start = hm(h, mi);
  }
  if ((m = take(/\bpor (\d+(?:[.,]\d+)?|uma|um|duas|dois|tres|meia) ?(h|hs|hora|horas|min|mins|minutos?)\b/))) {
    const raw = m[1] === "meia" ? 0.5 : /\d/.test(m[1]) ? parseFloat(m[1].replace(",", ".")) : NUMWORDS[m[1]];
    durationMin = m[2].startsWith("m") ? raw : raw * 60;
  }
  if (!start && (m = take(/\b(?:de |pela |a |na )(manha|tarde|noite)\b/))) period = m[1];

  if (period && !start) start = period === "manha" ? "09:00" : period === "tarde" ? "14:00" : "20:00";
  if (start && !end && durationMin) {
    const [h, mi] = start.split(":").map(Number);
    const total = h * 60 + mi + Math.round(durationMin);
    if (total < 24 * 60) end = hm(Math.floor(total / 60), total % 60);
  }
  if (start && !date) {
    // só hora: hoje, ou amanhã se a hora já passou
    const [h, mi] = start.split(":").map(Number);
    const at = new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, mi);
    date = at < now && recurrence === "none" ? addDays(today, 1) : today;
  }
  if (!date && recurrence !== "none") date = today;

  // ── título: o texto original sem os trechos reconhecidos ──
  let title = "";
  const mask = new Array(original.length).fill(false);
  for (const [s, e] of cut) for (let i = s; i < e; i++) mask[i] = true;
  for (let i = 0; i < original.length; i++) title += mask[i] ? " " : original[i];
  title = cleanTitle(title);
  if (!title) title = original;

  return {
    title,
    date: date ? ymd(date) : null,
    startTime: start,
    endTime: end,
    recurrence,
    recognized: recognized.filter(Boolean),
  };
}

const DANGLING = /^(?:as|às|a|à|de|do|da|das|dos|no|na|nos|nas|em|para|pra|pro|ate|até|e|,|-|–|·|por|pelas|ao)$/i;

function cleanTitle(s: string): string {
  let words = s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  // conectores soltos que sobraram nas pontas ou repetidos no meio
  while (words.length && DANGLING.test(words[words.length - 1])) words.pop();
  while (words.length && DANGLING.test(words[0])) words.shift();
  const out: string[] = [];
  for (const w of words) {
    if (DANGLING.test(w) && out.length && DANGLING.test(out[out.length - 1])) continue;
    out.push(w);
  }
  let t = out.join(" ").replace(/\s+([,.;:!?])/g, "$1").replace(/[,;:\-–]+$/, "").trim();
  if (t) t = t[0].toUpperCase() + t.slice(1);
  return t;
}
