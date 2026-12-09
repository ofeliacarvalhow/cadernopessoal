"use client";

import { useEffect, useRef, useState } from "react";
import { addDaysStr, longDay, todayStr } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { doneOnDay, doneTime, hhmm, onDay, statusOf, whenLabel } from "@/lib/tasks";
import { isVideo, type Photo } from "@/lib/types";
import { QuickAdd } from "./QuickAdd";
import { ColorPick, DoneControls, KindToggle } from "./ItemBits";
import { Empty, Modal , Portal } from "./ui";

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
                {isVideo(p) && <span className="block mt-1 label !text-[10px]">▶ vídeo</span>}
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

      {view && <PhotoViewer photo={view} list={dayPhotos} onClose={() => setView(null)} />}
    </div>
  );
}

export function PhotoViewer({ photo, list, onClose, editable }: { photo: Photo; list?: Photo[]; onClose: () => void; editable?: boolean }) {
  const urls = useStore((s) => s.urls);
  const photos = useStore((s) => s.photos);
  const all = list && list.length ? list : [photo];
  const [id, setId] = useState(photo.id);
  const [del, setDel] = useState(false);
  // a foto pode ter sido editada ou apagada: lê sempre a versão do store
  const cur = photos.find((p) => p.id === id) ?? all.find((p) => p.id === id) ?? all[0];
  const i = Math.max(0, all.findIndex((p) => p.id === cur.id));
  const go = (k: number) => {
    const n = all[(i + k + all.length) % all.length];
    if (n) (setId(n.id), setDel(false));
  };
  useEffect(() => {
    const want = [cur.path, all[(i + 1) % all.length]?.path, all[(i - 1 + all.length) % all.length]?.path].filter(Boolean) as string[];
    useStore.getState().ensureUrls(want);
  }, [cur.path, i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT") return;
      // no vídeo, as setas avançam o vídeo
      if (tag === "VIDEO" && e.key !== "Escape") return;
      if (e.key === "Escape") (e.stopPropagation(), onClose());
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });
  const src = urls[cur.path] ?? urls[cur.thumbPath];
  const { updatePhoto, deletePhoto } = useStore.getState();
  return (
    <Portal>
      <div data-top-dialog className="fixed inset-0 z-[80] bg-black/95 flex flex-col" role="dialog" aria-modal="true" aria-label="Foto">
        <div className="flex items-center justify-between gap-3 px-4 h-12 border-b border-line shrink-0">
          <span className="label">
            {cur.date.split("-").reverse().join("/")}
            {all.length > 1 && ` · ${i + 1} de ${all.length}`}
            {isVideo(cur) ? " · vídeo" : !urls[cur.path] ? " · carregando a foto inteira…" : ""}
          </span>
          <button className="btn btn-sm" onClick={onClose}>
            fechar ✕
          </button>
        </div>
        <div className="relative flex-1 min-h-0">
          {isVideo(cur) ? (
            urls[cur.path] ? (
              <video key={cur.id} src={urls[cur.path]} poster={urls[cur.thumbPath]} controls playsInline autoPlay className="absolute inset-0 w-full h-full object-contain p-3 bg-black" />
            ) : (
              <span className="absolute inset-0 grid place-items-center label">carregando o vídeo…</span>
            )
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            src && <img key={cur.id} src={src} alt={cur.caption || "foto"} className="absolute inset-0 w-full h-full object-contain p-3" />
          )}
          {all.length > 1 && (
            <>
              <button className="absolute left-2 top-1/2 -translate-y-1/2 btn !px-3 !py-4 bg-black/60" onClick={() => go(-1)} aria-label="Foto anterior">
                ◂
              </button>
              <button className="absolute right-2 top-1/2 -translate-y-1/2 btn !px-3 !py-4 bg-black/60" onClick={() => go(1)} aria-label="Próxima foto">
                ▸
              </button>
            </>
          )}
        </div>
        {editable ? (
          <div className="shrink-0 border-t border-line px-4 py-3 flex flex-wrap items-center gap-2">
            <input key={`c${cur.id}`} className="field !text-sm flex-1 min-w-[200px]" placeholder="legenda" defaultValue={cur.caption} onBlur={(e) => e.target.value !== cur.caption && updatePhoto(cur.id, { caption: e.target.value })} />
            <input key={`d${cur.id}`} type="date" className="field !text-sm !w-auto" defaultValue={cur.date} onChange={(e) => e.target.value && updatePhoto(cur.id, { date: e.target.value })} aria-label="Mudar o dia" />
            <span className="label !text-[10px]">{cur.source === "google" ? "do Google Fotos" : "enviada do aparelho"}</span>
            {del ? (
              <>
                <button
                  className="btn btn-sm btn-rec"
                  onClick={async () => {
                    const next = all.length > 1 ? all[(i + 1) % all.length] : null;
                    await deletePhoto(cur.id);
                    if (next && next.id !== cur.id) (setId(next.id), setDel(false));
                    else onClose();
                  }}
                >
                  apagar esta foto
                </button>
                <button className="btn btn-sm" onClick={() => setDel(false)}>
                  não
                </button>
              </>
            ) : (
              <button className="btn btn-sm btn-ghost" onClick={() => setDel(true)}>
                apagar
              </button>
            )}
          </div>
        ) : (
          cur.caption && <p className="px-5 pb-6 pt-2 text-center text-ice">{cur.caption}</p>
        )}
      </div>
    </Portal>
  );
}
