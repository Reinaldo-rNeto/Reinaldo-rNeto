# Setup dos cartoes dinamicos do README (stats/streak/about/stack/contato/rodape)

Esse README usa um script (`scripts/generate-readme-assets.mjs`) que roda
sozinho todo dia via GitHub Actions (`.github/workflows/update-readme-assets.yml`)
e gera os cartoes SVG animados — `stats`, `streak`, `about`, `stack`, os 3
icones de `contato` (GitHub/LinkedIn/Email) e o `rodape` "$ git push" — com os
seus dados reais do GitHub (commits, PRs, issues, estrelas, linguagens e o
calendario de contribuicoes) onde fizer sentido. E o mesmo princípio do README
do Neev que serviu de referencia: tudo construido em "quadrados", com um loop
infinito (builds → holds → clears → builds de novo), igual ao video.

- `about`/`stack`/`contato`/`rodape` nao dependem da API do GitHub (sao fixos
  — a trajetoria profissional, a stack, os links e o texto do rodape) — se um
  fato mudar, edite os arrays `ABOUT_LOG`, `STACK_FRONT`/`STACK_BACK`,
  `CONTACTS` direto no script.
- `stack` e um cartao de 2 faces que vira sozinho sem parar: a frente mostra a
  stack de engenharia de dados (area atuante), o verso mostra o resto. Os
  itens com icone de verdade (`scripts/icons-data.mjs`, do pacote open source
  simple-icons) mostram o logo da tecnologia; os que nao tem icone disponivel
  em lugar nenhum (AWS, Power BI, VS Code, dbt, Apache Iceberg, SeaweedFS)
  continuam com a sigla em texto.
- `contato` sao 3 arquivos SEPARADOS (um por rede — GitHub/LinkedIn/Email),
  nao 1 SVG so: um link dentro de um SVG carregado como imagem (`<picture>`)
  nao fica clicavel, entao cada `<picture>` precisa ficar envolvido por fora
  num `<a href="...">` no proprio README.md.
- O banner do topo (`assets/banner-dark.svg`/`banner-light.svg`) tambem e SVG
  animado, mas e gerado por um script Python separado (`make_banner_svg.py`,
  fora desse repositorio) porque usa `rembg`/OpenCV pra recortar o retrato — so
  precisa rodar de novo se a foto mudar algum dia.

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
   "chore(assets): atualiza stats/streak/about/stack do README" — se apareceu, esta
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
