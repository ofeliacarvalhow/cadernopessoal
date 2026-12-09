"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEMO, SUPABASE_ANON_KEY, SUPABASE_URL, GOOGLE_SCOPES } from "./config";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (DEMO) throw new Error("Supabase não configurado (modo demonstração).");
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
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

export async function signOut() {
  await supabase().auth.signOut();
}
