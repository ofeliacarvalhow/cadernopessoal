"use client";

import { useState } from "react";
import { DEMO } from "@/lib/config";
import { fmt, todayStr } from "@/lib/dates";
import { disconnectGoogleCalendar, syncGoogleCalendar } from "@/lib/gcal";
import { forgetGoogleToken } from "@/lib/google";
import { useStore } from "@/lib/store";
import { signInWithGoogle } from "@/lib/supabase";
import { byWhen, whenLabel } from "@/lib/tasks";
import { Empty, Rec, SectionTitle } from "../ui";

export function Agenda() {
  const profile = useStore((s) => s.profile);
  const status = useStore((s) => s.gcalStatus);
  const tasks = useStore((s) => s.tasks);
  const { toast, openTask } = useStore.getState();
  const [busy, setBusy] = useState(false);
  const on = Boolean(profile.gcalLastSync);
  const synced = tasks.filter((t) => t.gcalId && !t.deletedAt && t.date && t.date >= todayStr()).sort(byWhen).slice(0, 12);
  const pendingPush = tasks.filter((t) => !t.deletedAt && t.date && (!t.gcalId || t.gcalSyncedAt !== t.updatedAt)).length;

  const run = async (full = false) => {
    setBusy(true);
    try {
      const msg = await syncGoogleCalendar({ full });
      toast(msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falhou.", "erro");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <SectionTitle kicker="CH 03 · link com a central" title="Google Agenda" right={on && !DEMO ? <Rec label="link ativo" /> : <span className="label">desligado</span>} />

      {DEMO ? (
        <div className="mt-6 panel p-5 space-y-3">
          <p className="display text-2xl">Please stand by</p>
          <p className="text-muted">
            No modo demonstração não há conta conectada. Com o Supabase e o Google configurados (veja o README), este canal sincroniza a agenda principal do
            Google nos dois sentidos.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6 grid sm:grid-cols-3 gap-3">
            <Stat label="situação" value={status.state === "syncing" ? "sincronizando" : on ? (status.state === "erro" ? "com erro" : "em sincronia") : "desligado"} />
            <Stat label="última sincronização" value={profile.gcalLastSync ? fmt(profile.gcalLastSync, "dd/MM HH:mm") : "nunca"} />
            <Stat label="a enviar" value={String(pendingPush)} />
          </div>
          {status.msg && (
            <p className={`mt-3 mono text-[12.5px] ${status.state === "erro" ? "text-[#ff9b94]" : "text-ice"}`}>
              {status.state === "erro" ? "⚠ " : "● "}
              {status.msg}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy} onClick={() => run()}>
              {on ? "sincronizar agora" : "ligar sincronização"}
            </button>
            {on && (
              <>
                <button className="btn" disabled={busy} onClick={() => run(true)}>
                  conferir tudo de novo
                </button>
                <button className="btn btn-rec" disabled={busy} onClick={() => (disconnectGoogleCalendar(), toast("Sincronização desligada."))}>
                  desligar
                </button>
              </>
            )}
            {status.state === "erro" && (
              <button
                className="btn"
                onClick={() => {
                  forgetGoogleToken();
                  signInWithGoogle();
                }}
              >
                reconectar conta Google
              </button>
            )}
          </div>

          <div className="mt-6 panel p-4 text-sm text-muted space-y-2">
            <p>
              <span className="text-text">Como funciona.</span> Compromissos e tarefas com data vão para a sua agenda principal do Google; eventos criados lá
              aparecem aqui. Editar, mover ou apagar de um lado reflete no outro. Concluídas aparecem lá com “✓” no título.
            </p>
            <p>
              <span className="text-text">Sem duplicar.</span> Cada item leva um identificador escondido no evento do Google. Antes de criar, o site procura por
              ele, então repetir a sincronização ou usar dois aparelhos não cria cópias.
            </p>
            <p>Sincroniza sozinho ao abrir o site e a cada 10 minutos. Aniversários e eventos especiais do Google não entram.</p>
          </div>

          <h3 className="label mt-8 mb-2">próximos na agenda do Google</h3>
          {synced.length ? (
            <ul className="border-y border-line divide-y divide-line">
              {synced.map((t) => (
                <li key={t.id}>
                  <button className="w-full text-left py-2.5 flex gap-3 hover:bg-white/[0.025]" onClick={() => openTask(t.id)}>
                    <span className="mono text-[12px] text-ice w-40 shrink-0">{whenLabel(t)}</span>
                    <span className="truncate">{t.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{on ? "Nada sincronizado daqui para frente." : "Ligue a sincronização para ver os eventos."}</Empty>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4 viewfinder">
      <div className="label">{label}</div>
      <div className="display text-2xl mt-1">{value}</div>
    </div>
  );
}
