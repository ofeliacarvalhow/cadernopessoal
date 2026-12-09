import sharp from "sharp";
import { json, userClient } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PICKER = "https://photospicker.googleapis.com/v1";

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
      const r = await fetch(`${base}=w1600-h1600`, { headers: gh });
      if (!r.ok) return json({ error: "O Google Fotos não entregou a imagem (o link expira em 60 min)." }, 502);
      const buf = Buffer.from(await r.arrayBuffer());
      const img = sharp(buf).rotate();
      const full = await img.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const thumb = await img.clone().resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
      const path = `${ctx.user.id}/${photoId}.webp`;
      const thumbPath = `${ctx.user.id}/${photoId}_t.webp`;
      const st = ctx.sb.storage.from("memorias");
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
