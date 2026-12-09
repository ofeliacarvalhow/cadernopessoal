// Mensagens em português para os erros que o servidor de tokens do Google devolve.
// reconnect = o jeito de resolver é "Reconectar Google" (não adianta tentar de novo).

export function googleErrorMessage(code?: string, description?: string): { message: string; reconnect: boolean } {
  const d = (description ?? "").toLowerCase();
  switch (code) {
    case "invalid_grant":
      if (d.includes("expired") || d.includes("revoked"))
        return {
          message:
            "O Google cancelou o acesso guardado (expirou ou foi revogado). Clique em Reconectar Google. Se acontecer de novo em uns 7 dias, a tela de consentimento ainda está em Teste.",
          reconnect: true,
        };
      return { message: "O acesso guardado ao Google não vale mais. Clique em Reconectar Google.", reconnect: true };
    case "invalid_client":
      return {
        message:
          "O Google recusou a chave secreta do site (GOOGLE_CLIENT_SECRET na Vercel). Entrar de novo ou reconectar não resolve: copie a chave certa para a Vercel e faça Redeploy.",
        reconnect: false,
      };
    case "unauthorized_client":
      return {
        message: "O acesso guardado foi emitido para outro cliente OAuth (o cliente foi trocado). Clique em Reconectar Google.",
        reconnect: true,
      };
    case "invalid_request":
      return { message: `Pedido recusado pelo Google: ${description ?? "invalid_request"}.`, reconnect: false };
    case "invalid_scope":
      return { message: "O Google recusou as permissões pedidas. Clique em Reconectar Google.", reconnect: true };
    case "redirect_uri_mismatch":
      return {
        message: "O endereço de retorno não está autorizado no Google Cloud (Clientes → seu cliente Web → URIs de redirecionamento autorizados).",
        reconnect: false,
      };
    default:
      return {
        message: `O Google recusou a renovação do acesso (${code ?? "sem código"}${description ? `: ${description}` : ""}).`,
        reconnect: false,
      };
  }
}
