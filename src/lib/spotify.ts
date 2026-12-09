"use client";

// Spotify: login com PKCE (sem segredo no código) para listar playlists e tocar pelo
// Web Playback SDK. Regras de 2026: apps novos ficam no nível "Personal", a dona do app
// precisa de Premium, até 5 usuários, e redirect com HTTPS ou 127.0.0.1 (localhost não vale).
// O player incorporado (embed) continua funcionando sem nada disso.

import { SPOTIFY_CLIENT_ID } from "./config";

const SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
].join(" ");

const KEY = "hn:spotify";
const VERIFIER = "hn:spotify:verifier";

interface Tokens {
  access: string;
  refresh: string;
  exp: number;
}

export const spotifyConfigured = () => Boolean(SPOTIFY_CLIENT_ID);
export const redirectUri = () => `${window.location.origin}/spotify/callback`;

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function spotifyLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(64)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER, verifier);
  const q = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SCOPES,
  });
  window.location.href = `https://accounts.spotify.com/authorize?${q}`;
}

async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  const r = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error_description ?? d.error ?? "Spotify recusou o login.");
  const prev = load();
  const t: Tokens = { access: d.access_token, refresh: d.refresh_token ?? prev?.refresh ?? "", exp: Date.now() + (d.expires_in - 60) * 1000 };
  localStorage.setItem(KEY, JSON.stringify(t));
  return t;
}

export async function spotifyHandleCallback(code: string) {
  const verifier = sessionStorage.getItem(VERIFIER) ?? "";
  sessionStorage.removeItem(VERIFIER);
  await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: verifier });
}

function load(): Tokens | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export const spotifyConnected = () => Boolean(load()?.refresh);

export function spotifyLogout() {
  localStorage.removeItem(KEY);
}

export async function spotifyToken(): Promise<string> {
  const t = load();
  if (!t) throw new Error("Spotify não conectado.");
  if (t.exp > Date.now()) return t.access;
  return (await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh })).access;
}

export async function sfetch(path: string, init: RequestInit = {}) {
  const token = await spotifyToken();
  return fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
  });
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  image: string | null;
  owner: string;
  url: string;
}

export async function myPlaylists(): Promise<SpotifyPlaylist[]> {
  const out: SpotifyPlaylist[] = [];
  let next: string | null = "/me/playlists?limit=50";
  while (next && out.length < 300) {
    const r = await sfetch(next);
    if (!r.ok) throw new Error(r.status === 403 ? "O Spotify negou o acesso (o app precisa de dona Premium e você na lista de usuários)." : `Spotify respondeu ${r.status}`);
    const d = await r.json();
    for (const p of d.items ?? []) {
      if (!p) continue;
      out.push({ id: p.id, name: p.name, image: p.images?.[0]?.url ?? null, owner: p.owner?.display_name ?? "", url: p.external_urls?.spotify ?? `https://open.spotify.com/playlist/${p.id}` });
    }
    next = d.next ? d.next.replace("https://api.spotify.com/v1", "") : null;
  }
  return out;
}

/** extrai tipo e id de um link do Spotify (playlist, álbum, faixa, episódio, show) */
export function parseSpotifyUrl(url: string): { type: string; id: string } | null {
  const m = url.trim().match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(playlist|album|track|episode|show|artist)[/:]([A-Za-z0-9]+)/);
  return m ? { type: m[1], id: m[2] } : null;
}

export function embedUrl(url: string): string | null {
  const p = parseSpotifyUrl(url);
  return p ? `https://open.spotify.com/embed/${p.type}/${p.id}?utm_source=generator&theme=0` : null;
}

// ───────── Web Playback SDK (Premium) ─────────
type SpPlayer = {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(ev: string, cb: (d: never) => void): void;
  togglePlay(): Promise<void>;
  nextTrack(): Promise<void>;
  previousTrack(): Promise<void>;
  activateElement?: () => Promise<void>;
};
declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (o: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number }) => SpPlayer };
  }
}

export interface PlayerState {
  ready: boolean;
  deviceId: string | null;
  paused: boolean;
  track: string;
  artist: string;
  error: string | null;
}

let player: SpPlayer | null = null;
let sdkPromise: Promise<void> | null = null;

function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve) => {
      if (window.Spotify) return resolve();
      window.onSpotifyWebPlaybackSDKReady = () => resolve();
      const s = document.createElement("script");
      s.src = "https://sdk.scdn.co/spotify-player.js";
      s.async = true;
      document.body.appendChild(s);
    });
  }
  return sdkPromise;
}

export async function startPlayer(onState: (s: Partial<PlayerState>) => void): Promise<SpPlayer> {
  if (player) return player;
  await loadSdk();
  const p = new window.Spotify!.Player({
    name: "Horário Nobre",
    volume: 0.7,
    getOAuthToken: (cb) => {
      spotifyToken().then(cb).catch(() => onState({ error: "Reconecte o Spotify." }));
    },
  });
  p.addListener("ready", ({ device_id }: { device_id: string }) => onState({ ready: true, deviceId: device_id, error: null }));
  p.addListener("not_ready", () => onState({ ready: false }));
  p.addListener("account_error", () => onState({ error: "O player completo exige Spotify Premium. Usando o player incorporado." }));
  p.addListener("authentication_error", () => onState({ error: "Reconecte o Spotify." }));
  p.addListener("initialization_error", () => onState({ error: "Este navegador não roda o player do Spotify." }));
  p.addListener("player_state_changed", (s: { paused: boolean; track_window?: { current_track?: { name: string; artists: { name: string }[] } } } | null) => {
    if (!s) return;
    const t = s.track_window?.current_track;
    onState({ paused: s.paused, track: t?.name ?? "", artist: t?.artists?.map((a) => a.name).join(", ") ?? "" });
  });
  await p.connect();
  player = p;
  return p;
}

export function getPlayer() {
  return player;
}

export async function playContext(deviceId: string, url: string) {
  const p = parseSpotifyUrl(url);
  if (!p) throw new Error("Link do Spotify inválido.");
  await player?.activateElement?.();
  const body = p.type === "track" || p.type === "episode" ? { uris: [`spotify:${p.type}:${p.id}`] } : { context_uri: `spotify:${p.type}:${p.id}` };
  const r = await sfetch(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: "PUT", body: JSON.stringify(body) });
  if (!r.ok && r.status !== 204) throw new Error(r.status === 403 ? "Tocar pelo site exige Spotify Premium." : `Spotify respondeu ${r.status}`);
}
