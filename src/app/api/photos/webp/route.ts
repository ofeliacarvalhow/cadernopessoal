import sharp from "sharp";
import { json, serverDemo, userClient } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** converte para WebP quando o navegador não consegue (ex.: Safari). Sem metadados. */
export async function POST(req: Request) {
  if (!serverDemo) {
    const ctx = await userClient(req);
    if (ctx instanceof Response) return ctx;
  }
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > 4_000_000) return json({ error: "Imagem vazia ou grande demais." }, 413);
  try {
    const out = await sharp(buf).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return new Response(new Uint8Array(out), { headers: { "Content-Type": "image/webp", "Cache-Control": "no-store" } });
  } catch {
    return json({ error: "Formato de imagem não suportado." }, 415);
  }
}
