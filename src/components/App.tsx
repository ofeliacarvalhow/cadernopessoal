"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO } from "@/lib/config";
import { syncGoogleCalendar } from "@/lib/gcal";
import { useStore } from "@/lib/store";
import { goToCanonicalOrigin, signInWithGoogle, signOut, supabase } from "@/lib/supabase";
import { GoogleBanner } from "./GoogleBanner";
import { captureProviderTokens, listenGoogleReturn, startGoogleKeepAlive, warmGoogleClient } from "@/lib/google";
import type { AreaId } from "@/lib/types";
import { AreaOverlay } from "./AreaOverlay";
import { ControlRoom } from "./ControlRoom";
import { DayDossier } from "./DayDossier";
import { MusicBar } from "./MusicBar";
import { TaskSheet } from "./TaskSheet";
import { errMsg } from "@/lib/errors";
import { SignalPane, TvFrame } from "./Tv";
import { AREAS, FxLayers, SLOGAN, Toasts, Wordmark } from "./ui";

/** frase que dá para entender; o detalhe técnico aparece menor embaixo */
function friendlyBootError(e: string | null): string {
  const m = e ?? "";
  if (/schema.sql|tabela|coluna|42P01|PGRST20|42703/i.test(m)) return "O banco de dados está desatualizado. Rode de novo o arquivo supabase/schema.sql no SQL Editor do Supabase.";
  if (/42501|permission denied|app_owner/i.test(m)) return "O banco recusou o acesso. Confira as permissões e se o seu e-mail está liberado (README, passo 1).";
  if (/fetch|network|Failed to|rede|NetworkError/i.test(m)) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
  if (/JWT|token|session|sess/i.test(m)) return "A sessão expirou. Entre de novo.";
  return "Não consegui carregar os seus dados.";
}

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
    if (goToCanonicalOrigin()) return;
    const sb = supabase();
    listenGoogleReturn();
    void warmGoogleClient();
    const handle = async (session: Session | null) => {
      try {
        await handleInner(session);
      } catch (e) {
        started.current = false;
        useStore.getState().setPhase("error", errMsg(e));
      }
    };
    const handleInner = async (session: Session | null) => {
      if (!session) {
        useStore.getState().setPhase("signedOut");
        return;
      }
      if (session.provider_token || session.provider_refresh_token) captureProviderTokens(session).catch(() => {});
      if (started.current) return;
      started.current = true;
      // rede instável não pode derrubar a sessão: tenta de novo antes de desistir
      let owner = await sb.rpc("is_owner");
      for (let i = 0; owner.error && i < 3; i++) {
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
        owner = await sb.rpc("is_owner");
      }
      if (owner.error) throw owner.error;
      if (owner.data !== true) {
        // e-mail não liberado: sai só deste aparelho
        await sb.auth.signOut({ scope: "local" });
        started.current = false;
        useStore.getState().setPhase("denied");
        return;
      }
      const name = (session.user.user_metadata?.full_name as string | undefined) ?? "";
      await useStore.getState().start({ id: session.user.id, email: session.user.email ?? "", name });
      startGoogleKeepAlive();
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
      <Standby failing title="Falha no sinal" sub={friendlyBootError(bootError)} detail={bootError ?? undefined}>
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
      <GoogleBanner />
      <Toasts />
      <FxLayers />
    </>
  );
}

function Standby({ title, sub, detail, failing, children }: { title: string; sub: string; detail?: string; failing?: boolean; children?: React.ReactNode }) {
  return (
    <TvFrame screenClassName="is-black">
      <div className="h-full grid grid-rows-[1fr_auto_1fr]">
        <div className="relative mb-6">
          <SignalPane failing={failing} />
        </div>
        <div className="text-center px-5 max-w-xl mx-auto">
          <div className="label">CH 00 · MIRAVISION</div>
          <h1 className="display text-5xl sm:text-6xl glow-text mt-3">{title}</h1>
          <p className="mt-4 text-ice/85 text-[15px] break-words">{sub}</p>
          {detail && <p className="mt-2 mono text-[11.5px] text-muted break-words">{detail}</p>}
          {children}
        </div>
        <div />
      </div>
    </TvFrame>
  );
}

function Login({ denied }: { denied: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <TvFrame screenClassName={denied ? "screen-red" : ""}>
      <div className="h-full grid place-items-center text-center px-5">
        <div className="screen-rolling" />
        <div className="relative z-[4] flex flex-col items-center">
          <h1 className="m-0">
            <Wordmark className="text-[clamp(84px,24vmin,280px)]" />
          </h1>
          <p className="mt-[3vmin] text-[clamp(15px,2.3vmin,21px)] text-ice/90 max-w-[34ch]">
            {denied ? "Este canal é privado. O e-mail usado não tem acesso." : SLOGAN}
          </p>
          <button
            className="btn btn-primary mt-[4vmin] !min-h-[46px] !px-6 !text-[13px]"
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
            <button className="btn btn-ghost mt-3" onClick={() => signOut().catch(() => {})}>
              usar outra conta
            </button>
          )}
        </div>
      </div>
    </TvFrame>
  );
}
