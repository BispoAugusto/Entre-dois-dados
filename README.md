# Entre Dois Dados

Mesa de Daggerheart em português para criar fichas, acompanhar a sessão e rolar dados com os amigos. A versão compartilhada usa Supabase para as contas e os dados da campanha. A edição offline guarda a mesa no navegador em que foi aberta.

## Durante a sessão

- **Ficha do jogador.** Preencha identidade, traços, experiências, recursos, armas, armadura, inventário, cartas de domínio, avanços e anotações. Use páginas próprias para lore e registros da campanha.
- **Rolagens.** Faça testes de ação ou reação com os dois d12 de Dualidade, ajuste modificadores, dificuldade, vantagem ou desvantagem. Para dano ou dados avulsos, digite expressões como `2d8 + 1d4 - 2`. O histórico identifica Esperança, Medo e os resultados individuais.
- **Painel do mestre.** Publique a cena atual, acompanhe o Medo e consulte os recursos das fichas. Mantenha contagens, adversários e preparação no espaço privado. Cada adversário pode ter dados de dano e habilidades próprios.

## Abrir a edição offline

Na pasta que contém `package.json`, execute com Node.js:

```sh
node build.mjs
```

Sem variáveis do Supabase, o comando gera a pasta `dist` e o arquivo independente `dist/Mesa-Daggerheart.html`. Abra esse HTML em um navegador moderno. A persistência depende do armazenamento local desse navegador. Para compartilhar uma mesma mesa entre computadores, use a configuração abaixo.

## Preparar o Supabase

1. Crie ou selecione o projeto que hospedará as mesas. Abra o SQL Editor e execute uma vez a migração do repositório. Ela cria o esquema, as funções de mesa e as políticas de acesso. [Migração SQL](supabase/migrations/202612060001_mesas.sql)
2. Ative a autenticação por e-mail e senha e permita a criação de contas. Para enviar confirmações aos endereços dos jogadores, configure um servidor SMTP próprio. O remetente padrão do Supabase atende os membros da organização. [Autenticação por senha](https://supabase.com/docs/guides/auth/passwords) · [Configuração de e-mail](https://supabase.com/docs/guides/auth/auth-smtp)
3. No diálogo **Connect** do projeto, obtenha a URL HTTPS e a chave publicável. A aplicação inclui essa chave no código entregue ao navegador. Aplique as políticas da migração antes de receber jogadores. [Chaves de API do Supabase](https://supabase.com/docs/guides/api/api-keys)

## Publicar na Vercel

Importe o repositório do GitHub como projeto na Vercel. Selecione como raiz a pasta que contém `vercel.json`. O arquivo já define o comando de build `node build.mjs` e a saída `dist`.

Em **Settings → Environment Variables**, defina as variáveis nos ambientes que deseja publicar.

| Variável | Valor |
|---|---|
| `SUPABASE_URL` | URL HTTPS do projeto Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publicável do mesmo projeto, normalmente iniciada por `sb_publishable_` |

Faça o deploy. Depois de obter o domínio da aplicação, abra **Authentication → URL Configuration** no Supabase e use esse domínio HTTPS como **Site URL** para os links de confirmação. Para trocar as variáveis depois, faça um novo deploy. [Variáveis na Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables) · [URLs de autenticação](https://supabase.com/docs/guides/auth/redirect-urls)

## Conferir a mesa com duas contas

1. Abra o site publicado em dois perfis de navegador diferentes. Cadastre uma conta de mestre e uma de jogador. Se o projeto exigir confirmação por e-mail, confirme cada endereço e entre com a senha correspondente.
2. Na conta do mestre, crie uma mesa, publique uma cena e registre uma nota privada. Copie o código de convite.
3. Na segunda conta, entre pelo código e crie uma ficha. Confira se a cena aparece para o jogador e se a nota fica restrita ao mestre.
4. Pela ficha, faça um teste de Dualidade e uma rolagem avulsa. Confira os dados e o total no histórico em ambos os perfis. Confira também o efeito de uma reação, que preserva Esperança e Medo.
5. Marque PV, escreva uma anotação e salve. Recarregue a página, retorne à mesa e confira se os dados persistiram. Na conta do mestre, abra a ficha e confira as alterações.

## Referências

Projeto independente para uso em mesa. Os campos e as rolagens tomam como referência a ficha oficial, as folhas suplementares e o documento de regras disponibilizados pela Darrington Press.

- [Fichas e guias de personagem](https://www.daggerheart.com/wp-content/uploads/2025/05/Character-Sheets-and-Guides-Daggerheart-May212025.pdf)
- [Folhas suplementares e guia de jogo](https://www.daggerheart.com/wp-content/uploads/2025/05/Additional-Sheets-Daggerheart-May212025.pdf)
- [Documento de referência de Daggerheart](https://www.daggerheart.com/srd/)
