"use client";

import { errMsg } from "@/lib/errors";
import { useEffect, useState } from "react";
import { spotifyHandleCallback } from "@/lib/spotify";

export default function SpotifyCallback() {
  const [msg, setMsg] = useState("Conectando o Spotify…");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code");
    const err = q.get("error");
    if (err || !code) {
      setMsg(err === "access_denied" ? "Conexão cancelada." : "O Spotify não devolveu o código.");
      setTimeout(() => window.location.replace("/#spotify"), 1800);
      return;
    }
    spotifyHandleCallback(code)
      .then(() => window.location.replace("/#spotify"))
      .catch((e) => {
        setMsg(errMsg(e, "Falhou."));
        setTimeout(() => window.location.replace("/#spotify"), 2500);
      });
  }, []);
  return (
    <main className="min-h-dvh grid place-items-center p-6 text-center">
      <div>
        <div className="label">CH 06 · Spotify</div>
        <p className="display text-4xl mt-3 glow-text">{msg}</p>
      </div>
    </main>
  );
}
