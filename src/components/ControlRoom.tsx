"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DEMO } from "@/lib/config";
import { addDaysStr, fmt, fromYmd, longDay, todayStr, weekRange, ymd } from "@/lib/dates";
import { groupById, useStore } from "@/lib/store";
import { byWhen, doneOnDay, doneTime, isDone, isOnAgenda, onDay, pending, statusOf, whenLabel } from "@/lib/tasks";
import type { AreaId } from "@/lib/types";
import { AREAS, Rec, SLOGAN, Timecode, Wordmark } from "./ui";

type Register = (id: AreaId, el: HTMLElement | null) => void;

export function ControlRoom({ onOpen, registerMonitor }: { onOpen: (id: AreaId, el: HTMLElement | null) => void; registerMonitor: Register }) {
  const profile = useStore((s) => s.profile);
  const urls = useStore((s) => s.urls);
  const avatar = profile.avatarPath ? urls[profile.avatarPath] : null;
  const [today, setToday] = useState(todayStr());
  useEffect(() => {
    const id = setInterval(() => setToday(todayStr()), 60_000);
    return () => clearInterval(id);
  }, []);

  const mon = (id: AreaId, cls: string, children: ReactNode, opts: { red?: boolean; bg?: string | null } = {}) => {
    const meta = AREAS.find((a) => a.id === id)!;
    return (
      <button
        ref={(el) => registerMonitor(id, el)}
        className={`monitor min-h-0 ${cls}`}
        onClick={(e) => onOpen(id, e.currentTarget)}
        aria-label={`Abrir ${meta.name}`}
      >
        <div className={`screen ${opts.red ? "screen-red" : ""}`}>
          {opts.bg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={opts.bg} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80" />
          )}
          <div className="screen-rolling" />
          <div className="relative z-[4] h-full p-3 sm:p-4 flex flex-col">{children}</div>
        </div>
        <div className="monitor-foot">
          <span className="mono text-[11px] tracking-[0.14em] uppercase text-muted truncate">
            <span className="text-ice">CH {meta.ch}</span> · {meta.name}
          </span>
          <span className="flex gap-1.5 shrink-0">
            <span className="knob" />
            <span className="knob" />
          </span>
        </div>
      </button>
    );
  };

  return (
    <main className="min-h-dvh pb-24 lg:pb-[68px] lg:h-dvh lg:min-h-0 lg:overflow-hidden flex flex-col">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:flex-1 lg:min-h-0 flex flex-col">
        {/* ───── cabeçalho: tudo alinhado na linha de cima ───── */}
        <header className="pt-3 sm:pt-4 pb-3 border-b border-line shrink-0">
          <div className="flex items-center justify-between gap-3 label">
            <span className="flex items-center gap-3 min-w-0">
              <Rec />
              <span className="hidden sm:inline truncate">CH 00 · sala de controle</span>
              {DEMO && <span className="tag text-amber">modo demonstração</span>}
            </span>
            <span className="flex items-center gap-4 shrink-0">
              <Timecode className="text-ice text-[13px] hidden sm:inline" />
              <button className="flex items-center gap-2.5 text-left group" onClick={(e) => onOpen("perfil", e.currentTarget)} aria-label="Abrir o perfil">
                <span className="w-8 h-8 bg-panel2 border border-line2 overflow-hidden grid place-items-center shrink-0">
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="display text-base text-ice">{(profile.nick || "?").slice(0, 1)}</span>
                  )}
                </span>
                <span className="leading-tight">
                  <span className="block text-[9.5px]">no ar</span>
                  <span className="block display text-[15px] tracking-[0.04em] text-text group-hover:text-ice normal-case">{profile.nick || "sem nome"}</span>
                </span>
              </button>
            </span>
          </div>
          <div className="mt-2 lg:mt-1 flex items-end gap-x-6 gap-y-1 flex-wrap">
            <h1 className="m-0">
              <Wordmark className="text-[64px] sm:text-[88px] lg:text-[clamp(56px,10.5vh,104px)]" />
            </h1>
            <div className="pb-2 min-w-0">
              <p className="text-ice/85 text-[13.5px] sm:text-[15px]">{SLOGAN}</p>
              <p className="mt-1 label">{longDay(today)}</p>
            </div>
          </div>
        </header>

        {/* ───── parede de monitores: no computador cabe numa tela só ───── */}
        <section
          className="mt-3 lg:mt-4 grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4 auto-rows-[158px] sm:auto-rows-[200px] lg:auto-rows-auto lg:grid-rows-3 lg:flex-1 lg:min-h-0"
          aria-label="Monitores"
        >
          {mon("pauta", "col-span-2 row-span-2", <PautaPreview today={today} />)}
          {mon("calendario", "col-span-2", <CalPreview today={today} />)}
          {mon("agenda", "", <AgendaPreview />)}
          {mon("arquivo", "", <ArquivoPreview />)}
          {mon("memorias", "", <MemoriasPreview />, { bg: useLatestPhoto() })}
          {mon("spotify", "", <SpotifyPreview />, { red: true })}
          {mon("perfil", "", <PerfilPreview />)}
          <TestPattern today={today} />
        </section>

        <footer className="mt-10 pt-5 border-t border-line flex items-center justify-between gap-4 flex-wrap lg:hidden">
          <span className="display text-2xl text-muted">Fim da transmissão</span>
          <span className="label">miravision · uso pessoal</span>
        </footer>
      </div>
    </main>
  );
}

function useLatestPhoto() {
  const photos = useStore((s) => s.photos);
  const urls = useStore((s) => s.urls);
  const last = useMemo(() => [...photos].sort((a, b) => (a.date + a.createdAt < b.date + b.createdAt ? 1 : -1))[0], [photos]);
  return last ? (urls[last.thumbPath] ?? null) : null;
}

function ScreenHead({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 mono text-[10.5px] tracking-[0.14em] uppercase text-ice/80">
      <span className="truncate">{left}</span>
      {right && <span className="shrink-0">{right}</span>}
    </div>
  );
}

function PautaPreview({ today }: { today: string }) {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const pend = useMemo(() => pending(tasks).length, [tasks]);
  const list = useMemo(() => tasks.filter((t) => isOnAgenda(t)).sort(byWhen), [tasks]);
  const late = list.filter((t) => statusOf(t) === "nao_fiz").length;
  const todayCount = list.filter((t) => t.date === today && statusOf(t) !== "nao_fiz").length;
  return (
    <>
      <ScreenHead left={<>em pauta · {pend} pendência{pend === 1 ? "" : "s"}</>} right={late ? <span className="text-[#ff8f88]">{late} não fiz</span> : <Rec label="ao vivo" />} />
      <div className="display text-[26px] sm:text-4xl lg:text-[clamp(22px,4vh,36px)] mt-1.5 text-white">
        {todayCount ? `${todayCount} para hoje` : "Hoje está livre"}
      </div>
      <ul className="mt-3 flex-1 min-h-0 overflow-hidden space-y-1.5 sm:space-y-2">
        {list.slice(0, 7).map((t) => {
          const g = groupById(groups, t.groupId);
          const isLate = statusOf(t) === "nao_fiz";
          return (
            <li key={t.id} className="flex items-center gap-2.5 text-[13.5px] sm:text-[15px]">
              <span className="w-2 h-2 shrink-0" style={{ background: g?.color ?? "#5d6880" }} />
              <span className="truncate text-[#eef3ff]">{t.title}</span>
              <span className={`ml-auto shrink-0 mono text-[11px] ${isLate ? "text-[#ff8f88]" : "text-ice/70"}`}>{whenLabel(t, today)}</span>
            </li>
          );
        })}
        {!list.length && <li className="text-ice/70">Nada na pauta. Anote a próxima.</li>}
      </ul>
    </>
  );
}

function CalPreview({ today }: { today: string }) {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const { start } = weekRange(fromYmd(today));
  const days = Array.from({ length: 7 }, (_, i) => addDaysStr(ymd(start), i));
  return (
    <>
      <ScreenHead left={<>grade da semana</>} right={fmt(today, "MMM yyyy")} />
      <div className="mt-2 grid grid-cols-7 gap-1 flex-1 min-h-0">
        {days.map((d) => {
          const items = onDay(tasks, d);
          const isToday = d === today;
          return (
            <div key={d} className={`flex flex-col min-h-0 border ${isToday ? "border-rec bg-rec/10" : "border-ice/15"} px-1 py-1`}>
              <span className="mono text-[9.5px] uppercase text-ice/70">{fmt(d, "EEEEEE")}</span>
              <span className={`display text-lg sm:text-2xl ${isToday ? "text-white" : "text-ice"}`}>{fmt(d, "d")}</span>
              <div className="mt-auto flex flex-col gap-[3px]">
                {items.slice(0, 4).map((t) => (
                  <span key={t.id} className="h-[4px] sm:h-[5px]" style={{ background: groupById(groups, t.groupId)?.color ?? "#5d6880", opacity: isDone(t) ? 0.4 : 1 }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function AgendaPreview() {
  const profile = useStore((s) => s.profile);
  const status = useStore((s) => s.gcalStatus);
  const on = Boolean(profile.gcalLastSync) && !DEMO;
  return (
    <>
      <ScreenHead left="link google" right={on ? <Rec label="link" /> : "off"} />
      <div className="flex-1 grid place-items-center text-center">
        <div>
          <div className={`display text-2xl sm:text-3xl ${on ? "text-white" : "text-ice/60"}`}>{on ? "Em sincronia" : "Please stand by"}</div>
          <div className="mono text-[10.5px] text-ice/70 mt-1">
            {status.state === "syncing" ? "sincronizando…" : on ? `última ${fmt(profile.gcalLastSync!, "dd/MM HH:mm")}` : DEMO ? "indisponível na demo" : "toque para ligar"}
          </div>
        </div>
      </div>
    </>
  );
}

function ArquivoPreview() {
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const week = weekRange(new Date());
  const done = tasks.filter((t) => {
    if (t.deletedAt || !isDone(t)) return false;
    const at = doneTime(t);
    return at !== null && new Date(at) >= week.start && new Date(at) <= week.end;
  });
  const per = groups
    .map((g) => ({ g, n: done.filter((t) => t.groupId === g.id).length }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  const max = Math.max(1, ...per.map((x) => x.n));
  return (
    <>
      <ScreenHead left="já foi ao ar" right="semana" />
      <div className="display text-4xl sm:text-5xl text-white mt-1">{done.length}</div>
      <div className="mono text-[10.5px] text-ice/70">concluídas na semana</div>
      <div className="mt-auto space-y-1">
        {per.map(({ g, n }) => (
          <div key={g.id} className="flex items-center gap-1.5">
            <span className="h-[5px]" style={{ width: `${(n / max) * 100}%`, background: g.color }} />
            <span className="mono text-[9.5px] text-ice/80 shrink-0">{n}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function MemoriasPreview() {
  const photos = useStore((s) => s.photos);
  const today = todayStr();
  const n = photos.filter((p) => p.date === today).length;
  return (
    <>
      <ScreenHead left="memórias" right={`${photos.length} fotos`} />
      <div className="mt-auto">
        <div className="display text-xl sm:text-2xl text-white drop-shadow-[0_2px_6px_#000]">{n ? `${n} de hoje` : photos.length ? "Último registro" : "Sem imagem"}</div>
      </div>
    </>
  );
}

function SpotifyPreview() {
  const playlists = useStore((s) => s.playlists);
  const active = useStore((s) => s.activePlaylistId);
  const p = playlists.find((x) => x.id === active);
  return (
    <>
      <ScreenHead left="trilha" right={<span className={`onair text-[11px] ${p ? "" : "off"}`}>on air</span>} />
      <div className="flex-1 flex items-end gap-[3px] pb-2 pt-3" aria-hidden>
        {Array.from({ length: 22 }, (_, i) => (
          <span
            key={i}
            className="flex-1 bg-[#ff6a60]"
            style={{ height: `${20 + ((i * 37) % 70)}%`, transformOrigin: "bottom", animation: p ? `eq ${0.6 + (i % 5) * 0.17}s ease-in-out ${i * 0.05}s infinite alternate` : "none", opacity: p ? 0.85 : 0.3 }}
          />
        ))}
      </div>
      <div className="mono text-[11px] text-[#ffe1de] truncate">{p ? p.name || "playlist" : "nenhuma playlist"}</div>
      <style>{`@keyframes eq{from{transform:scaleY(.25)}to{transform:scaleY(1)}}`}</style>
    </>
  );
}

function PerfilPreview() {
  const profile = useStore((s) => s.profile);
  const urls = useStore((s) => s.urls);
  const avatar = profile.avatarPath ? urls[profile.avatarPath] : null;
  return (
    <>
      <ScreenHead left="apresentadora" />
      <div className="flex-1 flex items-center gap-3 min-h-0">
        <div className="w-14 h-14 sm:w-20 sm:h-20 shrink-0 border border-ice/40 overflow-hidden grid place-items-center bg-black/40">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="w-full h-full object-cover grayscale-[0.3] contrast-125" />
          ) : (
            <span className="display text-3xl text-ice">{(profile.nick || "?").slice(0, 1)}</span>
          )}
        </div>
        <div className="min-w-0">
          <div className="display text-xl sm:text-2xl text-white truncate">{profile.nick || "Sem nome"}</div>
          <div className="text-[12px] text-ice/80 line-clamp-2">{profile.bio || "sem bio"}</div>
        </div>
      </div>
    </>
  );
}

/** monitor decorativo: barras de cor, canal e hora */
function TestPattern({ today }: { today: string }) {
  const tasks = useStore((s) => s.tasks);
  const doneToday = doneOnDay(tasks, today).length;
  return (
    <div className="monitor !cursor-default" aria-hidden>
      <div className="screen !bg-black">
        <div className="absolute inset-0 grid grid-cols-7 h-[66%]">
          {["#e9eef8", "#ffd23d", "#5fd4ff", "#38e07b", "#ff3b30", "#1f4fe0", "#0a0e19"].map((c) => (
            <span key={c} style={{ background: c, opacity: 0.78 }} />
          ))}
        </div>
        <div className="absolute left-0 right-0 bottom-0 h-[34%] grid grid-cols-4">
          {["#1f4fe0", "#04050a", "#e9eef8", "#04050a"].map((c, i) => (
            <span key={i} style={{ background: c, opacity: 0.7 }} />
          ))}
        </div>
        <div className="relative z-[4] h-full grid place-items-center">
          <div className="bg-black/80 px-3 py-1.5 text-center border border-white/30">
            <div className="display text-lg text-white">CH 00</div>
            <div className="mono text-[10px] text-ice">{doneToday} feitas hoje</div>
          </div>
        </div>
      </div>
      <div className="monitor-foot">
        <span className="mono text-[11px] tracking-[0.14em] uppercase text-muted">barras · teste</span>
        <span className="flex gap-1.5">
          <span className="knob" />
          <span className="knob" />
        </span>
      </div>
    </div>
  );
}
