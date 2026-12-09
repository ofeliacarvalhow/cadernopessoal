"use client";

import { useEffect, useState } from "react";
import { errMsg } from "@/lib/errors";
import { planDelete, runDelete, type DeletePlan, type DeleteScope } from "@/lib/gdelete";
import { useStore } from "@/lib/store";
import { Modal } from "./ui";

/** confirma antes de apagar: quantos, de quais agendas e se alguma não deixa editar */
export function DeleteDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone?: () => void }) {
  const tasks = useStore((s) => s.tasks);
  const first = tasks.find((t) => t.id === ids[0]);
  const single = ids.length === 1;
  const recurringG = single && Boolean(first?.gcalRecurringId);
  const [scope, setScope] = useState<DeleteScope>("one");
  const [plan, setPlan] = useState<DeletePlan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof runDelete>> | null>(null);

  useEffect(() => {
    let live = true;
    setPlan(null);
    setErr(null);
    planDelete(ids, scope)
      .then((p) => live && setPlan(p))
      .catch((e) => live && setErr(errMsg(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, ids.join(",")]);

  const go = async () => {
    if (!plan) return;
    setBusy("apagando…");
    try {
      const r = await runDelete(plan, (d, n) => setBusy(`apagando no Google ${d} de ${n}…`));
      setResult(r);
      if (!r.blocked.length) {
        useStore.getState().toast(`Apagado: ${r.removedHere} item${r.removedHere === 1 ? "" : "s"} daqui${r.removedThere ? ` e ${r.removedThere} no Google` : ""}.`);
        onDone?.();
        onClose();
      }
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const scopes: Array<{ id: DeleteScope; label: string; hint: string }> = single
    ? [
        { id: "one", label: "só este", hint: first?.gcalRecurringId ? "as outras datas da série ficam" : "este item" },
        ...(recurringG
          ? [
              { id: "following" as const, label: "este e os próximos", hint: "a série termina antes desta data" },
              { id: "series" as const, label: "a série toda", hint: "todas as datas, passadas e futuras" },
            ]
          : []),
        { id: "name", label: `tudo com o nome “${first?.title ?? ""}”`, hint: "passado e futuro, inclusive o que é anterior ao período importado" },
      ]
    : [];

  const blockedPlan = plan?.byCalendar.filter((b) => b.writable === false) ?? [];
  const google = plan ? plan.ops.length > 0 : false;

  return (
    <Modal
      size="sm"
      onClose={() => !busy && onClose()}
      kicker="apagar"
      title={single ? (first?.title ?? "item") : `${ids.length} itens selecionados`}
      footer={
        result ? (
          <button className="btn" onClick={() => (onDone?.(), onClose())}>
            entendi
          </button>
        ) : (
          <>
            <button className="btn" onClick={onClose} disabled={Boolean(busy)}>
              cancelar
            </button>
            <button className="btn btn-rec !bg-rec/15" onClick={go} disabled={!plan || Boolean(busy) || plan.total + plan.ops.length === 0}>
              {busy ?? (plan ? `apagar ${plan.total || plan.ops.length}` : "contando…")}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3 text-sm">
          <p>
            Saíram {result.removedHere} daqui e {result.removedThere} do Google Agenda.
          </p>
          {result.blocked.map((b) => (
            <p key={b.cal} className="text-[#ffb3ae]">
              ⚠ {b.name}: {b.n} não saíram ({b.reason === "só leitura" ? "esta agenda não deixa editar com esta conta" : b.reason}). Eles continuam aqui.
            </p>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {single && (
            <fieldset className="space-y-1.5">
              <legend className="label mb-1">o que apagar</legend>
              {scopes.map((s) => (
                <label key={s.id} className={`flex gap-3 items-start p-2.5 border cursor-pointer ${scope === s.id ? "border-glow bg-glow2/15" : "border-line hover:border-line2"}`}>
                  <input type="radio" name="del-scope" className="mt-1" checked={scope === s.id} onChange={() => setScope(s.id)} />
                  <span>
                    <span className="block">{s.label}</span>
                    <span className="block text-xs text-muted">{s.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {err && <p className="text-sm text-[#ffb3ae]">⚠ {err}</p>}
          {!plan && !err && <p className="mono text-[12px] text-ice">contando no site e no Google…</p>}
          {plan && (
            <div className="panel p-3 space-y-2 text-sm">
              <p>
                <span className="display text-xl text-white">{plan.total}</span> item{plan.total === 1 ? "" : "s"} saem desta lista
                {plan.onlyHere ? ` (${plan.onlyHere} só existem aqui)` : ""}.
              </p>
              {plan.skippedReadOnly ? (
                <p className="text-amber">
                  {plan.skippedReadOnly} aniversário{plan.skippedReadOnly === 1 ? "" : "s"} do Google fica{plan.skippedReadOnly === 1 ? "" : "m"}: eles são só leitura e vêm dos
                  seus contatos. Para tirar, apague a data de aniversário no Google Contatos.
                </p>
              ) : null}
              {plan.byCalendar.map((b) => (
                <p key={b.cal} className="flex flex-wrap gap-x-2">
                  <span className="text-ice">{b.name}</span>
                  <span className="text-muted">
                    {b.events ? `${b.events} evento${b.events === 1 ? "" : "s"}` : ""}
                    {b.events && b.series ? " + " : ""}
                    {b.series ? `${b.series} série${b.series === 1 ? "" : "s"} inteira${b.series === 1 ? "" : "s"}` : ""}
                    {!b.events && !b.series ? "ocorrências da série" : ""}
                  </span>
                  {b.writable === false && <span className="text-[#ffb3ae]">· só leitura: não dá para apagar lá</span>}
                </p>
              ))}
              {plan.scope === "following" && <p className="text-muted">A série continua até o dia anterior a esta data.</p>}
            </div>
          )}
          {google && (
            <p className="text-sm text-[#ffd0cc] border-l-2 border-rec pl-3">
              Isto apaga do Google Agenda de vez, não vai para a lixeira daqui. Quem estiver nos convites também deixa de ver.
            </p>
          )}
          {blockedPlan.length > 0 && (
            <p className="text-sm text-amber">
              {blockedPlan.map((b) => b.name).join(", ")} não deixa{blockedPlan.length > 1 ? "m" : ""} editar com esta conta. O que estiver lá não vai sair.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
