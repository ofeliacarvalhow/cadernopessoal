"use client";

import { useMemo, useState } from "react";
import { GROUP_COLORS } from "@/lib/config";
import { fmt, dayMonth, todayStr } from "@/lib/dates";
import { fold } from "@/lib/parser";
import { useStore } from "@/lib/store";
import { BUCKET_ORDER, bucketOf, byWhen, doneTime, isDone, isOnAgenda, isPendency, statusOf, whenLabel } from "@/lib/tasks";
import type { Group, Task } from "@/lib/types";
import { DeleteDialog } from "../DeleteDialog";
import { ColorPick, DoneControls, KindToggle } from "../ItemBits";
import { QuickAdd } from "../QuickAdd";
import { Empty, SectionTitle } from "../ui";

type View = "pauta" | "feitas" | "naofiz" | "todas" | "lixeira";
type Kind = "tudo" | "task" | "event";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "pauta", label: "no roteiro" },
  { id: "feitas", label: "feitas" },
  { id: "naofiz", label: "não fiz" },
  { id: "todas", label: "todas" },
  { id: "lixeira", label: "lixeira" },
];
const KINDS: Array<{ id: Kind; label: string }> = [
  { id: "tudo", label: "tarefas e compromissos" },
  { id: "task", label: "só tarefas" },
  { id: "event", label: "só compromissos" },
];

export function Pauta() {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const [view, setView] = useState<View>("pauta");
  const [kind, setKind] = useState<Kind>("tudo");
  const [group, setGroup] = useState<string>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [del, setDel] = useState<string[] | null>(null);
  const now = Date.now();

  const filtered = useMemo(() => {
    const nq = fold(q.trim());
    return tasks.filter((t) => {
      if (view === "lixeira") {
        if (!t.deletedAt || t.deletedAt === new Date(0).toISOString()) return false;
      } else {
        if (t.deletedAt) return false;
        if (view === "pauta" && !isOnAgenda(t, now)) return false;
        if (view === "feitas" && !isDone(t, now)) return false;
        if (view === "naofiz" && statusOf(t, now) !== "nao_fiz") return false;
      }
      if (kind !== "tudo" && t.kind !== kind) return false;
      if (group === "none" && t.groupId) return false;
      if (group !== "all" && group !== "none" && t.groupId !== group) return false;
      if (nq && !fold(`${t.title} ${t.description} ${t.howItWent}`).includes(nq)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, view, kind, group, q]);

  const counts = useMemo(() => {
    const live = tasks.filter((t) => isOnAgenda(t, now) && (kind === "tudo" || t.kind === kind));
    const c: Record<string, number> = { all: live.length, none: live.filter((t) => !t.groupId).length };
    for (const g of groups) c[g.id] = live.filter((t) => t.groupId === g.id).length;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, groups, kind]);

  const pend = useMemo(() => tasks.filter((t) => isPendency(t, now)).length, [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const missed = useMemo(() => tasks.filter((t) => !t.deletedAt && statusOf(t, now) === "nao_fiz").length, [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const trashCount = tasks.filter((t) => t.deletedAt && t.deletedAt !== new Date(0).toISOString()).length;

  const toggleSel = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const clearSel = () => setSel(new Set());

  return (
    <div>
      <SectionTitle kicker="CH 01 · roteiro" title="Roteiro" right={<span className="label">{pend} pendência{pend === 1 ? "" : "s"}</span>} />
      <div className="mt-5">
        <QuickAdd autoFocus />
      </div>

      {/* ───── filtro de tipo: claro e no topo ───── */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="seg" role="radiogroup" aria-label="Mostrar">
          {KINDS.map((k) => (
            <button key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? "on" : ""} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid lg:grid-cols-[250px_1fr] gap-6">
        {/* ───── filtros ───── */}
        <aside className="space-y-5 min-w-0">
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                className={`btn btn-sm justify-between lg:w-full ${view === v.id ? "btn-primary" : ""}`}
                onClick={() => {
                  setView(v.id);
                  clearSel();
                }}
              >
                <span>{v.label}</span>
                {v.id === "lixeira" && trashCount > 0 && <span className="text-[#ff9b94]">{trashCount}</span>}
                {v.id === "naofiz" && missed > 0 && <span className="text-[#ff9b94]">{missed}</span>}
              </button>
            ))}
          </div>
          <input className="field" placeholder="buscar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" type="search" />
          <GroupList groups={groups} counts={counts} active={group} onPick={setGroup} />
        </aside>

        {/* ───── lista ───── */}
        <section className="min-w-0">
          {view !== "lixeira" && (
            <SelectionBar
              n={sel.size}
              visible={filtered.length}
              onAll={() => setSel(new Set(filtered.map((t) => t.id)))}
              onClear={clearSel}
              onDelete={() => setDel([...sel])}
            />
          )}
          {view === "lixeira" ? (
            <Trash list={filtered} />
          ) : view === "feitas" || view === "naofiz" ? (
            <Flat list={filtered} sel={sel} onSel={toggleSel} doneView={view === "feitas"} />
          ) : (
            <Buckets list={filtered} sel={sel} onSel={toggleSel} showAll={view === "todas"} />
          )}
        </section>
      </div>
      {del && <DeleteDialog ids={del} onClose={() => setDel(null)} onDone={clearSel} />}
    </div>
  );
}

function SelectionBar({ n, visible, onAll, onClear, onDelete }: { n: number; visible: number; onAll: () => void; onClear: () => void; onDelete: () => void }) {
  return (
    <div className={`sticky top-14 z-10 mb-3 flex flex-wrap items-center gap-2 px-3 py-2 border ${n ? "border-rec/60 bg-[#1a0808]/95" : "border-line bg-panel/90"} backdrop-blur`}>
      <span className="mono text-[12px] text-muted mr-auto">
        {n ? (
          <>
            <span className="text-white">{n}</span> selecionado{n === 1 ? "" : "s"}
          </>
        ) : (
          "marque a caixa à esquerda para selecionar · ✓ feito e ✕ não fiz ficam à direita"
        )}
      </span>
      <button className="btn btn-sm" onClick={onAll} disabled={!visible}>
        selecionar os {visible > 999 ? "999+" : visible} visíveis
      </button>
      {n > 0 && (
        <>
          <button className="btn btn-sm" onClick={onClear}>
            limpar
          </button>
          <button className="btn btn-sm btn-rec" onClick={onDelete}>
            apagar {n}
          </button>
        </>
      )}
    </div>
  );
}

const PAGE = 40;

function Buckets({ list, sel, onSel, showAll }: { list: Task[]; sel: Set<string>; onSel: (id: string) => void; showAll: boolean }) {
  const today = todayStr();
  const [more, setMore] = useState<Record<string, number>>({});
  const sorted = [...list].sort(byWhen);
  const by = new Map<string, Task[]>();
  for (const t of sorted) {
    const b = showAll && isDone(t) ? "Já foi ao ar" : bucketOf(t, today);
    if (!by.has(b)) by.set(b, []);
    by.get(b)!.push(t);
  }
  const order = [...BUCKET_ORDER, "Já foi ao ar"];
  if (!sorted.length) return <Empty>Nada por aqui. Anote a próxima pauta no campo acima.</Empty>;
  return (
    <div className="space-y-6">
      {order
        .filter((b) => by.has(b))
        .map((b) => {
          const items = by.get(b)!;
          const shown = more[b] ?? PAGE;
          return (
            <div key={b}>
              <h3 className={`label mb-2 flex items-center gap-2 ${b === "Não fiz" ? "!text-[#ff8f88]" : ""}`}>
                {b === "Hoje" && <span className="rec-dot" />}
                {b} · {items.length}
              </h3>
              <ul className="border-y border-line divide-y divide-line">
                {items.slice(0, shown).map((t) => (
                  <Row key={t.id} t={t} selected={sel.has(t.id)} onSel={onSel} />
                ))}
              </ul>
              {items.length > shown && (
                <button className="btn btn-sm btn-ghost mt-2" onClick={() => setMore((m) => ({ ...m, [b]: shown + PAGE * 2 }))}>
                  mostrar mais {Math.min(PAGE * 2, items.length - shown)} de {items.length - shown}
                </button>
              )}
            </div>
          );
        })}
    </div>
  );
}

function Flat({ list, sel, onSel, doneView }: { list: Task[]; sel: Set<string>; onSel: (id: string) => void; doneView: boolean }) {
  const [shown, setShown] = useState(60);
  const sorted = [...list].sort((a, b) => ((doneTime(a) ?? a.date ?? "") < (doneTime(b) ?? b.date ?? "") ? 1 : -1));
  if (!sorted.length) return <Empty>{doneView ? "Nada concluído com esses filtros." : "Nenhum item marcado como não fiz."}</Empty>;
  return (
    <>
      <ul className="border-y border-line divide-y divide-line">
        {sorted.slice(0, shown).map((t) => (
          <Row key={t.id} t={t} selected={sel.has(t.id)} onSel={onSel} doneView={doneView} />
        ))}
      </ul>
      {sorted.length > shown && (
        <button className="btn btn-sm btn-ghost mt-2" onClick={() => setShown((n) => n + 120)}>
          mostrar mais ({sorted.length - shown} restantes)
        </button>
      )}
    </>
  );
}

function Row({ t, selected, onSel, doneView }: { t: Task; selected: boolean; onSel: (id: string) => void; doneView?: boolean }) {
  const { openTask } = useStore.getState();
  const st = statusOf(t);
  const at = doneTime(t);
  return (
    <li className={`flex items-start gap-2.5 sm:gap-3 py-2.5 px-1 ${selected ? "bg-glow2/15" : "hover:bg-white/[0.025]"}`}>
      <input type="checkbox" className="check sel mt-1" checked={selected} onChange={() => onSel(t.id)} aria-label={`Selecionar ${t.title}`} data-tip="Selecionar (para apagar vários)" />
      <span className="mt-0.5">
        <ColorPick t={t} />
      </span>
      <div className="flex-1 min-w-0">
        <button className="block w-full text-left" onClick={() => openTask(t.id)} data-tip="Abrir a ficha">
          <span className={`block text-[15.5px] leading-snug ${st === "feito" ? "text-muted" : st === "nao_fiz" ? "text-[#ffc1bc]" : "text-text"}`}>
            {t.title}
            {(t.recurrence !== "none" || t.gcalRecurringId) && <span className="ml-2 text-ice/70 text-sm" title="repete">↻</span>}
            {t.description && <span className="ml-2 text-muted text-xs" title="tem descrição">¶</span>}
          </span>
        </button>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          {doneView && at ? (
            <span className="mono text-[11.5px] text-phos/90">foi ao ar {dayMonth(at)} · {fmt(at, "HH'h'mm")}</span>
          ) : (
            (t.date || t.startTime) && <span className={`mono text-[11.5px] ${st === "nao_fiz" ? "text-[#ff8f88]" : "text-ice/80"}`}>{whenLabel(t)}</span>
          )}
          <KindToggle t={t} />
        </span>
        {doneView && t.howItWent && <span className="block mt-1.5 text-sm text-muted line-clamp-2">“{t.howItWent}”</span>}
      </div>
      <DoneControls t={t} />
    </li>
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
