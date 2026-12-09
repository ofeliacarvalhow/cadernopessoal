"use client";

import { GroupDot } from "./ui";
import { useMemo, useState } from "react";
import { suggestGroup } from "@/lib/classifier";
import { RECURRENCE_LABEL, shortDay } from "@/lib/dates";
import { parseTask } from "@/lib/parser";
import { useStore } from "@/lib/store";

/** campo de anotar em linguagem natural, com prévia do que foi entendido */
export function QuickAdd({ defaultDate, compact, autoFocus }: { defaultDate?: string; compact?: boolean; autoFocus?: boolean }) {
  const groups = useStore((s) => s.groups);
  const learning = useStore((s) => s.profile.learning);
  const { addTask, learn, toast } = useStore.getState();
  const [text, setText] = useState("");
  const [override, setOverride] = useState<string | null | undefined>(undefined);

  const parsed = useMemo(() => (text.trim() ? parseTask(text) : null), [text]);
  const sug = useMemo(() => (parsed ? suggestGroup(parsed.title, groups, learning) : null), [parsed, groups, learning]);
  const groupId = override !== undefined ? override : (sug?.groupId ?? null);
  const group = groups.find((g) => g.id === groupId) ?? null;
  const date = parsed?.date ?? (defaultDate || null);

  const submit = () => {
    if (!parsed) return;
    addTask({
      title: parsed.title,
      date,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      recurrence: parsed.recurrence,
      groupId,
    });
    // aprende sempre: confirma o palpite certo e corrige o errado
    learn(parsed.title, groupId, sug?.groupId ?? null);
    toast(`Na pauta: ${parsed.title}`);
    setText("");
    setOverride(undefined);
  };

  return (
    <div className={compact ? "" : "panel"}>
      <form
        className={`flex gap-2 ${compact ? "" : "p-3 sm:p-4"}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          className="field !text-[16px]"
          placeholder={compact ? "anotar neste dia…" : "ex.: gravar entrevista sexta das 14 às 16h"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOverride(undefined);
          }}
          autoFocus={autoFocus}
          aria-label="Nova tarefa em linguagem natural"
          enterKeyHint="done"
        />
        <button className="btn btn-primary shrink-0" disabled={!parsed}>
          anotar
        </button>
      </form>
      {parsed && (
        <div className={`${compact ? "mt-2" : "px-3 sm:px-4 pb-3 sm:pb-4"}`}>
          {/* tarja de legenda (lower third) com o que foi entendido */}
          <div className="border-l-4 border-rec bg-black/60 px-3 py-2">
            <div className="label !text-[10px] !text-[#ff9b94]">o que eu entendi</div>
            <div className="display text-lg sm:text-xl mt-0.5 break-words">{parsed.title}</div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 mono text-[12px] text-ice">
              <span>
                <span className="text-muted">quando </span>
                {date ? shortDay(date) : "sem data"}
                {parsed.startTime && ` · ${parsed.startTime.replace(":", "h")}${parsed.endTime ? `–${parsed.endTime.replace(":", "h")}` : ""}`}
              </span>
              {parsed.recurrence !== "none" && (
                <span>
                  <span className="text-muted">repete </span>
                  {RECURRENCE_LABEL[parsed.recurrence]}
                </span>
              )}
              <span>
                <span className="text-muted">grupo </span>
                {group ? group.name : "nenhum"}
                {override === undefined && sug && <span className="text-muted"> (por “{sug.because}”)</span>}
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 items-center">
            <span className="label !text-[10px] mr-1">trocar grupo:</span>
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`tag !text-[10px] ${g.id === groupId ? "" : "opacity-50 hover:opacity-100"}`}
                style={{ color: g.color, background: g.id === groupId ? `${g.color}22` : undefined }}
                onClick={() => setOverride(g.id === groupId ? null : g.id)}
              >
                <GroupDot group={g} />
                <span className="text-text">{g.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
