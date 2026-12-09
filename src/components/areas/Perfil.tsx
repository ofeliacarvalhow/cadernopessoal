"use client";

import { errMsg } from "@/lib/errors";
import { useRef, useState } from "react";
import { DEMO } from "@/lib/config";
import { compressImage } from "@/lib/image";
import { useStore } from "@/lib/store";
import { signOut, supabase } from "@/lib/supabase";
import type { BackgroundChoice, EffectsLevel, FontChoice } from "@/lib/types";
import { Field, SectionTitle } from "../ui";

const FONTS: Array<{ id: FontChoice; name: string; sample: string; family: string; body: string }> = [
  { id: "redacao", name: "Redação", sample: "Horário Nobre", family: "var(--f-oswald)", body: "var(--f-inter)" },
  { id: "letreiro", name: "Letreiro", sample: "Horário Nobre", family: "var(--f-bebas)", body: "var(--f-inter)" },
  { id: "boletim", name: "Boletim", sample: "Horário Nobre", family: "var(--f-barlowc)", body: "var(--f-barlow)" },
  { id: "telex", name: "Telex", sample: "Horário Nobre", family: "var(--f-plexcond)", body: "var(--f-plex)" },
];

const BGS: Array<{ id: BackgroundChoice; name: string; css: string }> = [
  { id: "preto", name: "Preto clássico", css: "#000" },
  { id: "estudio", name: "Estúdio azul", css: "radial-gradient(circle at 70% 0%, #1f4fe0aa, transparent 60%), #03050c" },
  { id: "crt", name: "Tubo CRT", css: "radial-gradient(ellipse at center, #0b1430, #000 90%)" },
  { id: "barras", name: "Barras de cor", css: "linear-gradient(180deg, transparent 0 82%, #03040a 82%), linear-gradient(90deg,#e9eef8 0 14%,#ffd23d 0 28%,#5fd4ff 0 42%,#38e07b 0 57%,#ff3b30 0 71%,#1f4fe0 0 85%,#04050a 0)" },
  { id: "sinal", name: "Sinal fraco", css: "repeating-linear-gradient(0deg,#ffffff10 0 1px,transparent 1px 3px), #05070e" },
];

const FX: Array<{ id: EffectsLevel; name: string }> = [
  { id: "medio", name: "tubo ligado" },
  { id: "suave", name: "suave" },
  { id: "desligado", name: "sem efeitos" },
];

export function Perfil() {
  const profile = useStore((s) => s.profile);
  const urls = useStore((s) => s.urls);
  const email = useStore((s) => s.email);
  const { updateProfile, setAvatar, toast } = useStore.getState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [nick, setNick] = useState(profile.nick);
  const [bio, setBio] = useState(profile.bio);
  const [resetAsk, setResetAsk] = useState(false);
  const avatar = profile.avatarPath ? urls[profile.avatarPath] : null;

  const onAvatar = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const token = DEMO ? null : ((await supabase().auth.getSession()).data.session?.access_token ?? null);
      const { full } = await compressImage(f, token, 640, 64);
      await setAvatar(full);
      toast("Foto atualizada.");
    } catch (e) {
      toast(errMsg(e, "Não enviou."), "erro");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div>
      <SectionTitle kicker="CH 07 · ficha da apresentadora" title="Perfil" />

      <div className="mt-6 grid lg:grid-cols-2 gap-6">
        <section className="panel p-4 sm:p-5">
          <div className="flex gap-5 items-start flex-wrap">
            <button className="viewfinder w-36 h-36 sm:w-44 sm:h-44 bg-panel2 border border-line2 overflow-hidden grid place-items-center shrink-0" onClick={() => fileRef.current?.click()} aria-label="Trocar foto">
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatar} alt="Foto do perfil" className="w-full h-full object-cover" />
              ) : (
                <span className="label">{busy ? "enviando…" : "+ enviar foto"}</span>
              )}
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onAvatar(e.target.files?.[0])} />
            <div className="flex-1 min-w-[200px] space-y-4">
              <Field label="nick">
                <input className="field" value={nick} onChange={(e) => setNick(e.target.value)} onBlur={() => nick !== profile.nick && updateProfile({ nick })} maxLength={40} />
              </Field>
              <button className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
                {busy ? "enviando…" : avatar ? "trocar foto" : "enviar foto"}
              </button>
            </div>
          </div>
          <div className="mt-5">
            <Field label="bio">
              <textarea className="field" value={bio} onChange={(e) => setBio(e.target.value)} onBlur={() => bio !== profile.bio && updateProfile({ bio })} maxLength={400} placeholder="quem apresenta este canal" />
            </Field>
          </div>
          <div className="mt-6 pt-4 border-t border-line space-y-3">
            <div className="label">conta</div>
            <p className="text-sm text-muted">{DEMO ? "Modo demonstração: os dados ficam só neste navegador." : email}</p>
            <div className="flex flex-wrap gap-2">
              {!DEMO && (
                <button className="btn btn-sm" onClick={() => signOut()}>
                  sair
                </button>
              )}
              {resetAsk ? (
                <>
                  <button
                    className="btn btn-sm btn-rec"
                    onClick={() => {
                      updateProfile({ learning: {} });
                      setResetAsk(false);
                      toast("Aprendizado dos grupos zerado.");
                    }}
                  >
                    confirmar
                  </button>
                  <button className="btn btn-sm" onClick={() => setResetAsk(false)}>
                    cancelar
                  </button>
                </>
              ) : (
                <button className="btn btn-sm" onClick={() => setResetAsk(true)}>
                  zerar o que os grupos aprenderam
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-6">
          <div>
            <div className="label mb-2">fonte</div>
            <div className="grid grid-cols-2 gap-2">
              {FONTS.map((f) => (
                <button key={f.id} onClick={() => updateProfile({ font: f.id })} className={`panel p-3 text-left ${profile.font === f.id ? "!border-glow shadow-[0_0_0_1px_#3d7bff]" : "hover:!border-line2"}`}>
                  <span className="block uppercase text-2xl leading-none" style={{ fontFamily: f.family, fontWeight: 600 }}>
                    {f.sample}
                  </span>
                  <span className="block text-sm text-muted mt-1.5" style={{ fontFamily: f.body }}>
                    {f.name} · texto corrido
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="label mb-2">fundo</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BGS.map((b) => (
                <button key={b.id} onClick={() => updateProfile({ background: b.id })} className={`border text-left ${profile.background === b.id ? "border-glow shadow-[0_0_0_1px_#3d7bff]" : "border-line hover:border-line2"}`}>
                  <span className="block h-16" style={{ background: b.css }} />
                  <span className="block px-2 py-1.5 mono text-[11px] uppercase tracking-wider">{b.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="label mb-2">scanlines e grão</div>
            <div className="flex flex-wrap gap-2">
              {FX.map((x) => (
                <button key={x.id} className={`btn btn-sm ${profile.effects === x.id ? "btn-primary" : ""}`} onClick={() => updateProfile({ effects: x.id })}>
                  {x.name}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
