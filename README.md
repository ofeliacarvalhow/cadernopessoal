# Horário Nobre

Agenda pessoal com cara de sala de controle: uma parede de monitores com prévias ao vivo. Cada monitor cresce até virar a área.

- **Pauta**: anote em português ("gravar entrevista sexta das 14 às 16h"). O site entende data, hora, faixa de horário e repetição, e sugere o grupo. A sugestão aprende com cada correção, sem API de IA. Tem marcar como feita, repetir, buscar, filtrar e lixeira (30 dias). Cada tarefa guarda descrição, data e hora de conclusão e "como foi".
- **Calendário**: mês, semana, dia e ano. Para criar, arraste na grade. Para mover ou esticar, arraste o compromisso. Ao clicar em qualquer dia, inclusive passado, abre o dossiê do dia: o que estava marcado, o que foi concluído e quando, as descrições, as fotos e uma anotação livre.
- **Google Agenda**: sincroniza nos dois sentidos, incluindo tarefas com data, sem duplicar. Funciona com mais de uma agenda, inclusive a de outra conta Google compartilhada com a sua.
- **Arquivo**: histórico do que foi feito, com descrições editáveis e resumo por grupo na semana e no mês.
- **Memórias**: fotos do dia com legenda e um calendário do ano com miniaturas. As fotos vêm do Google Fotos pelo Picker (você escolhe cada uma) ou do aparelho. Cada foto vira uma cópia de 1600 px em WebP mais uma miniatura, sem localização e sem o original.
- **Spotify**: cole links de playlists e toque no player incorporado, que fica na barra fixa. Também dá para conectar a conta para listar playlists e usar o player completo (exige Premium).
- **Perfil**: foto, nick e bio. Há 4 fontes, 5 fundos (um deles preto clássico) e intensidade das scanlines.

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
   - **Site URL**: o endereço da Vercel, por exemplo `https://horario-nobre.vercel.app`.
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

Se o login disser "Canal privado", o e-mail usado não é o que você liberou no passo 1.3.

---

## Rodar no computador

```bash
npm install
cp .env.example .env.local   # preencha, ou deixe vazio para o modo demonstração
npm run dev -- -H 127.0.0.1  # abra http://127.0.0.1:3000
npm test                     # testes do interpretador de frases e dos grupos
npm run build
```

## Como funciona por dentro

- **Frases** (`src/lib/parser.ts`): expressões regulares sobre o texto sem acentos. Reconhecem hoje, amanhã, dias da semana, "próxima sexta", "dia 15", "12/12", "20 de janeiro", "semana que vem", horários ("14h30", "às 3 da tarde", "das 14 às 16h", "14h-16h", "por 2 horas") e repetição ("toda segunda", "todo dia", "dias úteis", "todo mês").
- **Grupos que aprendem** (`src/lib/classifier.ts`): começa com palavras típicas por nome de grupo (Gravação, Redação, Estudo…). Cada escolha reforça as palavras daquele grupo. Cada correção enfraquece o palpite errado. O aprendizado fica no seu perfil.
- **Google Agenda** (`src/lib/gcal.ts`): sincroniza cada agenda marcada, com um `syncToken` por agenda. Um evento visto em duas agendas entra uma vez só, pelo `iCalUID`. Cada item leva o próprio id escondido no evento (`extendedProperties.private.hnId`). Antes de criar, o site procura por esse id, então nada duplica. O site usa o `syncToken` do Google para baixar só o que mudou. O refresh token fica numa tabela com RLS e só o servidor o troca por um token novo (`/api/google/token`).
- **Google Fotos** (`/api/photos/google`): usa a Picker API. Não há acesso à biblioteca nem sincronização automática. Cada foto escolhida é baixada na hora (os links expiram em 60 min), reduzida com `sharp` para 1600 px em WebP mais miniatura, sem metadados, e guardada no bucket privado `memorias`.
- **Segurança**: só o e-mail em `app_owner` consegue se cadastrar (um gatilho bloqueia os outros). Todas as tabelas e o bucket exigem `user_id = auth.uid()` e `is_owner()`.
