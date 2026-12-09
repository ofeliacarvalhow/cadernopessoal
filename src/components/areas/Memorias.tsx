"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO } from "@/lib/config";
import { fmt, longDay, todayStr, ymd } from "@/lib/dates";
import { closePickerSession, importPicked, pickFromGooglePhotos } from "@/lib/gphotos";
import { compressImage, photoDate } from "@/lib/image";
import { getBackend, uid, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Photo } from "@/lib/types";
import { PhotoViewer } from "../DayDossier";
import { Empty, SectionTitle, Sheet } from "../ui";

interface Pending {
  key: string;
  preview: string | null;
  date: string;
  caption: string;
  takenAt: string | null;
  source: "upload" | "google";
  file?: File;
  /** já enviado (Google Fotos): só falta gravar a linha */
  uploaded?: { id: string; path: string; thumbPath: string };
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i);

export function Memorias() {
  const photos = useStore((s) => s.photos);
  const urls = useStore((s) => s.urls);
  const [year, setYear] = useState(new Date().getFullYear());
  const [day, setDay] = useState<string>(todayStr());
  const [queue, setQueue] = useState<Pending[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const cancel = useRef({ cancelled: false });
  const fileRef = useRef<HTMLInputElement>(null);

  const byDay = useMemo(() => {
    const m = new Map<string, Photo[]>();
    for (const p of photos) {
      if (!m.has(p.date)) m.set(p.date, []);
      m.get(p.date)!.push(p);
    }
    return m;
  }, [photos]);

  useEffect(() => {
    const firsts = [...byDay.entries()].filter(([d]) => d.startsWith(String(year))).map(([, l]) => l[0].thumbPath);
    useStore.getState().ensureUrls(firsts);
  }, [byDay, year]);

  // ───── enviar do aparelho ─────
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const items: Pending[] = [];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/") && !/\.(heic|heif)$/i.test(f.name)) continue;
      const d = await photoDate(f);
      items.push({
        key: uid(),
        file: f,
        preview: URL.createObjectURL(f),
        date: d ? ymd(d) : day,
        caption: "",
        takenAt: d ? d.toISOString() : null,
        source: "upload",
      });
    }
    setQueue((q) => [...q, ...items]);
    if (fileRef.current) fileRef.current.value = "";
  };

  // ───── escolher no Google Fotos (Picker API) ─────
  const fromGoogle = async () => {
    const win = window.open("about:blank", "_blank");
    cancel.current = { cancelled: false };
    try {
      const { sessionId, items } = await pickFromGooglePhotos(win, setStatus, cancel.current);
      const photosOnly = items.filter((i) => i.type !== "VIDEO");
      if (items.length !== photosOnly.length) useStore.getState().toast("Vídeos foram ignorados; só fotos entram.");
      const got: Pending[] = [];
      let n = 0;
      for (const it of photosOnly) {
        setStatus(`copiando ${++n} de ${photosOnly.length} (1600 px, WebP, sem localização)…`);
        const id = uid();
        const r = await importPicked(it, id);
        got.push({
          key: id,
          preview: null,
          date: it.createTime ? ymd(new Date(it.createTime)) : day,
          caption: "",
          takenAt: it.createTime,
          source: "google",
          uploaded: { id, path: r.path, thumbPath: r.thumbPath },
        });
      }
      await closePickerSession(sessionId);
      await useStore.getState().ensureUrls(got.map((g) => g.uploaded!.thumbPath));
      setQueue((q) => [...q, ...got]);
      setStatus(null);
    } catch (e) {
      setStatus(null);
      if (win && !win.closed) win.close();
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "Cancelado.") useStore.getState().toast(msg, "erro");
    }
  };

  const yearDays = (m: number) => {
    const first = new Date(year, m, 1);
    const lead = (first.getDay() + 6) % 7;
    const n = new Date(year, m + 1, 0).getDate();
    return { lead, n };
  };

  const selected = byDay.get(day) ?? [];

  return (
    <div>
      <SectionTitle
        kicker="CH 05 · fotos do dia"
        title="Memórias"
        right={
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={fromGoogle} disabled={DEMO || Boolean(status)} title={DEMO ? "Indisponível no modo demonstração" : undefined}>
              escolher no Google Fotos
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              enviar do aparelho
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          </div>
        }
      />
      <p className="mt-2 text-sm text-muted">
        Você escolhe só as imagens que entram, do Google Fotos da conta com que entrou no site. Cada uma vira uma cópia de 1600 px em WebP mais uma miniatura, sem localização e sem o original.
        {DEMO && " No modo demonstração as fotos ficam só neste navegador."}
      </p>

      {status && (
        <div className="mt-4 panel p-4 flex items-center justify-between gap-3 flex-wrap">
          <span className="flex items-center gap-3 mono text-[13px] text-ice">
            <span className="rec-dot" />
            {status}
          </span>
          <button className="btn btn-sm btn-rec" onClick={() => (cancel.current.cancelled = true)}>
            cancelar
          </button>
        </div>
      )}

      <div className="mt-6 grid xl:grid-cols-[1fr_420px] gap-6">
        {/* ───── calendário do ano com miniaturas ───── */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <button className="btn btn-sm" onClick={() => setYear((y) => y - 1)} aria-label="Ano anterior">
              ◂
            </button>
            <span className="display text-3xl px-2">{year}</span>
            <button className="btn btn-sm" onClick={() => setYear((y) => y + 1)} aria-label="Próximo ano">
              ▸
            </button>
            <span className="label ml-auto">{photos.filter((p) => p.date.startsWith(String(year))).length} fotos no ano</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {MONTHS.map((m) => {
              const { lead, n } = yearDays(m);
              return (
                <div key={m} className="panel p-2">
                  <div className="display text-lg text-ice px-1 capitalize">{fmt(new Date(year, m, 1), "MMMM")}</div>
                  <div className="grid grid-cols-7 gap-[2px] mt-1">
                    {["s", "t", "q", "q", "s", "s", "d"].map((d, i) => (
                      <span key={i} className="mono text-[9px] text-dim text-center uppercase">
                        {d}
                      </span>
                    ))}
                    {Array.from({ length: lead }, (_, i) => (
                      <span key={`l${i}`} />
                    ))}
                    {Array.from({ length: n }, (_, i) => {
                      const d = ymd(new Date(year, m, i + 1));
                      const list = byDay.get(d);
                      const thumb = list ? urls[list[0].thumbPath] : null;
                      const isSel = d === day;
                      const isToday = d === todayStr();
                      return (
                        <button
                          key={d}
                          onClick={() => setDay(d)}
                          className={`relative aspect-square overflow-hidden text-[10px] mono ${isSel ? "outline outline-2 outline-ice z-[1]" : ""} ${list ? "" : "bg-white/[0.03] hover:bg-white/10"}`}
                          aria-label={`${d}${list ? `, ${list.length} foto(s)` : ""}`}
                        >
                          {thumb && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
                          )}
                          <span className={`relative ${thumb ? "text-white drop-shadow-[0_1px_2px_#000]" : isToday ? "text-rec" : "text-muted"}`}>{i + 1}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ───── dia escolhido ───── */}
        <aside className="xl:sticky xl:top-20 h-fit">
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="label">dia escolhido</div>
                <div className="display text-xl">{longDay(day)}</div>
              </div>
              <button className="btn btn-sm" onClick={() => useStore.getState().openDossier(day)}>
                dossiê ▸
              </button>
            </div>
            <div className="p-3">{selected.length ? <DayPhotos list={selected} /> : <Empty>Sem fotos neste dia.</Empty>}</div>
          </div>
        </aside>
      </div>

      {queue.length > 0 && <Review queue={queue} setQueue={setQueue} />}
    </div>
  );
}

function DayPhotos({ list }: { list: Photo[] }) {
  const urls = useStore((s) => s.urls);
  const { updatePhoto, deletePhoto } = useStore.getState();
  const [view, setView] = useState<Photo | null>(null);
  const [del, setDel] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {list.map((p) => (
        <figure key={p.id}>
          <button className="block w-full viewfinder bg-panel2" onClick={() => setView(p)}>
            {urls[p.thumbPath] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[p.thumbPath]} alt={p.caption || "foto"} className="w-full max-h-[320px] object-cover" />
            )}
          </button>
          <figcaption className="mt-2 space-y-2">
            <input className="field !text-sm" placeholder="legenda" defaultValue={p.caption} onBlur={(e) => e.target.value !== p.caption && updatePhoto(p.id, { caption: e.target.value })} />
            <div className="flex gap-2 items-center">
              <input type="date" className="field !text-sm !min-h-[34px]" defaultValue={p.date} onChange={(e) => e.target.value && updatePhoto(p.id, { date: e.target.value })} aria-label="Mudar o dia" />
              {del === p.id ? (
                <>
                  <button className="btn btn-sm btn-rec" onClick={() => deletePhoto(p.id)}>
                    apagar
                  </button>
                  <button className="btn btn-sm" onClick={() => setDel(null)}>
                    não
                  </button>
                </>
              ) : (
                <button className="btn btn-sm btn-ghost" onClick={() => setDel(p.id)} aria-label="Apagar foto">
                  ✕
                </button>
              )}
            </div>
            <span className="label !text-[10px]">{p.source === "google" ? "do Google Fotos" : "enviada do aparelho"}</span>
          </figcaption>
        </figure>
      ))}
      {view && <PhotoViewer photo={view} onClose={() => setView(null)} />}
    </div>
  );
}

function Review({ queue, setQueue }: { queue: Pending[]; setQueue: (f: (q: Pending[]) => Pending[]) => void }) {
  const urls = useStore((s) => s.urls);
  const userId = useStore((s) => s.userId);
  const [saving, setSaving] = useState<string | null>(null);

  const patch = (key: string, p: Partial<Pending>) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const drop = async (key: string) => {
    const it = queue.find((x) => x.key === key);
    if (it?.uploaded) await getBackend()?.removeFiles([it.uploaded.path, it.uploaded.thumbPath]).catch(() => {});
    if (it?.preview) URL.revokeObjectURL(it.preview);
    setQueue((q) => q.filter((x) => x.key !== key));
  };

  const saveAll = async () => {
    const st = useStore.getState();
    let token: string | null = null;
    if (!DEMO) token = (await supabase().auth.getSession()).data.session?.access_token ?? null;
    let i = 0;
    for (const it of queue) {
      setSaving(`salvando ${++i} de ${queue.length}…`);
      try {
        if (it.uploaded) {
          await st.addPhoto({ id: it.uploaded.id, date: it.date, caption: it.caption, path: it.uploaded.path, thumbPath: it.uploaded.thumbPath, takenAt: it.takenAt, source: "google" });
        } else if (it.file) {
          const id = uid();
          const base = `${userId ?? "demo"}/${id}`;
          const c = await compressImage(it.file, token);
          await st.addPhoto({ id, date: it.date, caption: it.caption, path: `${base}.webp`, thumbPath: `${base}_t.webp`, takenAt: it.takenAt, source: "upload" }, c);
        }
        if (it.preview) URL.revokeObjectURL(it.preview);
        setQueue((q) => q.filter((x) => x.key !== it.key));
      } catch (e) {
        st.toast(`Não salvou uma foto: ${e instanceof Error ? e.message : e}`, "erro");
      }
    }
    setSaving(null);
    st.toast("Memórias guardadas.");
  };

  return (
    <Sheet open wide onClose={() => !saving && Promise.all(queue.map((q) => drop(q.key)))} kicker="revisão antes de guardar" title={`${queue.length} foto${queue.length > 1 ? "s" : ""}`}>
      <p className="text-sm text-muted mb-4">A data da foto sugere o dia. Mude se quiser e escreva uma legenda.</p>
      <ul className="space-y-4">
        {queue.map((it) => {
          const src = it.preview ?? (it.uploaded ? urls[it.uploaded.thumbPath] : null);
          return (
            <li key={it.key} className="panel p-3 flex gap-3">
              <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 bg-panel2 overflow-hidden">
                {src && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt="" className="w-full h-full object-cover" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <input type="date" className="field !min-h-[34px] !text-sm" value={it.date} onChange={(e) => patch(it.key, { date: e.target.value || it.date })} aria-label="Dia" />
                <input className="field !min-h-[34px] !text-sm" placeholder="legenda" value={it.caption} onChange={(e) => patch(it.key, { caption: e.target.value })} />
                <div className="flex items-center justify-between">
                  <span className="label !text-[10px]">{it.takenAt ? `tirada em ${fmt(it.takenAt, "dd/MM/yyyy HH:mm")}` : "sem data na foto"}</span>
                  <button className="btn btn-sm btn-ghost" onClick={() => drop(it.key)} disabled={Boolean(saving)}>
                    descartar
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <button className="btn btn-primary w-full mt-5" onClick={saveAll} disabled={Boolean(saving)}>
        {saving ?? "guardar nas memórias"}
      </button>
    </Sheet>
  );
}
