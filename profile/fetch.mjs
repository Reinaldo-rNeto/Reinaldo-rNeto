// =============================================================================
// profile/fetch.mjs — BUSCA OS SEUS NÚMEROS REAIS NO GITHUB
// =============================================================================
//
// O que faz:
//   Lê os seus dados PÚBLICOS na API GraphQL do GitHub e salva tudo em
//   profile/data/github.json. Depois o render.mjs usa esse arquivo pra
//   desenhar os cartões de stats, languages e streak com números de verdade.
//
// O que ele busca:
//   - calendário de contribuições do último ano (os quadradinhos verdes)
//   - commits, pull requests, issues
//   - estrelas somadas de todos os seus repositórios
//   - quantidade de repositórios e de seguidores
//   - tamanho de cada linguagem em todos os repositórios (pra montar os %)
//
// Como rodar:
//   No GitHub Actions ele roda sozinho (usa o GITHUB_TOKEN que o próprio
//   GitHub cria a cada execução — você não precisa criar token nenhum).
//   Pra rodar no seu PC (opcional):
//       PowerShell:  $env:GITHUB_TOKEN="ghp_xxx"; node profile/fetch.mjs
//       Bash:        GITHUB_TOKEN=ghp_xxx node profile/fetch.mjs
//
// Perguntas rápidas:
//   - "E se eu rodar sem token?" -> ele avisa e sai SEM erro (código 0). Os
//     cartões continuam saindo, só que com dados de exemplo e o selo
//     "Sample data" (o render nunca inventa número).
//   - "Conta trabalho privado?" -> não, só o que é público. Pra contar o
//     privado no gráfico, ligue "private contributions" no seu perfil.
// =============================================================================

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Pasta onde este arquivo está (profile/), pra achar config.json e data/
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, "data");
const OUT_FILE = join(OUT_DIR, "github.json");

// 1) Sem token, não tem como consultar a API: avisa e sai numa boa.
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log(
    "[fetch] Sem GITHUB_TOKEN — pulando a busca. Os cartões vão usar dados de exemplo (com o selo 'Sample data')."
  );
  process.exit(0);
}

// 2) O usuário vem do config.json (o único arquivo que você edita).
const config = JSON.parse(await readFile(join(HERE, "config.json"), "utf-8"));
const login = config.username;

// Função pequena que manda uma consulta GraphQL e devolve o "data".
async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "profile-cards",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

// 3) Consulta principal: contagens + calendário de contribuições.
const MAIN_QUERY = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

// 4) Consulta dos repositórios (paginada de 100 em 100): estrelas e linguagens.
//    Só repositórios SEUS (OWNER) e que não são fork, pra não contar código
//    dos outros nas suas linguagens.
const REPO_QUERY = `
query($login: String!, $after: String) {
  user(login: $login) {
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
  }
}`;

const main = (await gql(MAIN_QUERY, { login })).user;

let stars = 0;
let repoCount = 0;
const languageBytes = {}; // { "Python": 123456, ... }
let after = null;
do {
  const page = (await gql(REPO_QUERY, { login, after })).user.repositories;
  repoCount = page.totalCount;
  for (const repo of page.nodes) {
    stars += repo.stargazerCount;
    for (const edge of repo.languages.edges) {
      languageBytes[edge.node.name] = (languageBytes[edge.node.name] || 0) + edge.size;
    }
  }
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

// 5) Achata o calendário numa lista simples de dias: [{date, count}, ...]
const days = main.contributionsCollection.contributionCalendar.weeks.flatMap((w) =>
  w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
);

const data = {
  fetchedAt: new Date().toISOString(),
  username: login,
  stats: {
    commits: main.contributionsCollection.totalCommitContributions,
    prs: main.pullRequests.totalCount,
    issues: main.issues.totalCount,
    stars,
    repos: repoCount,
    followers: main.followers.totalCount,
  },
  totalContributions: main.contributionsCollection.contributionCalendar.totalContributions,
  days,
  languages: languageBytes,
};

await mkdir(OUT_DIR, { recursive: true });
await writeFile(OUT_FILE, JSON.stringify(data, null, 2), "utf-8");
console.log(
  `[fetch] OK — ${days.length} dias, ${data.totalContributions} contribuições, ${repoCount} repos, ${stars} estrelas. Salvo em profile/data/github.json`
);
