"use client";

import { useEffect, useState } from "react";
import { DEMO } from "@/lib/config";
import { fmt, todayStr } from "@/lib/dates";
import { defaultCalendar, disconnectGoogleCalendar, listCalendars, syncedCalendars, syncGoogleCalendar, type GCalendar } from "@/lib/gcal";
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

          <CalendarPicker />

          <div className="mt-6 panel p-4 text-sm text-muted space-y-2">
            <p>
              <span className="text-text">Como funciona.</span> Tudo das agendas marcadas acima entra aqui, e o que você cria no site vai para a agenda
              escolhida como destino. Editar, mover ou apagar de um lado reflete no outro. Concluídas aparecem lá com “✓” no título.
            </p>
            <p>
              <span className="text-text">Duas contas.</span> Entre no site com a conta que tem as fotos. Na outra conta, abra o Google Agenda, compartilhe a
              agenda com o e-mail do login com a permissão “Fazer alterações nos eventos” e marque-a aqui. O Google Fotos continua só da conta do login.
            </p>
            <p>
              <span className="text-text">Sem duplicar.</span> Cada item leva um identificador escondido no evento do Google, e o site procura por ele antes de
              criar. Um mesmo evento que aparece nas duas agendas (um convite entre as contas, por exemplo) entra uma vez só.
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

/** escolhe quais agendas do Google entram e para qual vão os itens novos */
function CalendarPicker() {
  const profile = useStore((s) => s.profile);
  const { updateProfile, toast } = useStore.getState();
  const [cals, setCals] = useState<GCalendar[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const selected = syncedCalendars(profile);
  const dest = defaultCalendar(profile);

  const load = async () => {
    setErr(null);
    try {
      setCals(await listCalendars());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  useEffect(() => {
    load();
  }, []);

  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((c) => c !== id) : [...selected, id];
    if (!next.length) return toast("Deixe pelo menos uma agenda marcada.", "erro");
    const tokens = { ...(profile.gcalSyncTokens ?? {}) };
    if (!next.includes(id)) delete tokens[id];
    updateProfile({ gcalCalendars: next, gcalSyncTokens: tokens, gcalDefault: next.includes(dest) ? dest : next[0] });
  };

  // agendas marcadas que não estão na lista (adicionadas pelo id)
  const extra = selected.filter((id) => !cals?.some((c) => c.id === id) && id !== "primary");
  const rows: GCalendar[] = [
    ...(cals ?? []),
    ...extra.map((id) => ({ id, summary: id, primary: false, accessRole: "?", color: "#5d6880", writable: true })),
  ];

  return (
    <div className="mt-6 panel">
      <div className="panel-head">
        <span className="label">agendas sincronizadas · {selected.length}</span>
        <button className="btn btn-sm" onClick={load}>
          atualizar lista
        </button>
      </div>
      <div className="p-4 space-y-3">
        {err && <p className="text-sm text-[#ff9b94]">{err}</p>}
        {!cals && !err && <p className="text-sm text-muted">carregando as agendas…</p>}
        {rows.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((c) => {
              const on = selected.includes(c.id);
              return (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <input type="checkbox" className="check" checked={on} onChange={() => toggle(c.id)} aria-label={`Sincronizar ${c.summary}`} />
                  <span className="w-3 h-3 shrink-0" style={{ background: c.color }} />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{c.summary}</span>
                    <span className="block mono text-[11px] text-muted truncate">
                      {c.primary ? "principal da conta do login" : c.id}
                      {!c.writable && " · só leitura (mudanças daqui não vão para lá)"}
                    </span>
                  </span>
                  {on && c.writable && (
                    <label className="flex items-center gap-1.5 mono text-[11px] text-muted cursor-pointer shrink-0">
                      <input type="radio" name="gcal-dest" checked={dest === c.id} onChange={() => updateProfile({ gcalDefault: c.id })} />
                      destino
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const id = manual.trim();
            if (!id) return;
            if (!selected.includes(id)) updateProfile({ gcalCalendars: [...selected, id] });
            setManual("");
          }}
        >
          <input className="field !min-h-[34px] !text-sm" placeholder="adicionar pelo id (o e-mail da outra conta)" value={manual} onChange={(e) => setManual(e.target.value)} />
          <button className="btn btn-sm shrink-0">adicionar</button>
        </form>
        <p className="text-xs text-muted">Itens novos criados no site vão para a agenda marcada como “destino”. Na ficha de cada item dá para trocar.</p>
      </div>
    </div>
  );
}
