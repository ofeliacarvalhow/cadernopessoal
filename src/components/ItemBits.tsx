"use client";

import { useEffect, useRef, useState } from "react";
import { groupById, useStore } from "@/lib/store";
import { statusOf } from "@/lib/tasks";
import { todayStr } from "@/lib/dates";
import type { Task } from "@/lib/types";

/** "feito" e "não fiz": separados da seleção, com legenda no mouse e rótulo no celular */
export function DoneControls({ t, className = "" }: { t: Task; className?: string }) {
  const { toggleDone, setMissed } = useStore.getState();
  const s = statusOf(t);
  const canMiss = Boolean(t.date && t.date <= todayStr());

  const onDone = () => {
    if (s === "feito") {
      if (t.done) toggleDone(t.id); // desfaz o "feito" marcado à mão
      return;
    }
    if (s === "nao_fiz") {
      setMissed(t.id, false);
      // ainda não terminou: aí sim precisa da marca de feito
      if (!t.date || t.date >= todayStr()) setTimeout(() => toggleDone(t.id), 0);
      return;
    }
    toggleDone(t.id);
  };

  const doneTip =
    s === "feito" ? (t.done ? "Feito (marcado por você). Clique para desfazer." : "Já passou: conta como feito.") : "Marcar como feito";
  const missTip = s === "nao_fiz" ? "Marcado como não fiz. Clique para voltar a contar como feito." : "Marcar que não aconteceu (não fiz)";

  return (
    <span className={`flex items-center gap-1.5 shrink-0 ${className}`}>
      <button
        type="button"
        className={`ctl ${s === "feito" ? "ctl-on" : ""}`}
        onClick={onDone}
        data-tip={doneTip}
        aria-label={doneTip}
        aria-pressed={s === "feito"}
      >
        <span aria-hidden>✓</span>
        <span className="ctl-label">feito</span>
      </button>
      {canMiss && (
        <button
          type="button"
          className={`ctl ctl-miss ${s === "nao_fiz" ? "ctl-on" : ""}`}
          onClick={() => setMissed(t.id, s !== "nao_fiz")}
          data-tip={missTip}
          aria-label={missTip}
          aria-pressed={s === "nao_fiz"}
        >
          <span aria-hidden>✕</span>
          <span className="ctl-label">não fiz</span>
        </button>
      )}
    </span>
  );
}

/** tarefa ⇄ compromisso em um clique */
export function KindToggle({ t }: { t: Task }) {
  const { updateTask } = useStore.getState();
  const isEvent = t.kind === "event";
  return (
    <button
      type="button"
      className={`tag !text-[10px] hover:!text-white ${isEvent ? "text-ice" : "text-muted"}`}
      onClick={(e) => {
        e.stopPropagation();
        updateTask(t.id, { kind: isEvent ? "task" : "event" });
      }}
      data-tip={isEvent ? "É compromisso. Clique para virar tarefa." : "É tarefa. Clique para virar compromisso."}
    >
      {isEvent ? "compromisso" : "tarefa"} ⇄
    </button>
  );
}

/** cor (grupo) em um clique: abre a paleta de grupos ali mesmo */
export function ColorPick({ t, size = 14 }: { t: Task; size?: number }) {
  const groups = useStore((s) => s.groups);
  const { updateTask, learn } = useStore.getState();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const g = groupById(groups, t.groupId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const pick = (id: string | null) => {
    if (id !== t.groupId) {
      learn(t.title, id, t.groupId);
      updateTask(t.id, { groupId: id });
    }
    setOpen(false);
  };

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        className="grid place-items-center border border-white/25 hover:border-white"
        style={{ width: size + 8, height: size + 8 }}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        data-tip={g ? `Cor: ${g.name}. Clique para trocar.` : "Sem cor. Clique para escolher."}
        aria-label="Trocar a cor (grupo)"
        aria-expanded={open}
      >
        <span style={{ width: size, height: size, background: g?.color ?? "transparent", border: g ? undefined : "1px dashed #5d6880" }} />
      </button>
      {open && (
        <span className="absolute z-30 left-0 top-full mt-1 w-56 panel !bg-panel p-1.5 shadow-[0_12px_40px_rgb(0_0_0/0.6)]">
          {groups.map((x) => (
            <button
              key={x.id}
              type="button"
              className={`w-full flex items-center gap-2.5 px-2 py-1.5 text-left text-[14px] hover:bg-white/5 ${x.id === t.groupId ? "bg-glow2/25" : ""}`}
              onClick={() => pick(x.id)}
            >
              <span className="w-3.5 h-3.5 shrink-0" style={{ background: x.color }} />
              <span className="truncate">{x.name}</span>
            </button>
          ))}
          <button type="button" className="w-full flex items-center gap-2.5 px-2 py-1.5 text-left text-[14px] text-muted hover:bg-white/5" onClick={() => pick(null)}>
            <span className="w-3.5 h-3.5 shrink-0 border border-dashed border-dim" />
            sem cor
          </button>
        </span>
      )}
    </span>
  );
}
