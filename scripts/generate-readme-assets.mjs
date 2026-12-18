#!/usr/bin/env node
/**
 * generate-readme-assets.mjs
 * ---------------------------------------------------------------------------
 * Gera os cartoes SVG animados do README do GitHub (tema "squares" vermelho,
 * inspirado no video de referencia do Neev). Roda dentro do GitHub Actions
 * (.github/workflows/update-readme-assets.yml), mas tambem pode ser rodado
 * na sua maquina pra testar antes de commitar.
 *
 * O QUE ESSE SCRIPT FAZ, PASSO A PASSO:
 *   1. Busca os dados reais do GitHub via API GraphQL (commits, PRs, issues,
 *      estrelas, repositorios, linguagens e o calendario de contribuicoes).
 *   2. Calcula o streak atual e o streak mais longo a partir do calendario.
 *   3. Desenha 2 arquivos SVG (um para cada "card" do README):
 *        - assets/stats-dark.svg   / assets/stats-light.svg
 *        - assets/streak-dark.svg  / assets/streak-light.svg
 *      Cada SVG e desenhado como uma grade de quadrados (o mesmo "motivo"
 *      visual do video: barras feitas de blocos empilhados, mosaico de
 *      linguagens, e o calendario de contribuicoes em quadrados), com
 *      animacoes CSS (@keyframes) que fazem os quadrados "aparecerem" em
 *      sequencia, como no video.
 *
 * COMO RODAR LOCALMENTE PRA TESTAR (sem mexer no GitHub de verdade):
 *   GH_STATS_TOKEN=<seu_token> GH_USERNAME=Reinaldo-rNeto node scripts/generate-readme-assets.mjs
 *
 * Variaveis de ambiente usadas:
 *   GH_STATS_TOKEN  -> token classico do GitHub (ver README-ASSETS-SETUP.md
 *                      pra instrucoes de como criar e onde cadastrar)
 *   GH_USERNAME     -> seu usuario do GitHub (default: "Reinaldo-rNeto")
 * ---------------------------------------------------------------------------
 */

import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "assets");

const USERNAME = process.env.GH_USERNAME || "Reinaldo-rNeto";
const TOKEN = process.env.GH_STATS_TOKEN;

// OBS: a checagem do token fica dentro de main(), nao aqui no topo do
// arquivo -- assim o script de teste local (test-render-local.mjs) consegue
// importar so as funcoes de desenho (renderStatsSVG/renderStreakSVG) sem
// precisar de um token nem fazer nenhuma chamada de rede.

// -----------------------------------------------------------------------
// 1) Busca os dados no GitHub via GraphQL
// -----------------------------------------------------------------------

const QUERY = /* GraphQL */ `
  query UserStats($login: String!) {
    user(login: $login) {
      contributionsCollection {
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        privacy: PUBLIC
      ) {
        totalCount
        nodes {
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

async function fetchGithubStats(login) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "readme-asset-generator",
    },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL respondeu ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors) {
    throw new Error(
      "GitHub GraphQL retornou erros: " + JSON.stringify(json.errors, null, 2)
    );
  }
  return json.data.user;
}

// -----------------------------------------------------------------------
// 2) Calcula metricas derivadas (streak atual, streak mais longo, linguagens)
// -----------------------------------------------------------------------

function computeStreaks(weeks) {
  // Achata o calendario (semanas -> dias) em ordem cronologica
  const days = weeks.flatMap((w) => w.contributionDays);

  let longest = 0;
  let running = 0;
  for (const day of days) {
    if (day.contributionCount > 0) {
      running += 1;
      longest = Math.max(longest, running);
    } else {
      running = 0;
    }
  }

  // Streak atual: conta a partir de HOJE pra tras, mas ignora o dia de hoje
  // se ele ainda estiver zerado (o dia pode nao ter terminado)
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) {
      current += 1;
    } else if (i === days.length - 1) {
      // hoje sem contribuicao ainda -> nao quebra o streak, so ignora e continua
      continue;
    } else {
      break;
    }
  }

  return { current, longest };
}

function computeLanguages(repoNodes) {
  const totals = new Map(); // nome -> { size, color }
  for (const repo of repoNodes) {
    for (const edge of repo.languages.edges) {
      const name = edge.node.name;
      const prev = totals.get(name) || { size: 0, color: edge.node.color };
      prev.size += edge.size;
      totals.set(name, prev);
    }
  }
  const total = [...totals.values()].reduce((a, b) => a + b.size, 0) || 1;
  const sorted = [...totals.entries()]
    .map(([name, v]) => ({ name, pct: (v.size / total) * 100, color: v.color }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);
  return sorted;
}

// -----------------------------------------------------------------------
// 3) Helpers de desenho SVG (tudo em "quadrados", igual ao video de referencia)
// -----------------------------------------------------------------------

const THEMES = {
  dark: {
    bg: "#0a0000",
    fg: "#ff2b2e",
    fgDim: "#5a1012",
    text: "#e8e8e8",
    textDim: "#9a9a9a",
    grid: "#1a0505",
  },
  light: {
    bg: "#ffffff",
    fg: "#d4161b",
    fgDim: "#f2c9ca",
    text: "#1a1a1a",
    textDim: "#6a6a6a",
    grid: "#eeeeee",
  },
};

/** Escapa texto pra uso seguro dentro de um SVG */
function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Um quadrado individual, com animacao de "aparecer" atrasada por indice */
function square(x, y, size, color, delayMs, animClass = "pop") {
  return block(x, y, size, size, color, delayMs, animClass);
}

/** Um bloco retangular generico (usado nas barras, que nao sao quadradas) */
function block(x, y, w, h, color, delayMs, animClass = "pop") {
  const cls = animClass === "none" ? "" : ` class="${animClass}"`;
  const style = animClass === "none" ? "" : ` style="animation-delay:${delayMs}ms"`;
  return `<rect${cls} x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${color}"${style} />`;
}

const KEYFRAMES = `
  @keyframes pop {
    0%   { opacity: 0; transform: scale(0.3); }
    60%  { opacity: 1; transform: scale(1.08); }
    100% { opacity: 1; transform: scale(1); }
  }
  @keyframes grow {
    0%   { transform: scaleY(0); }
    100% { transform: scaleY(1); }
  }
  .pop { transform-box: fill-box; transform-origin: center; animation: pop 0.4s ease-out both; }
  .bar { transform-box: fill-box; transform-origin: bottom; animation: grow 0.6s cubic-bezier(.2,.8,.2,1) both; }
`;

// -----------------------------------------------------------------------
// 4) Card "stats": barras feitas de blocos empilhados + mosaico de linguagens
// -----------------------------------------------------------------------

function renderStatsSVG(data, themeName) {
  const t = THEMES[themeName];
  const W = 900;
  const H = 360;

  const metrics = [
    { label: "commits", value: data.contributionsCollection.totalCommitContributions },
    { label: "PRs", value: data.contributionsCollection.totalPullRequestContributions },
    { label: "issues", value: data.contributionsCollection.totalIssueContributions },
    { label: "stars", value: data.repositories.nodes.reduce((s, r) => s + r.stargazerCount, 0) },
    { label: "repos", value: data.repositories.totalCount },
  ];
  const maxVal = Math.max(...metrics.map((m) => m.value), 1);

  // --- barras feitas de "blocos" empilhados (unit chart), como no video ---
  const barAreaH = 220;
  const barW = 56;
  const barGap = 36;
  const blockH = 14;
  const blockGap = 3;
  let barsSvg = "";
  let x = 40;
  metrics.forEach((m, i) => {
    const barH = Math.max(8, (m.value / maxVal) * barAreaH);
    const blocks = Math.max(1, Math.round(barH / (blockH + blockGap)));
    const y0 = 60 + barAreaH; // baseline
    let blocksSvg = "";
    for (let b = 0; b < blocks; b++) {
      const by = y0 - (b + 1) * (blockH + blockGap);
      const shade = b % 2 === 0 ? t.fg : shadeColor(t.fg, -18);
      blocksSvg += block(x, by, barW, blockH, shade, 0, "none");
    }
    barsSvg += `<g class="bar" style="animation-delay:${i * 90}ms">${blocksSvg}</g>`;
    barsSvg += `<text x="${x + barW / 2}" y="${y0 + 20}" text-anchor="middle" fill="${t.textDim}" font-size="13" font-family="monospace">${m.label}</text>`;
    barsSvg += `<text x="${x + barW / 2}" y="${y0 - blocks * (blockH + blockGap) - 10}" text-anchor="middle" fill="${t.text}" font-size="15" font-family="monospace" font-weight="bold">${formatNumber(m.value)}</text>`;
    x += barW + barGap;
  });

  // --- mosaico de linguagens (grade de quadrados coloridos por %) ---
  const langs = computeLanguages(data.repositories.nodes);
  const totalCells = 60; // 10 x 6
  const cols = 10;
  const cellSize = 16;
  const cellGap = 3;
  let cellsSvg = "";
  let cellIndex = 0;
  const langCellCounts = langs.map((l) => Math.max(1, Math.round((l.pct / 100) * totalCells)));
  const gx0 = 560;
  const gy0 = 80;
  langs.forEach((lang, li) => {
    for (let c = 0; c < langCellCounts[li] && cellIndex < totalCells; c++, cellIndex++) {
      const col = cellIndex % cols;
      const row = Math.floor(cellIndex / cols);
      const cx = gx0 + col * (cellSize + cellGap);
      const cy = gy0 + row * (cellSize + cellGap);
      cellsSvg += square(cx, cy, cellSize, lang.color || t.fg, cellIndex * 18);
    }
  });
  let legendSvg = "";
  langs.forEach((lang, li) => {
    const ly = gy0 + 6 * (cellSize + cellGap) + 20 + li * 20;
    legendSvg += `<rect x="${gx0}" y="${ly - 11}" width="12" height="12" rx="2" fill="${lang.color || t.fg}" />`;
    legendSvg += `<text x="${gx0 + 20}" y="${ly}" fill="${t.text}" font-size="12" font-family="monospace">${esc(lang.name)}</text>`;
    legendSvg += `<text x="${gx0 + 170}" y="${ly}" fill="${t.textDim}" font-size="12" font-family="monospace">${lang.pct.toFixed(1)}%</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="32" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">stats</text>
  ${barsSvg}
  <text x="${gx0}" y="32" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">languages</text>
  ${cellsSvg}
  ${legendSvg}
</svg>`;
}

// -----------------------------------------------------------------------
// 5) Card "streak": calendario de contribuicoes em quadrados (estilo GitHub)
// -----------------------------------------------------------------------

function renderStreakSVG(data, themeName) {
  const t = THEMES[themeName];
  const calendar = data.contributionsCollection.contributionCalendar;
  const weeks = calendar.weeks;
  const { current, longest } = computeStreaks(weeks);

  const cell = 12;
  const gap = 3;
  const left = 50;
  const top = 50;
  const W = left + weeks.length * (cell + gap) + 260;
  const H = top + 7 * (cell + gap) + 40;

  const maxCount = Math.max(
    1,
    ...weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount))
  );

  let cellsSvg = "";
  let monthLabels = "";
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const firstDay = week.contributionDays[0];
    if (firstDay) {
      const month = new Date(firstDay.date).getMonth();
      if (month !== lastMonth) {
        monthLabels += `<text x="${left + wi * (cell + gap)}" y="${top - 10}" fill="${t.textDim}" font-size="11" font-family="monospace">${MONTHS[month]}</text>`;
        lastMonth = month;
      }
    }
    week.contributionDays.forEach((day, di) => {
      const x = left + wi * (cell + gap);
      const y = top + di * (cell + gap);
      const intensity = day.contributionCount / maxCount;
      const color = day.contributionCount === 0 ? t.grid : shadeRed(intensity, themeName);
      cellsSvg += square(x, y, cell, color, (wi * 7 + di) * 2.5);
    });
  });

  const weekdayLabels = ["Mon", "Wed", "Fri"]
    .map((label, i) => {
      const dayIndex = [1, 3, 5][i];
      const y = top + dayIndex * (cell + gap) + cell;
      return `<text x="${left - 10}" y="${y}" text-anchor="end" fill="${t.textDim}" font-size="11" font-family="monospace">${label}</text>`;
    })
    .join("");

  const sideX = left + weeks.length * (cell + gap) + 30;
  const sideLines = [
    [`${formatNumber(calendar.totalContributions)}`, "contributions this year"],
    [`${current} day${current === 1 ? "" : "s"}`, "current streak"],
    [`${longest} day${longest === 1 ? "" : "s"}`, "longest streak"],
  ];
  let sideSvg = "";
  sideLines.forEach(([value, label], i) => {
    const y = top + 20 + i * 50;
    sideSvg += `<text x="${sideX}" y="${y}" fill="${t.text}" font-size="18" font-family="monospace" font-weight="bold">${esc(value)}</text>`;
    sideSvg += `<text x="${sideX}" y="${y + 18}" fill="${t.textDim}" font-size="11" font-family="monospace">${esc(label)}</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="26" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">streak</text>
  ${monthLabels}
  ${weekdayLabels}
  ${cellsSvg}
  ${sideSvg}
</svg>`;
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function shadeRed(intensity, themeName) {
  // 4 niveis de vermelho (igual ao heatmap de contribuicoes do GitHub, mas em vermelho)
  const levels =
    themeName === "dark"
      ? ["#3a0a0c", "#7a1216", "#c01a1f", "#ff2b2e"]
      : ["#f8d7d8", "#f0a3a5", "#e2585c", "#d4161b"];
  const idx = Math.min(levels.length - 1, Math.floor(intensity * levels.length));
  return levels[idx];
}

function shadeColor(hex, percent) {
  const num = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + percent));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + percent));
  const b = Math.min(255, Math.max(0, (num & 0xff) + percent));
  return `rgb(${r},${g},${b})`;
}

function formatNumber(n) {
  return n.toLocaleString("en-US");
}

// -----------------------------------------------------------------------
// 6) main(): busca os dados reais e escreve os 4 arquivos SVG em assets/
// -----------------------------------------------------------------------

async function main() {
  if (!TOKEN) {
    console.error(
      "[generate-readme-assets] Faltou a variavel GH_STATS_TOKEN.\n" +
        "No GitHub Actions ela vem do secret configurado no repositorio.\n" +
        "Rodando local, exporte: export GH_STATS_TOKEN=ghp_xxx antes de rodar este script.\n" +
        "Veja README-ASSETS-SETUP.md para o passo a passo de como gerar o token."
    );
    process.exit(1);
  }
  console.log(`[generate-readme-assets] buscando dados de ${USERNAME}...`);
  const data = await fetchGithubStats(USERNAME);

  await mkdir(OUT_DIR, { recursive: true });

  const jobs = [
    ["stats-dark.svg", renderStatsSVG(data, "dark")],
    ["stats-light.svg", renderStatsSVG(data, "light")],
    ["streak-dark.svg", renderStreakSVG(data, "dark")],
    ["streak-light.svg", renderStreakSVG(data, "light")],
  ];

  for (const [name, svg] of jobs) {
    await writeFile(join(OUT_DIR, name), svg, "utf-8");
    console.log(`  -> assets/${name}`);
  }

  console.log("[generate-readme-assets] pronto.");
}

// Só roda main() quando o arquivo é executado diretamente (não quando é
// importado por outro script, como o de teste local com dados falsos).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[generate-readme-assets] falhou:", err);
    process.exit(1);
  });
}

export {
  fetchGithubStats,
  computeStreaks,
  computeLanguages,
  renderStatsSVG,
  renderStreakSVG,
  THEMES,
  esc,
  square,
  block,
  KEYFRAMES,
  USERNAME,
  OUT_DIR,
};
