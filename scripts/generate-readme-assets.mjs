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
import { ICONS } from "./icons-data.mjs";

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
          name
          description
          url
          stargazerCount
          primaryLanguage {
            name
            color
          }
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
    finlu: repository(owner: "TacitoF", name: "Finlu") {
      name
      description
      url
      primaryLanguage {
        name
        color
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
  // O campo "finlu" é de OUTRO dono (TacitoF) -- se um dia esse repo mudar de
  // nome, ficar privado ou for deletado, o GraphQL devolve esse campo como
  // null E um erro só pra ele (path[0] === "finlu"), sem travar o resto. Por
  // isso só travamos o script inteiro (stats/streak/about/etc pararem de
  // atualizar) se faltar o "user" de verdade -- um erro isolado do "finlu" é
  // ignorado aqui, e computeFeaturedProjects() já sabe cair pra "sample data"
  // quando esse repo não aparece.
  const fatalErrors = (json.errors || []).filter((e) => e.path?.[0] !== "finlu");
  if (fatalErrors.length) {
    throw new Error(
      "GitHub GraphQL retornou erros: " + JSON.stringify(fatalErrors, null, 2)
    );
  }
  if (!json.data?.user) {
    throw new Error("GitHub GraphQL não devolveu dados do usuário.");
  }
  // Junta o "user" (eu) com o "finlu" (repo do TacitoF, fora do meu
  // ownerAffiliations: OWNER) num objeto só, pra quem usa o retorno nem
  // precisar saber que vieram de 2 seleções GraphQL diferentes.
  return { ...json.data.user, finlu: json.data.finlu };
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

function computeLanguages(repoNodes, limit = 5) {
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
    .slice(0, limit);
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

/**
 * Um quadrado individual. Por padrao usa a classe "cell": uma animacao que
 * fica em loop PRA SEMPRE (infinite) -- o quadrado nasce (pop), fica visivel
 * um tempo (hold), some (clear) e nasce de novo (rebuild). E exatamente a
 * descricao que o proprio autor do video de referencia da pro efeito:
 * "every section is a card that builds itself, holds, clears and builds
 * again". Por isso NADA aqui e "anima uma vez e para": td fica animado o
 * tempo todo, sem precisar o viewer interagir com nada.
 */
function square(x, y, size, color, delayMs, animClass = "cell") {
  return block(x, y, size, size, color, delayMs, animClass);
}

/** Um bloco retangular generico (usado nas barras, que nao sao quadradas) */
function block(x, y, w, h, color, delayMs, animClass = "cell") {
  const cls = animClass === "none" ? "" : ` class="${animClass}"`;
  const style = animClass === "none" ? "" : ` style="animation-delay:${delayMs}ms"`;
  return `<rect${cls} x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${color}"${style} />`;
}

const KEYFRAMES = `
  @keyframes cellcycle {
    0%   { opacity: 0; transform: scale(0.25); }
    10%  { opacity: 1; transform: scale(1.08); }
    16%  { opacity: 1; transform: scale(1); }
    74%  { opacity: 1; transform: scale(1); }
    88%  { opacity: 0; transform: scale(0.25); }
    100% { opacity: 0; transform: scale(0.25); }
  }
  @keyframes barcycle {
    0%   { opacity: 0; transform: scaleY(0); }
    10%  { opacity: 1; transform: scaleY(1.05); }
    16%  { opacity: 1; transform: scaleY(1); }
    74%  { opacity: 1; transform: scaleY(1); }
    88%  { opacity: 0; transform: scaleY(0); }
    100% { opacity: 0; transform: scaleY(0); }
  }
  @keyframes ring {
    0%, 100% { opacity: 0.35; }
    50%      { opacity: 1; }
  }
  @keyframes flip {
    0%   { opacity: 1; transform: scaleX(1); }
    44%  { opacity: 1; transform: scaleX(1); }
    50%  { opacity: 0; transform: scaleX(0.02); }
    94%  { opacity: 0; transform: scaleX(0.02); }
    100% { opacity: 1; transform: scaleX(1); }
  }
  /* "cell": loop de 4s, builds -> holds -> clears -> builds de novo, pra sempre */
  .cell { transform-box: fill-box; transform-origin: center; animation: cellcycle 4s ease-in-out infinite both; }
  /* "barcell": igual, mas cresce de baixo pra cima (pros blocos das barras) */
  .barcell { transform-box: fill-box; transform-origin: bottom; animation: barcycle 4s ease-in-out infinite both; }
  .today-ring { animation: ring 1.6s ease-in-out infinite; }
  /* "flipFace"/"flipFace back": o cartao de stack vira entre 2 lados pra sempre
     (12s de ciclo total, back comeca com 6s de atraso = exatamente na metade
     do ciclo do front, entao sempre um dos dois esta visivel, nunca os 2) */
  .flipFace { transform-box: fill-box; transform-origin: center; animation: flip 12s ease-in-out infinite; }
  /* atraso NEGATIVO (nao positivo): isso faz o navegador tratar a animacao do
     verso como se ja estivesse rodando ha 6s desde o início -- ou seja, ela
     comeca IMEDIATAMENTE na metade oposta do ciclo, sem um periodo de espera
     em que o CSS (sem fill-mode) mostraria os 2 lados sobrepostos */
  .flipFace.back { animation-delay: -6s; }
`;

/**
 * Defs reaproveitaveis: o "glow" vermelho (o halo que sangra pra fora de cada
 * quadrado, igual ao brilho de LED do video de referencia) e o gradiente
 * glossy usado nas barras (mais claro em cima, mais escuro embaixo).
 * No tema claro o glow fica desligado -- um brilho vermelho forte em cima de
 * fundo branco so fica sujo, e o video também mostra a versão clara "limpa".
 */
function sharedDefs(t, themeName) {
  // Versao simplificada do glow: so feGaussianBlur (dois passes, um fechado e
  // um largo) + feMerge empilhando blur-largo, blur-fechado e o original por
  // cima. Antes isso passava por feColorMatrix pra "turbinar" o alfa do
  // halo, mas esse primitivo e o menos suportado de forma consistente entre
  // motores/host de renderizacao (ficou confirmado que, no navegador
  // embutido do app desktop dele, os cartoes "stats" e "streak" renderizavam
  // sem glow nenhum enquanto about/stack/banner glowed normal -- mesmo
  // definicao de filtro, SVG identico; a diferenca pratica entre eles e o
  // tamanho/numero de grupos <g filter=...> que o stats/streak tem). Repetir
  // o blur fechado 2x no feMerge recupera a intensidade do halo sem precisar
  // do feColorMatrix.
  const glowFilter =
    themeName === "dark"
      ? `<filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
           <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="blur1" />
           <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur2" />
           <feMerge>
             <feMergeNode in="blur2" />
             <feMergeNode in="blur1" />
             <feMergeNode in="blur1" />
             <feMergeNode in="SourceGraphic" />
           </feMerge>
         </filter>`
      : `<filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
           <feMerge>
             <feMergeNode in="SourceGraphic" />
           </feMerge>
         </filter>`;
      // tema claro: filtro "no-op" (sem halo -- fundo branco com glow vermelho
      // forte fica sujo). IMPORTANTE: um <feMergeNode> sem um <feMerge> pai e
      // invalido; um filtro invalido faz o elemento inteiro sumir (a saida
      // vira transparente), nao so o efeito. Foi exatamente isso que deixava
      // os cartoes em branco no tema claro -- corrigido envolvendo com
      // <feMerge> de verdade (ainda e um no-op: so repassa a imagem original).

  return `<defs>
    ${glowFilter}
    <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${shadeColor(t.fg, 55)}" />
      <stop offset="1" stop-color="${t.fg}" />
    </linearGradient>
  </defs>`;
}

// -----------------------------------------------------------------------
// 4) Card "stats": barras feitas de blocos empilhados
// -----------------------------------------------------------------------

function renderStatsSVG(data, themeName) {
  const t = THEMES[themeName];
  // 630x360: largura "meio cartão" do prompt original (pareado lado a lado
  // com o card "languages" logo abaixo, os dois na mesma altura).
  const W = 630;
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
      // delay cresce de baixo pra cima (o bloco da base "nasce" primeiro),
      // e cada barra inteira tambem comeca um pouco depois da anterior
      blocksSvg += block(x, by, barW, blockH, "url(#barGrad)", i * 120 + b * 35, "barcell");
    }
    barsSvg += `<g filter="url(#glow)">${blocksSvg}</g>`;
    barsSvg += `<text x="${x + barW / 2}" y="${y0 + 20}" text-anchor="middle" fill="${t.textDim}" font-size="13" font-family="monospace">${m.label}</text>`;
    barsSvg += `<text x="${x + barW / 2}" y="${y0 - blocks * (blockH + blockGap) - 10}" text-anchor="middle" fill="${t.text}" font-size="15" font-family="monospace" font-weight="bold">${formatNumber(m.value)}</text>`;
    x += barW + barGap;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="32" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">stats</text>
  ${barsSvg}
</svg>`;
}

// -----------------------------------------------------------------------
// 4b) Card "languages": grade 10x10 (100 quadrados, cada um = 1% do seu
//     código), exatamente como o prompt original do Neev descreve — antes
//     isso vivia espremido dentro do card "stats" (só 60 quadrados, só
//     top-5 linguagens); agora é o próprio card #5 da lista, com até 8
//     linguagens pra usar a grade toda sem ficar ilegível.
// -----------------------------------------------------------------------

function renderLanguagesSVG(data, themeName) {
  const t = THEMES[themeName];
  // Mesma largura/altura do card "stats" (630x360) -- os dois ficam lado a
  // lado no README, pareados exatamente como o prompt original descreve
  // ("stats/languages/projects pairs = 49%").
  const W = 630;
  const H = 360;
  const cols = 10;
  const cellSize = 20;
  const cellGap = 4;
  const gx0 = 40;
  const gy0 = 60;

  const langs = computeLanguages(data.repositories.nodes, 8);

  // Distribui exatamente 100 quadrados entre as linguagens (método do maior
  // resto: arredonda pra baixo primeiro, depois distribui o que sobrou pelas
  // linguagens com a maior parte fracionária perdida -- assim a soma bate
  // 100 certinho, nunca 97 ou 103 por causa de arredondamento).
  const raw = langs.map((l) => (l.pct / 100) * 100);
  const floors = raw.map(Math.floor);
  let used = floors.reduce((a, b) => a + b, 0);
  const remainders = raw.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac);
  const counts = [...floors];
  for (let r = 0; r < remainders.length && used < 100; r++, used++) {
    counts[remainders[r].i] += 1;
  }

  let cellsSvg = "";
  let cellIndex = 0;
  langs.forEach((lang, li) => {
    for (let c = 0; c < counts[li] && cellIndex < 100; c++, cellIndex++) {
      const col = cellIndex % cols;
      const row = Math.floor(cellIndex / cols);
      const cx = gx0 + col * (cellSize + cellGap);
      const cy = gy0 + row * (cellSize + cellGap);
      cellsSvg += square(cx, cy, cellSize, lang.color || t.fg, cellIndex * 14);
    }
  });

  const legendX = gx0 + cols * (cellSize + cellGap) + 30;
  let legendSvg = "";
  langs.forEach((lang, li) => {
    const ly = gy0 + 14 + li * 22;
    legendSvg += `<rect x="${legendX}" y="${ly - 11}" width="12" height="12" rx="2" fill="${lang.color || t.fg}" />`;
    legendSvg += `<text x="${legendX + 20}" y="${ly}" fill="${t.text}" font-size="12" font-family="monospace">${esc(lang.name)}</text>`;
    legendSvg += `<text x="${legendX + 170}" y="${ly}" fill="${t.textDim}" font-size="12" font-family="monospace">${lang.pct.toFixed(1)}%</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="32" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">languages</text>
  <text x="120" y="32" fill="${t.textDim}" font-size="13" font-family="monospace">cada quadrado = 1% do código</text>
  <g filter="url(#glow)">${cellsSvg}</g>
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
  let todayRingSvg = "";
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
      // Marca o dia de HOJE com um contorno vazado (igual ao quadrado "oco"
      // que aparece no calendario do video de referencia)
      const isLastWeek = wi === weeks.length - 1;
      const isLastDayOfData = di === week.contributionDays.length - 1 && isLastWeek;
      if (isLastDayOfData) {
        todayRingSvg = `<rect class="today-ring" x="${x - 1}" y="${y - 1}" width="${cell + 2}" height="${cell + 2}" rx="2" fill="none" stroke="${t.fg}" stroke-width="1.5" />`;
      }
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
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="26" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">streak</text>
  ${monthLabels}
  ${weekdayLabels}
  <g filter="url(#glow)">${cellsSvg}${todayRingSvg}</g>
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

/** Transforma um nome de repo (ex.: "Churn_Preditivo_ATI") num nome de
 * arquivo seguro e legível (ex.: "churn-preditivo-ati"). */
function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// -----------------------------------------------------------------------
// 5b) Card "about": a trajetoria profissional, desenhada como um
//     `git log --graph` real (nos circulos vermelhos ligados por uma linha,
//     igual ao video de referencia), em vez de um bloco de texto estatico.
//     Nao depende da API do GitHub -- e sempre a mesma trajetoria, so muda
//     quando o proprio Reynas atualizar os fatos aqui.
// -----------------------------------------------------------------------

const ABOUT_LOG = [
  {
    hash: "f9a2c1d",
    head: true,
    msg: "feat: engenheiro de dados na Xerlock Smart Gov — lakehouse (Trino, Spark, Iceberg, SeaweedFS) + BigDataPE/PBIRS (Governo de PE)",
    when: "hoje",
  },
  {
    hash: "7b31e44",
    head: false,
    msg: "feat: freelancer em desenvolvimento web e automação de processos (RadixG Tech)",
    when: "este ano",
  },
  {
    hash: "c4e908a",
    head: false,
    msg: "feat: estagiário de Data Science na ATI-PE (Governo de Pernambuco)",
    when: "2025–2026",
  },
  {
    hash: "3d2a771",
    head: false,
    msg: "feat: QA + Machine Learning na Stringhini Varejo LTDA (Involves Eye3)",
    when: "2024–2025",
  },
  {
    hash: "a19f0c2",
    head: false,
    msg: "docs: formado em Sistemas de Informação — UNINASSAU",
    when: "2026",
  },
  {
    hash: "52965e8",
    head: false,
    msg: "init: full stack dev, Recife - PE 🇧🇷",
    when: "2022",
  },
];

function renderAboutSVG(themeName) {
  const t = THEMES[themeName];
  const W = 900;
  const nodeX = 54;
  const rowGap = 60;
  const startY = 86;
  const H = startY + (ABOUT_LOG.length - 1) * rowGap + 60;

  let graphSvg = "";
  ABOUT_LOG.forEach((n, i) => {
    const cy = startY + i * rowGap;
    const delay = i * 260;
    if (i < ABOUT_LOG.length - 1) {
      graphSvg += `<line class="cell" style="animation-delay:${delay + 80}ms" x1="${nodeX}" y1="${cy + 8}" x2="${nodeX}" y2="${cy + rowGap - 8}" stroke="${t.fg}" stroke-width="2" />`;
    }
    graphSvg += `<circle class="cell" style="animation-delay:${delay}ms" cx="${nodeX}" cy="${cy}" r="7" fill="${t.fg}" />`;
    const headTag = n.head ? `<tspan fill="${t.fg}" font-weight="bold">(HEAD -&gt; main)</tspan> ` : "";
    graphSvg += `<text x="${nodeX + 24}" y="${cy + 5}" font-family="monospace" font-size="13"><tspan fill="${t.textDim}">${esc(n.hash)}</tspan> ${headTag}<tspan fill="${t.text}">${esc(n.msg)}</tspan></text>`;
    graphSvg += `<text x="${W - 30}" y="${cy + 5}" text-anchor="end" fill="${t.textDim}" font-size="11" font-family="monospace">${esc(n.when)}</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="30" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">about</text>
  <text x="90" y="30" fill="${t.textDim}" font-size="13" font-family="monospace">git log --graph</text>
  <g filter="url(#glow)">${graphSvg}</g>
</svg>`;
}

// -----------------------------------------------------------------------
// 5c) Card "stack": um cartao que VIRA pra sempre entre 2 lados (CSS puro,
//     funciona dentro do <img> do README do GitHub) -- a pedido do Reynas:
//     "a primeira vista mostra a stack de data engineer (area atuante), e
//     quando vira, mostra o resto que ele sabe". Nenhum item foi removido
//     da lista antiga: tudo que estava no README continua, so organizado em
//     2 faces em vez de uma lista de texto gigante.
// -----------------------------------------------------------------------

// Cada item pode trazer um "icon": a chave correspondente em ICONS
// (scripts/icons-data.mjs, glifos reais do simple-icons). Quem nao tem icone
// disponivel em lugar nenhum (confirmado: AWS, Power BI, VS Code, dbt,
// Apache Iceberg, SeaweedFS) continua mostrando a sigla em texto, igual
// antes -- nenhum item muda de lugar ou é removido, so ganha o icone quando
// existe um de verdade.
const STACK_FRONT = [
  { abbr: "PY", name: "Python", icon: "python" },
  { abbr: "SQL", name: "SQL" },
  { abbr: "PG", name: "PostgreSQL", icon: "postgresql" },
  { abbr: "DBT", name: "dbt" },
  { abbr: "DUCK", name: "DuckDB", icon: "duckdb" },
  { abbr: "SPK", name: "Spark", icon: "apachespark" },
  { abbr: "TRI", name: "Trino", icon: "trino" },
  { abbr: "ICE", name: "Iceberg" },
  { abbr: "SWFS", name: "SeaweedFS" },
  { abbr: "AWS", name: "AWS" },
  { abbr: "PBI", name: "Power BI" },
  { abbr: "DOCK", name: "Docker", icon: "docker" },
  { abbr: "GIT", name: "Git", icon: "git" },
  { abbr: "JUP", name: "Jupyter", icon: "jupyter" },
];

const STACK_BACK = [
  { abbr: "JS", name: "JavaScript", icon: "javascript" },
  { abbr: "TS", name: "TypeScript", icon: "typescript" },
  { abbr: "JAVA", name: "Java", icon: "openjdk" },
  { abbr: "RCT", name: "React", icon: "react" },
  { abbr: "NODE", name: "Node.js", icon: "nodedotjs" },
  { abbr: "EXP", name: "Express", icon: "express" },
  { abbr: "FLSK", name: "Flask", icon: "flask" },
  { abbr: "FAPI", name: "FastAPI", icon: "fastapi" },
  { abbr: "PHP", name: "PHP", icon: "php" },
  { abbr: "MYSQ", name: "MySQL", icon: "mysql" },
  { abbr: "MONG", name: "MongoDB", icon: "mongodb" },
  { abbr: "FIG", name: "Figma", icon: "figma" },
  { abbr: "VITE", name: "Vite", icon: "vite" },
  { abbr: "TAIL", name: "Tailwind", icon: "tailwindcss" },
  { abbr: "SUPA", name: "Supabase", icon: "supabase" },
  { abbr: "GH", name: "GitHub", icon: "github" },
  { abbr: "VSC", name: "VS Code" },
  { abbr: "LC", name: "LangChain", icon: "langchain" },
  { abbr: "N8N", name: "n8n", icon: "n8n" },
  { abbr: "OBS", name: "Obsidian", icon: "obsidian" },
  { abbr: "CHT", name: "Chart.js", icon: "chartdotjs" },
  { abbr: "MDB", name: "MariaDB", icon: "mariadb" },
  { abbr: "QLIK", name: "Qlik Sense", icon: "qlik" },
  { abbr: "JIRA", name: "Jira", icon: "jira" },
  { abbr: "PROM", name: "Prometheus", icon: "prometheus" },
  { abbr: "DD", name: "DataDog", icon: "datadog" },
];

function renderStackSVG(themeName) {
  const t = THEMES[themeName];
  const W = 900;
  const cols = 7;
  const tileSlot = 112;
  const rowSlot = 74;
  const originX = 54;
  const originY = 96;
  // altura dinamica: a face de tras agora tem 26 itens (21 + 5 novos do
  // currículo), entao precisa de 4 linhas em vez de 3 -- cresce a partir do
  // maior numero de linhas entre as 2 faces, pra nunca cortar nada.
  const rows = Math.max(
    Math.ceil(STACK_FRONT.length / cols),
    Math.ceil(STACK_BACK.length / cols)
  );
  const H = originY + rows * rowSlot + 46;

  function buildFace(items) {
    let svg = "";
    items.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const slotX = originX + col * tileSlot + 56;
      const slotY = originY + row * rowSlot;
      const delay = i * 55;
      svg += `<rect class="cell" style="animation-delay:${delay}ms" x="${slotX - 23}" y="${slotY}" width="46" height="46" rx="6" fill="${t.fg}" />`;
      const iconMarkup = item.icon && ICONS[item.icon];
      if (iconMarkup) {
        // icone real (simple-icons, viewBox 0 0 24 24), 24x24 centralizado
        // no tile de 46x46, preenchido com a cor de fundo do tema (igual a
        // sigla em texto fazia: glifo escuro em cima do quadrado vermelho).
        svg += `<svg class="cell" style="animation-delay:${delay}ms" x="${slotX - 12}" y="${slotY + 5}" width="24" height="24" viewBox="0 0 24 24" fill="${t.bg}">${iconMarkup}</svg>`;
      } else {
        svg += `<text class="cell" style="animation-delay:${delay}ms" x="${slotX}" y="${slotY + 29}" text-anchor="middle" fill="${t.bg}" font-size="10" font-family="monospace" font-weight="bold">${esc(item.abbr)}</text>`;
      }
      svg += `<text x="${slotX}" y="${slotY + 62}" text-anchor="middle" fill="${t.textDim}" font-size="10" font-family="monospace">${esc(item.name)}</text>`;
    });
    return svg;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="24" y="30" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">stack</text>
  <text x="90" y="30" fill="${t.textDim}" font-size="13" font-family="monospace">ls ~/stack --área-atuante</text>
  <g class="flipFace" filter="url(#glow)">
    <text x="24" y="64" fill="${t.fg}" font-size="13" font-family="monospace" font-weight="bold">engenharia de dados (área atuante)</text>
    ${buildFace(STACK_FRONT)}
  </g>
  <g class="flipFace back" filter="url(#glow)">
    <text x="24" y="64" fill="${t.fg}" font-size="13" font-family="monospace" font-weight="bold">+ outros conhecimentos</text>
    ${buildFace(STACK_BACK)}
  </g>
</svg>`;
}

// -----------------------------------------------------------------------
// 5c-bis) Cartões "projects": 1 arquivo por repositório (igual aos cartões
//     de contato logo abaixo) -- precisa ser assim porque cada card é um
//     link clicável pro repo, e um <a> por dentro de um SVG carregado via
//     <picture>/<img> não fica clicável; então cada projeto vira seu
//     próprio par light/dark, envolvido por fora no README.md.
//     Os 4 primeiros são meus (owner = eu mesmo, dá pra buscar via
//     repositories() no query principal); o Finlu é do TacitoF (projeto
//     que eu co-desenvolvo), por isso tem uma busca GraphQL separada
//     (campo "finlu" no topo da query) -- mesma lógica, dono diferente.
//     Tags são só descritivas (não são números/métricas), então escrever
//     elas direto aqui não contraria a regra do prompt original de "nunca
//     inventar números" -- os números de verdade (linguagem, nome, link,
//     descrição) sempre vêm da API.
// -----------------------------------------------------------------------

// "fallbackDescription" só entra quando o repo existe mas NÃO tem descrição
// cadastrada no GitHub (confirmado olhando os 5 repos de verdade: Jarvis,
// Reinaldo-rNeto e Finlu estão sem "About" preenchido) -- o texto usado é
// sempre uma frase que o próprio Reynas já tinha escrito nesse README antes
// dessa mudança, nunca um dado inventado.
const FEATURED_PROJECTS = [
  { repo: "Churn_Preditivo_ATI", tags: ["scikit-learn", "pandas", "joblib"] },
  { repo: "Hipotese_Churn", tags: ["SciPy", "pandas", "matplotlib"] },
  {
    repo: "Jarvis",
    tags: ["MediaPipe", "TouchDesigner", "OSC"],
    fallbackDescription:
      "Assistente pessoal de IA com interface de holograma controlada por gestos de mão, via webcam e hand tracking em tempo real.",
  },
  {
    repo: "Reinaldo-rNeto",
    tags: ["SVG", "GitHub Actions", "GraphQL"],
    fallbackDescription:
      "Este próprio README. Todo cartão é um SVG animado que se constrói sozinho em quadrados, atualizado todo dia pelo GitHub Actions.",
  },
  {
    repo: "Finlu",
    owner: "TacitoF",
    tags: ["JavaScript", "Chart.js", "Supabase"],
    fallbackDescription:
      "PWA de finanças pessoais (orçamentos, metas, importação CSV, sync na nuvem) — codesenvolvido com @TacitoF.",
  },
];

/**
 * Casa cada entrada de FEATURED_PROJECTS com os dados reais vindos da API
 * (por nome do repo). Se um repo não aparecer nos dados (API fora do ar,
 * nome mudou, etc.), devolve um objeto com sample:true -- nesse caso o
 * card desenha um aviso pequeno "dados de exemplo", igual o prompt original
 * manda fazer ("never invent numbers... use sample data and label it").
 */
function computeFeaturedProjects(data) {
  const byName = new Map();
  for (const r of data.repositories.nodes) byName.set(r.name, r);
  if (data.finlu) byName.set(data.finlu.name, data.finlu);

  return FEATURED_PROJECTS.map((p) => {
    const found = byName.get(p.repo);
    if (found) {
      return {
        name: found.name,
        description: found.description || p.fallbackDescription || "",
        url: found.url || `https://github.com/${p.owner || "Reinaldo-rNeto"}/${p.repo}`,
        language: found.primaryLanguage || null,
        tags: p.tags,
        sample: false,
      };
    }
    return {
      name: p.repo,
      description: "",
      url: `https://github.com/${p.owner || "Reinaldo-rNeto"}/${p.repo}`,
      language: null,
      tags: p.tags,
      sample: true,
    };
  });
}

function renderProjectCardSVG(project, themeName) {
  const t = THEMES[themeName];
  const W = 620;
  const H = 200;
  const pad = 24;

  const dotColor = project.language?.color || t.fg;
  const langName = project.language?.name || "—";

  // Descrição cortada em 1 linha só (o card é curto, igual o prompt pede
  // "one sentence") -- corta em ~72 caracteres e acrescenta "…" se precisar.
  const desc =
    project.description.length > 72
      ? project.description.slice(0, 71).trimEnd() + "…"
      : project.description;

  let tagsSvg = "";
  let tx = pad;
  const tagY = H - 34;
  for (const tag of project.tags.slice(0, 3)) {
    const tw = tag.length * 7 + 20;
    const delay = tx * 6; // cada pill com um atraso levemente diferente
    // rect E texto no MESMO <g class="cell">: assim os dois nascem/somem
    // juntos (antes só o rect tinha a classe -- o texto da tag ficava
    // "flutuando" sozinho durante a fase "clear" do loop).
    tagsSvg += `<g class="cell" style="animation-delay:${delay}ms">
      <rect x="${tx}" y="${tagY}" width="${tw}" height="22" rx="11" fill="${t.fgDim}" />
      <text x="${tx + tw / 2}" y="${tagY + 15}" text-anchor="middle" fill="${t.fg}" font-size="11" font-family="monospace">${esc(tag)}</text>
    </g>`;
    tx += tw + 10;
  }

  const sampleTag = project.sample
    ? `<text x="${W - pad}" y="28" text-anchor="end" fill="${t.textDim}" font-size="10" font-family="monospace">dados de exemplo</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <rect class="cell" x="${pad}" y="26" width="10" height="10" rx="2" fill="${dotColor}" />
  <text x="${pad + 20}" y="35" fill="${t.text}" font-size="16" font-family="monospace" font-weight="bold">${esc(project.name)}</text>
  <text x="${pad}" y="66" fill="${t.textDim}" font-size="13" font-family="monospace">${esc(desc)}</text>
  <text x="${pad}" y="88" fill="${t.textDim}" font-size="11" font-family="monospace">${esc(langName)}</text>
  ${sampleTag}
  <g filter="url(#glow)">${tagsSvg}</g>
</svg>`;
}

// -----------------------------------------------------------------------
// 5d) Cartoes de contato: um quadrado-icone por rede (GitHub, LinkedIn,
//     Email -- sem Instagram, a pedido do Reynas), cada um num arquivo SVG
//     separado. E separado (em vez de 1 SVG so com os 3) porque, quando o
//     README embeda um SVG via <picture>/<img>, o navegador trata ele como
//     imagem pura: um <a> DENTRO do SVG nao fica clicavel. A forma de cada
//     icone abrir o link certo e o proprio README.md envolver cada <picture>
//     num <a href="..."> por fora -- por isso 1 arquivo por rede.
// -----------------------------------------------------------------------

const CONTACTS = [
  { key: "github", label: "github", icon: "github" },
  { key: "linkedin", label: "linkedin", icon: "linkedin" },
  { key: "email", label: "email", icon: "gmail" },
];

function renderContactIconSVG(themeName, contact) {
  const t = THEMES[themeName];
  const W = 84;
  const H = 84;
  const iconMarkup = ICONS[contact.icon];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <g filter="url(#glow)">
    <rect class="cell" x="6" y="6" width="${W - 12}" height="${H - 12}" rx="14" fill="${t.fg}" />
    <circle class="today-ring" cx="${W / 2}" cy="${H / 2}" r="${W / 2 - 3}" fill="none" stroke="${t.fg}" stroke-width="1.5" />
    <svg x="${W / 2 - 18}" y="${H / 2 - 18}" width="36" height="36" viewBox="0 0 24 24" fill="${t.bg}">${iconMarkup}</svg>
  </g>
  <text x="${W / 2}" y="${H - 4}" text-anchor="middle" fill="${t.textDim}" font-size="9" font-family="monospace">${esc(contact.label)}</text>
</svg>`;
}

// -----------------------------------------------------------------------
// 5e) Rodape "$ git push origin main" -- a barra de progresso feita de
//     quadrados que enche (e esvazia, e enche nde novo, pra sempre), igual
//     ao print que o Reynas mandou do video de referencia em 0:13.
// -----------------------------------------------------------------------

function renderGitPushFooterSVG(themeName) {
  const t = THEMES[themeName];
  const W = 900;
  const H = 130;
  const barX = 24;
  const barY = 92;
  const barW = W - 48;
  const cellW = 10;
  const cellGap = 4;
  const count = Math.floor(barW / (cellW + cellGap));
  // atraso crescente da esquerda pra direita: durante os primeiros ~74% do
  // ciclo de 4s, os quadrados vao "enchendo" a barra em sequencia (como o
  // "Writing objects: xx%" do git de verdade subindo), ficam todos cheios
  // juntos por um tempo, e then somem juntos pra recomecar o loop.
  const spanMs = 2800; // janela de preenchimento dentro do ciclo de 4s
  let barSvg = "";
  for (let i = 0; i < count; i++) {
    const x = barX + i * (cellW + cellGap);
    const delay = Math.round((i / count) * spanMs);
    barSvg += `<rect class="cell" style="animation-delay:${delay}ms" x="${x}" y="${barY}" width="${cellW}" height="18" rx="2" fill="${t.fg}" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <style>${KEYFRAMES}</style>
  ${sharedDefs(t, themeName)}
  <rect width="${W}" height="${H}" fill="${t.bg}" rx="10" />
  <text x="${barX}" y="36" fill="${t.fg}" font-size="15" font-family="monospace" font-weight="bold">$ git push origin main</text>
  <text x="${barX}" y="62" fill="${t.textDim}" font-size="13" font-family="monospace">Writing objects: 100% (2,400/2,400), done.</text>
  <g filter="url(#glow)">${barSvg}</g>
</svg>`;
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

  const featured = computeFeaturedProjects(data);

  const jobs = [
    ["stats-dark.svg", renderStatsSVG(data, "dark")],
    ["stats-light.svg", renderStatsSVG(data, "light")],
    ["languages-dark.svg", renderLanguagesSVG(data, "dark")],
    ["languages-light.svg", renderLanguagesSVG(data, "light")],
    ["streak-dark.svg", renderStreakSVG(data, "dark")],
    ["streak-light.svg", renderStreakSVG(data, "light")],
    // about/stack nao dependem dos dados do GitHub (sao a trajetoria e a
    // stack fixas do Reynas), mas sao gerados aqui tambem pra tudo no README
    // vir do mesmo pipeline/sistema -- se nada mudou, o Actions nao commita
    // nada novo (ver o "git diff --cached --quiet" no workflow).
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
  computeFeaturedProjects,
  renderStatsSVG,
  renderLanguagesSVG,
  renderStreakSVG,
  renderAboutSVG,
  renderStackSVG,
  renderProjectCardSVG,
  renderContactIconSVG,
  renderGitPushFooterSVG,
  FEATURED_PROJECTS,
  CONTACTS,
  THEMES,
  esc,
  square,
  block,
  slugify,
  KEYFRAMES,
  USERNAME,
  OUT_DIR,
};
