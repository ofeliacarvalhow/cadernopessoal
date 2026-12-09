"use client";

import { useMemo, useState } from "react";
import { GROUP_COLORS } from "@/lib/config";
import { fmt, todayStr } from "@/lib/dates";
import { fold } from "@/lib/parser";
import { groupById, useStore } from "@/lib/store";
import { BUCKET_ORDER, bucketOf, byWhen, whenLabel } from "@/lib/tasks";
import type { Group, Task } from "@/lib/types";
import { QuickAdd } from "../QuickAdd";
import { Empty, GroupTag, SectionTitle } from "../ui";

type Status = "pendentes" | "feitas" | "todas" | "lixeira";

export function Pauta() {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const [status, setStatus] = useState<Status>("pendentes");
  const [group, setGroup] = useState<string>("all");
  const [q, setQ] = useState("");
  const [onlyTasks, setOnlyTasks] = useState(true);

  const filtered = useMemo(() => {
    const nq = fold(q.trim());
    return tasks.filter((t) => {
      if (status === "lixeira") {
        if (!t.deletedAt || t.deletedAt === new Date(0).toISOString()) return false;
      } else {
        if (t.deletedAt) return false;
        if (status === "pendentes" && t.done) return false;
        if (status === "feitas" && !t.done) return false;
      }
      if (onlyTasks && status !== "lixeira" && t.kind === "event") return false;
      if (group === "none" && t.groupId) return false;
      if (group !== "all" && group !== "none" && t.groupId !== group) return false;
      if (nq && !fold(`${t.title} ${t.description} ${t.howItWent}`).includes(nq)) return false;
      return true;
    });
  }, [tasks, status, group, q, onlyTasks]);

  const counts = useMemo(() => {
    const live = tasks.filter((t) => !t.deletedAt && !t.done && (!onlyTasks || t.kind === "task"));
    const c: Record<string, number> = { all: live.length, none: live.filter((t) => !t.groupId).length };
    for (const g of groups) c[g.id] = live.filter((t) => t.groupId === g.id).length;
    return c;
  }, [tasks, groups, onlyTasks]);

  const trashCount = tasks.filter((t) => t.deletedAt && t.deletedAt !== new Date(0).toISOString()).length;

  return (
    <div>
      <SectionTitle kicker="CH 01 · pauta" title="Em pauta" right={<span className="label">{counts.all} pendentes</span>} />
      <div className="mt-5">
        <QuickAdd autoFocus />
      </div>

      <div className="mt-6 grid lg:grid-cols-[270px_1fr] gap-6">
        {/* ───── filtros ───── */}
        <aside className="space-y-5 min-w-0">
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
            {(["pendentes", "feitas", "todas", "lixeira"] as Status[]).map((s) => (
              <button key={s} className={`btn btn-sm justify-between lg:w-full ${status === s ? "btn-primary" : ""}`} onClick={() => setStatus(s)}>
                <span>{s}</span>
                {s === "lixeira" && trashCount > 0 && <span className="text-[#ff9b94]">{trashCount}</span>}
              </button>
            ))}
          </div>
          <input className="field" placeholder="buscar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" type="search" />
          <label className="flex items-center gap-2 text-sm text-muted cursor-pointer">
            <input type="checkbox" className="check" checked={onlyTasks} onChange={(e) => setOnlyTasks(e.target.checked)} />
            só tarefas (esconde compromissos)
          </label>
          <GroupList groups={groups} counts={counts} active={group} onPick={setGroup} />
        </aside>

        {/* ───── lista ───── */}
        <section className="min-w-0">
          {status === "lixeira" ? <Trash list={filtered} /> : status === "feitas" ? <DoneList list={filtered} /> : <Buckets list={filtered} showDone={status === "todas"} />}
        </section>
      </div>
    </div>
  );
}

function Buckets({ list, showDone }: { list: Task[]; showDone: boolean }) {
  const today = todayStr();
  const sorted = [...list].sort(byWhen);
  const by = new Map<string, Task[]>();
  for (const t of sorted) {
    const b = bucketOf(t, today);
    if (!by.has(b)) by.set(b, []);
    by.get(b)!.push(t);
  }
  if (!sorted.length) return <Empty>Nada por aqui. {showDone ? "" : "Anote a próxima pauta no campo acima."}</Empty>;
  return (
    <div className="space-y-6">
      {BUCKET_ORDER.filter((b) => by.has(b)).map((b) => (
        <div key={b}>
          <h3 className={`label mb-2 flex items-center gap-2 ${b === "Atrasadas" ? "!text-[#ff8f88]" : ""}`}>
            {b === "Hoje" && <span className="rec-dot" />}
            {b} · {by.get(b)!.length}
          </h3>
          <ul className="border-y border-line divide-y divide-line">
            {by.get(b)!.map((t) => (
              <Row key={t.id} t={t} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Row({ t, doneView }: { t: Task; doneView?: boolean }) {
  const groups = useStore((s) => s.groups);
  const { toggleDone, openTask } = useStore.getState();
  const late = !t.done && t.date && t.date < todayStr();
  return (
    <li className="flex items-start gap-3 py-3 px-1 hover:bg-white/[0.025]">
      <input type="checkbox" className="check mt-0.5" checked={t.done} onChange={() => toggleDone(t.id)} aria-label={t.done ? "Desfazer" : "Concluir"} />
      <button className="flex-1 min-w-0 text-left" onClick={() => openTask(t.id)}>
        <span className={`block text-[15.5px] leading-snug ${t.done ? "line-through text-muted" : "text-text"}`}>
          {t.title}
          {t.recurrence !== "none" && <span className="ml-2 text-ice/70 text-sm" title="repete">↻</span>}
          {t.description && <span className="ml-2 text-muted text-xs" title="tem descrição">¶</span>}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          {doneView && t.doneAt ? (
            <span className="mono text-[11.5px] text-rec">feita {fmt(t.doneAt, "EEE dd/MM · HH'h'mm")}</span>
          ) : (
            (t.date || t.startTime) && <span className={`mono text-[11.5px] ${late ? "text-[#ff8f88]" : "text-ice/80"}`}>{whenLabel(t)}</span>
          )}
          {t.groupId && <GroupTag group={groupById(groups, t.groupId)} small />}
          {t.kind === "event" && <span className="tag text-muted !text-[10px]">compromisso</span>}
        </span>
        {doneView && t.howItWent && <span className="block mt-1.5 text-sm text-muted line-clamp-2">“{t.howItWent}”</span>}
      </button>
    </li>
  );
}

function DoneList({ list }: { list: Task[] }) {
  const sorted = [...list].sort((a, b) => ((a.doneAt ?? "") < (b.doneAt ?? "") ? 1 : -1));
  if (!sorted.length) return <Empty>Nenhuma tarefa concluída com esses filtros.</Empty>;
  return (
    <ul className="border-y border-line divide-y divide-line">
      {sorted.map((t) => (
        <Row key={t.id} t={t} doneView />
      ))}
    </ul>
  );
}

function Trash({ list }: { list: Task[] }) {
  const { restoreTask, purgeTask, emptyTrash } = useStore.getState();
  const [confirm, setConfirm] = useState(false);
  if (!list.length) return <Empty>A lixeira está vazia. Itens ficam aqui por 30 dias.</Empty>;
  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <p className="text-sm text-muted">Itens na lixeira somem sozinhos depois de 30 dias.</p>
        {confirm ? (
          <span className="flex gap-2">
            <button className="btn btn-sm btn-rec" onClick={() => (emptyTrash(), setConfirm(false))}>
              apagar {list.length} para sempre
            </button>
            <button className="btn btn-sm" onClick={() => setConfirm(false)}>
              cancelar
            </button>
          </span>
        ) : (
          <button className="btn btn-sm btn-rec" onClick={() => setConfirm(true)}>
            esvaziar lixeira
          </button>
        )}
      </div>
      <ul className="border-y border-line divide-y divide-line">
        {list.map((t) => (
          <li key={t.id} className="flex items-center gap-3 py-3">
            <span className="flex-1 min-w-0">
              <span className="block truncate text-muted line-through">{t.title}</span>
              <span className="mono text-[11px] text-dim">apagada {fmt(t.deletedAt!, "dd/MM HH:mm")}</span>
            </span>
            <button className="btn btn-sm" onClick={() => restoreTask(t.id)}>
              restaurar
            </button>
            <button className="btn btn-sm btn-rec" onClick={() => purgeTask(t.id)} aria-label="Apagar para sempre">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GroupList({ groups, counts, active, onPick }: { groups: Group[]; counts: Record<string, number>; active: string; onPick: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const { addGroup, updateGroup, deleteGroup } = useStore.getState();
  const [name, setName] = useState("");
  const [del, setDel] = useState<string | null>(null);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="label">grupos</span>
        <button className="label underline underline-offset-4 hover:text-ice" onClick={() => setEditing((v) => !v)}>
          {editing ? "pronto" : "editar"}
        </button>
      </div>
      {!editing ? (
        <div className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar pb-1">
          <GroupBtn label="todos" color="#94a0b8" n={counts.all} on={active === "all"} onClick={() => onPick("all")} />
          {groups.map((g) => (
            <GroupBtn key={g.id} label={g.name} color={g.color} n={counts[g.id] ?? 0} on={active === g.id} onClick={() => onPick(g.id)} />
          ))}
          <GroupBtn label="sem grupo" color="#5d6880" n={counts.none} on={active === "none"} onClick={() => onPick("none")} />
        </div>
      ) : (
        <div className="space-y-2">
          {groups.map((g) => (
            <div key={g.id} className="panel p-2">
              <input className="field !min-h-[34px] !py-1" value={g.name} onChange={(e) => updateGroup(g.id, { name: e.target.value })} aria-label="Nome do grupo" />
              <div className="flex flex-wrap gap-1 mt-2 items-center">
                {GROUP_COLORS.map((c) => (
                  <button
                    key={c}
                    aria-label={`cor ${c}`}
                    className="w-5 h-5 border"
                    style={{ background: c, borderColor: g.color === c ? "#fff" : "transparent", outline: g.color === c ? "1px solid #fff" : undefined }}
                    onClick={() => updateGroup(g.id, { color: c })}
                  />
                ))}
                {del === g.id ? (
                  <span className="ml-auto flex gap-1">
                    <button className="btn btn-sm btn-rec" onClick={() => (deleteGroup(g.id), setDel(null))}>
                      apagar
                    </button>
                    <button className="btn btn-sm" onClick={() => setDel(null)}>
                      não
                    </button>
                  </span>
                ) : (
                  <button className="ml-auto btn btn-sm btn-ghost" onClick={() => setDel(g.id)} aria-label={`Apagar ${g.name}`}>
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                addGroup(name);
                setName("");
              }
            }}
          >
            <input className="field !min-h-[34px]" placeholder="novo grupo" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-sm">criar</button>
          </form>
          <p className="text-xs text-muted">Apagar um grupo não apaga as tarefas; elas ficam sem grupo.</p>
        </div>
      )}
    </div>
  );
}

function GroupBtn({ label, color, n, on, onClick }: { label: string; color: string; n: number; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2.5 px-2.5 py-2 border text-left shrink-0 lg:w-full ${on ? "border-glow bg-glow2/25" : "border-transparent hover:border-line2"}`}
    >
      <span className="w-2.5 h-2.5 shrink-0" style={{ background: color }} />
      <span className="flex-1 truncate text-[14px]">{label}</span>
      <span className="mono text-[11px] text-muted">{n}</span>
    </button>
  );
}
