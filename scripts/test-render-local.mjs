#!/usr/bin/env node
/**
 * test-render-local.mjs
 * ---------------------------------------------------------------------------
 * NAO faz parte do pipeline de producao. Serve so pra testar visualmente os
 * SVGs sem precisar de um token do GitHub nem esperar a Action rodar: usa
 * dados de exemplo (parecidos com o que a API real devolveria) e escreve os
 * SVGs numa pasta separada (assets/_preview/) pra nao confundir com os
 * arquivos de verdade que a Action gera em assets/.
 * ---------------------------------------------------------------------------
 */
import { writeFile, mkdir } from "node:fs/promises";
import {
  renderStatsSVG,
  renderLanguagesSVG,
  renderStreakSVG,
  renderAboutSVG,
  renderStackSVG,
  renderProjectCardSVG,
  renderGitPushFooterSVG,
  renderContactIconSVG,
  computeFeaturedProjects,
  slugify,
  CONTACTS,
} from "./generate-readme-assets.mjs";

// Dados de exemplo (formato igual ao que a query GraphQL real devolve)
function fakeData() {
  const today = new Date();
  const weeks = [];
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(today);
      date.setDate(date.getDate() - (52 - w) * 7 - (6 - d));
      // Simula uma sequencia ativa nos primeiros meses do ano (igual ao video)
      const activePeriod = w > 2 && w < 20 && Math.random() > 0.25;
      const count = activePeriod ? Math.floor(Math.random() * 8) + 1 : Math.random() > 0.85 ? 1 : 0;
      days.push({ date: date.toISOString().slice(0, 10), contributionCount: count });
    }
    weeks.push({ contributionDays: days });
  }

  return {
    contributionsCollection: {
      totalCommitContributions: 1870,
      totalPullRequestContributions: 64,
      totalIssueContributions: 23,
      totalPullRequestReviewContributions: 12,
      contributionCalendar: {
        totalContributions: 2108,
        weeks,
      },
    },
    repositories: {
      totalCount: 24,
      nodes: [
        {
          // Dados conferidos de verdade em github.com/Reinaldo-rNeto nesta
          // mesma sessão (via browser) -- descrição e linguagem reais.
          name: "Churn_Preditivo_ATI",
          description: "Modelo desenvolvido para uso interno da ATI",
          url: "https://github.com/Reinaldo-rNeto/Churn_Preditivo_ATI",
          stargazerCount: 8,
          primaryLanguage: { name: "Jupyter Notebook", color: "#DA5B0B" },
          languages: {
            edges: [
              { size: 50000, node: { name: "Jupyter Notebook", color: "#DA5B0B" } },
              { size: 20000, node: { name: "Python", color: "#3572A5" } },
            ],
          },
        },
        {
          name: "Hipotese_Churn",
          description: "Modelo Desenvolvido Para uso Interno na ATI",
          url: "https://github.com/Reinaldo-rNeto/Hipotese_Churn",
          stargazerCount: 3,
          primaryLanguage: { name: "Jupyter Notebook", color: "#DA5B0B" },
          languages: {
            edges: [
              { size: 30000, node: { name: "Jupyter Notebook", color: "#DA5B0B" } },
              { size: 15000, node: { name: "Python", color: "#3572A5" } },
            ],
          },
        },
        {
          // "Jarvis" de verdade está SEM descrição cadastrada no GitHub --
          // description vem vazia de propósito aqui, pra testar o
          // fallbackDescription de FEATURED_PROJECTS funcionando direito.
          name: "Jarvis",
          description: "",
          url: "https://github.com/Reinaldo-rNeto/Jarvis",
          stargazerCount: 1,
          primaryLanguage: null,
          languages: {
            edges: [
              { size: 18000, node: { name: "Shell", color: "#89e051" } },
              { size: 5000, node: { name: "Python", color: "#3572A5" } },
            ],
          },
        },
        {
          // idem: sem descrição cadastrada de verdade -- testa o fallback
          name: "Reinaldo-rNeto",
          description: "",
          url: "https://github.com/Reinaldo-rNeto/Reinaldo-rNeto",
          stargazerCount: 2,
          primaryLanguage: { name: "JavaScript", color: "#f1e05a" },
          languages: {
            edges: [
              { size: 12000, node: { name: "JavaScript", color: "#f1e05a" } },
            ],
          },
        },
      ],
    },
    // Finlu (dono: TacitoF) tambem confirmado publico e tambem SEM
    // descricao cadastrada -- testa o mesmo fallback.
    finlu: {
      name: "Finlu",
      description: "",
      url: "https://github.com/TacitoF/Finlu",
      primaryLanguage: { name: "JavaScript", color: "#f1e05a" },
    },
  };
}

async function main() {
  const data = fakeData();
  const outDir = new URL("../assets/_preview/", import.meta.url);
  await mkdir(outDir, { recursive: true });

  const featured = computeFeaturedProjects(data);

  const jobs = [
    ["stats-dark.svg", renderStatsSVG(data, "dark")],
    ["stats-light.svg", renderStatsSVG(data, "light")],
    ["languages-dark.svg", renderLanguagesSVG(data, "dark")],
    ["languages-light.svg", renderLanguagesSVG(data, "light")],
    ["streak-dark.svg", renderStreakSVG(data, "dark")],
    ["streak-light.svg", renderStreakSVG(data, "light")],
    ["about-dark.svg", renderAboutSVG("dark")],
    ["about-light.svg", renderAboutSVG("light")],
    ["stack-dark.svg", renderStackSVG("dark")],
    ["stack-light.svg", renderStackSVG("light")],
    ...featured.flatMap((p) => [
      [`project-${slugify(p.name)}-dark.svg`, renderProjectCardSVG(p, "dark")],
      [`project-${slugify(p.name)}-light.svg`, renderProjectCardSVG(p, "light")],
    ]),
    ["footer-dark.svg", renderGitPushFooterSVG("dark")],
    ["footer-light.svg", renderGitPushFooterSVG("light")],
    ...CONTACTS.flatMap((c) => [
      [`contact-${c.key}-dark.svg`, renderContactIconSVG("dark", c)],
      [`contact-${c.key}-light.svg`, renderContactIconSVG("light", c)],
    ]),
  ];
  for (const [name, svg] of jobs) {
    await writeFile(new URL(name, outDir), svg, "utf-8");
    console.log("wrote", name);
  }
}

main();
