import { json } from "@/lib/server";
import { googleClient } from "@/lib/googleClient";

export const dynamic = "force-dynamic";

/**
 * O ID do cliente OAuth é público (aparece em todo login com o Google).
 * O site usa para abrir o seletor de conta do Google Fotos sem pedir outra variável.
 */
export async function GET() {
  const clientId = googleClient().id;
  if (!clientId) return json({ error: "GOOGLE_CLIENT_ID não configurado." }, 404);
  return json({ clientId });
}
