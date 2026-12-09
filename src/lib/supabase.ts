"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEMO, SUPABASE_ANON_KEY, SUPABASE_URL, GOOGLE_SCOPES } from "./config";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (DEMO) throw new Error("Supabase não configurado (modo demonstração).");
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // a sessão fica no localStorage deste endereço e vale para todas as abas;
      // o refresh token renova o acesso sozinho, então você entra uma vez por aparelho
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

export async function signInWithGoogle() {
  await supabase().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: window.location.origin,
      scopes: GOOGLE_SCOPES,
      // offline + consent: o Google devolve um refresh token para o acesso não cair
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });
}

/** sai só deste aparelho (os outros continuam conectados) */
export async function signOut() {
  await supabase().auth.signOut({ scope: "local" });
}

/**
 * A sessão é guardada por endereço. Se o site abrir por outro endereço da Vercel
 * (um link de deploy, por exemplo), leva para o endereço principal, onde a sessão está.
 * Devolve true quando vai redirecionar.
 */
export function goToCanonicalOrigin(): boolean {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site || typeof window === "undefined") return false;
  let target: URL;
  try {
    target = new URL(site);
  } catch {
    return false;
  }
  const here = location.hostname;
  if (location.origin === target.origin) return false;
  // só desvia endereços da Vercel e o www; localhost e testes ficam como estão
  if (!here.endsWith(".vercel.app") && here !== `www.${target.hostname}`) return false;
  location.replace(target.origin + location.pathname + location.search + location.hash);
  return true;
}
