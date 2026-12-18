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
  renderStreakSVG,
  renderAboutSVG,
  renderStackSVG,
  renderGitPushFooterSVG,
  renderContactIconSVG,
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
          stargazerCount: 8,
          languages: {
            edges: [
              { size: 50000, node: { name: "Python", color: "#3572A5" } },
              { size: 20000, node: { name: "SQL", color: "#e38c00" } },
            ],
          },
        },
        {
          stargazerCount: 3,
          languages: {
            edges: [
              { size: 30000, node: { name: "JavaScript", color: "#f1e05a" } },
              { size: 15000, node: { name: "HTML", color: "#e34c26" } },
            ],
          },
        },
        {
          stargazerCount: 1,
          languages: {
            edges: [
              { size: 18000, node: { name: "Shell", color: "#89e051" } },
              { size: 5000, node: { name: "Python", color: "#3572A5" } },
            ],
          },
        },
      ],
    },
  };
}

async function main() {
  const data = fakeData();
  const outDir = new URL("../assets/_preview/", import.meta.url);
  await mkdir(outDir, { recursive: true });

  const jobs = [
    ["stats-dark.svg", renderStatsSVG(data, "dark")],
    ["stats-light.svg", renderStatsSVG(data, "light")],
    ["streak-dark.svg", renderStreakSVG(data, "dark")],
    ["streak-light.svg", renderStreakSVG(data, "light")],
    ["about-dark.svg", renderAboutSVG("dark")],
    ["about-light.svg", renderAboutSVG("light")],
    ["stack-dark.svg", renderStackSVG("dark")],
    ["stack-light.svg", renderStackSVG("light")],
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
