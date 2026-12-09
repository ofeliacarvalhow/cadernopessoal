"use client";

import { useMemo, useState } from "react";
import { addMonths, addWeeks } from "date-fns";
import { dayMonth, fmt, monthRange, weekRange } from "@/lib/dates";
import { groupById, useStore } from "@/lib/store";
import { doneTime, hhmm, isDone, localDay } from "@/lib/tasks";
import type { Task } from "@/lib/types";
import { Empty, GroupTag, SectionTitle } from "../ui";

type Period = "semana" | "mês";

export function Arquivo() {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const [period, setPeriod] = useState<Period>("semana");
  const [offset, setOffset] = useState(0);

  const ref = period === "semana" ? addWeeks(new Date(), offset) : addMonths(new Date(), offset);
  const range = period === "semana" ? weekRange(ref) : monthRange(ref);
  const label =
    period === "semana" ? `${fmt(range.start, "dd/MM")} – ${fmt(range.end, "dd/MM/yyyy")}` : fmt(range.start, "MMMM 'de' yyyy");

  const done = useMemo(
    () =>
      tasks
        .filter((t) => {
          if (t.deletedAt || !isDone(t)) return false;
          const at = doneTime(t);
          return at !== null && new Date(at) >= range.start && new Date(at) <= range.end;
        })
        .sort((a, b) => (doneTime(a)! < doneTime(b)! ? 1 : -1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, range.start.getTime(), range.end.getTime()],
  );

  const summary = useMemo(() => {
    const rows = groups.map((g) => ({ id: g.id, name: g.name, color: g.color, n: done.filter((t) => t.groupId === g.id).length }));
    const none = done.filter((t) => !t.groupId).length;
    if (none) rows.push({ id: "none", name: "sem grupo", color: "#5d6880", n: none });
    return rows.filter((r) => r.n).sort((a, b) => b.n - a.n);
  }, [done, groups]);
  const max = Math.max(1, ...summary.map((r) => r.n));

  const byDay = new Map<string, Task[]>();
  for (const t of done) {
    const d = localDay(doneTime(t)!);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(t);
  }

  return (
    <div>
      <SectionTitle
        kicker="CH 04 · o que já foi ao ar"
        title="Arquivo"
        right={
          <div className="flex flex-wrap gap-1.5 items-center">
            {(["semana", "mês"] as Period[]).map((p) => (
              <button key={p} className={`btn btn-sm ${period === p ? "btn-primary" : ""}`} onClick={() => (setPeriod(p), setOffset(0))}>
                {p}
              </button>
            ))}
            <span className="w-2" />
            <button className="btn btn-sm" onClick={() => setOffset((o) => o - 1)} aria-label="Anterior">
              ◂
            </button>
            <button className="btn btn-sm" onClick={() => setOffset(0)} disabled={offset === 0}>
              atual
            </button>
            <button className="btn btn-sm" onClick={() => setOffset((o) => o + 1)} disabled={offset >= 0} aria-label="Próximo">
              ▸
            </button>
          </div>
        }
      />
      <div className="mt-2 label">{label}</div>

      <div className="mt-5 grid lg:grid-cols-[340px_1fr] gap-6">
        <aside className="panel p-4 h-fit lg:sticky lg:top-20">
          <div className="flex items-end justify-between">
            <div>
              <div className="label">concluídas na {period}</div>
              <div className="display text-6xl glow-text mt-1">{done.length}</div>
            </div>
            <div className="text-right label">
              {byDay.size} dia{byDay.size === 1 ? "" : "s"}
              <br />
              com entregas
            </div>
          </div>
          <div className="mt-5 space-y-3">
            <div className="label">por grupo</div>
            {summary.length ? (
              summary.map((r) => (
                <div key={r.id}>
                  <div className="flex justify-between text-sm">
                    <span>{r.name}</span>
                    <span className="mono text-muted text-[12px]">
                      {r.n} · {Math.round((r.n / done.length) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 mt-1 bg-white/5">
                    <div className="h-full" style={{ width: `${(r.n / max) * 100}%`, background: r.color }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted">Sem entregas no período.</p>
            )}
          </div>
        </aside>

        <section className="min-w-0 space-y-6">
          {done.length ? (
            [...byDay.entries()].map(([day, list]) => (
              <div key={day}>
                <button className="label mb-2 hover:text-ice" onClick={() => useStore.getState().openDossier(day)}>
                  {fmt(day, "EEEE, dd/MM")} · {list.length} ▸
                </button>
                <ul className="space-y-2">
                  {list.map((t) => (
                    <ArchiveItem key={t.id} t={t} groupName={groupById(groups, t.groupId)} />
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <Empty>Nada concluído neste período.</Empty>
          )}
        </section>
      </div>
    </div>
  );
}

function ArchiveItem({ t, groupName }: { t: Task; groupName: ReturnType<typeof groupById> }) {
  const { updateTask, openTask } = useStore.getState();
  const [desc, setDesc] = useState(t.description);
  const [how, setHow] = useState(t.howItWent);
  const [open, setOpen] = useState(false);
  return (
    <li className="panel p-3">
      <div className="flex items-start gap-3">
        <span className="mono text-rec text-[13px] pt-0.5 shrink-0">{hhmm(doneTime(t)!)}</span>
        <div className="flex-1 min-w-0">
          <button className="text-left font-medium hover:text-ice" onClick={() => openTask(t.id)}>
            {t.title}
          </button>
          <div className="mt-1 flex flex-wrap gap-2 items-center">
            <GroupTag group={groupName} small />
            {t.date && <span className="mono text-[11px] text-muted">marcada p/ {dayMonth(t.date)}</span>}
          </div>
          {!open ? (
            <button className="block text-left w-full mt-2 text-sm text-muted hover:text-text" onClick={() => setOpen(true)}>
              {t.description || t.howItWent ? (
                <>
                  {t.description && <span className="block whitespace-pre-line">{t.description}</span>}
                  {t.howItWent && <span className="block mt-1 border-l-2 border-glow pl-2 text-ice/90 whitespace-pre-line">{t.howItWent}</span>}
                </>
              ) : (
                <span className="label underline underline-offset-4">+ descrição / como foi</span>
              )}
            </button>
          ) : (
            <div className="mt-2 space-y-2">
              <textarea className="field !min-h-[70px] !text-sm" placeholder="descrição" value={desc} onChange={(e) => setDesc(e.target.value)} />
              <textarea className="field !min-h-[70px] !text-sm" placeholder="como foi" value={how} onChange={(e) => setHow(e.target.value)} />
              <div className="flex gap-2">
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    updateTask(t.id, { description: desc, howItWent: how });
                    setOpen(false);
                  }}
                >
                  salvar
                </button>
                <button className="btn btn-sm" onClick={() => (setDesc(t.description), setHow(t.howItWent), setOpen(false))}>
                  cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
