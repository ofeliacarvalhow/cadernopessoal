"use client";

import { useEffect, useRef } from "react";
import { DEMO } from "@/lib/config";
import { fmt } from "@/lib/dates";
import { resolveConflict, retryNow, setBody, startNotepad, useNotepad } from "@/lib/notepad";
import { SectionTitle } from "../ui";

/** linha de estado: salvo, salvando, sem internet, erro */
export function PadStatus({ compact }: { compact?: boolean }) {
  const { state, savedAt, msg, dirty } = useNotepad();
  const at = savedAt ? fmt(savedAt, "dd/MM HH:mm") : null;
  const text =
    state === "carregando"
      ? "abrindo…"
      : state === "salvando"
        ? "salvando…"
        : state === "offline"
          ? compact
            ? "sem internet · guardado aqui"
            : "Sem internet. O texto está guardado neste aparelho e vai para os outros quando a conexão voltar."
          : state === "conflito"
            ? "mudou em outro aparelho"
            : state === "erro"
              ? compact
                ? "erro ao salvar"
                : `Não salvou no servidor: ${msg} O texto continua guardado neste aparelho.`
              : DEMO
                ? compact ? "salvo" : "salvo neste navegador (demonstração)"
                : at
                  ? `salvo ${compact ? "" : "em todos os aparelhos "}· ${at}`
                  : dirty
                    ? "salvando…"
                    : "salvo";
  const color = state === "erro" || state === "conflito" ? "text-[#ff8f88]" : state === "offline" ? "text-amber" : "text-ice/75";
  return <span className={`mono text-[11px] ${color}`}>{text}</span>;
}

export function Notas() {
  const { body, state, conflict } = useNotepad();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    startNotepad();
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="h-full flex flex-col min-h-0">
      <SectionTitle
        kicker="CH 08 · bloco de notas · salva sozinho"
        title="Bloco de notas"
        right={
          <span className="flex items-center gap-3">
            <PadStatus />
            {state === "erro" && (
              <button className="btn btn-sm" onClick={retryNow}>
                tentar de novo
              </button>
            )}
          </span>
        }
      />

      {conflict && (
        <div className="mt-3 panel !border-rec/60 p-3 space-y-3">
          <p className="text-sm text-text">
            Este texto foi mudado em outro aparelho{conflict.theirAt ? ` (${fmt(conflict.theirAt, "dd/MM HH:mm")})` : ""} enquanto este aqui tinha mudanças que ainda não
            tinham sido enviadas. Nada foi apagado. Escolha o que fica:
          </p>
          <div className="grid md:grid-cols-2 gap-3">
            <div className="min-w-0">
              <div className="label mb-1">no outro aparelho</div>
              <pre className="panel !bg-black/40 p-2 text-[13px] whitespace-pre-wrap max-h-40 overflow-auto font-[inherit]">{conflict.theirs || "(vazio)"}</pre>
            </div>
            <div className="min-w-0">
              <div className="label mb-1">neste aparelho (no editor abaixo)</div>
              <pre className="panel !bg-black/40 p-2 text-[13px] whitespace-pre-wrap max-h-40 overflow-auto font-[inherit]">{body || "(vazio)"}</pre>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm btn-primary" onClick={() => resolveConflict("both")}>
              juntar os dois
            </button>
            <button className="btn btn-sm" onClick={() => resolveConflict("mine")}>
              ficar com o deste aparelho
            </button>
            <button className="btn btn-sm" onClick={() => resolveConflict("theirs")}>
              ficar com o do outro aparelho
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex-1 min-h-[60dvh] lg:min-h-0 panel notepad">
        <textarea
          ref={ref}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva o que quiser. Fica salvo aqui e aparece nos outros aparelhos."
          spellCheck
          className="w-full h-full resize-none bg-transparent outline-none p-4 sm:p-5 text-[15px] sm:text-[16px] leading-[1.7] text-text placeholder:text-dim"
          aria-label="Bloco de notas"
        />
      </div>
    </div>
  );
}
