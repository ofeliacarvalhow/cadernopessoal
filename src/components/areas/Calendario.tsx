"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import multiMonthPlugin from "@fullcalendar/multimonth";
import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import type { DateSelectArg, EventDropArg, EventInput, DatesSetArg } from "@fullcalendar/core";
import type { EventResizeDoneArg } from "@fullcalendar/interaction";
import { addDaysStr, fmt, ymd } from "@/lib/dates";
import { groupById, useStore } from "@/lib/store";
import { Field, SectionTitle, Sheet } from "../ui";

const VIEWS = [
  { id: "dayGridMonth", label: "mês" },
  { id: "timeGridWeek", label: "semana" },
  { id: "timeGridDay", label: "dia" },
  { id: "multiMonthYear", label: "ano" },
] as const;

const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function Calendario() {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const photos = useStore((s) => s.photos);
  const { openTask, openDossier, updateTask } = useStore.getState();
  const cal = useRef<FullCalendar>(null);
  const [view, setView] = useState<string>(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "timeGridDay" : "dayGridMonth"));
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState<{ date: string; endDate: string | null; start: string | null; end: string | null } | null>(null);

  const photoDays = useMemo(() => new Set(photos.map((p) => p.date)), [photos]);

  const events: EventInput[] = useMemo(
    () =>
      tasks
        .filter((t) => !t.deletedAt && t.date)
        .map((t) => {
          const g = groupById(groups, t.groupId);
          const color = g?.color ?? "#5d6880";
          const allDay = !t.startTime;
          const ev: EventInput = {
            id: t.id,
            title: (t.done ? "✓ " : "") + t.title,
            allDay,
            backgroundColor: t.kind === "event" ? `${color}` : "rgba(15,21,39,.95)",
            borderColor: color,
            textColor: t.kind === "event" && ["#e8edf7", "#ffd23d", "#5fd4ff", "#38e07b", "#9aa7bd"].includes(color) ? "#04050a" : "#e9eef8",
            classNames: [t.done ? "is-done" : "", t.kind === "event" ? "is-event" : "is-task"],
          };
          if (allDay) {
            ev.start = t.date!;
            ev.end = addDaysStr(t.endDate ?? t.date!, 1);
          } else {
            ev.start = `${t.date}T${t.startTime}:00`;
            let endDate = t.endDate ?? t.date!;
            const endTime = t.endTime ?? null;
            if (endTime && !t.endDate && endTime <= t.startTime!) endDate = addDaysStr(t.date!, 1);
            ev.end = endTime ? `${endDate}T${endTime}:00` : undefined;
          }
          return ev;
        }),
    [tasks, groups],
  );

  // tarefas concluídas sem data aparecem no dia em que foram feitas
  const doneUndated: EventInput[] = useMemo(
    () =>
      tasks
        .filter((t) => !t.deletedAt && t.done && !t.date && t.doneAt)
        .map((t) => ({
          id: `done:${t.id}`,
          title: `✓ ${t.title}`,
          start: t.doneAt!,
          allDay: view === "dayGridMonth" || view === "multiMonthYear" ? false : true,
          display: "list-item",
          editable: false,
          classNames: ["is-done"],
          borderColor: groupById(groups, t.groupId)?.color ?? "#5d6880",
        })),
    [tasks, groups, view],
  );

  const change = (view: string) => {
    setView(view);
    cal.current?.getApi().changeView(view);
  };

  const onDrop = (arg: EventDropArg | EventResizeDoneArg) => {
    const e = arg.event;
    if (e.id.startsWith("done:")) return arg.revert();
    const t = tasks.find((x) => x.id === e.id);
    if (!t || !e.start) return arg.revert();
    if (e.allDay) {
      const endEx = e.end ? ymd(new Date(e.end.getTime() - 864e5)) : ymd(e.start);
      updateTask(t.id, { date: ymd(e.start), endDate: endEx !== ymd(e.start) ? endEx : null, startTime: null, endTime: null });
    } else {
      const end = e.end ?? new Date(e.start.getTime() + 60 * 60e3);
      const sameDay = ymd(end) === ymd(e.start) || (hm(end) === "00:00" && ymd(new Date(end.getTime() - 1)) === ymd(e.start));
      updateTask(t.id, {
        date: ymd(e.start),
        startTime: hm(e.start),
        endTime: hm(end) === "00:00" && sameDay ? "23:59" : hm(end),
        endDate: sameDay ? null : ymd(end),
      });
    }
  };

  const onSelect = (s: DateSelectArg) => {
    if (s.allDay) {
      const last = ymd(new Date(s.end.getTime() - 864e5));
      const first = ymd(s.start);
      if (first === last) {
        // um clique num dia: abre o dossiê do dia
        openDossier(first);
      } else setCreating({ date: first, endDate: last, start: null, end: null });
    } else {
      setCreating({ date: ymd(s.start), endDate: null, start: hm(s.start), end: hm(s.end) === "00:00" ? "23:59" : hm(s.end) });
    }
    cal.current?.getApi().unselect();
  };

  useEffect(() => {
    // FullCalendar precisa recalcular quando a área termina de crescer
    const t = setTimeout(() => cal.current?.getApi().updateSize(), 60);
    return () => clearTimeout(t);
  }, []);

  return (
    <div>
      <SectionTitle
        kicker="CH 02 · grade de programação"
        title={title || "Calendário"}
        right={
          <div className="flex flex-wrap gap-1.5">
            <button className="btn btn-sm" onClick={() => cal.current?.getApi().prev()} aria-label="Anterior">
              ◂
            </button>
            <button className="btn btn-sm" onClick={() => cal.current?.getApi().today()}>
              hoje
            </button>
            <button className="btn btn-sm" onClick={() => cal.current?.getApi().next()} aria-label="Próximo">
              ▸
            </button>
            <span className="w-2" />
            {VIEWS.map((v) => (
              <button key={v.id} className={`btn btn-sm ${view === v.id ? "btn-primary" : ""}`} onClick={() => change(v.id)}>
                {v.label}
              </button>
            ))}
            <button className="btn btn-sm btn-rec" onClick={() => setCreating({ date: ymd(new Date()), endDate: null, start: "09:00", end: "10:00" })}>
              + compromisso
            </button>
          </div>
        }
      />
      <p className="mt-2 text-sm text-muted">
        Clique num dia (inclusive passado) para ver o que estava marcado, o que foi feito, fotos e a anotação do dia. Arraste para criar, mover ou esticar.
      </p>

      <div className="mt-4 panel p-1.5 sm:p-3 hn-cal" style={{ height: view === "multiMonthYear" ? "auto" : "calc(100dvh - 230px)", minHeight: 520 }}>
        <FullCalendar
          ref={cal}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, multiMonthPlugin]}
          locale={ptBrLocale}
          initialView={view}
          headerToolbar={false}
          height={view === "multiMonthYear" ? "auto" : "100%"}
          events={[...events, ...doneUndated]}
          editable
          selectable
          selectMirror
          longPressDelay={350}
          eventLongPressDelay={350}
          selectLongPressDelay={350}
          nowIndicator
          firstDay={1}
          dayMaxEvents={4}
          slotMinTime="06:00:00"
          scrollTime="08:00:00"
          multiMonthMaxColumns={4}
          multiMonthMinWidth={260}
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          dateClick={(a) => {
            if (a.view.type === "multiMonthYear" || a.allDay) openDossier(ymd(a.date));
          }}
          navLinks
          navLinkDayClick={(d) => openDossier(ymd(d))}
          select={onSelect}
          eventClick={(a) => {
            a.jsEvent.preventDefault();
            const id = a.event.id.replace(/^done:/, "");
            openTask(id);
          }}
          eventDrop={onDrop}
          eventResize={onDrop}
          datesSet={(a: DatesSetArg) => setTitle(a.view.title)}
          dayCellClassNames={(a) => (photoDays.has(ymd(a.date)) ? ["has-photo"] : [])}
          dayCellContent={(a) => (
            <span className="flex items-center gap-1">
              {photoDays.has(ymd(a.date)) && <span title="tem fotos" className="w-1.5 h-1.5 bg-amber inline-block" />}
              {a.dayNumberText}
            </span>
          )}
        />
      </div>

      {creating && <CreateEvent init={creating} onClose={() => setCreating(null)} />}
    </div>
  );
}

function CreateEvent({ init, onClose }: { init: { date: string; endDate: string | null; start: string | null; end: string | null }; onClose: () => void }) {
  const groups = useStore((s) => s.groups);
  const { addTask, toast } = useStore.getState();
  const [f, setF] = useState({ title: "", description: "", groupId: null as string | null, kind: "event" as "event" | "task", ...init });
  const save = () => {
    if (!f.title.trim()) return;
    addTask({
      kind: f.kind,
      title: f.title.trim(),
      description: f.description,
      groupId: f.groupId,
      date: f.date,
      endDate: f.endDate && f.endDate !== f.date ? f.endDate : null,
      startTime: f.start || null,
      endTime: f.start ? f.end || null : null,
    });
    toast("Na grade.");
    onClose();
  };
  return (
    <Sheet open onClose={onClose} kicker="novo na grade" title={`${fmt(f.date, "EEE, dd/MM")}${f.start ? ` · ${f.start.replace(":", "h")}` : ""}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="título">
          <input className="field" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          {(["event", "task"] as const).map((k) => (
            <button type="button" key={k} className={`btn btn-sm ${f.kind === k ? "btn-primary" : ""}`} onClick={() => setF({ ...f, kind: k })}>
              {k === "event" ? "compromisso" : "tarefa"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="dia">
            <input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </Field>
          <Field label="até o dia">
            <input type="date" className="field" value={f.endDate ?? ""} min={f.date} onChange={(e) => setF({ ...f, endDate: e.target.value || null })} />
          </Field>
          <Field label="início">
            <input type="time" className="field" value={f.start ?? ""} onChange={(e) => setF({ ...f, start: e.target.value || null })} />
          </Field>
          <Field label="fim">
            <input type="time" className="field" value={f.end ?? ""} onChange={(e) => setF({ ...f, end: e.target.value || null })} />
          </Field>
        </div>
        <Field label="descrição">
          <textarea className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button
              type="button"
              key={g.id}
              className={`tag !text-[11px] !py-1 ${f.groupId === g.id ? "" : "opacity-55"}`}
              style={{ color: g.color, background: f.groupId === g.id ? `${g.color}22` : undefined }}
              onClick={() => setF({ ...f, groupId: f.groupId === g.id ? null : g.id })}
            >
              <span className="tag-dot" />
              <span className="text-text">{g.name}</span>
            </button>
          ))}
        </div>
        <button className="btn btn-primary w-full" disabled={!f.title.trim()}>
          pôr na grade
        </button>
      </form>
    </Sheet>
  );
}

