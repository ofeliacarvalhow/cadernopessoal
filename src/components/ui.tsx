"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { timecode } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { isBirthdayGroup } from "@/lib/tasks";
import type { AreaId, Group } from "@/lib/types";

export const AREAS: Array<{ id: AreaId; ch: string; name: string; hint: string }> = [
  { id: "pauta", ch: "01", name: "Roteiro", hint: "o que está para ir ao ar" },
  { id: "calendario", ch: "02", name: "Calendário", hint: "grade de programação" },
  { id: "agenda", ch: "03", name: "Google Agenda", hint: "link com a central" },
  { id: "arquivo", ch: "04", name: "Arquivo", hint: "o que já foi ao ar" },
  { id: "memorias", ch: "05", name: "Memórias", hint: "fotos do dia" },
  { id: "spotify", ch: "06", name: "Spotify", hint: "trilha sonora" },
  { id: "perfil", ch: "07", name: "Perfil", hint: "ficha da apresentadora" },
  { id: "notas", ch: "08", name: "Bloco de notas", hint: "anotações livres" },
];

export const SLOGAN = "Seu dia a dia filmado e gravado na frente de uma audiência ao vivo.";

/** o nome do site: letra alta, condensada e levemente achatada, com brilho azul e textura de tubo */
export function Wordmark({ className = "", text = "MIRAVISION" }: { className?: string; text?: string }) {
  return (
    <span className={`wordmark ${className}`} aria-label={text} role="img">
      <span className="wordmark-ink" aria-hidden>
        {text}
      </span>
    </span>
  );
}

/** relógio de transmissão que avança em quadros */
/** relógio do canto: horas, minutos e segundos */
export function Clock({ className = "" }: { className?: string }) {
  const [t, setT] = useState("--:--:--");
  useEffect(() => {
    const tick = () => setT(timecode(new Date()).slice(0, 8));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, []);
  return <span className={className}>{t}</span>;
}

export function Timecode({ className = "" }: { className?: string }) {
  const [t, setT] = useState("--:--:--:--");
  useEffect(() => {
    const id = setInterval(() => setT(timecode(new Date())), 100);
    setT(timecode(new Date()));
    return () => clearInterval(id);
  }, []);
  return <span className={`mono tabular-nums ${className}`}>{t}</span>;
}

export function Rec({ label = "REC", className = "" }: { label?: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 mono text-[11px] tracking-[0.16em] ${className}`}>
      <span className="rec-dot" aria-hidden />
      {label}
    </span>
  );
}

/** marca do grupo: quadradinho da cor; aniversário ganha uma estrela */
export function GroupDot({ group, size }: { group: Pick<Group, "name" | "color"> | null | undefined; size?: number }) {
  if (group && isBirthdayGroup(group))
    return (
      <span className="bday-mark" style={{ color: group.color, fontSize: size ? size + 4 : undefined }} aria-label="aniversário">
        ★
      </span>
    );
  if (size) return <span className="shrink-0" style={{ width: size, height: size, background: group?.color ?? "transparent", border: group ? undefined : "1px dashed #5d6880" }} />;
  return <span className="tag-dot" />;
}

export function GroupTag({ group, small }: { group: Group | null; small?: boolean }) {
  if (!group) return <span className="tag text-dim">sem grupo</span>;
  return (
    <span className={`tag ${small ? "!text-[10px] !px-1.5" : ""}`} style={{ color: group.color }}>
      <GroupDot group={group} />
      <span className="text-text">{group.name}</span>
    </span>
  );
}

/** claquete pequena (signo do portfólio) */
export function Clapper({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 20" className={className} aria-hidden>
      <rect x="0" y="7" width="34" height="13" fill="#e9eef8" />
      <g fill="#04050a">
        <rect x="2" y="9" width="30" height="9" />
      </g>
      <g transform="rotate(-8 0 7)">
        <rect x="0" y="0" width="34" height="6" fill="#e9eef8" />
        <path d="M3 0h5l-4 6H-1zM13 0h5l-4 6H9zM23 0h5l-4 6h-5z" fill="#04050a" />
      </g>
    </svg>
  );
}

export function SectionTitle({ kicker, title, right }: { kicker: string; title: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <div className="flex items-center gap-3 label">
          <Clapper className="w-7 h-4" />
          {kicker}
        </div>
        <h2 className="display text-3xl sm:text-4xl mt-2">{title}</h2>
      </div>
      {right}
    </div>
  );
}

/** painel lateral (no celular ocupa a tela) */
export function Sheet({
  open,
  onClose,
  title,
  kicker,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  kicker?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <Portal>
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true">
      <button aria-label="Fechar" className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className={`relative h-full w-full ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} bg-panel border-l border-line2 flex flex-col outline-none`}
        style={{ animation: "sheetin .28s cubic-bezier(.2,.8,.2,1)" }}
      >
        <div className="colorbars" />
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-line">
          <div className="min-w-0">
            {kicker && <div className="label">{kicker}</div>}
            <div className="display text-2xl mt-1 break-words">{title}</div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            fechar ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-28">{children}</div>
      </div>
      <style>{`@keyframes sheetin{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}`}</style>
    </div>
    </Portal>
  );
}

/** janela no meio da tela (popup); no celular ocupa quase tudo */
/** desenha no <body>: popups ficam acima da barra de música e das telas abertas */
export function Portal({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on ? createPortal(children, document.body) : null;
}

export function Modal({
  onClose,
  title,
  kicker,
  children,
  size = "md",
  footer,
}: {
  onClose: () => void;
  title: ReactNode;
  kicker?: ReactNode;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // com uma foto aberta por cima, o Esc fecha só a foto
      if (e.key === "Escape" && !document.querySelector("[data-top-dialog]")) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const w = size === "sm" ? "sm:max-w-md" : size === "lg" ? "sm:max-w-4xl" : "sm:max-w-2xl";
  return (
    <Portal>
    <div className="fixed inset-0 z-[65] grid place-items-center p-2 sm:p-6" role="dialog" aria-modal="true">
      <button aria-label="Fechar" className="absolute inset-0 bg-black/75 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className={`relative w-full ${w} max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-48px)] bg-panel border border-line2 flex flex-col outline-none shadow-[0_30px_80px_rgb(0_0_0/0.7)]`}
        style={{ animation: "modalin .22s cubic-bezier(.2,.8,.2,1)" }}
      >
        <div className="colorbars !h-[3px]" />
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 pt-3.5 pb-3 border-b border-line">
          <div className="min-w-0">
            {kicker && <div className="label">{kicker}</div>}
            <div className="display text-2xl mt-1 break-words">{title}</div>
          </div>
          <button className="btn btn-sm shrink-0" onClick={onClose}>
            fechar ✕
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4">{children}</div>
        {footer && <div className="px-4 sm:px-5 py-3 border-t border-line flex flex-wrap gap-2 justify-end">{footer}</div>}
      </div>
      <style>{`@keyframes modalin{from{transform:scale(.97);opacity:0}to{transform:none;opacity:1}}`}</style>
    </div>
    </Portal>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label block mb-1.5">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="border border-dashed border-line2 px-5 py-8 text-center">
      <div className="label">sem sinal</div>
      <div className="mt-2 text-muted">{children}</div>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="fixed z-[90] left-1/2 -translate-x-1/2 bottom-24 flex flex-col gap-2 w-[min(92vw,420px)]" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`text-left px-4 py-2.5 border bg-panel/95 mono text-[12.5px] ${t.kind === "erro" ? "border-rec text-[#ffc9c5]" : "border-line2 text-ice"}`}
        >
          {t.kind === "erro" ? "⚠ " : "● "}
          {t.text}
        </button>
      ))}
    </div>
  );
}

export function FxLayers() {
  return (
    <>
      <div className="fx-layer fx-scan" aria-hidden />
      <div className="fx-layer fx-grain" aria-hidden />
      <div className="fx-layer fx-vignette" aria-hidden />
    </>
  );
}

/** botão em forma de fita VHS (do portfólio) */
export function Tape({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="tape-label">{children}</span>
      <span className="tape-reels" aria-hidden>
        <span />
        <span />
      </span>
    </>
  );
  if (href)
    return (
      <a className="tape" href={href} target="_blank" rel="noreferrer">
        {inner}
      </a>
    );
  return (
    <button type="button" className="tape" onClick={onClick}>
      {inner}
    </button>
  );
}
