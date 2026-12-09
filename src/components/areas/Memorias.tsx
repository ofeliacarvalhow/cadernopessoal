"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO } from "@/lib/config";
import { fmt, longDay, todayStr, ymd } from "@/lib/dates";
import { chooseAccount, closePickerSession, importPicked, photosAccount, pickFromGooglePhotos, resetPhotosAccount, warmAccountPicker, type PickPhase } from "@/lib/gphotos";
import { compressImage, photoDate } from "@/lib/image";
import { getBackend, uid, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Photo } from "@/lib/types";
import { PhotoViewer } from "../DayDossier";
import { Empty, Modal, SectionTitle, Sheet } from "../ui";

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

type Pick = PickPhase | { kind: "error"; msg: string } | null;

export function Memorias() {
  const photos = useStore((s) => s.photos);
  const urls = useStore((s) => s.urls);
  const [year, setYear] = useState(new Date().getFullYear());
  const [day, setDay] = useState<string | null>(null);
  const [queue, setQueue] = useState<Pending[]>([]);
  const [pick, setPick] = useState<Pick>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [, tick] = useState(0);
  const cancel = useRef({ cancelled: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadDay = useRef<string | null>(null);

  useEffect(() => {
    if (!DEMO) warmAccountPicker().catch(() => {});
    setAccount(photosAccount());
  }, []);
  // relógio da espera
  useEffect(() => {
    if (pick?.kind !== "waiting") return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [pick?.kind]);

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
  const openFiles = (forDay: string | null) => {
    uploadDay.current = forDay;
    fileRef.current?.click();
  };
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
        date: uploadDay.current ?? (d ? ymd(d) : todayStr()),
        caption: "",
        takenAt: d ? d.toISOString() : null,
        source: "upload",
      });
    }
    setQueue((q) => [...q, ...items]);
    if (fileRef.current) fileRef.current.value = "";
  };

  // ───── escolher no Google Fotos (Picker API) ─────
  const fromGoogle = async (forDay: string | null = null) => {
    // a janela abre já no clique; senão o navegador bloqueia
    const win = window.open("about:blank", "_blank");
    cancel.current = { cancelled: false };
    try {
      const { sessionId, items } = await pickFromGooglePhotos(win, setPick, cancel.current);
      const photosOnly = items.filter((i) => i.type !== "VIDEO");
      if (items.length !== photosOnly.length) useStore.getState().toast("Vídeos foram ignorados; só fotos entram.");
      if (!photosOnly.length) throw new Error("Nenhuma foto foi escolhida. Tente de novo e toque em Concluído no Google Fotos.");
      const got: Pending[] = [];
      let n = 0;
      for (const it of photosOnly) {
        setPick({ kind: "copying", n: ++n, total: photosOnly.length });
        const id = uid();
        const r = await importPicked(it, id);
        got.push({
          key: id,
          preview: null,
          date: forDay ?? (it.createTime ? ymd(new Date(it.createTime)) : todayStr()),
          caption: "",
          takenAt: it.createTime,
          source: "google",
          uploaded: { id, path: r.path, thumbPath: r.thumbPath },
        });
      }
      await closePickerSession(sessionId);
      await useStore.getState().ensureUrls(got.map((g) => g.uploaded!.thumbPath));
      setQueue((q) => [...q, ...got]);
      setPick(null);
    } catch (e) {
      if (win && !win.closed) win.close();
      const msg = errMsg(e);
      setPick(msg === "Cancelado." ? null : { kind: "error", msg });
    }
  };

  const busy = Boolean(pick && pick.kind !== "error");

  return (
    <div className="h-full flex flex-col min-h-0">
      <SectionTitle
        kicker="CH 05 · fotos do dia · clique num dia para abrir"
        title="Memórias"
        right={
          <div className="flex flex-wrap gap-2 items-center">
            <button className="btn btn-primary" onClick={() => fromGoogle(null)} disabled={DEMO || busy} title={DEMO ? "Indisponível no modo demonstração" : undefined}>
              escolher no Google Fotos
            </button>
            <button className="btn" onClick={() => openFiles(null)}>
              enviar do aparelho
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          </div>
        }
      />
      {!DEMO && (
        <p className="mt-2 text-[13px] text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            Google Fotos de: <span className="text-ice">{account ?? "a conta do login"}</span>
          </span>
          <button
            className="label underline underline-offset-4 hover:text-ice"
            disabled={busy}
            onClick={() =>
              chooseAccount(
                (email) => {
                  setAccount(email ?? "outra conta");
                  useStore.getState().toast(`Google Fotos: ${email ?? "outra conta"}. Agora clique em escolher.`);
                },
                (m) => setPick({ kind: "error", msg: m }),
              )
            }
          >
            trocar conta
          </button>
          {account && (
            <button
              className="label underline underline-offset-4 hover:text-ice"
              onClick={() => {
                resetPhotosAccount();
                setAccount(null);
              }}
            >
              voltar para a do login
            </button>
          )}
          <span className="hidden md:inline">· cópia de 1600 px em WebP, sem localização e sem o original</span>
        </p>
      )}

      {pick && <PickPanel pick={pick} onCancel={() => (cancel.current.cancelled = true)} onRetry={() => fromGoogle(null)} onClose={() => setPick(null)} />}

      {/* ───── o ano numa tela ───── */}
      <div className="mt-3 flex items-center gap-2 shrink-0">
        <button className="btn btn-sm" onClick={() => setYear((y) => y - 1)} aria-label="Ano anterior">
          ◂
        </button>
        <span className="display text-2xl px-1">{year}</span>
        <button className="btn btn-sm" onClick={() => setYear((y) => y + 1)} aria-label="Próximo ano">
          ▸
        </button>
        <span className="label ml-auto">{photos.filter((p) => p.date.startsWith(String(year))).length} fotos no ano</span>
      </div>
      <div className="mt-2 flex-1 min-h-[420px] lg:min-h-0 grid grid-cols-3 lg:grid-cols-4 grid-rows-4 lg:grid-rows-3 gap-1.5 sm:gap-2.5">
        {Array.from({ length: 12 }, (_, m) => {
          const first = new Date(year, m, 1);
          const lead = (first.getDay() + 6) % 7;
          const n = new Date(year, m + 1, 0).getDate();
          return (
            <div key={m} className="panel p-1 sm:p-1.5 flex flex-col min-h-0">
              <div className="display text-[13px] sm:text-[15px] text-ice px-0.5 capitalize leading-none mb-1">{fmt(first, "MMMM")}</div>
              <div className="grid grid-cols-7 grid-rows-6 gap-px flex-1 min-h-0">
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`l${i}`} />
                ))}
                {Array.from({ length: n }, (_, i) => {
                  const d = ymd(new Date(year, m, i + 1));
                  const list = byDay.get(d);
                  const thumb = list ? urls[list[0].thumbPath] : null;
                  const isToday = d === todayStr();
                  return (
                    <button
                      key={d}
                      onClick={() => setDay(d)}
                      className={`relative min-h-0 overflow-hidden text-[9px] sm:text-[10.5px] mono leading-none ${list ? "" : "bg-white/[0.03] hover:bg-glow2/40"} ${isToday ? "outline outline-1 outline-rec" : ""}`}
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

      {day && (
        <Modal
          size="lg"
          onClose={() => setDay(null)}
          kicker={`memórias · ${(byDay.get(day) ?? []).length} foto(s)`}
          title={longDay(day)}
          footer={
            <>
              <button className="btn" onClick={() => (useStore.getState().openDossier(day), setDay(null))}>
                ver o dia inteiro
              </button>
              <button className="btn" onClick={() => openFiles(day)}>
                enviar do aparelho
              </button>
              {!DEMO && (
                <button className="btn btn-primary" onClick={() => fromGoogle(day)} disabled={busy}>
                  escolher no Google Fotos
                </button>
              )}
            </>
          }
        >
          {(byDay.get(day) ?? []).length ? <DayPhotos list={byDay.get(day)!} /> : <Empty>Sem fotos neste dia. Adicione pelos botões abaixo.</Empty>}
        </Modal>
      )}

      {queue.length > 0 && <Review queue={queue} setQueue={setQueue} />}
    </div>
  );
}

/** onde o Google Fotos está: abrindo, esperando a escolha, copiando, ou erro com "tentar de novo" */
function PickPanel({ pick, onCancel, onRetry, onClose }: { pick: NonNullable<Pick>; onCancel: () => void; onRetry: () => void; onClose: () => void }) {
  if (pick.kind === "error")
    return (
      <div className="mt-3 panel !border-rec/60 p-3 flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-[#ffc9c5] flex-1 min-w-[240px]">⚠ {pick.msg}</p>
        <span className="flex gap-2">
          <button className="btn btn-sm btn-primary" onClick={onRetry}>
            tentar de novo
          </button>
          <button className="btn btn-sm" onClick={onClose}>
            fechar
          </button>
        </span>
      </div>
    );
  const wait = pick.kind === "waiting" ? Math.round((Date.now() - pick.since) / 1000) : 0;
  return (
    <div className="mt-3 panel p-3 space-y-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="flex items-center gap-3 mono text-[13px] text-ice">
          <span className="rec-dot" />
          {pick.kind === "opening" && "abrindo o Google Fotos…"}
          {pick.kind === "waiting" && `escolha as fotos no Google Fotos e toque em Concluído · ${wait}s`}
          {pick.kind === "reading" && "lendo a seleção…"}
          {pick.kind === "copying" && `copiando ${pick.n} de ${pick.total} (1600 px, WebP, sem localização)…`}
        </span>
        {(pick.kind === "opening" || pick.kind === "waiting") && (
          <button className="btn btn-sm btn-rec" onClick={onCancel}>
            cancelar
          </button>
        )}
      </div>
      {pick.kind === "waiting" && (
        <p className="text-[13px] text-muted">
          {pick.blocked ? "O navegador não deixou abrir a janela. " : "A janela não apareceu ou ficou em branco? "}
          <a className="text-ice underline underline-offset-4" href={pick.uri} target="_blank" rel="noopener">
            abra o Google Fotos por aqui
          </a>
          {wait > 45 && " · Se a janela fechou sem você escolher, cancele e tente de novo."}
        </p>
      )}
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
        st.toast(`Não salvou uma foto: ${errMsg(e)}`, "erro");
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
