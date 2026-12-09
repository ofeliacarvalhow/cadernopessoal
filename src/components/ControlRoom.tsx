"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DEMO } from "@/lib/config";
import { addDaysStr, fmt, fromYmd, longDay, todayStr, weekRange, ymd } from "@/lib/dates";
import { groupById, useStore } from "@/lib/store";
import { startNotepad, useNotepad } from "@/lib/notepad";
import { byWhen, doneTime, isDone, isOnAgenda, onDay, pending, statusOf, whenLabel } from "@/lib/tasks";
import type { AreaId } from "@/lib/types";
import { PadStatus } from "./areas/Notas";
import { AREAS, GroupDot, Rec, SLOGAN, Timecode, Wordmark } from "./ui";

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
  useEffect(() => startNotepad(), []);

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
          <div className="screen-body">{children}</div>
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

  const latest = useLatestPhoto();
  return (
    <main className="min-h-dvh pb-24 lg:pb-[68px] lg:h-dvh lg:min-h-0 lg:overflow-hidden flex flex-col">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:flex-1 lg:min-h-0 flex flex-col">
        {/* ───── cabeçalho: tudo alinhado na linha de cima ───── */}
        <header className="relative pt-3 sm:pt-4 pb-3 border-b border-line shrink-0">
          <div className="flex items-center justify-between gap-3 label">
            <span className="flex items-center gap-3 min-w-0 overflow-hidden">
              <Rec />
              <span className="hidden sm:inline truncate">CH 00 · sala de controle</span>
              {DEMO && <span className="tag text-amber min-w-0 overflow-hidden"><span className="truncate">modo demonstração</span></span>}
            </span>
            {/* relógio, "Você está no ar," e nome com a telinha: uma coluna centralizada no canto */}
            <span className="onair-block">
              <span className="onair-clock" aria-label="hora">
                <span className="onair-ghost" aria-hidden>
                  88:88:88:88
                </span>
                <Timecode className="onair-time" />
              </span>
              <span className="onair-label">Você está no ar,</span>
              <button className="onair-who group" onClick={(e) => onOpen("perfil", e.currentTarget)} aria-label="Abrir o perfil">
                <span className="onair-name">{profile.nick || "sem nome"}</span>
                <span className="mini-crt" aria-hidden>
                  <span className="mini-crt-screen">
                    {avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatar} alt="" />
                    ) : (
                      <span className="mini-crt-initial">{(profile.nick || "?").slice(0, 1)}</span>
                    )}
                  </span>
                  <span className="mini-crt-led" />
                </span>
              </button>
            </span>
          </div>
          <div className="mt-2 lg:mt-1 flex items-end gap-x-6 gap-y-1 flex-wrap sm:pr-[210px] lg:pr-[250px]">
            <h1 className="m-0">
              <Wordmark className="text-[60px] sm:text-[84px] lg:text-[clamp(50px,8.6vh,96px)]" />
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
          {mon("memorias", "", <MemoriasPreview has={Boolean(latest)} />, { bg: latest })}
          {mon("spotify", "", <SpotifyPreview />, { red: true })}
          {mon("notas", "", <NotasPreview />)}
          <TestPattern />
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
    <div className="shrink-0 flex items-center justify-between gap-2 mono text-[clamp(9px,6.5cqh,11px)] tracking-[0.14em] uppercase text-ice/80 leading-none">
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
      <ScreenHead left={<>roteiro · {pend} pendência{pend === 1 ? "" : "s"}</>} right={late ? <span className="text-[#ff8f88]">{late} não fiz</span> : <Rec label="ao vivo" />} />
      <div className="shrink-0 display text-[clamp(18px,10cqh,38px)] leading-[1.05] mt-[2.5cqh] text-white">
        {todayCount ? `${todayCount} para hoje` : "Hoje está livre"}
      </div>
      <ul className="mt-[3cqh] flex-1 min-h-0 overflow-hidden flex flex-col gap-[1.6cqh]">
        {list.slice(0, 9).map((t) => {
          const g = groupById(groups, t.groupId);
          const isLate = statusOf(t) === "nao_fiz";
          return (
            <li key={t.id} className="flex items-center gap-2.5 text-[clamp(12px,4.6cqh,16px)] leading-tight shrink-0">
              <span className="w-3 grid place-items-center shrink-0">
                <GroupDot group={g ?? { name: "", color: "#5d6880" }} size={8} />
              </span>
              <span className="truncate text-[#eef3ff]">{t.title}</span>
              <span className={`ml-auto shrink-0 mono text-[clamp(10px,3.6cqh,12px)] ${isLate ? "text-[#ff8f88]" : "text-ice/70"}`}>{whenLabel(t, today)}</span>
            </li>
          );
        })}
        {!list.length && <li className="text-ice/70">Nada no roteiro. Anote a próxima.</li>}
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
      <ScreenHead left="programação" right={fmt(today, "MMM yyyy")} />
      <div className="mt-[5cqh] grid grid-cols-7 gap-[clamp(2px,1.2cqw,6px)] flex-1 min-h-0">
        {days.map((d) => {
          const items = onDay(tasks, d);
          const isToday = d === today;
          return (
            <div
              key={d}
              className={`flex flex-col min-h-0 overflow-hidden rounded-[6px] border ${isToday ? "border-rec bg-rec/10" : "border-ice/15"} px-[clamp(3px,1cqw,6px)] py-[3cqh]`}
            >
              <span className="mono text-[clamp(8px,6cqh,10px)] uppercase text-ice/70 leading-none">{fmt(d, "EEEEEE")}</span>
              <span className={`display text-[clamp(13px,17cqh,30px)] leading-[1.05] mt-[2cqh] ${isToday ? "text-white" : "text-ice"}`}>{fmt(d, "d")}</span>
              <div className="flex-1 min-h-0 overflow-hidden flex flex-col justify-end gap-[2px]">
                {items.slice(0, 5).map((t) => (
                  <span
                    key={t.id}
                    className="shrink-0 h-[clamp(2px,3cqh,5px)] rounded-[1px]"
                    style={{ background: groupById(groups, t.groupId)?.color ?? "#5d6880", opacity: isDone(t) ? 0.4 : 1 }}
                  />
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
      <ScreenHead left="google cloud" right={on ? <Rec label="link" /> : "off"} />
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center">
        {on ? (
          <Wordmark text="EM SINTONIA" className="wordmark-center text-[clamp(26px,min(32cqh,15cqw),76px)]" />
        ) : (
          <div className="display text-[clamp(18px,17cqh,34px)] text-ice/60 leading-none">Please stand by</div>
        )}
        <div className="mono text-[clamp(9px,6cqh,11px)] text-ice/70 mt-[5cqh]">
          {status.state === "syncing" ? "sincronizando…" : on ? `última ${fmt(profile.gcalLastSync!, "dd/MM HH:mm")}` : DEMO ? "indisponível na demo" : "toque para ligar"}
        </div>
      </div>
    </>
  );
}

function ArquivoPreview() {
  const tasks = useStore((s) => s.tasks);
  const week = weekRange(new Date());
  const done = tasks.filter((t) => {
    if (t.deletedAt || !isDone(t)) return false;
    const at = doneTime(t);
    return at !== null && new Date(at) >= week.start && new Date(at) <= week.end;
  });
  return (
    <>
      <ScreenHead left="já foi ao ar" right="semana" />
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
        <Wordmark text={String(done.length)} className="wordmark-center text-[clamp(40px,60cqh,130px)]" />
        <div className="mono text-[clamp(9px,6cqh,11px)] text-ice/70 mt-[3cqh]">concluídas na semana</div>
      </div>
    </>
  );
}

/** visor de câmera por cima da última foto */
function MemoriasPreview({ has }: { has: boolean }) {
  const photos = useStore((s) => s.photos);
  const today = todayStr();
  const n = photos.filter((p) => p.date === today).length;
  return (
    <div className="vf" aria-hidden>
      <span className="vf-corner vf-tl" />
      <span className="vf-corner vf-tr" />
      <span className="vf-corner vf-bl" />
      <span className="vf-corner vf-br" />
      <div className="vf-row">
        <span className="flex items-center gap-1.5">
          <span className="rec-dot" />
          <span className="text-[#ff6a60]">REC</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="hidden sm:inline">4K 24P</span>
          <span className="vf-batt">
            <i />
            <i />
            <i />
          </span>
        </span>
      </div>
      <span className="vf-focus">
        <span />
      </span>
      {!has && <span className="vf-empty">sem imagem</span>}
      <div className="vf-row vf-bottom">
        <Timecode className="text-white" />
        <span>{n ? `${n} hoje` : `${photos.length} foto${photos.length === 1 ? "" : "s"}`}</span>
      </div>
    </div>
  );
}

function SpotifyPreview() {
  const playlists = useStore((s) => s.playlists);
  const active = useStore((s) => s.activePlaylistId);
  const p = playlists.find((x) => x.id === active);
  return (
    <>
      <ScreenHead left="trilha" right={<span className={`onair text-[clamp(9px,6.5cqh,11px)] ${p ? "" : "off"}`}>on air</span>} />
      <div className="relative flex-1 min-h-[16px] my-[4cqh]" aria-hidden>
        <div className="absolute inset-0 flex items-end gap-[3px]">
          {Array.from({ length: 22 }, (_, i) => (
            <span
              key={i}
              className="flex-1 bg-[#ff6a60] rounded-t-[1px]"
              style={{
                height: `${22 + ((i * 37) % 70)}%`,
                transformOrigin: "bottom",
                animation: p ? `eq ${0.6 + (i % 5) * 0.17}s ease-in-out ${i * 0.05}s infinite alternate` : "none",
                opacity: p ? 0.9 : 0.35,
              }}
            />
          ))}
        </div>
      </div>
      <div className="shrink-0 mono text-[clamp(10px,6.5cqh,12px)] text-[#ffe1de] truncate leading-none">{p ? p.name || "playlist" : "nenhuma playlist"}</div>
      <style>{`@keyframes eq{from{transform:scaleY(.25)}to{transform:scaleY(1)}}`}</style>
    </>
  );
}

function NotasPreview() {
  const body = useNotepad((s) => s.body);
  const text = body.trim();
  return (
    <>
      <ScreenHead left="bloco de notas" right={<PadStatus compact />} />
      <div className="relative flex-1 min-h-0 mt-[5cqh] overflow-hidden notepad-peek">
        {text ? (
          <p className="whitespace-pre-wrap break-words text-[clamp(11px,5.4cqh,14px)] leading-[1.45] text-[#eef3ff]">{text.slice(0, 600)}</p>
        ) : (
          <p className="display text-[clamp(16px,13cqh,26px)] text-ice/70 leading-tight">Toque para escrever</p>
        )}
      </div>
    </>
  );
}

/** monitor decorativo: barras de cor e "sem sinal" */
function TestPattern() {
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
        <div className="screen-body items-center justify-center">
          <div className="bg-black/80 px-[clamp(8px,4cqw,16px)] py-[clamp(4px,4cqh,8px)] border border-white/30">
            <div className="display text-[clamp(15px,14cqh,26px)] text-white leading-none tracking-[0.06em]">SEM SINAL</div>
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
