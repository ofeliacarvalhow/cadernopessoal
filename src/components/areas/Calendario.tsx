"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import type { DateSelectArg, EventDropArg, EventInput, DatesSetArg } from "@fullcalendar/core";
import type { EventResizeDoneArg } from "@fullcalendar/interaction";
import { addDaysStr, fmt, todayStr, ymd } from "@/lib/dates";
import { groupById, useStore } from "@/lib/store";
import { isDone, statusOf } from "@/lib/tasks";
import { GroupDot, Field, SectionTitle, Sheet } from "../ui";

const VIEWS = [
  { id: "dayGridMonth", label: "mês" },
  { id: "timeGridWeek", label: "semana" },
  { id: "timeGridDay", label: "dia" },
  { id: "year", label: "ano" },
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
            title: (isDone(t) ? "✓ " : statusOf(t) === "nao_fiz" ? "✕ " : "") + t.title,
            allDay,
            backgroundColor: t.kind === "event" ? `${color}` : "rgba(15,21,39,.95)",
            borderColor: color,
            textColor: t.kind === "event" && ["#e8edf7", "#ffd23d", "#5fd4ff", "#38e07b", "#9aa7bd"].includes(color) ? "#04050a" : "#e9eef8",
            classNames: [isDone(t) ? "is-done" : "", statusOf(t) === "nao_fiz" ? "is-missed" : "", t.kind === "event" ? "is-event" : "is-task"],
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
          allDay: view !== "dayGridMonth",
          display: "list-item",
          editable: false,
          classNames: ["is-done"],
          borderColor: groupById(groups, t.groupId)?.color ?? "#5d6880",
        })),
    [tasks, groups, view],
  );

  const [year, setYear] = useState(new Date().getFullYear());
  const change = (v: string) => {
    if (v === "year") {
      const d = cal.current?.getApi().getDate();
      if (d) setYear(d.getFullYear());
    } else if (view === "year") {
      // volta para o mês/semana/dia dentro do ano que estava aberto
      setTimeout(() => {
        const api = cal.current?.getApi();
        api?.changeView(v);
        if (api && api.getDate().getFullYear() !== year) api.gotoDate(new Date(year, new Date().getMonth(), 1));
      }, 0);
    } else cal.current?.getApi().changeView(v);
    setView(v);
  };
  const nav = (dir: -1 | 0 | 1) => {
    if (view === "year") return setYear((y) => (dir === 0 ? new Date().getFullYear() : y + dir));
    const api = cal.current?.getApi();
    if (dir === -1) api?.prev();
    else if (dir === 1) api?.next();
    else api?.today();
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
    <div className="h-full flex flex-col min-h-0">
      <SectionTitle
        kicker="CH 02 · grade de programação · clique num dia para abrir"
        title={view === "year" ? String(year) : title || "Calendário"}
        right={
          <div className="flex flex-wrap gap-1.5">
            <button className="btn btn-sm" onClick={() => nav(-1)} aria-label="Anterior">
              ◂
            </button>
            <button className="btn btn-sm" onClick={() => nav(0)}>
              hoje
            </button>
            <button className="btn btn-sm" onClick={() => nav(1)} aria-label="Próximo">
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
      {view === "year" && (
        <div className="mt-3 flex-1 min-h-0">
          <YearGrid year={year} />
        </div>
      )}
      <div className={`mt-3 flex-1 min-h-0 panel p-1 sm:p-2 hn-cal ${view === "year" ? "hidden" : ""}`}>
        <FullCalendar
          ref={cal}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          locale={ptBrLocale}
          initialView={view === "year" ? "dayGridMonth" : view}
          headerToolbar={false}
          height="100%"
          events={[...events, ...doneUndated]}
          editable
          selectable
          selectMirror
          longPressDelay={350}
          eventLongPressDelay={350}
          selectLongPressDelay={350}
          nowIndicator
          firstDay={1}
          dayMaxEvents
          moreLinkClick={(a) => {
            openDossier(ymd(a.date));
            // nem popover nem troca de visão: o dia abre no popup
            return {} as unknown as string;
          }}
          moreLinkContent={(a) => `+${a.num}`}
          slotMinTime="06:00:00"
          slotDuration="01:00:00"
          snapDuration="00:15:00"
          expandRows
          scrollTime="08:00:00"
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          dateClick={(a) => {
            if (a.allDay) openDossier(ymd(a.date));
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
              <GroupDot group={g} />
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


/** o ano inteiro numa tela: 12 meses, cada dia mostra quantos itens tem; clicar abre o dia */
function YearGrid({ year }: { year: number }) {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const photos = useStore((s) => s.photos);
  const { openDossier } = useStore.getState();
  const today = todayStr();
  const photoDays = useMemo(() => new Set(photos.map((p) => p.date)), [photos]);
  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    const y = String(year);
    for (const t of tasks) {
      if (t.deletedAt || !t.date) continue;
      if (!t.date.startsWith(y) && !(t.endDate ?? "").startsWith(y)) continue;
      for (const d of onDayRange(t.date, t.endDate)) {
        if (!d.startsWith(y)) continue;
        const c = groupById(groups, t.groupId)?.color ?? "#5d6880";
        m.set(d, [...(m.get(d) ?? []), c]);
      }
    }
    return m;
  }, [tasks, groups, year]);

  return (
    <div className="h-full grid grid-cols-3 lg:grid-cols-4 grid-rows-4 lg:grid-rows-3 gap-1.5 sm:gap-3">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1);
        const lead = (first.getDay() + 6) % 7;
        const n = new Date(year, m + 1, 0).getDate();
        return (
          <div key={m} className="panel p-1 sm:p-2 flex flex-col min-h-0">
            <div className="display text-[13px] sm:text-base text-ice px-0.5 capitalize leading-none mb-1">{fmt(first, "MMMM")}</div>
            <div className="grid grid-cols-7 grid-rows-[auto_repeat(6,minmax(0,1fr))] gap-px flex-1 min-h-0">
              {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
                <span key={i} className="mono text-[8px] sm:text-[9px] text-dim text-center">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`l${i}`} />
              ))}
              {Array.from({ length: n }, (_, i) => {
                const d = ymd(new Date(year, m, i + 1));
                const items = byDay.get(d) ?? [];
                const isToday = d === today;
                return (
                  <button
                    key={d}
                    onClick={() => openDossier(d)}
                    className={`relative min-h-0 flex flex-col items-center justify-start pt-[1px] text-[9px] sm:text-[11px] mono leading-none hover:bg-glow2/40 ${isToday ? "bg-rec text-white" : items.length ? "bg-white/[0.06] text-text" : "text-muted"}`}
                    aria-label={`${d}: ${items.length} item(ns)${photoDays.has(d) ? ", tem fotos" : ""}`}
                  >
                    {i + 1}
                    <span className="absolute left-[2px] right-[2px] bottom-[2px] flex gap-px justify-center">
                      {items.slice(0, 3).map((c, k) => (
                        <span key={k} className="h-[3px] flex-1 max-w-[6px]" style={{ background: c }} />
                      ))}
                    </span>
                    {photoDays.has(d) && <span className="absolute top-[1px] right-[1px] w-[4px] h-[4px] bg-amber" />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function onDayRange(start: string, end: string | null): string[] {
  const out = [start];
  if (!end || end <= start) return out;
  let d = start;
  for (let i = 0; i < 62 && d < end; i++) {
    d = addDaysStr(d, 1);
    out.push(d);
  }
  return out;
}
