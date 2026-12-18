# Setup dos cartoes dinamicos do README (stats/streak)

Esse README usa um script (`scripts/generate-readme-assets.mjs`) que roda
sozinho todo dia via GitHub Actions (`.github/workflows/update-readme-assets.yml`)
e gera os cartoes SVG animados de `stats` e `streak` com os seus dados reais do
GitHub (commits, PRs, issues, estrelas, linguagens e o calendario de
contribuicoes). E o mesmo princípio do README do Neev que serviu de referencia:
tudo construido em "quadrados" e atualizado automaticamente.

Só falta UM passo manual, que só voce consegue fazer (precisa da sua conta):
criar um token de acesso e cadastrar como "secret" no repositorio. Depois
disso e so esquecer — a Action cuida do resto sozinha, todo dia.

## Passo a passo

### 1. Criar o token (Personal Access Token classico)

1. Acesse: https://github.com/settings/tokens/new
2. Em **Note**, coloque algo como `readme-stats`.
3. Em **Expiration**, escolha o prazo que preferir (90 dias, 1 ano, ou "No
   expiration" se quiser nunca precisar renovar — mas aí, se um dia vazar,
   ninguem avisa; eu usaria 1 ano e recriaria quando expirar).
4. Em **Select scopes**, marque so:
   - `read:user`
5. Clique em **Generate token** e copie o valor (comeca com `ghp_...`).
   Essa e a UNICA vez que o GitHub mostra o valor inteiro — se perder, tem
   que gerar outro.

### 2. Cadastrar o token como secret do repositorio

1. Va no repositorio `Reinaldo-rNeto/Reinaldo-rNeto` no GitHub.
2. **Settings** (aba do repositorio) → **Secrets and variables** → **Actions**.
3. Clique em **New repository secret**.
4. **Name**: `STATS_TOKEN` (exatamente assim, e o nome que o workflow espera).
5. **Secret**: cole o token copiado no passo 1.
6. **Add secret**.

### 3. Testar

1. Va na aba **Actions** do repositorio.
2. Clique no workflow **"Atualizar cartoes do README"** na lista a esquerda.
3. Clique em **Run workflow** (botao a direita) → **Run workflow** de novo
   pra confirmar.
4. Espere terminar (uns 10-20 segundos) e veja se apareceu um commit novo
   "chore(assets): atualiza stats/streak do README" — se apareceu, esta
   funcionando. Dá um refresh na pagina do repositorio pra ver os cartoes
   atualizados no README.

Depois disso a Action roda sozinha todo dia (as 9:13 UTC / ~6:13 Recife), sem
precisar fazer mais nada. Se quiser forcar uma atualizacao na hora (por
exemplo, depois de um dia de commits bons), e so repetir o passo 3.

## Rodando local pra testar antes de commitar (opcional)

Se quiser ver o resultado antes de subir pro GitHub:

```bash
cd Reinaldo-rNeto   # a pasta clonada do repositorio
export GH_STATS_TOKEN=ghp_xxx          # o mesmo token do passo 1
export GH_USERNAME=Reinaldo-rNeto
node scripts/generate-readme-assets.mjs
```

Isso sobrescreve os arquivos em `assets/*.svg` com os dados de agora. Da pra
abrir eles direto no navegador pra conferir antes de commitar.

Tem tambem `scripts/test-render-local.mjs`, que gera os mesmos cartoes mas
com dados de EXEMPLO (nao usa token nem internet) — serve só pra testar o
visual rapidinho, escreve em `assets/_preview/` (que fica fora do README de
verdade).

## Se o token expirar

A Action vai falhar (voce recebe um e-mail do GitHub avisando "workflow run
failed"). E so repetir os passos 1 e 2 com um token novo, sobrescrevendo o
secret `STATS_TOKEN` existente (mesmo nome, mesmo passo "New repository
secret" — ele so pergunta se quer substituir).
