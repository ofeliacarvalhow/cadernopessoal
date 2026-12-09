/**
 * Lê GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET das variáveis da Vercel, limpando o que
 * costuma vir junto na colagem: espaços, quebras de linha e aspas em volta.
 * `secretHint` descreve a chave SEM revelá-la, para o diagnóstico de invalid_client.
 */
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();

export function googleClient() {
  const rawSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";
  const id = clean(process.env.GOOGLE_CLIENT_ID);
  const secret = clean(rawSecret);
  const problems: string[] = [];
  if (rawSecret !== secret) problems.push("tinha espaço, quebra de linha ou aspas em volta (já ignorados)");
  if (secret && !secret.startsWith("GOCSPX-")) problems.push("não começa com GOCSPX- (talvez seja outro valor, como o ID)");
  if (secret && secret.length !== 35) problems.push(`tem ${secret.length} caracteres (o normal é 35)`);
  if (/\s/.test(secret)) problems.push("tem espaço no meio");
  const secretHint = secret
    ? `chave na Vercel: ${secret.length} caracteres, ${secret.startsWith("GOCSPX-") ? "começa com GOCSPX-" : "formato inesperado"}${problems.length ? `; ${problems.join("; ")}` : ""}`
    : "chave ausente na Vercel";
  return { id, secret, secretHint };
}
