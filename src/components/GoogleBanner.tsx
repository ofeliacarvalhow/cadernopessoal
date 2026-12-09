"use client";

import { DEMO } from "@/lib/config";
import { reconnectGoogle, renewInBackground, useGoogleLink } from "@/lib/google";

/**
 * Aviso da conexão com o Google (Agenda e Fotos). Só aparece quando há algo a fazer.
 * A sessão do site não depende disto: você continua dentro.
 */
export function GoogleBanner() {
  const { state, msg, code } = useGoogleLink();
  if (DEMO || !(state === "reconnect" || state === "error" || state === "connecting")) return null;
  return (
    <div className="fixed z-[70] left-1/2 -translate-x-1/2 bottom-[74px] w-[min(680px,calc(100vw-24px))] panel !bg-panel !border-rec/60 p-3 shadow-[0_12px_40px_rgb(0_0_0/0.7)] flex flex-wrap items-center gap-x-3 gap-y-2" role="status">
      <span className="text-sm text-text flex-1 min-w-[220px]">
        <span className="label !text-[10px] block mb-0.5">conexão com o Google {code ? `· ${code}` : ""}</span>
        {state === "connecting" ? "Autorize na janela do Google. Se ela não abriu ou foi fechada, clique em Reconectar Google de novo." : msg}
      </span>
      <span className="flex gap-2 shrink-0">
        {state === "error" && (
          <button className="btn btn-sm" onClick={() => void renewInBackground()}>
            tentar de novo
          </button>
        )}
        {/* chave errada no servidor: reconectar não adianta, então o botão some */}
        {code !== "invalid_client" && (
          <button className="btn btn-sm btn-primary" onClick={() => reconnectGoogle()}>
            Reconectar Google
          </button>
        )}
      </span>
    </div>
  );
}
