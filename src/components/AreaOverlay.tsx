"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { AreaId } from "@/lib/types";
import { Agenda } from "./areas/Agenda";
import { Arquivo } from "./areas/Arquivo";
import { Calendario } from "./areas/Calendario";
import { Memorias } from "./areas/Memorias";
import { Notas } from "./areas/Notas";
import { Pauta } from "./areas/Pauta";
import { Perfil } from "./areas/Perfil";
import { Spotify } from "./areas/Spotify";
import { AREAS, Rec, Timecode } from "./ui";

type Stage = "small" | "full" | "closing";

/** áreas que cabem numa tela só, sem rolar a página */
const FIT: AreaId[] = ["calendario", "memorias", "notas"];

/** clarão de tubo ligando; some sozinho */
function Flash() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), 600);
    return () => clearTimeout(t);
  }, []);
  return on ? <div className="area-flash" /> : null;
}

/** o monitor clicado cresce até virar a área; ao voltar, encolhe de novo para o monitor */
export function AreaOverlay({
  area,
  fromRect,
  monitorRect,
  onClose,
  onSwitch,
}: {
  area: AreaId;
  fromRect: DOMRect | null;
  monitorRect: () => DOMRect | null;
  onClose: () => void;
  onSwitch: (id: AreaId) => void;
}) {
  const [stage, setStage] = useState<Stage>(fromRect ? "small" : "full");
  const [rect, setRect] = useState<DOMRect | null>(fromRect);
  const [live, setLive] = useState(!fromRect);
  const meta = AREAS.find((a) => a.id === area)!;

  useEffect(() => {
    if (!fromRect) return;
    // força o layout no tamanho do monitor e só então anima até a tela cheia
    void document.body.offsetHeight;
    const grow = setTimeout(() => setStage("full"), 30);
    const t = setTimeout(() => setLive(true), 520);
    return () => {
      clearTimeout(grow);
      clearTimeout(t);
    };
  }, [fromRect]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const close = () => {
    const r = monitorRect();
    if (!r || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    setLive(false);
    setRect(r);
    setStage("closing");
    setTimeout(onClose, 480);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const small = stage !== "full" && rect;
  const style: CSSProperties = small
    ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
    : { top: 0, left: 0, width: "100vw", height: "100dvh" };

  return (
    <div className={`area-overlay ${small ? "is-small" : ""}`} style={style}>
      {!live ? (
        <div className="screen !rounded-none h-full grid place-items-center">
          <div className="relative z-[4] text-center">
            <div className="label !text-ice/80">CH {meta.ch}</div>
            <div className="display text-4xl glow-text mt-1">{meta.name}</div>
          </div>
        </div>
      ) : (
        <div className="h-full overflow-y-auto overscroll-contain" id="area-scroll">
          <Flash />
          <header className="sticky top-0 z-20 bg-black/85 backdrop-blur border-b border-line">
            <div className="max-w-[1500px] mx-auto px-3 sm:px-6 h-14 flex items-center gap-3">
              <button className="btn btn-sm" onClick={close} aria-label="Voltar para a sala de controle">
                ◂ <span className="hidden sm:inline">sala de controle</span>
              </button>
              <nav className="flex-1 min-w-0 overflow-x-auto no-scrollbar" aria-label="Canais">
                <ul className="flex gap-1 w-max">
                  {AREAS.map((a) => (
                    <li key={a.id}>
                      <button
                        onClick={() => a.id !== area && onSwitch(a.id)}
                        className={`mono text-[11px] tracking-[0.12em] uppercase px-2.5 py-1.5 border ${a.id === area ? "border-glow text-white bg-glow2/40" : "border-transparent text-muted hover:text-text"}`}
                        aria-current={a.id === area ? "page" : undefined}
                      >
                        <span className="text-ice/70">{a.ch}</span> {a.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="hidden md:flex items-center gap-3">
                <Rec />
                <Timecode className="text-ice text-[12px]" />
              </div>
            </div>
          </header>
          <div
            className={
              FIT.includes(area)
                ? "max-w-[1600px] mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-[70px] h-[calc(100dvh-3.5rem)] flex flex-col"
                : "max-w-[1500px] mx-auto px-3 sm:px-6 pt-5 pb-32"
            }
          >
            {area === "pauta" && <Pauta />}
            {area === "calendario" && <Calendario />}
            {area === "agenda" && <Agenda />}
            {area === "arquivo" && <Arquivo />}
            {area === "memorias" && <Memorias />}
            {area === "spotify" && <Spotify />}
            {area === "perfil" && <Perfil />}
            {area === "notas" && <Notas />}
            {!FIT.includes(area) && (
              <footer className="mt-14 pt-4 border-t border-line flex justify-between label">
                <span>CH {meta.ch} · {meta.hint}</span>
                <span>fim da transmissão</span>
              </footer>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
