"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO } from "@/lib/config";
import { syncGoogleCalendar } from "@/lib/gcal";
import { captureProviderTokens } from "@/lib/google";
import { useStore } from "@/lib/store";
import { signInWithGoogle, signOut, supabase } from "@/lib/supabase";
import type { AreaId } from "@/lib/types";
import { AreaOverlay } from "./AreaOverlay";
import { ControlRoom } from "./ControlRoom";
import { DayDossier } from "./DayDossier";
import { MusicBar } from "./MusicBar";
import { TaskSheet } from "./TaskSheet";
import { AREAS, FxLayers, Rec, Timecode, Toasts } from "./ui";

export default function App() {
  const phase = useStore((s) => s.phase);
  const bootError = useStore((s) => s.bootError);
  const profile = useStore((s) => s.profile);
  const started = useRef(false);

  // ───── login ─────
  useEffect(() => {
    if (DEMO) {
      useStore.getState().start(null);
      return;
    }
    const sb = supabase();
    const handle = async (session: Session | null) => {
      if (!session) {
        useStore.getState().setPhase("signedOut");
        return;
      }
      if (session.provider_token || session.provider_refresh_token) captureProviderTokens(session).catch(() => {});
      if (started.current) return;
      started.current = true;
      const owner = await sb.rpc("is_owner");
      if (owner.data !== true) {
        await sb.auth.signOut();
        started.current = false;
        useStore.getState().setPhase("denied");
        return;
      }
      const name = (session.user.user_metadata?.full_name as string | undefined) ?? "";
      await useStore.getState().start({ id: session.user.id, email: session.user.email ?? "", name });
    };
    sb.auth.getSession().then(({ data }) => handle(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((ev, session) => {
      if (ev === "SIGNED_OUT") {
        started.current = false;
        useStore.getState().setPhase("signedOut");
      } else if (ev === "SIGNED_IN") setTimeout(() => handle(session), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // ───── aparência escolhida no perfil ─────
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.font = profile.font;
    el.dataset.bg = profile.background;
    el.dataset.fx = profile.effects;
  }, [profile.font, profile.background, profile.effects]);

  // ───── sincronização automática e links das fotos ─────
  useEffect(() => {
    if (phase !== "ready" || DEMO) return;
    const run = () => {
      if (useStore.getState().profile.gcalLastSync && document.visibilityState === "visible") syncGoogleCalendar().catch(() => {});
    };
    run();
    const id = setInterval(run, 10 * 60_000);
    const urls = setInterval(() => useStore.getState().refreshUrls(), 45 * 60_000);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(id);
      clearInterval(urls);
      document.removeEventListener("visibilitychange", run);
    };
  }, [phase]);

  if (phase === "boot") return <Standby title="Sintonizando" sub="carregando o sinal…" />;
  if (phase === "error")
    return (
      <Standby title="Falha no sinal" sub={bootError ?? "erro desconhecido"}>
        <button className="btn mt-6" onClick={() => location.reload()}>
          tentar de novo
        </button>
      </Standby>
    );
  if (phase === "signedOut" || phase === "denied") return <Login denied={phase === "denied"} />;
  return <Studio />;
}

function Studio() {
  const [area, setArea] = useState<AreaId | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const monitors = useRef<Record<string, HTMLElement | null>>({});

  const open = useCallback((id: AreaId, from?: HTMLElement | null) => {
    setRect(from?.getBoundingClientRect() ?? null);
    setArea(id);
    if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
  }, []);

  const close = useCallback(() => {
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    setArea(null);
  }, []);

  // endereço com #area abre direto; voltar do navegador fecha a área
  useEffect(() => {
    const sync = () => {
      const h = location.hash.slice(1) as AreaId;
      if (AREAS.some((a) => a.id === h)) {
        setRect(null);
        setArea(h);
      } else setArea(null);
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  return (
    <>
      <div aria-hidden={area ? true : undefined} className={area ? "pointer-events-none" : ""}>
        <ControlRoom onOpen={open} registerMonitor={(id, el) => (monitors.current[id] = el)} />
      </div>
      {area && (
        <AreaOverlay
          key={area}
          area={area}
          fromRect={rect}
          monitorRect={() => monitors.current[area]?.getBoundingClientRect() ?? null}
          onClose={close}
          onSwitch={(id) => open(id, null)}
        />
      )}
      <TaskSheet />
      <DayDossier />
      <MusicBar onOpenSpotify={() => open("spotify", monitors.current.spotify ?? null)} />
      <Toasts />
      <FxLayers />
    </>
  );
}

function Standby({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <div className="text-center max-w-md">
        <div className="colorbars mb-6" />
        <div className="label">CH 00 · horário nobre</div>
        <h1 className="display text-5xl sm:text-6xl glow-text mt-3">{title}</h1>
        <p className="mt-4 text-muted mono text-sm break-words">{sub}</p>
        {children}
      </div>
      <FxLayers />
    </main>
  );
}

function Login({ denied }: { denied: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <main className="min-h-dvh grid place-items-center p-5">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between label mb-3">
          <Rec label={denied ? "SINAL BLOQUEADO" : "STAND BY"} />
          <Timecode />
        </div>
        <div className="monitor !cursor-default" style={{ aspectRatio: "4 / 3.2" }}>
          <div className={`screen grid place-items-center text-center px-6 ${denied ? "screen-red" : ""}`}>
            <div className="screen-rolling" />
            <div className="relative z-[4]">
              <div className="label !text-ice/80">CH 01 · sala de controle</div>
              <h1 className="display text-5xl sm:text-7xl mt-3 glow-text">Horário Nobre</h1>
              <p className="mt-4 text-[15px] text-ice/90 max-w-sm mx-auto">
                {denied
                  ? "Este canal é privado. O e-mail usado não tem acesso."
                  : "Redação de madrugada vista pela tela de quem grava. Entre com a sua conta Google."}
              </p>
              <button
                className="btn btn-primary mt-6"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await signInWithGoogle();
                  } catch {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "conectando…" : "entrar com Google"}
              </button>
              {denied && (
                <button className="btn btn-ghost mt-3 block mx-auto" onClick={() => signOut().catch(() => {})}>
                  usar outra conta
                </button>
              )}
            </div>
          </div>
          <div className="monitor-foot">
            <span className="label">CH 01</span>
            <div className="flex gap-2">
              <span className="knob" />
              <span className="knob" />
            </div>
          </div>
        </div>
        <div className="colorbars mt-6" />
        <p className="label text-center mt-4">fim da transmissão para quem não é da casa</p>
      </div>
      <FxLayers />
    </main>
  );
}
