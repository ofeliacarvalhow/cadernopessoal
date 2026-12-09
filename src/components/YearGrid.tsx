"use client";

import { fmt, todayStr, ymd } from "@/lib/dates";

export interface DayMark {
  /** até 3 cores de pontinho; acima disso, mostra a contagem */
  colors?: string[];
  count?: number;
  /** tem foto (pontinho âmbar) */
  photo?: boolean;
  label?: string;
}

/**
 * O ano numa tela: 12 meses (4 × 3 no computador, 2 × 6 no celular).
 * Cada mês é um quadrado de 7 × 7 células quadradas (cabeçalho + 6 semanas), medido
 * pela altura disponível. O número do dia fica no alto da célula e as marcas ficam
 * embaixo, sem cobrir o número.
 */
export function YearGrid({ year, marks, onDay }: { year: number; marks: (d: string) => DayMark | undefined; onDay: (d: string) => void }) {
  const today = todayStr();
  return (
    <div className="year-grid">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1);
        const lead = (first.getDay() + 6) % 7;
        const n = new Date(year, m + 1, 0).getDate();
        return (
          <section key={m} className="year-month panel" aria-label={fmt(first, "MMMM yyyy")}>
            <h3 className="year-month-name">{fmt(first, "MMMM")}</h3>
            <div className="year-days">
              {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
                <span key={i} className="year-wd">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`l${i}`} />
              ))}
              {Array.from({ length: n }, (_, i) => {
                const d = ymd(new Date(year, m, i + 1));
                const mk = marks(d);
                const cols = mk?.colors ?? [];
                const count = mk?.count ?? cols.length;
                const isToday = d === today;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDay(d)}
                    className={`year-day ${isToday ? "is-today" : ""} ${count || mk?.photo ? "has" : ""}`}
                    aria-label={`${fmt(d, "d 'de' MMMM")}${count ? `, ${count} item(ns)` : ""}${mk?.photo ? ", tem fotos" : ""}${isToday ? ", hoje" : ""}`}
                    title={mk?.label}
                  >
                    <span className="year-num">{i + 1}</span>
                    <span className="year-marks" aria-hidden>
                      {count > 3 ? (
                        <span className="year-count">{count}</span>
                      ) : (
                        cols.map((c, k) => <span key={k} className="year-dot" style={{ background: c }} />)
                      )}
                      {mk?.photo && <span className="year-dot year-photo" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
