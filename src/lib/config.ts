export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const SPOTIFY_CLIENT_ID = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID ?? "";

/** Sem Supabase configurado o site abre em modo demonstração (dados só neste navegador). */
export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  // só para listar as agendas (inclusive a da outra conta, compartilhada com esta)
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
].join(" ");

export const PHOTO_BUCKET = "memorias";

/** Cores dos grupos: luz de monitor, barras de cor e alerta. Sem rosa nem lavanda. */
export const GROUP_COLORS = [
  "#3d7bff", // azul monitor
  "#5fd4ff", // ciano de tubo
  "#e8edf7", // branco gelo
  "#ffd23d", // amarelo barra de cor
  "#ff8a1f", // âmbar
  "#ff3b30", // vermelho REC
  "#38e07b", // verde fósforo
  "#1a3fd1", // cobalto
  "#9aa7bd", // cinza sinal
  "#00b3a4", // verde-azulado
];
