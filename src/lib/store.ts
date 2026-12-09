"use client";

import { errMsg } from "@/lib/errors";
import { create } from "zustand";
import { DemoBackend, SupabaseBackend, type Backend, type Table } from "./backend";
import { learnChoice, forgetGroup } from "./classifier";
import { DEMO, GROUP_COLORS } from "./config";
import { addDaysStr, nextOccurrence, todayStr } from "./dates";
import { isBirthday, isBirthdayGroup } from "./tasks";
import type { DayNote, Group, Photo, Playlist, Profile, Task } from "./types";

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16),
      );
const nowIso = () => new Date().toISOString();

export const DEFAULT_PROFILE: Profile = {
  nick: "",
  bio: "",
  avatarPath: null,
  font: "redacao",
  background: "preto",
  effects: "medio",
  learning: {},
  gcalSyncToken: null,
  gcalCalendars: [],
  gcalDefault: null,
  gcalPrimaryId: null,
  gcalSyncTokens: {},
  gcalLastSync: null,
  gcalHorizon: null,
};

const DEFAULT_GROUPS: Array<[string, string]> = [
  ["Gravação", GROUP_COLORS[5]],
  ["Redação", GROUP_COLORS[0]],
  ["Estudo", GROUP_COLORS[3]],
  ["Trabalho", GROUP_COLORS[1]],
  ["Pessoal", GROUP_COLORS[2]],
  ["Saúde", GROUP_COLORS[6]],
  ["Casa", GROUP_COLORS[4]],
  ["Social", GROUP_COLORS[9]],
];

export const BIRTHDAY_GROUP = "Aniversário";
export const BIRTHDAY_COLOR = "#c8a860";

/** cria o grupo Aniversário se faltar e põe nele os aniversários que estavam em Pessoal/Social/sem grupo */
async function withBirthdayGroup(groups: Group[], tasks: Task[], be: Backend): Promise<{ groups: Group[]; tasks: Task[] }> {
  let bg = groups.find((g) => isBirthdayGroup(g));
  if (!bg) {
    bg = { id: uid(), name: BIRTHDAY_GROUP, color: BIRTHDAY_COLOR, position: groups.length, createdAt: nowIso() };
    groups = [...groups, bg];
    await be.upsert("groups", bg);
  }
  const loose = new Set(groups.filter((g) => /^(pessoal|social)$/i.test(g.name)).map((g) => g.id));
  const stamp = nowIso();
  const moved: Task[] = [];
  const out = tasks.map((t) => {
    if (!isBirthday(t) || t.groupId === bg!.id || (t.groupId && !loose.has(t.groupId))) return t;
    // só muda aqui: o Google não fica sabendo de grupos, então nada é reenviado
    const n = { ...t, groupId: bg!.id, updatedAt: stamp, gcalSyncedAt: t.gcalSyncedAt === t.updatedAt ? stamp : t.gcalSyncedAt };
    moved.push(n);
    return n;
  });
  if (moved.length) await be.upsertMany("tasks", moved);
  return { groups, tasks: out };
}

export function blankTask(p: Partial<Task> = {}): Task {
  const t = nowIso();
  return {
    id: uid(),
    kind: "task",
    title: "",
    description: "",
    groupId: null,
    date: null,
    startTime: null,
    endTime: null,
    endDate: null,
    recurrence: "none",
    done: false,
    doneAt: null,
    missed: false,
    howItWent: "",
    deletedAt: null,
    gcalId: null,
    gcalEtag: null,
    gcalCalendarId: null,
    gcalIcalUid: null,
    gcalRecurringId: null,
    gcalEventType: null,
    gcalSyncedAt: null,
    createdAt: t,
    updatedAt: t,
    ...p,
  };
}

export interface Toast {
  id: string;
  text: string;
  kind: "info" | "erro";
}

type Phase = "boot" | "signedOut" | "denied" | "ready" | "error";

interface State {
  phase: Phase;
  mode: "demo" | "live";
  email: string | null;
  userId: string | null;
  bootError: string | null;
  groups: Group[];
  tasks: Task[];
  notes: Record<string, DayNote>;
  photos: Photo[];
  playlists: Playlist[];
  profile: Profile;
  urls: Record<string, string>;
  toasts: Toast[];
  activePlaylistId: string | null;
  /** painéis globais */
  editingTaskId: string | null;
  dossierDate: string | null;
  gcalStatus: { state: "off" | "idle" | "syncing" | "ok" | "erro"; msg: string };

  start(user: { id: string; email: string; name?: string } | null): Promise<void>;
  __load(user: { id: string; email: string; name?: string } | null): Promise<void>;
  setPhase(p: Phase, err?: string): void;
  toast(text: string, kind?: Toast["kind"]): void;
  dismissToast(id: string): void;

  addTask(p: Partial<Task>): Task;
  updateTask(id: string, patch: Partial<Task>): void;
  toggleDone(id: string): void;
  /** "não fiz" (true) ou volta a contar como feito (false). Só aqui: não muda nada no Google. */
  setMissed(id: string, missed: boolean): void;
  /** tira itens só deste site (banco e tela), sem tocar no Google */
  dropLocal(ids: string[]): void;
  trashTask(id: string): void;
  restoreTask(id: string): void;
  purgeTask(id: string): void;
  emptyTrash(): void;
  /** usado pela sincronização com o Google: grava sem mexer no updatedAt */
  putTaskRaw(t: Task): void;
  /** o mesmo, em lote (uma ida ao banco para centenas de itens) */
  putTasksRaw(list: Task[]): void;

  addGroup(name: string, color?: string): Group;
  updateGroup(id: string, patch: Partial<Group>): void;
  deleteGroup(id: string): void;
  learn(title: string, chosen: string | null, suggested: string | null): void;

  setNote(date: string, text: string): void;

  addPhoto(p: Omit<Photo, "id" | "createdAt"> & { id?: string }, files?: { full: Blob; thumb: Blob }): Promise<Photo>;
  updatePhoto(id: string, patch: Partial<Photo>): void;
  deletePhoto(id: string): Promise<void>;
  ensureUrls(paths: string[]): Promise<void>;
  refreshUrls(): Promise<void>;

  addPlaylist(url: string, name: string): void;
  updatePlaylist(id: string, patch: Partial<Playlist>): void;
  deletePlaylist(id: string): void;
  setActivePlaylist(id: string | null): void;

  updateProfile(patch: Partial<Profile>): void;
  setAvatar(blob: Blob): Promise<void>;

  openTask(id: string | null): void;
  openDossier(date: string | null): void;
  setGcalStatus(s: State["gcalStatus"]): void;
}

let backend: Backend | null = null;
let startedFor: string | null = null;
let startPromise: Promise<void> | null = null;
export const getBackend = () => backend;

/** grava em segundo plano; erro vira aviso na tela */
function persist(fn: () => Promise<void>) {
  fn().catch((e: unknown) => {
    const msg = errMsg(e);
    useStore.getState().toast(`Não salvou: ${msg}`, "erro");
  });
}

export const useStore = create<State>((set, get) => ({
  phase: "boot",
  mode: DEMO ? "demo" : "live",
  email: null,
  userId: null,
  bootError: null,
  groups: [],
  tasks: [],
  notes: {},
  photos: [],
  playlists: [],
  profile: DEFAULT_PROFILE,
  urls: {},
  toasts: [],
  activePlaylistId: null,
  editingTaskId: null,
  dossierDate: null,
  gcalStatus: { state: "off", msg: "" },

  async start(user) {
    // evita carregar (e semear) duas vezes para o mesmo usuário
    const key = user?.id ?? "demo";
    if (startedFor === key && startPromise) return startPromise;
    startedFor = key;
    startPromise = get().__load(user);
    return startPromise;
  },

  async __load(user: { id: string; email: string; name?: string } | null) {
    try {
      backend = DEMO || !user ? new DemoBackend() : new SupabaseBackend(user.id);
      const snap = await backend.load();
      const fresh = !snap.groups.length && !snap.profile;
      let profile: Profile = { ...DEFAULT_PROFILE, ...(snap.profile ?? {}) };
      let groups = snap.groups;
      let tasks = snap.tasks;
      let playlists = snap.playlists;
      const notes: Record<string, DayNote> = {};
      for (const n of snap.notes) notes[n.date] = n;

      if (fresh) {
        groups = DEFAULT_GROUPS.map(([name, color], i) => ({ id: uid(), name, color, position: i, createdAt: nowIso() }));
        profile = { ...profile, nick: DEMO ? "Ofélia" : (user?.name ?? "").split(" ")[0] };
        for (const g of groups) await backend.upsert("groups", g);
        if (DEMO) {
          const demo = demoContent(groups);
          tasks = demo.tasks;
          playlists = demo.playlists;
          for (const t of tasks) await backend.upsert("tasks", t);
          for (const p of playlists) await backend.upsert("playlists", p);
          for (const n of demo.notes) {
            notes[n.date] = n;
            await backend.saveNote(n);
          }
        }
        await backend.saveProfile(profile);
      }

      // aniversários têm grupo próprio
      ({ groups, tasks } = await withBirthdayGroup(groups, tasks, backend));

      // lixeira guarda por 30 dias
      const limit = Date.now() - 30 * 864e5;
      const expired = tasks.filter((t) => t.deletedAt && Date.parse(t.deletedAt) < limit && !t.gcalId);
      for (const t of expired) await backend.remove("tasks", t.id);
      tasks = tasks.filter((t) => !expired.includes(t));

      const savedPl = typeof localStorage !== "undefined" ? localStorage.getItem("hn:playlist") : null;
      set({
        phase: "ready",
        email: user?.email ?? null,
        userId: user?.id ?? null,
        groups: [...groups].sort((a, b) => a.position - b.position),
        tasks,
        notes,
        photos: snap.photos,
        playlists,
        profile,
        activePlaylistId: playlists.find((p) => p.id === savedPl)?.id ?? playlists[0]?.id ?? null,
      });
      await get().refreshUrls();
    } catch (e) {
      set({ phase: "error", bootError: errMsg(e) });
    }
  },

  setPhase(p, err) {
    if (p === "signedOut" || p === "denied") {
      startedFor = null;
      startPromise = null;
    }
    set({ phase: p, bootError: err ?? null });
  },

  toast(text, kind = "info") {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    setTimeout(() => get().dismissToast(id), kind === "erro" ? 7000 : 3500);
  },
  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  // ───────── tarefas ─────────
  addTask(p) {
    const t = blankTask(p);
    set((s) => ({ tasks: [...s.tasks, t] }));
    persist(() => backend!.upsert("tasks", t));
    return t;
  },
  updateTask(id, patch) {
    let next: Task | undefined;
    set((s) => ({
      tasks: s.tasks.map((t) => (t.id === id ? (next = { ...t, ...patch, updatedAt: nowIso() }) : t)),
    }));
    if (next) {
      const row = next;
      persist(() => backend!.upsert("tasks", row));
    }
  },
  putTaskRaw(t) {
    set((s) => {
      const exists = s.tasks.some((x) => x.id === t.id);
      return { tasks: exists ? s.tasks.map((x) => (x.id === t.id ? t : x)) : [...s.tasks, t] };
    });
    persist(() => backend!.upsert("tasks", t));
  },
  putTasksRaw(list) {
    if (!list.length) return;
    const byId = new Map(list.map((t) => [t.id, t]));
    set((s) => {
      const seen = new Set<string>();
      const tasks = s.tasks.map((x) => {
        const n = byId.get(x.id);
        if (n) seen.add(x.id);
        return n ?? x;
      });
      for (const t of list) if (!seen.has(t.id)) tasks.push(t);
      return { tasks };
    });
    persist(() => backend!.upsertMany("tasks", list));
  },
  toggleDone(id) {
    const t = get().tasks.find((x) => x.id === id);
    if (!t) return;
    if (!t.done) {
      get().updateTask(id, { done: true, doneAt: nowIso(), missed: false, recurrence: "none" });
      if (t.recurrence !== "none" && t.date) {
        // a próxima da série nasce quando esta é concluída
        const nextDate = nextOccurrence(t.date, t.recurrence);
        const span = t.endDate ? Math.round((Date.parse(t.endDate) - Date.parse(t.date)) / 864e5) : 0;
        get().addTask({
          kind: t.kind,
          title: t.title,
          description: t.description,
          groupId: t.groupId,
          date: nextDate,
          endDate: t.endDate ? addDaysStr(nextDate, span) : null,
          startTime: t.startTime,
          endTime: t.endTime,
          recurrence: t.recurrence,
        });
        get().toast(`Repete: próxima em ${nextDate.split("-").reverse().slice(0, 2).join("/")}`);
      }
    } else {
      get().updateTask(id, { done: false, doneAt: null });
    }
  },
  setMissed(id, missed) {
    const t = get().tasks.find((x) => x.id === id);
    if (!t) return;
    const stamp = nowIso();
    // continua "em dia" com o Google: essa marca não é enviada para lá
    const inSync = t.gcalId && t.gcalSyncedAt === t.updatedAt;
    const next: Task = { ...t, missed, done: missed ? false : t.done, doneAt: missed ? null : t.doneAt, updatedAt: stamp, gcalSyncedAt: inSync ? stamp : t.gcalSyncedAt };
    // desfazer um "feito" à mão muda o título lá (tira o ✓); aí precisa enviar
    if (missed && t.done && t.gcalId) next.gcalSyncedAt = t.gcalSyncedAt;
    get().putTaskRaw(next);
  },
  dropLocal(ids) {
    if (!ids.length) return;
    const set_ = new Set(ids);
    set((s) => ({ tasks: s.tasks.filter((x) => !set_.has(x.id)), editingTaskId: s.editingTaskId && set_.has(s.editingTaskId) ? null : s.editingTaskId }));
    persist(() => backend!.removeMany("tasks", ids));
  },
  trashTask(id) {
    get().updateTask(id, { deletedAt: nowIso() });
    if (get().editingTaskId === id) set({ editingTaskId: null });
  },
  restoreTask(id) {
    get().updateTask(id, { deletedAt: null });
  },
  purgeTask(id) {
    const t = get().tasks.find((x) => x.id === id);
    // se ainda há evento no Google, a sincronização apaga antes; aqui só some da lista
    if (t?.gcalId) {
      get().updateTask(id, { deletedAt: new Date(0).toISOString() });
      return;
    }
    set((s) => ({ tasks: s.tasks.filter((x) => x.id !== id) }));
    persist(() => backend!.remove("tasks", id));
  },
  emptyTrash() {
    for (const t of get().tasks.filter((x) => x.deletedAt)) get().purgeTask(t.id);
  },

  // ───────── grupos ─────────
  addGroup(name, color) {
    const g: Group = {
      id: uid(),
      name: name.trim() || "Novo grupo",
      color: color ?? GROUP_COLORS[get().groups.length % GROUP_COLORS.length],
      position: get().groups.length,
      createdAt: nowIso(),
    };
    set((s) => ({ groups: [...s.groups, g] }));
    persist(() => backend!.upsert("groups", g));
    return g;
  },
  updateGroup(id, patch) {
    let next: Group | undefined;
    set((s) => ({ groups: s.groups.map((g) => (g.id === id ? (next = { ...g, ...patch }) : g)) }));
    if (next) {
      const row = next;
      persist(() => backend!.upsert("groups", row));
    }
  },
  deleteGroup(id) {
    set((s) => ({
      groups: s.groups.filter((g) => g.id !== id),
      tasks: s.tasks.map((t) => (t.groupId === id ? { ...t, groupId: null } : t)),
    }));
    persist(() => backend!.remove("groups", id));
    get().updateProfile({ learning: forgetGroup(get().profile.learning, id) });
  },
  learn(title, chosen, suggested) {
    get().updateProfile({ learning: learnChoice(get().profile.learning, title, chosen, suggested) });
  },

  // ───────── anotação do dia ─────────
  setNote(date, text) {
    const n: DayNote = { date, text, updatedAt: nowIso() };
    set((s) => ({ notes: { ...s.notes, [date]: n } }));
    persist(() => backend!.saveNote(n));
  },

  // ───────── fotos ─────────
  async addPhoto(p, files) {
    const photo: Photo = { createdAt: nowIso(), ...p, id: p.id ?? uid() } as Photo;
    if (files) {
      await backend!.uploadFile(photo.path, files.full);
      await backend!.uploadFile(photo.thumbPath, files.thumb);
    }
    await backend!.upsert("photos", photo);
    set((s) => ({ photos: [...s.photos, photo] }));
    await get().ensureUrls([photo.thumbPath]);
    return photo;
  },
  updatePhoto(id, patch) {
    let next: Photo | undefined;
    set((s) => ({ photos: s.photos.map((p) => (p.id === id ? (next = { ...p, ...patch }) : p)) }));
    if (next) {
      const row = next;
      persist(() => backend!.upsert("photos", row));
    }
  },
  async deletePhoto(id) {
    const p = get().photos.find((x) => x.id === id);
    if (!p) return;
    set((s) => ({ photos: s.photos.filter((x) => x.id !== id) }));
    persist(async () => {
      await backend!.remove("photos", id);
      await backend!.removeFiles([p.path, p.thumbPath]);
    });
  },
  async ensureUrls(paths) {
    const missing = paths.filter((p) => p && !get().urls[p]);
    if (!missing.length || !backend) return;
    try {
      const got = await backend.fileUrls(missing);
      set((s) => ({ urls: { ...s.urls, ...got } }));
    } catch {
      /* sem rede: tenta de novo depois */
    }
  },
  async refreshUrls() {
    if (!backend) return;
    const paths = get().photos.map((p) => p.thumbPath);
    if (get().profile.avatarPath) paths.push(get().profile.avatarPath!);
    try {
      const got = await backend.fileUrls(paths);
      set({ urls: got });
    } catch {
      /* ignora */
    }
  },

  // ───────── playlists ─────────
  addPlaylist(url, name) {
    const p: Playlist = { id: uid(), url, name, position: get().playlists.length, createdAt: nowIso() };
    set((s) => ({ playlists: [...s.playlists, p], activePlaylistId: s.activePlaylistId ?? p.id }));
    persist(() => backend!.upsert("playlists", p));
  },
  updatePlaylist(id, patch) {
    let next: Playlist | undefined;
    set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? (next = { ...p, ...patch }) : p)) }));
    if (next) {
      const row = next;
      persist(() => backend!.upsert("playlists", row));
    }
  },
  deletePlaylist(id) {
    set((s) => ({
      playlists: s.playlists.filter((p) => p.id !== id),
      activePlaylistId: s.activePlaylistId === id ? (s.playlists.find((p) => p.id !== id)?.id ?? null) : s.activePlaylistId,
    }));
    persist(() => backend!.remove("playlists", id));
  },
  setActivePlaylist(id) {
    set({ activePlaylistId: id });
    if (id) localStorage.setItem("hn:playlist", id);
  },

  // ───────── perfil ─────────
  updateProfile(patch) {
    const next = { ...get().profile, ...patch };
    set({ profile: next });
    persist(() => backend!.saveProfile(next));
  },
  async setAvatar(blob) {
    const old = get().profile.avatarPath;
    const path = `${get().userId ?? "demo"}/avatar-${Date.now()}.webp`;
    await backend!.uploadFile(path, blob);
    get().updateProfile({ avatarPath: path });
    await get().ensureUrls([path]);
    if (old) persist(() => backend!.removeFiles([old]));
  },

  openTask(id) {
    set({ editingTaskId: id });
  },
  openDossier(date) {
    set({ dossierDate: date });
  },
  setGcalStatus(s) {
    set({ gcalStatus: s });
  },
}));

// ───────── seletores ─────────
export const liveTasks = (tasks: Task[]) => tasks.filter((t) => !t.deletedAt);
export const groupById = (groups: Group[], id: string | null) => groups.find((g) => g.id === id) ?? null;

// ───────── conteúdo de demonstração ─────────
function demoContent(groups: Group[]) {
  const g = (name: string) => groups.find((x) => x.name === name)?.id ?? null;
  const today = todayStr();
  const d = (n: number) => addDaysStr(today, n);
  const at = (n: number, hh: number, mm = 0) => {
    const x = new Date();
    x.setDate(x.getDate() + n);
    x.setHours(hh, mm, 0, 0);
    return x.toISOString();
  };
  const tasks: Task[] = [
    blankTask({ title: "Gravar entrevista com a fonte do Midiômetro", groupId: g("Gravação"), date: d(0), startTime: "14:00", endTime: "16:00", description: "Levar o microfone de lapela e o tripé. Pauta no drive." }),
    blankTask({ title: "Fechar a edição d'O Veterano", groupId: g("Redação"), date: d(1), startTime: "19:00", endTime: "22:00" }),
    blankTask({ title: "Reunião de pauta", groupId: g("Redação"), date: d(2), startTime: "10:00", endTime: "11:00", recurrence: "weekly" }),
    blankTask({ title: "Fichamento de Bourdieu", groupId: g("Estudo"), date: d(3) }),
    blankTask({ title: "Decupar as entrevistas da Rio Innovation Week", groupId: g("Gravação"), date: d(4), startTime: "09:00", endTime: "12:00" }),
    blankTask({ title: "Ligar pra vó", groupId: g("Pessoal") }),
    blankTask({ kind: "event", title: "Aniversário do Verissimo", groupId: g("Pessoal"), date: d(0) }),
    blankTask({ title: "Revisar roteiro do podcast", groupId: g("Trabalho"), date: d(-1), startTime: "15:00" }),
    blankTask({ kind: "event", title: "Cobertura do evento na FGV", groupId: g("Gravação"), date: d(5), startTime: "18:00", endTime: "21:00" }),
    blankTask({ title: "Academia", groupId: g("Saúde"), date: d(1), startTime: "07:00", endTime: "08:00", recurrence: "weekdays" }),
    blankTask({ title: "Mandar a matéria para revisão", groupId: g("Redação"), date: d(-1), done: true, doneAt: at(-1, 21, 43), description: "Versão com as aspas checadas.", howItWent: "Fechou no prazo. Faltou uma foto de capa." }),
    blankTask({ title: "Entrevista em vídeo para o Mídia Lab", groupId: g("Gravação"), date: d(-2), startTime: "10:00", endTime: "12:00", done: true, doneAt: at(-2, 12, 20), howItWent: "Luz estourou na primeira meia hora. Refazer o enquadramento na próxima." }),
    blankTask({ title: "Seminário de Teoria Social", groupId: g("Estudo"), date: d(-3), done: true, doneAt: at(-3, 16, 5) }),
    blankTask({ title: "Pagar o aluguel", groupId: g("Casa"), date: d(-5), done: true, doneAt: at(-5, 9, 12) }),
    blankTask({ title: "Show no Circo Voador", groupId: g("Social"), date: d(-6), startTime: "22:00", done: true, doneAt: at(-6, 23, 59) }),
  ];
  const playlists: Playlist[] = [
    { id: uid(), url: "https://open.spotify.com/playlist/37i9dQZF1DX0SM0LYsmbMT", name: "Jazz Vibes", position: 0, createdAt: nowIso() },
  ];
  const notes: DayNote[] = [
    { date: d(-1), text: "Dia de fechamento. Redação cheia até tarde, café frio e muita aspa conferida.", updatedAt: nowIso() },
  ];
  return { tasks, playlists, notes };
}
