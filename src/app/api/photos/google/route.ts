import sharp from "sharp";
import { json, userClient } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
// vídeos passam pelo servidor (os links do Google exigem o token e não liberam o navegador)

const PICKER = "https://photospicker.googleapis.com/v1";
/** limite por vídeo: o plano gratuito do Supabase aceita arquivos de até 50 MB */
const VIDEO_MAX = 50 * 1024 * 1024;
const VIDEO_EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp", "video/x-m4v": "m4v" };
const mb = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace(".", ",")} MB`;

/**
 * Google Photos Picker API (só as fotos que você escolher, sem acesso à biblioteca).
 * Como os links do Picker expiram em 60 minutos, cada foto escolhida é copiada na hora:
 * 1600 px em WebP + miniatura, sem metadados (sem localização) e sem guardar o original.
 */
export async function POST(req: Request) {
  const ctx = await userClient(req);
  if (ctx instanceof Response) return ctx;
  const body = await req.json().catch(() => null);
  const g = typeof body?.googleToken === "string" ? body.googleToken : "";
  if (!g) return json({ error: "Sem acesso ao Google." }, 400);
  const gh = { Authorization: `Bearer ${g}` };

  switch (body.action) {
    case "create": {
      const r = await fetch(`${PICKER}/sessions`, { method: "POST", headers: { ...gh, "Content-Type": "application/json" }, body: "{}" });
      const s = await r.json();
      if (!r.ok) return json({ error: s?.error?.message ?? "Não abriu o Google Fotos." }, r.status);
      return json({ id: s.id, pickerUri: s.pickerUri, pollInterval: s.pollingConfig?.pollInterval ?? "5s" });
    }
    case "get": {
      const r = await fetch(`${PICKER}/sessions/${encodeURIComponent(body.sessionId)}`, { headers: gh });
      const s = await r.json();
      if (!r.ok) return json({ error: s?.error?.message ?? "Sessão perdida." }, r.status);
      return json({ mediaItemsSet: Boolean(s.mediaItemsSet), pollInterval: s.pollingConfig?.pollInterval ?? "5s" });
    }
    case "list": {
      const items: Array<Record<string, unknown>> = [];
      let pageToken = "";
      do {
        const q = new URLSearchParams({ sessionId: body.sessionId, pageSize: "100" });
        if (pageToken) q.set("pageToken", pageToken);
        const r = await fetch(`${PICKER}/mediaItems?${q}`, { headers: gh });
        const d = await r.json();
        if (!r.ok) return json({ error: d?.error?.message ?? "Não listou as fotos." }, r.status);
        for (const m of d.mediaItems ?? []) {
          items.push({
            id: m.id,
            createTime: m.createTime ?? null,
            type: m.type,
            baseUrl: m.mediaFile?.baseUrl,
            mimeType: m.mediaFile?.mimeType,
            filename: m.mediaFile?.filename,
            processing: m.mediaFile?.mediaFileMetadata?.videoMetadata?.processingStatus ?? null,
          });
        }
        pageToken = d.nextPageToken ?? "";
      } while (pageToken && items.length < 500);
      return json({ items });
    }
    case "import": {
      const base: string = body.baseUrl ?? "";
      let host = "";
      try {
        host = new URL(base).hostname;
      } catch {}
      if (!host.endsWith(".googleusercontent.com")) return json({ error: "Endereço de foto inválido." }, 400);
      const photoId: string = body.photoId;
      if (!/^[0-9a-f-]{36}$/i.test(photoId)) return json({ error: "Id inválido." }, 400);
      const st = ctx.sb.storage.from("memorias");
      if (body.kind === "video") {
        // vídeo: copia o arquivo como veio; a miniatura é um quadro do vídeo que o Google entrega
        const v = await fetch(`${base}=dv`, { headers: gh });
        if (!v.ok) {
          console.error("[photos/google] vídeo não baixou:", v.status, "status no Google:", body.processing ?? "(vazio)", body.mimeType ?? "");
          const msg =
            body.processing === "PROCESSING"
              ? "O Google Fotos ainda está processando este vídeo. Tente de novo daqui a pouco."
              : body.processing === "FAILED"
                ? "O Google Fotos não conseguiu processar este vídeo; ele não pode ser baixado."
                : `O Google Fotos não entregou o vídeo (erro ${v.status}). Tente de novo; o link do seletor vale por 60 minutos.`;
          return json({ error: msg }, 502);
        }
        const declared = Number(v.headers.get("content-length") ?? 0);
        if (declared > VIDEO_MAX) {
          await v.body?.cancel().catch(() => {});
          return json({ error: `Vídeo de ${mb(declared)}: o limite é 50 MB por vídeo.`, code: "too_big" }, 413);
        }
        const data = Buffer.from(await v.arrayBuffer());
        if (data.length > VIDEO_MAX) return json({ error: `Vídeo de ${mb(data.length)}: o limite é 50 MB por vídeo.`, code: "too_big" }, 413);
        const got = (v.headers.get("content-type") ?? "").split(";")[0].trim();
        const type = VIDEO_EXT[got] ? got : VIDEO_EXT[body.mimeType] ? body.mimeType : "video/mp4";
        const t = await fetch(`${base}=w480-h480`, { headers: gh });
        const thumbSrc = t.ok ? Buffer.from(await t.arrayBuffer()) : null;
        const thumb = thumbSrc
          ? await sharp(thumbSrc).rotate().resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer()
          : await sharp({ create: { width: 480, height: 270, channels: 3, background: "#0b1530" } }).webp().toBuffer();
        const path = `${ctx.user.id}/${photoId}.${VIDEO_EXT[type]}`;
        const thumbPath = `${ctx.user.id}/${photoId}_t.webp`;
        const a = await st.upload(path, data, { contentType: type, upsert: true });
        if (a.error) {
          console.error("[photos/google] upload do vídeo falhou:", a.error.message);
          const m = /mime|type/i.test(a.error.message)
            ? "O armazenamento ainda não aceita vídeos. Rode no Supabase o trecho de vídeos do supabase/schema.sql (README, seção Memórias)."
            : /size|large|exceed/i.test(a.error.message)
              ? `O armazenamento recusou o tamanho (${mb(data.length)}). Rode no Supabase o trecho de vídeos do supabase/schema.sql.`
              : a.error.message;
          return json({ error: m }, 500);
        }
        const b = await st.upload(thumbPath, thumb, { contentType: "image/webp", upsert: true });
        if (b.error) return json({ error: b.error.message }, 500);
        return json({ path, thumbPath });
      }
      const r = await fetch(`${base}=w1600-h1600`, { headers: gh });
      if (!r.ok) return json({ error: "O Google Fotos não entregou a imagem (o link expira em 60 min)." }, 502);
      const buf = Buffer.from(await r.arrayBuffer());
      const img = sharp(buf).rotate();
      const full = await img.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const thumb = await img.clone().resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
      const path = `${ctx.user.id}/${photoId}.webp`;
      const thumbPath = `${ctx.user.id}/${photoId}_t.webp`;
      const a = await st.upload(path, full, { contentType: "image/webp", upsert: true });
      if (a.error) return json({ error: a.error.message }, 500);
      const b = await st.upload(thumbPath, thumb, { contentType: "image/webp", upsert: true });
      if (b.error) return json({ error: b.error.message }, 500);
      return json({ path, thumbPath });
    }
    case "delete": {
      await fetch(`${PICKER}/sessions/${encodeURIComponent(body.sessionId)}`, { method: "DELETE", headers: gh });
      return json({ ok: true });
    }
    default:
      return json({ error: "Ação desconhecida." }, 400);
  }
}
