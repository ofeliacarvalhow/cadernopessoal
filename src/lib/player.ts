"use client";

import { create } from "zustand";
import type { PlayerState } from "./spotify";

interface P extends PlayerState {
  /** "sdk" quando o player completo (Premium) está pronto; senão o incorporado */
  mode: "embed" | "sdk";
  set(p: Partial<P>): void;
}

export const usePlayer = create<P>((set) => ({
  ready: false,
  deviceId: null,
  paused: true,
  track: "",
  artist: "",
  error: null,
  mode: "embed",
  set: (p) => set(p),
}));
