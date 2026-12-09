// Regras puras para cortar uma série do Google ("este e os próximos").
// Sem dependências de navegador, para poder testar com node --test.

const p2 = (n: number) => String(n).padStart(2, "0");

/** UNTIL no formato do RRULE: data (dia inteiro) ou instante em UTC */
export function untilBefore(start: { date?: string; dateTime?: string }): string {
  if (start.date) {
    const [y, m, d] = start.date.split("-").map(Number);
    const prev = new Date(Date.UTC(y, m - 1, d - 1));
    return `${prev.getUTCFullYear()}${p2(prev.getUTCMonth() + 1)}${p2(prev.getUTCDate())}`;
  }
  const t = new Date(new Date(start.dateTime!).getTime() - 1000);
  return `${t.getUTCFullYear()}${p2(t.getUTCMonth() + 1)}${p2(t.getUTCDate())}T${p2(t.getUTCHours())}${p2(t.getUTCMinutes())}${p2(t.getUTCSeconds())}Z`;
}

/**
 * Troca o fim da série para logo antes da ocorrência dada.
 * Devolve null quando a ocorrência é a primeira (aí a série inteira sai).
 */
export function cutRecurrence(
  lines: string[],
  occurrence: { date?: string; dateTime?: string },
  seriesStart: { date?: string; dateTime?: string },
): string[] | null {
  const occMs = occurrence.date ? Date.parse(occurrence.date) : Date.parse(occurrence.dateTime!);
  const firstMs = seriesStart.date ? Date.parse(seriesStart.date) : Date.parse(seriesStart.dateTime!);
  if (occMs <= firstMs) return null;
  const until = untilBefore(occurrence);
  return lines.map((l) => {
    if (!/^RRULE:/i.test(l)) return l;
    const parts = l
      .replace(/^RRULE:/i, "")
      .split(";")
      .filter((x) => x && !/^(UNTIL|COUNT)=/i.test(x));
    parts.push(`UNTIL=${until}`);
    return `RRULE:${parts.join(";")}`;
  });
}
