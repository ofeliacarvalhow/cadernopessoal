"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useState } from "react";
import { usePlayer } from "@/lib/player";
import {
  embedUrl,
  myPlaylists,
  parseSpotifyUrl,
  playContext,
  redirectUri,
  spotifyConfigured,
  spotifyConnected,
  spotifyLogin,
  spotifyLogout,
  startPlayer,
  type SpotifyPlaylist,
} from "@/lib/spotify";
import { useStore } from "@/lib/store";
import { Empty, SectionTitle } from "../ui";

export function Spotify() {
  const playlists = useStore((s) => s.playlists);
  const active = useStore((s) => s.activePlaylistId);
  const { addPlaylist, updatePlaylist, deletePlaylist, setActivePlaylist, toast } = useStore.getState();
  const pl = usePlayer();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [connected, setConnected] = useState(false);
  const [mine, setMine] = useState<SpotifyPlaylist[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => setConnected(spotifyConnected()), []);

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      setMine(await myPlaylists());
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (connected) {
      load();
      startPlayer((s) => {
        const cur = usePlayer.getState();
        cur.set({ ...s, ...(s.ready && s.deviceId ? { mode: "sdk" as const } : {}), ...(s.error ? { mode: "embed" as const } : {}) });
      }).catch(() => {});
    }
  }, [connected]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseSpotifyUrl(url);
    if (!p) {
      toast("Esse não parece um link do Spotify.", "erro");
      return;
    }
    addPlaylist(url.trim(), name.trim() || `${p.type === "playlist" ? "Playlist" : p.type === "album" ? "Álbum" : "Faixa"} ${playlists.length + 1}`);
    setUrl("");
    setName("");
  };

  const play = async (id: string, link: string) => {
    setActivePlaylist(id);
    const st = usePlayer.getState();
    if (st.mode === "sdk" && st.deviceId) {
      try {
        await playContext(st.deviceId, link);
      } catch (e) {
        toast(errMsg(e, "Não tocou."), "erro");
        st.set({ mode: "embed" });
      }
    }
  };

  const activeP = playlists.find((p) => p.id === active);
  const src = activeP ? embedUrl(activeP.url) : null;

  return (
    <div>
      <SectionTitle kicker="CH 06 · trilha da madrugada" title="Spotify" right={<span className={`onair text-sm ${activeP ? "" : "off"}`}>on air</span>} />

      <div className="mt-6 grid lg:grid-cols-2 gap-6">
        {/* ───── links colados ───── */}
        <section className="space-y-4">
          <form className="panel p-4 space-y-3" onSubmit={add}>
            <div className="label">colar link de playlist, álbum ou faixa</div>
            <input className="field" placeholder="https://open.spotify.com/playlist/…" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" />
            <div className="flex gap-2">
              <input className="field" placeholder="nome (opcional)" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn btn-primary shrink-0" disabled={!url.trim()}>
                guardar
              </button>
            </div>
          </form>

          {playlists.length ? (
            <ul className="border-y border-line divide-y divide-line">
              {playlists.map((p) => (
                <li key={p.id} className="py-2.5 flex items-center gap-2">
                  <button className={`btn btn-sm ${p.id === active ? "btn-primary" : ""}`} onClick={() => play(p.id, p.url)} aria-label={`Tocar ${p.name}`}>
                    {p.id === active ? "● no ar" : "▶ tocar"}
                  </button>
                  <input className="field !min-h-[34px] !py-1 !bg-transparent !border-transparent hover:!border-line2 focus:!border-glow" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && updatePlaylist(p.id, { name: e.target.value })} aria-label="Nome" />
                  <a className="btn btn-sm btn-ghost" href={p.url} target="_blank" rel="noreferrer" aria-label="Abrir no Spotify">
                    ↗
                  </a>
                  <button className="btn btn-sm btn-ghost" onClick={() => deletePlaylist(p.id)} aria-label="Remover">
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nenhuma trilha guardada. Cole um link acima.</Empty>
          )}

          {src && pl.mode !== "sdk" && (
            <p className="text-sm text-muted">
              O player incorporado fica na barra fixa lá embaixo (botão <span className="mono text-ice">▴ player</span>) e continua tocando quando você troca de área.
            </p>
          )}
        </section>

        {/* ───── conta do Spotify ───── */}
        <section className="panel p-4 h-fit">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="label">minha conta</div>
              <div className="display text-2xl mt-1">{connected ? (pl.mode === "sdk" ? "Player completo" : "Conectada") : "Desconectada"}</div>
            </div>
            {connected ? (
              <button
                className="btn btn-sm btn-rec"
                onClick={() => {
                  spotifyLogout();
                  setConnected(false);
                  setMine(null);
                  usePlayer.getState().set({ mode: "embed", ready: false, deviceId: null });
                }}
              >
                desconectar
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => spotifyLogin()} disabled={!spotifyConfigured()}>
                conectar Spotify
              </button>
            )}
          </div>
          <p className="mt-3 text-sm text-muted">
            Conectar lista as suas playlists e, com Spotify Premium, toca direto aqui pelo player completo. Pelas regras atuais da API (2026), o app de
            desenvolvedor precisa de dona com Premium e aceita até 5 usuários cadastrados. Sem isso, o player incorporado continua funcionando.
          </p>
          {!spotifyConfigured() && <p className="mt-2 text-sm text-amber">Falta NEXT_PUBLIC_SPOTIFY_CLIENT_ID (veja o README).</p>}
          {spotifyConfigured() && !spotifyConnected() && (
            <p className="mt-2 text-xs text-muted">
              No painel do Spotify, em Redirect URIs, este endereço precisa estar cadastrado exatamente assim:{" "}
              <span className="mono text-text break-all select-all">{redirectUri()}</span>
            </p>
          )}
          {pl.error && <p className="mt-2 text-sm text-[#ff9b94]">{pl.error}</p>}
          {err && <p className="mt-2 text-sm text-[#ff9b94]">{err}</p>}

          {connected && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="label">suas playlists {mine ? `· ${mine.length}` : ""}</span>
                <button className="btn btn-sm" onClick={load} disabled={loading}>
                  {loading ? "carregando…" : "atualizar"}
                </button>
              </div>
              <ul className="mt-2 max-h-[420px] overflow-y-auto divide-y divide-line border-y border-line">
                {(mine ?? []).map((p) => {
                  const saved = playlists.find((x) => parseSpotifyUrl(x.url)?.id === p.id);
                  return (
                    <li key={p.id} className="flex items-center gap-3 py-2">
                      <span className="w-10 h-10 shrink-0 bg-panel2 overflow-hidden">
                        {p.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt="" className="w-full h-full object-cover" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate">{p.name}</span>
                        <span className="block text-xs text-muted truncate">{p.owner}</span>
                      </span>
                      {saved ? (
                        <button className="btn btn-sm" onClick={() => play(saved.id, saved.url)}>
                          ▶
                        </button>
                      ) : (
                        <button className="btn btn-sm" onClick={() => addPlaylist(p.url, p.name)}>
                          + guardar
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
