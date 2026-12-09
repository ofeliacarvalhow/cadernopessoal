export type Recurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly";

export interface Group {
  id: string;
  name: string;
  color: string;
  position: number;
  createdAt: string;
}

export interface Task {
  id: string;
  kind: "task" | "event";
  title: string;
  description: string;
  groupId: string | null;
  /** YYYY-MM-DD, horário local */
  date: string | null;
  /** HH:MM */
  startTime: string | null;
  endTime: string | null;
  /** para compromissos de vários dias (inclusivo) */
  endDate: string | null;
  recurrence: Recurrence;
  /** marcado à mão como feito (o que já passou conta como feito sozinho, veja tasks.ts) */
  done: boolean;
  doneAt: string | null;
  /** "não fiz": o que já passou e não aconteceu. Só vale aqui, não vai para o Google. */
  missed: boolean;
  howItWent: string;
  deletedAt: string | null;
  gcalId: string | null;
  gcalEtag: string | null;
  /** agenda do Google onde o evento mora (null = principal) */
  gcalCalendarId: string | null;
  /** id iCal do evento, para não importar duas vezes o mesmo evento visto em duas agendas */
  gcalIcalUid: string | null;
  /** id da série no Google, quando o evento é uma ocorrência de algo que se repete */
  gcalRecurringId: string | null;
  /** tipo do evento no Google: null = comum; "birthday" = aniversário do Google (só leitura) */
  gcalEventType: string | null;
  /** igual a updatedAt quando a versão local já foi enviada ao Google */
  gcalSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DayNote {
  date: string;
  text: string;
  updatedAt: string;
}

/** vídeos das Memórias são guardados como .mp4/.mov/.webm/.3gp; o resto é foto */
export const isVideo = (p: { path: string }) => /\.(mp4|mov|webm|3gp|m4v)$/i.test(p.path);

export interface Photo {
  id: string;
  date: string;
  caption: string;
  path: string;
  thumbPath: string;
  takenAt: string | null;
  source: "upload" | "google";
  createdAt: string;
}

export interface Playlist {
  id: string;
  url: string;
  name: string;
  position: number;
  createdAt: string;
}

export type FontChoice = "redacao" | "letreiro" | "boletim" | "telex";
export type BackgroundChoice = "preto" | "estudio" | "crt" | "barras" | "sinal";
export type EffectsLevel = "desligado" | "suave" | "medio";

export interface Learning {
  /** groupId → raiz da palavra → peso */
  counts?: Record<string, Record<string, number>>;
}

export interface Profile {
  nick: string;
  bio: string;
  avatarPath: string | null;
  font: FontChoice;
  background: BackgroundChoice;
  effects: EffectsLevel;
  learning: Learning;
  gcalSyncToken: string | null;
  /** agendas do Google sincronizadas (ids); vazio = só a principal */
  gcalCalendars: string[];
  /** agenda onde caem os itens novos criados no site */
  gcalDefault: string | null;
  /** id real da agenda principal da conta do login */
  gcalPrimaryId: string | null;
  /** token de sincronização por agenda */
  gcalSyncTokens: Record<string, string>;
  gcalLastSync: string | null;
  /** até que dia o futuro já foi importado do Google (uns 12 meses à frente) */
  gcalHorizon: string | null;
}

export type AreaId = "pauta" | "calendario" | "agenda" | "arquivo" | "memorias" | "spotify" | "perfil" | "notas";
