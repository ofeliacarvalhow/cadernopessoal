"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useState } from "react";
import { usePlayer } from "@/lib/player";
import { embedUrl, getPlayer, playContext, spotifyConfigured, spotifyConnected, startPlayer } from "@/lib/spotify";
import { useStore } from "@/lib/store";

/** barra fixa de música: player completo do Spotify (Premium) ou o incorporado como reserva */
export function MusicBar({ onOpenSpotify }: { onOpenSpotify: () => void }) {
  const playlists = useStore((s) => s.playlists);
  const activeId = useStore((s) => s.activePlaylistId);
  const setActive = useStore((s) => s.setActivePlaylist);
  const pl = usePlayer();
  const [open, setOpen] = useState(false);
  const active = playlists.find((p) => p.id === activeId) ?? null;
  const src = active ? embedUrl(active.url) : null;
  const sdk = pl.mode === "sdk" && pl.ready && pl.deviceId;

  // conecta o player completo se a conta já foi ligada antes
  useEffect(() => {
    if (!spotifyConfigured() || !spotifyConnected()) return;
    startPlayer((s) => {
      const cur = usePlayer.getState();
      const next = { ...s } as Partial<typeof cur>;
      if (s.ready && s.deviceId) next.mode = "sdk";
      if (s.error) next.mode = "embed";
      cur.set(next);
    }).catch(() => usePlayer.getState().set({ mode: "embed" }));
  }, []);

  const pick = async (id: string) => {
    setActive(id || null);
    const p = playlists.find((x) => x.id === id);
    if (p && sdk) {
      try {
        await playContext(pl.deviceId!, p.url);
      } catch (e) {
        useStore.getState().toast(errMsg(e, "Não tocou."), "erro");
        usePlayer.getState().set({ mode: "embed" });
      }
    }
  };

  return (
    <div className="fixed z-50 left-0 right-0 bottom-0 pb-[env(safe-area-inset-bottom)] bg-black/92 backdrop-blur border-t border-line2">
      <div className="colorbars !h-[3px]" />
      {/* player incorporado: fica sempre montado para a música não parar ao trocar de área */}
      {src && !sdk && (
        <div className={open ? "max-w-[1500px] mx-auto px-3 sm:px-6 pt-2" : "absolute -left-[9999px] w-[300px]"} aria-hidden={!open}>
          <iframe
            key={src}
            title="Spotify"
            src={src}
            width="100%"
            height="80"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            style={{ border: 0, borderRadius: 0, display: "block" }}
          />
        </div>
      )}
      <div className="max-w-[1500px] mx-auto px-3 sm:px-6 h-14 flex items-center gap-3">
        <span className={`onair text-[12px] shrink-0 ${(sdk ? !pl.paused : Boolean(active)) ? "" : "off"}`}>on air</span>
        {sdk ? (
          <div className="flex items-center gap-1 shrink-0">
            <button className="btn btn-sm btn-ghost" aria-label="Faixa anterior" onClick={() => getPlayer()?.previousTrack()}>
              ◂◂
            </button>
            <button className="btn btn-sm" aria-label={pl.paused ? "Tocar" : "Pausar"} onClick={() => getPlayer()?.togglePlay()}>
              {pl.paused ? "▶" : "❚❚"}
            </button>
            <button className="btn btn-sm btn-ghost" aria-label="Próxima faixa" onClick={() => getPlayer()?.nextTrack()}>
              ▸▸
            </button>
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="mono text-[12.5px] truncate text-text">
            {sdk && pl.track ? (
              <>
                {pl.track} <span className="text-muted">· {pl.artist}</span>
              </>
            ) : active ? (
              active.name || "playlist"
            ) : (
              <span className="text-muted">sem trilha · cole um link de playlist</span>
            )}
          </div>
          <div className="label !text-[9.5px] !tracking-[0.18em] truncate">{sdk ? "spotify · completo" : "spotify · incorporado"}</div>
        </div>
        {playlists.length > 1 && (
          <select className="field !min-h-[34px] !py-1 !text-[13px] max-w-[42vw] sm:max-w-[220px]" value={activeId ?? ""} onChange={(e) => pick(e.target.value)} aria-label="Escolher playlist">
            {playlists.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name || "playlist"}
              </option>
            ))}
          </select>
        )}
        {src && !sdk && (
          <button className="btn btn-sm shrink-0" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? "▾" : "▴"} <span className="hidden sm:inline">player</span>
          </button>
        )}
        <button className="btn btn-sm shrink-0 hidden sm:inline-flex" onClick={onOpenSpotify}>
          trilhas
        </button>
      </div>
    </div>
  );
}
