"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO } from "@/lib/config";
import { fmt, fromYmd, longDay, todayStr, weekRange, ymd } from "@/lib/dates";
import { chooseAccount, closePickerSession, importPicked, photosAccount, pickFromGooglePhotos, resetPhotosAccount, warmAccountPicker, type PickPhase } from "@/lib/gphotos";
import { compressImage, photoDate } from "@/lib/image";
import { getBackend, uid, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Photo } from "@/lib/types";
import { PhotoViewer } from "../DayDossier";
import { Empty, Modal, SectionTitle, Sheet } from "../ui";
import { YearGrid as YearMonths } from "../YearGrid";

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

const VIEWS = [
  { id: "month", label: "mês" },
  { id: "week", label: "semana" },
  { id: "day", label: "dia" },
  { id: "year", label: "ano" },
] as const;
type View = (typeof VIEWS)[number]["id"];

export function Memorias() {
  const photos = useStore((s) => s.photos);
  const [view, setView] = useState<View>("month");
  const [cursor, setCursor] = useState(todayStr());
  const [day, setDay] = useState<string | null>(null);
  const [queue, setQueue] = useState<Pending[]>([]);
  const [pick, setPick] = useState<Pick>(null);
  /** de onde veio a escolha no Google Fotos: um dia (popup) ou a tela geral (null) */
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [ownDates, setOwnDates] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [, tick] = useState(0);
  const cancel = useRef({ cancelled: false });
  const pickWin = useRef<Window | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadDay = useRef<string | null>(null);

  useEffect(() => {
    if (!DEMO) warmAccountPicker().catch(() => {});
    setAccount(photosAccount());
  }, []);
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

  // ───── andar no tempo ─────
  const d0 = fromYmd(cursor);
  const move = (dir: -1 | 0 | 1) => {
    if (dir === 0) return setCursor(todayStr());
    const d = fromYmd(cursor);
    if (view === "year") d.setFullYear(d.getFullYear() + dir, 0, 1);
    else if (view === "month") d.setMonth(d.getMonth() + dir, 1);
    else d.setDate(d.getDate() + dir * (view === "week" ? 7 : 1));
    setCursor(ymd(d));
  };
  const title =
    view === "year"
      ? String(d0.getFullYear())
      : view === "month"
        ? fmt(d0, "MMMM 'de' yyyy")
        : view === "week"
          ? (() => {
              const { start, end } = weekRange(d0);
              return `${fmt(start, "dd/MM")} – ${fmt(end, "dd/MM/yyyy")}`;
            })()
          : longDay(cursor);

  // fotos visíveis: miniaturas da visão atual
  useEffect(() => {
    const want: string[] = [];
    const y = String(d0.getFullYear());
    const mo = cursor.slice(0, 7);
    for (const [d, l] of byDay) {
      if (view === "month" && d.startsWith(mo)) want.push(...l.slice(0, 4).map((p) => p.thumbPath));
      else if (view !== "month" && view !== "year" && d.slice(0, 4) === y) want.push(...l.slice(0, 8).map((p) => p.thumbPath));
    }
    if (want.length) useStore.getState().ensureUrls(want);
  }, [byDay, cursor, view]); // eslint-disable-line react-hooks/exhaustive-deps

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
  // Do popup de um dia: as fotos entram direto nesse dia (ou na data de cada foto) e
  // aparecem no próprio popup. Da tela geral: passam pela revisão.
  const fromGoogle = async (forDay: string | null) => {
    // a janela abre já no clique, antes de qualquer await; senão o navegador bloqueia
    const win = window.open("about:blank", "_blank");
    pickWin.current = win;
    cancel.current = { cancelled: false };
    setPickFor(forDay);
    try {
      const { sessionId, items } = await pickFromGooglePhotos(win, setPick, cancel.current);
      const photosOnly = items.filter((i) => i.type !== "VIDEO");
      if (items.length !== photosOnly.length) useStore.getState().toast("Vídeos foram ignorados; só fotos entram.");
      if (!photosOnly.length) throw new Error("Nenhuma foto foi escolhida. Tente de novo e toque em Concluído no Google Fotos.");
      const got: Pending[] = [];
      let n = 0;
      for (const it of photosOnly) {
        if (cancel.current.cancelled) throw new Error("Cancelado.");
        setPick({ kind: "copying", n: ++n, total: photosOnly.length });
        const id = uid();
        const r = await importPicked(it, id);
        const own = it.createTime ? ymd(new Date(it.createTime)) : null;
        got.push({
          key: id,
          preview: null,
          date: forDay && !ownDates ? forDay : (own ?? forDay ?? todayStr()),
          caption: "",
          takenAt: it.createTime,
          source: "google",
          uploaded: { id, path: r.path, thumbPath: r.thumbPath },
        });
      }
      await closePickerSession(sessionId);
      if (forDay) {
        const st = useStore.getState();
        for (const g of got)
          await st.addPhoto({ id: g.uploaded!.id, date: g.date, caption: "", path: g.uploaded!.path, thumbPath: g.uploaded!.thumbPath, takenAt: g.takenAt, source: "google" });
        const elsewhere = got.filter((g) => g.date !== forDay).length;
        st.toast(`${got.length} foto${got.length > 1 ? "s" : ""} guardada${got.length > 1 ? "s" : ""}${elsewhere ? ` (${elsewhere} em outros dias, pela data da foto)` : ""}.`);
      } else {
        await useStore.getState().ensureUrls(got.map((g) => g.uploaded!.thumbPath));
        setQueue((q) => [...q, ...got]);
      }
      setPick(null);
    } catch (e) {
      if (win && !win.closed) win.close();
      const msg = errMsg(e);
      setPick(msg === "Cancelado." ? null : { kind: "error", msg });
    }
  };
  const cancelPick = () => {
    cancel.current.cancelled = true;
    if (pickWin.current && !pickWin.current.closed) pickWin.current.close();
    setPick(null);
  };

  const busy = Boolean(pick && pick.kind !== "error");
  const panel = (target: string | null) =>
    pick && pickFor === target ? <PickPanel pick={pick} onCancel={cancelPick} onRetry={() => fromGoogle(target)} onClose={() => setPick(null)} /> : null;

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
                (m) => {
                  setPickFor(null);
                  setPick({ kind: "error", msg: m });
                },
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
        </p>
      )}

      {!day && panel(null)}

      {/* ───── mês, semana, dia, ano ───── */}
      <div className="mt-3 flex flex-wrap items-center gap-2 shrink-0">
        <button className="btn btn-sm" onClick={() => move(-1)} aria-label="Anterior">
          ◂
        </button>
        <button className="btn btn-sm" onClick={() => move(0)}>
          hoje
        </button>
        <button className="btn btn-sm" onClick={() => move(1)} aria-label="Próximo">
          ▸
        </button>
        <span className="display text-xl sm:text-2xl px-1 capitalize">{title}</span>
        <span className="ml-auto flex gap-1.5">
          {VIEWS.map((v) => (
            <button key={v.id} className={`btn btn-sm ${view === v.id ? "btn-primary" : ""}`} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </span>
      </div>

      <div className="mt-2 flex-1 min-h-0 overflow-auto lg:overflow-hidden">
        {view === "year" && (
          <YearMonths
            year={d0.getFullYear()}
            onDay={setDay}
            marks={(d) => {
              const l = byDay.get(d);
              return l ? { photo: true, label: `${l.length} foto(s)` } : undefined;
            }}
          />
        )}
        {view === "month" && <MonthPhotos cursor={cursor} byDay={byDay} onDay={setDay} />}
        {view === "week" && <WeekPhotos cursor={cursor} byDay={byDay} onDay={setDay} />}
        {view === "day" && (
          <div className="panel p-3 h-full overflow-auto">
            {(byDay.get(cursor) ?? []).length ? (
              <PhotoTiles list={byDay.get(cursor)!} onOpen={() => setDay(cursor)} big />
            ) : (
              <Empty>Sem fotos neste dia.</Empty>
            )}
            <div className="mt-3 flex gap-2">
              <button className="btn btn-sm" onClick={() => setDay(cursor)}>
                abrir o dia
              </button>
            </div>
          </div>
        )}
      </div>

      {day && (
        <Modal
          size="lg"
          onClose={() => {
            // escolhendo no Google Fotos: o popup fica aberto até terminar ou cancelar
            if (busy && pickFor === day) return;
            setDay(null);
          }}
          kicker={`memórias · ${(byDay.get(day) ?? []).length} foto(s)`}
          title={longDay(day)}
          footer={
            <>
              <button className="btn" onClick={() => (useStore.getState().openDossier(day), setDay(null))} disabled={busy && pickFor === day}>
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
          {!DEMO && (
            <label className="mb-3 flex items-center gap-2 text-[13px] text-muted cursor-pointer select-none">
              <input type="checkbox" className="check" checked={ownDates} onChange={(e) => setOwnDates(e.target.checked)} disabled={busy} />
              usar a data de cada foto (senão, todas entram neste dia)
            </label>
          )}
          {panel(day)}
          <div className="mt-3">
            {(byDay.get(day) ?? []).length ? <DayPhotos list={byDay.get(day)!} /> : <Empty>Sem fotos neste dia. Adicione pelos botões abaixo.</Empty>}
          </div>
        </Modal>
      )}

      {queue.length > 0 && <Review queue={queue} setQueue={setQueue} />}
    </div>
  );
}

/** miniaturas (até max) com "+N" */
function PhotoTiles({ list, onOpen, max = 12, big }: { list: Photo[]; onOpen: () => void; max?: number; big?: boolean }) {
  const urls = useStore((s) => s.urls);
  return (
    <div className={`grid gap-1.5 ${big ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6" : "grid-cols-2"}`}>
      {list.slice(0, max).map((p, i) => (
        <button key={p.id} onClick={onOpen} className="relative aspect-square bg-panel2 overflow-hidden">
          {urls[p.thumbPath] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={urls[p.thumbPath]} alt={p.caption || "foto"} className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
          )}
          {i === max - 1 && list.length > max && <span className="absolute inset-0 grid place-items-center bg-black/60 mono text-sm">+{list.length - max + 1}</span>}
        </button>
      ))}
    </div>
  );
}

function MonthPhotos({ cursor, byDay, onDay }: { cursor: string; byDay: Map<string, Photo[]>; onDay: (d: string) => void }) {
  const urls = useStore((s) => s.urls);
  const d0 = fromYmd(cursor);
  const first = new Date(d0.getFullYear(), d0.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(1 - lead);
  const today = todayStr();
  return (
    <div className="h-full min-h-[520px] lg:min-h-0 grid grid-cols-7 grid-rows-[auto_repeat(6,minmax(0,1fr))] gap-1">
      {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((w) => (
        <span key={w} className="label text-center !text-[10px]">
          {w}
        </span>
      ))}
      {Array.from({ length: 42 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const key = ymd(d);
        const inMonth = d.getMonth() === first.getMonth();
        const list = byDay.get(key) ?? [];
        const isToday = key === today;
        return (
          <button
            key={key}
            onClick={() => onDay(key)}
            className={`relative min-h-0 overflow-hidden panel !p-1 flex flex-col text-left hover:!border-glow ${inMonth ? "" : "opacity-40"} ${isToday ? "!border-rec ring-1 ring-rec" : ""}`}
            aria-label={`${fmt(d, "d 'de' MMMM")}${list.length ? `, ${list.length} foto(s)` : ""}`}
          >
            <span className={`mono text-[12px] leading-none shrink-0 ${isToday ? "bg-rec text-white px-1 py-0.5 self-start" : "text-muted"}`}>{d.getDate()}</span>
            {list.length > 0 && (
              <span className="mt-1 flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-0.5">
                {list.slice(0, 4).map((p, k) => (
                  <span key={p.id} className="relative min-h-0 bg-panel2 overflow-hidden">
                    {urls[p.thumbPath] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={urls[p.thumbPath]} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
                    )}
                    {k === 3 && list.length > 4 && <span className="absolute inset-0 grid place-items-center bg-black/60 mono text-[11px]">+{list.length - 3}</span>}
                  </span>
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function WeekPhotos({ cursor, byDay, onDay }: { cursor: string; byDay: Map<string, Photo[]>; onDay: (d: string) => void }) {
  const { start } = weekRange(fromYmd(cursor));
  const today = todayStr();
  return (
    <div className="h-full grid grid-cols-1 sm:grid-cols-7 gap-1.5">
      {Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const key = ymd(d);
        const list = byDay.get(key) ?? [];
        return (
          <div key={key} className={`panel !p-1.5 min-h-0 flex flex-col ${key === today ? "!border-rec" : ""}`}>
            <button onClick={() => onDay(key)} className="text-left shrink-0 mb-1.5">
              <span className="label !text-[10px] block">{fmt(d, "EEEE")}</span>
              <span className={`display text-xl ${key === today ? "text-rec" : "text-ice"}`}>{fmt(d, "dd/MM")}</span>
            </button>
            <div className="flex-1 min-h-0 overflow-auto">
              {list.length ? <PhotoTiles list={list} onOpen={() => onDay(key)} max={8} /> : <button onClick={() => onDay(key)} className="label !text-[10px] text-dim">sem fotos</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** onde o Google Fotos está: abrindo, esperando a escolha, copiando, ou erro com "tentar de novo" */
function PickPanel({ pick, onCancel, onRetry, onClose }: { pick: NonNullable<Pick>; onCancel: () => void; onRetry: () => void; onClose: () => void }) {
  if (pick.kind === "error")
    return (
      <div className="mt-3 panel !border-rec/60 p-3 flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-[#ffc9c5] flex-1 min-w-[220px]">⚠ {pick.msg}</p>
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
          {pick.kind === "waiting" && `esperando a escolha no Google Fotos (toque em Concluído) · ${wait}s`}
          {pick.kind === "reading" && "lendo a seleção…"}
          {pick.kind === "copying" && `copiando ${pick.n} de ${pick.total}…`}
        </span>
        <span className="flex gap-2">
          {pick.kind === "waiting" && (
            <button className="btn btn-sm" onClick={onRetry}>
              tentar de novo
            </button>
          )}
          <button className="btn btn-sm btn-rec" onClick={onCancel}>
            cancelar
          </button>
        </span>
      </div>
      {pick.kind === "waiting" && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <span>{pick.blocked ? "O navegador bloqueou a janela." : "A janela não apareceu ou ficou em branco?"}</span>
          <a className="btn btn-sm btn-primary" href={pick.uri} target="_blank" rel="noopener">
            Abrir o Google Fotos
          </a>
        </div>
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
