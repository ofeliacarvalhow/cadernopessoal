"use client";

import { useEffect, useRef, useState } from "react";
import { addDaysStr, longDay, todayStr } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { doneOnDay, doneTime, hhmm, onDay, statusOf, whenLabel } from "@/lib/tasks";
import type { Photo } from "@/lib/types";
import { QuickAdd } from "./QuickAdd";
import { ColorPick, DoneControls, KindToggle } from "./ItemBits";
import { Empty, Modal } from "./ui";

/** dossiê do dia: o que estava marcado, o que foi feito e quando, fotos e anotação livre */
export function DayDossier() {
  const date = useStore((s) => s.dossierDate);
  const open = useStore((s) => s.openDossier);
  if (!date) return null;
  return (
    <Modal size="lg" onClose={() => open(null)} kicker={date === todayStr() ? "hoje" : date < todayStr() ? "arquivo do dia" : "dia na grade"} title={longDay(date)}>
      <DayBody date={date} />
    </Modal>
  );
}

export function DayBody({ date }: { date: string }) {
  const tasks = useStore((s) => s.tasks);
  const photos = useStore((s) => s.photos);
  const urls = useStore((s) => s.urls);
  const note = useStore((s) => s.notes[date]?.text ?? "");
  const { openTask, openDossier, setNote, ensureUrls } = useStore.getState();
  const [text, setText] = useState(note);
  const [view, setView] = useState<Photo | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setText(note), [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const scheduled = onDay(tasks, date);
  const done = doneOnDay(tasks, date);
  const dayPhotos = photos.filter((p) => p.date === date);

  useEffect(() => {
    ensureUrls(dayPhotos.map((p) => p.thumbPath));
  }, [date, dayPhotos.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const onText = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(date, v), 600);
  };

  return (
    <div className="grid lg:grid-cols-2 gap-x-8 gap-y-6 items-start">
      <div className="flex items-center gap-2 lg:col-span-2">
        <button className="btn btn-sm" onClick={() => openDossier(addDaysStr(date, -1))}>
          ◂ dia anterior
        </button>
        <button className="btn btn-sm" onClick={() => openDossier(addDaysStr(date, 1))}>
          próximo ▸
        </button>
        {date !== todayStr() && (
          <button className="btn btn-sm btn-ghost" onClick={() => openDossier(todayStr())}>
            hoje
          </button>
        )}
      </div>

      <section>
        <h3 className="label mb-2">na grade · {scheduled.length}</h3>
        {scheduled.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {scheduled.map((t) => (
              <li key={t.id} className="py-2.5 flex gap-3 items-start">
                <span className="mt-0.5">
                  <ColorPick t={t} />
                </span>
                <div className="min-w-0 flex-1">
                  <button className="text-left w-full" onClick={() => openTask(t.id)}>
                    <span className={`block ${statusOf(t) === "feito" ? "text-muted" : statusOf(t) === "nao_fiz" ? "text-[#ffc1bc]" : ""}`}>{t.title}</span>
                  </button>
                  <span className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="mono text-[11px] text-ice/80">{whenLabel(t, date) || "dia todo"}</span>
                    <KindToggle t={t} />
                  </span>
                  {t.description && <span className="block mt-1 text-sm text-muted whitespace-pre-line">{t.description}</span>}
                </div>
                <DoneControls t={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted text-sm">Nada marcado para este dia.</p>
        )}
        <div className="mt-3">
          <QuickAdd defaultDate={date} compact />
        </div>
      </section>

      <section>
        <h3 className="label mb-2">foi ao ar · {done.length}</h3>
        {done.length ? (
          <ul className="space-y-3">
            {done.map((t) => (
              <li key={t.id} className="panel p-3">
                <button className="w-full text-left" onClick={() => openTask(t.id)}>
                  <span className="flex items-center gap-3">
                    <span className="mono text-phos text-[13px]">{hhmm(doneTime(t)!)}</span>
                    <span className="font-medium">{t.title}</span>
                  </span>
                  {t.description && <span className="block mt-1.5 text-sm text-muted whitespace-pre-line">{t.description}</span>}
                  {t.howItWent && (
                    <span className="block mt-2 text-sm border-l-2 border-glow pl-3 text-ice/90 whitespace-pre-line">
                      <span className="label block !text-[10px]">como foi</span>
                      {t.howItWent}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted text-sm">Nenhuma conclusão registrada neste dia.</p>
        )}
      </section>

      <section>
        <h3 className="label mb-2">fotos · {dayPhotos.length}</h3>
        {dayPhotos.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {dayPhotos.map((p) => (
              <button key={p.id} className="text-left group" onClick={() => setView(p)}>
                <span className="block aspect-square bg-panel2 overflow-hidden viewfinder">
                  {urls[p.thumbPath] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urls[p.thumbPath]} alt={p.caption || "foto"} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  )}
                </span>
                {p.caption && <span className="block mt-1 text-[13px] text-muted line-clamp-2">{p.caption}</span>}
              </button>
            ))}
          </div>
        ) : (
          <Empty>Sem fotos deste dia. Adicione pelas Memórias.</Empty>
        )}
      </section>

      <section>
        <h3 className="label mb-2">anotação do dia</h3>
        <textarea className="field !min-h-[140px]" placeholder="o que rolou, o que ficou na cabeça…" value={text} onChange={(e) => onText(e.target.value)} onBlur={() => setNote(date, text)} />
      </section>

      {view && <PhotoViewer photo={view} onClose={() => setView(null)} />}
    </div>
  );
}

export function PhotoViewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const urls = useStore((s) => s.urls);
  useEffect(() => {
    useStore.getState().ensureUrls([photo.path]);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [photo.path, onClose]);
  const src = urls[photo.path] ?? urls[photo.thumbPath];
  return (
    <div className="fixed inset-0 z-[70] bg-black/95 flex flex-col" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 h-12 border-b border-line">
        <span className="label">{photo.date.split("-").reverse().join("/")}</span>
        <button className="btn btn-sm" onClick={onClose}>
          fechar ✕
        </button>
      </div>
      <div className="flex-1 min-h-0 grid place-items-center p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt={photo.caption || "foto"} className="max-w-full max-h-full object-contain" />}
      </div>
      {photo.caption && <p className="px-5 pb-6 pt-2 text-center text-ice">{photo.caption}</p>}
    </div>
  );
}
