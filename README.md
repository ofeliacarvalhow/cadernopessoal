# MIRAVISION

Seu dia a dia filmado e gravado na frente de uma audiência ao vivo.

Agenda pessoal com cara de sala de controle: uma parede de monitores com prévias ao vivo. Cada monitor cresce até virar a área. No computador, a sala de controle, o calendário e as memórias cabem numa tela, sem rolar.

- **Roteiro**: anote em português ("gravar entrevista sexta das 14 às 16h"). O site entende data, hora, faixa de horário e repetição, e sugere o grupo. A sugestão aprende com cada correção, sem API de IA. Mostra tarefas e compromissos juntos, com filtro. O que já passou conta como feito, a não ser que você marque **não fiz** (isso fica só no site, nada muda no Google). Compromisso futuro não é pendência. Em cada item, um clique troca tarefa ⇄ compromisso e a cor. A caixa à esquerda só seleciona; ✓ feito e ✕ não fiz ficam à direita. Dá para selecionar vários e apagar de uma vez. Cada tarefa guarda descrição, data e hora de conclusão e "como foi".
- **Calendário**: mês, semana, dia e ano. Para criar, arraste na grade. Para mover ou esticar, arraste o compromisso. Cada visão, inclusive o ano, cabe numa tela. Ao clicar em qualquer dia, inclusive passado, abre um popup com o dia: o que estava marcado, o que foi concluído e quando, as descrições, as fotos e uma anotação livre.
- **Google Agenda**: sincroniza nos dois sentidos, incluindo tarefas com data, sem duplicar. Funciona com mais de uma agenda, inclusive a de outra conta Google compartilhada com a sua. Importa de 1 ano para trás até 12 meses para a frente; datas de outro ano aparecem com o ano.
- **Apagar**: vários itens de uma vez, também no Google Agenda. Em evento que se repete, escolha só este, este e os próximos ou a série toda. "Tudo com este nome" procura em todas as agendas marcadas, em qualquer data. Antes, o site mostra quantos são, de quais agendas, e avisa se alguma não deixa editar.
- **Arquivo**: histórico do que foi feito, com descrições editáveis e resumo por grupo na semana e no mês.
- **Memórias**: fotos do dia com legenda e um calendário do ano com miniaturas. As fotos vêm do Google Fotos pelo Picker (você escolhe cada uma) ou do aparelho. Se as fotos estão em outra conta Google, use **trocar conta** (veja o passo 2). Se o navegador bloquear a janela do Google Fotos, o site mostra um link para abrir à mão e, se der erro, um botão para tentar de novo. Cada foto vira uma cópia de 1600 px em WebP mais uma miniatura, sem localização e sem o original.
- **Spotify**: cole links de playlists e toque no player incorporado, que fica na barra fixa. Também dá para conectar a conta para listar playlists e usar o player completo (exige Premium).
- **Bloco de notas**: um texto livre que salva sozinho enquanto você escreve, guarda no aparelho quando está sem internet e envia quando a conexão volta. Se o mesmo texto mudar em dois aparelhos, nada é apagado: o site mostra os dois e você escolhe (ou junta).
- **Aniversários**: eventos com "aniversário" ou "niver" no título e os aniversários do próprio Google Agenda (dos contatos) ganham o grupo **Aniversário** (★) e vêm primeiro no dia. Os do Google são só leitura: o site nunca tenta editar nem apagar.
- **Perfil** (pela foto e nome no canto, ou pelo 07): foto, nick e bio. Há 4 fontes, 5 fundos (um deles preto clássico) e intensidade das scanlines.

Sem as variáveis de ambiente, o site abre em **modo demonstração**: os dados ficam só no navegador, com exemplos.

Feito com Next.js, TypeScript, Tailwind e Supabase (login Google, banco com Row Level Security, fotos num bucket privado). Tudo cabe no plano gratuito.

---

## Configuração passo a passo

Nenhuma chave vai para o repositório. Elas ficam só no painel da Vercel e, para rodar no computador, num `.env.local` (que o git ignora). Os nomes das variáveis estão em [`.env.example`](.env.example).

### 1. Supabase

1. Crie um projeto em <https://supabase.com> (plano Free).
2. Abra **SQL Editor**, cole todo o [`supabase/schema.sql`](supabase/schema.sql) e rode.
3. Ainda no SQL Editor, libere o seu e-mail (só ele entra):
   ```sql
   insert into public.app_owner (email) values ('SEU-EMAIL@gmail.com') on conflict do nothing;
   ```
4. Em **Project Settings → API**, anote a **Project URL** e a chave **anon public**.

### 2. Google Cloud (login, Agenda e Fotos)

1. Em <https://console.cloud.google.com>, crie um projeto.
2. Em **APIs e serviços → Biblioteca**, ative a **Google Calendar API** e a **Google Photos Picker API**.
3. Em **Tela de consentimento OAuth** (Google Auth Platform):
   - Tipo **Externo**. Preencha nome e e-mail.
   - Em **Escopos**, adicione `.../auth/calendar.events`, `.../auth/calendar.calendarlist.readonly` e `.../auth/photospicker.mediaitems.readonly`.
   - Em **Público-alvo**, clique em **Publicar app** para o status ficar **Em produção**. Em "Teste", o acesso expira a cada 7 dias. Em produção sem verificação, o Google mostra o aviso "app não verificado" no login: clique em *Avançado → continuar*. Para uso só seu, isso basta.
4. Em **Credenciais → Criar credenciais → ID do cliente OAuth**, escolha o tipo **Aplicativo da Web**:
   - **URIs de redirecionamento autorizados**: `https://SEU-PROJETO.supabase.co/auth/v1/callback` (a URL do Supabase + `/auth/v1/callback`).
   - Anote o **ID do cliente** e a **chave secreta**.
5. No Supabase, em **Authentication → Sign In / Providers → Google**, ative o provedor e cole o ID e a chave secreta.
6. No Supabase, em **Authentication → URL Configuration**:
   - **Site URL**: o endereço da Vercel, por exemplo `https://miravision-pi.vercel.app`.
   - **Redirect URLs**: o mesmo endereço e também `http://127.0.0.1:3000` (para testar no computador).

### 3. Spotify (opcional)

O player incorporado funciona sem nada disso. A conexão com a conta serve para listar as playlists e usar o player completo.

1. Em <https://developer.spotify.com/dashboard>, clique em **Create app**.
2. Em **Redirect URIs**, adicione `https://SEU-SITE.vercel.app/spotify/callback` e `http://127.0.0.1:3000/spotify/callback`. O Spotify não aceita `localhost`, só `127.0.0.1`.
3. Marque **Web API** e **Web Playback SDK**.
4. Em **User Management**, adicione o seu e-mail do Spotify.
5. Anote o **Client ID**. Não precisa do segredo, porque o fluxo é PKCE.

Regras atuais (desde fevereiro de 2026): apps novos entram no nível *Personal/Development*, a dona do app precisa de **Spotify Premium** e o app aceita até 5 usuários cadastrados. Para tocar pelo site com o player completo, também é preciso Premium. Sem Premium, o site cai no player incorporado.

### 4. Vercel

1. Em <https://vercel.com>, clique em **Add New → Project** e importe o repositório `cadernopessoal`. Não precisa mudar nada no build.
2. Em **Environment Variables**, cadastre:
   | nome | valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL do Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon public |
   | `GOOGLE_CLIENT_ID` | ID do cliente OAuth |
   | `GOOGLE_CLIENT_SECRET` | chave secreta do cliente OAuth |
   | `NEXT_PUBLIC_SPOTIFY_CLIENT_ID` | Client ID do Spotify (opcional; só funciona se a conta dona do app no Spotify tiver Premium. Sem ela, deixe sem e use os links colados) |
3. Faça o deploy. Abra o site, entre com o Google e autorize Agenda e Fotos.
4. No canal **03 Google Agenda**, marque as agendas que entram, escolha o “destino” dos itens novos e clique em **ligar sincronização**.

### 5. Duas contas Google (fotos numa, agenda na outra)

O login do site é uma conta só, e o Google Fotos vem sempre dela. Entre com a conta que tem as **fotos**.

1. Na **outra conta**, abra o Google Agenda no computador, passe o mouse na agenda e clique em **⋮ → Configurações e compartilhamento**.
2. Em **Compartilhar com pessoas específicas**, adicione o e-mail do login com a permissão **Fazer alterações nos eventos**.
3. No e-mail do login, aceite o convite (ou abra o link recebido) para a agenda aparecer na sua lista.
4. No site, canal **03**, clique em **atualizar lista**, marque as duas agendas e escolha qual é o destino dos itens novos. Se a agenda não aparecer, use **adicionar pelo id** com o e-mail da outra conta.

Tudo das agendas marcadas entra no site. Um evento que existe nas duas (um convite entre as contas, por exemplo) aparece uma vez só. Na ficha de cada item dá para trocar a agenda dele.

**Google Fotos de outra conta.** Em Memórias, **trocar conta** abre o seletor de contas do Google só para escolher fotos (vale 1 hora, nessa aba). Para isso, no Google Cloud, em **Clientes → seu cliente Web → Origens JavaScript autorizadas**, adicione o endereço do site, por exemplo `https://miravision-pi.vercel.app` (e `http://127.0.0.1:3000` para testar no computador).

**Depois de atualizar o site, rode de novo o `supabase/schema.sql`** no SQL Editor: ele só acrescenta o que falta (colunas `missed`, `gcal_recurring_id`, `gcal_horizon`, `gcal_event_type` e a tabela `notepad` do bloco de notas, com RLS) e não apaga nada.

Se o login disser "Canal privado", o e-mail usado não é o que você liberou no passo 1.3.

---

## Ficar conectada por meses

- **Um endereço só.** A sessão fica guardada no navegador por endereço. Defina `NEXT_PUBLIC_SITE_URL=https://miravision-pi.vercel.app` na Vercel: quem abrir um endereço de deploy (`*.vercel.app` com hash) ou `www.` é levado ao endereço oficial, onde a sessão está.
- **Supabase → Authentication → URL Configuration:** Site URL = o endereço oficial; Redirect URLs = o endereço oficial e `http://127.0.0.1:3000`.
- **Supabase → Authentication → Sessions:** *Time-box user sessions* e *Inactivity timeout* desligados (0); *Detect and revoke potentially compromised refresh tokens* ligado com *reuse interval* de 10 s. JWT expiry: 3600.
- Abas abertas ao mesmo tempo dividem a mesma sessão. Sair só desconecta este aparelho.
- **Google separado do site.** Se o Google recusar a renovação, você continua dentro do site e aparece o botão **Reconectar Google**, que pede só o Google (sem refazer o login) e guarda o novo acesso. O motivo real (`invalid_grant`, `invalid_client`…) aparece na tela e no log da Vercel.
- **Google Cloud → Clientes → cliente Web → URIs de redirecionamento autorizados:** acrescente `https://miravision-pi.vercel.app/google-retorno.html` e `http://127.0.0.1:3000/google-retorno.html` (sem eles o Reconectar Google não funciona).
- **Google Cloud → Público-alvo:** status de publicação **Em produção**. Em *Teste*, o Google derruba o acesso a cada 7 dias.

## Memórias

Visões mês (miniaturas dentro de cada dia), semana, dia e ano. No popup de um dia, "escolher no Google Fotos" abre o seletor numa janela nova e mostra o andamento no próprio popup (abrindo, esperando a escolha, copiando 3 de 10…), com cancelar e tentar de novo. As fotos entram nesse dia, ou na data de cada foto se você marcar a opção. A API do seletor do Google Fotos não permite abrir já numa data: você navega até o dia lá dentro.

**Vídeos do Google Fotos** entram junto com as fotos (até 50 MB cada, o máximo do plano gratuito do Supabase) e tocam no visualizador. Para o armazenamento aceitar vídeos, rode uma vez no Supabase (SQL Editor) o trecho `update storage.buckets … where id = 'memorias';` do `supabase/schema.sql`. Vídeos que o Google ainda está processando ficam de fora até ficarem prontos.

O relógio do cabeçalho usa a fonte DSEG7 Classic (SIL Open Font License, `src/fonts/DSEG-LICENSE.txt`), servida pelo próprio site.

## Rodar no computador

```bash
npm install
cp .env.example .env.local   # preencha, ou deixe vazio para o modo demonstração
npm run dev -- -H 127.0.0.1  # abra http://127.0.0.1:3000
npm test                     # testes das frases, dos grupos, de feito/não fiz e da recorrência
node scripts/make-icons.mjs  # gera os ícones em public/icons
npm run build
```

## Como funciona por dentro

- **Frases** (`src/lib/parser.ts`): expressões regulares sobre o texto sem acentos. Reconhecem hoje, amanhã, dias da semana, "próxima sexta", "dia 15", "12/12", "20 de janeiro", "semana que vem", horários ("14h30", "às 3 da tarde", "das 14 às 16h", "14h-16h", "por 2 horas") e repetição ("toda segunda", "todo dia", "dias úteis", "todo mês").
- **Grupos que aprendem** (`src/lib/classifier.ts`): começa com palavras típicas por nome de grupo (Gravação, Redação, Estudo…). Cada escolha reforça as palavras daquele grupo. Cada correção enfraquece o palpite errado. O aprendizado fica no seu perfil.
- **Google Agenda** (`src/lib/gcal.ts`): sincroniza cada agenda marcada, com um `syncToken` por agenda. Um evento visto em duas agendas entra uma vez só, pelo `iCalUID`. Cada item leva o próprio id escondido no evento (`extendedProperties.private.hnId`). Antes de criar, o site procura por esse id, então nada duplica. O site usa o `syncToken` do Google para baixar só o que mudou. O refresh token fica numa tabela com RLS e só o servidor o troca por um token novo (`/api/google/token`).
- **Google Fotos** (`/api/photos/google`): usa a Picker API. Não há acesso à biblioteca nem sincronização automática. Cada foto escolhida é baixada na hora (os links expiram em 60 min), reduzida com `sharp` para 1600 px em WebP mais miniatura, sem metadados, e guardada no bucket privado `memorias`.
- **Segurança**: só o e-mail em `app_owner` consegue se cadastrar (um gatilho bloqueia os outros). Todas as tabelas e o bucket exigem `user_id = auth.uid()` e `is_owner()`.
