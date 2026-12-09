import { json } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * O ID do cliente OAuth é público (aparece em todo login com o Google).
 * O site usa para abrir o seletor de conta do Google Fotos sem pedir outra variável.
 */
export async function GET() {
  const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
  if (!clientId) return json({ error: "GOOGLE_CLIENT_ID não configurado." }, 404);
  return json({ clientId });
}
