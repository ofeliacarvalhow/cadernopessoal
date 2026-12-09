"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useState } from "react";
import { RECURRENCE_LABEL, fmt, longDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import type { Recurrence, Task } from "@/lib/types";
import { DEMO } from "@/lib/config";
import { calendarOf, defaultCalendar, knownCalendars, listCalendars, moveToCalendar, syncedCalendars } from "@/lib/gcal";
import { statusOf } from "@/lib/tasks";
import { DeleteDialog } from "./DeleteDialog";
import { DoneControls } from "./ItemBits";
import { GroupDot, Field, Sheet } from "./ui";

const pad = (n: number) => String(n).padStart(2, "0");
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ficha da tarefa ou compromisso: abre de qualquer área */
export function TaskSheet() {
  const id = useStore((s) => s.editingTaskId);
  const task = useStore((s) => s.tasks.find((t) => t.id === s.editingTaskId) ?? null);
  const groups = useStore((s) => s.groups);
  const { updateTask, openTask, trashTask, learn, openDossier } = useStore.getState();
  const [draft, setDraft] = useState<Task | null>(null);
  const [del, setDel] = useState(false);

  useEffect(() => {
    setDraft(task ? { ...task } : null);
    // só recarrega ao trocar de tarefa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!task || !draft) return null;

  const patch = (p: Partial<Task>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const save = (extra: Partial<Task> = {}) => {
    const next = { ...draft, ...extra };
    const keys: Array<keyof Task> = ["title", "description", "groupId", "kind", "date", "startTime", "endTime", "endDate", "recurrence", "howItWent", "doneAt"];
    const changed: Partial<Task> = {};
    for (const k of keys) if (next[k] !== task[k]) (changed as Record<string, unknown>)[k] = next[k];
    if (Object.keys(changed).length) updateTask(task.id, changed);
  };
  const close = () => {
    save();
    openTask(null);
  };

  return (
    <Sheet
      open
      onClose={close}
      kicker={`${draft.kind === "event" ? "compromisso" : "tarefa"} · anotada em ${fmt(task.createdAt, "dd/MM/yyyy")}`}
      title={draft.title || "sem título"}
    >
      <div className="space-y-5">
        <Field label="título">
          <input className="field" value={draft.title} onChange={(e) => patch({ title: e.target.value })} onBlur={() => save()} />
        </Field>

        <div className="flex gap-2">
          {(["task", "event"] as const).map((k) => (
            <button
              key={k}
              className={`btn btn-sm ${draft.kind === k ? "btn-primary" : ""}`}
              onClick={() => {
                patch({ kind: k });
                save({ kind: k });
              }}
            >
              {k === "task" ? "tarefa" : "compromisso"}
            </button>
          ))}
        </div>

        <Field label="descrição">
          <textarea
            className="field"
            placeholder="detalhes, links, o que levar…"
            value={draft.description}
            onChange={(e) => patch({ description: e.target.value })}
            onBlur={() => save()}
          />
        </Field>

        <div>
          <span className="label block mb-1.5">grupo</span>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const on = draft.groupId === g.id;
              return (
                <button
                  key={g.id}
                  className={`tag !py-1 !text-[11px] ${on ? "" : "opacity-60 hover:opacity-100"}`}
                  style={{ color: g.color, background: on ? `${g.color}22` : undefined, borderWidth: on ? 2 : 1 }}
                  onClick={() => {
                    const next = on ? null : g.id;
                    if (next !== task.groupId) learn(draft.title, next, task.groupId);
                    patch({ groupId: next });
                    save({ groupId: next });
                  }}
                >
                  <GroupDot group={g} />
                  <span className="text-text">{g.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Field label="dia">
            <input
              type="date"
              className="field"
              value={draft.date ?? ""}
              onChange={(e) => {
                patch({ date: e.target.value || null });
                save({ date: e.target.value || null });
              }}
            />
          </Field>
          <Field label="início">
            <input
              type="time"
              className="field"
              value={draft.startTime ?? ""}
              onChange={(e) => patch({ startTime: e.target.value || null })}
              onBlur={() => save()}
            />
          </Field>
          <Field label="fim">
            <input type="time" className="field" value={draft.endTime ?? ""} onChange={(e) => patch({ endTime: e.target.value || null })} onBlur={() => save()} />
          </Field>
          {draft.kind === "event" && (
            <Field label="até o dia">
              <input
                type="date"
                className="field"
                value={draft.endDate ?? ""}
                min={draft.date ?? undefined}
                onChange={(e) => {
                  patch({ endDate: e.target.value || null });
                  save({ endDate: e.target.value || null });
                }}
              />
            </Field>
          )}
          <Field label="repete">
            <select
              className="field"
              value={draft.recurrence}
              onChange={(e) => {
                const r = e.target.value as Recurrence;
                patch({ recurrence: r });
                save({ recurrence: r });
              }}
            >
              {Object.entries(RECURRENCE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {draft.date && (
          <button className="label underline underline-offset-4 hover:text-ice" onClick={() => openDossier(draft.date)}>
            ver o dia · {longDay(draft.date)}
          </button>
        )}

        <div className="panel p-4 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="display text-xl">
              {{ feito: "Foi ao ar", nao_fiz: "Não fiz", pendente: "Pendente", agendado: "Agendado" }[statusOf(task)]}
            </span>
            <span
              onClickCapture={() => {
                save();
                setTimeout(() => {
                  const t = useStore.getState().tasks.find((x) => x.id === task.id);
                  if (t) setDraft({ ...t });
                }, 30);
              }}
            >
              <DoneControls t={task} className="[&_.ctl-label]:!inline" />
            </span>
          </div>
          {statusOf(task) === "feito" && !task.done && <p className="text-xs text-muted">Já passou, então conta como feito. Se não aconteceu, marque “não fiz”. Isso não muda nada no Google Agenda.</p>}
          {task.done && (
            <Field label="concluída em" hint="dá para corrigir a data e a hora">
              <input
                type="datetime-local"
                className="field"
                value={toLocalInput(draft.doneAt)}
                onChange={(e) => patch({ doneAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                onBlur={() => save()}
              />
            </Field>
          )}
          <Field label="como foi">
            <textarea
              className="field"
              placeholder="o que deu certo, o que mudar na próxima…"
              value={draft.howItWent}
              onChange={(e) => patch({ howItWent: e.target.value })}
              onBlur={() => save()}
            />
          </Field>
        </div>

        <div className="flex flex-wrap gap-2 justify-between pt-2">
          <span className="flex gap-2">
            <button className="btn btn-rec" onClick={() => (save(), setDel(true))}>
              apagar…
            </button>
            {!task.gcalId && (
              <button className="btn btn-ghost" onClick={() => trashTask(task.id)}>
                lixeira
              </button>
            )}
          </span>
          <button className="btn btn-primary" onClick={close}>
            salvar e fechar
          </button>
        </div>
        <CalendarChoice task={task} />
      </div>
      {del && <DeleteDialog ids={[task.id]} onClose={() => setDel(false)} />}
    </Sheet>
  );
}

/** em qual agenda do Google o item fica (quando há mais de uma sincronizada) */
function CalendarChoice({ task }: { task: Task }) {
  const profile = useStore((s) => s.profile);
  const [names, setNames] = useState(knownCalendars);
  const [busy, setBusy] = useState(false);
  const on = !DEMO && Boolean(profile.gcalLastSync);
  const cals = syncedCalendars(profile);

  useEffect(() => {
    if (on && cals.length > 1 && !names.length) listCalendars().then(setNames).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  if (!on) return null;
  const current = task.gcalId || task.gcalCalendarId ? calendarOf(task, profile) : defaultCalendar(profile);
  const label = (id: string) => names.find((c) => c.id === id)?.summary ?? id;

  return (
    <div className="pt-2">
      {cals.length > 1 && task.date ? (
        <Field label="agenda do Google">
          <select
            className="field"
            value={current}
            disabled={busy}
            onChange={async (e) => {
              setBusy(true);
              try {
                await moveToCalendar(task.id, e.target.value);
                useStore.getState().toast(`Agora em: ${label(e.target.value)}`);
              } catch (err) {
                useStore.getState().toast(errMsg(err, "Não mudou de agenda."), "erro");
              } finally {
                setBusy(false);
              }
            }}
          >
            {cals.map((id) => (
              <option key={id} value={id}>
                {label(id)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <p className="label mt-2">{task.gcalId ? `sincronizada · ${label(current)}` : task.date ? "vai para o Google na próxima sincronização" : "sem data: fica só aqui"}</p>
    </div>
  );
}
