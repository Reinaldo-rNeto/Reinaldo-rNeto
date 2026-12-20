// =============================================================================
// profile/render.mjs — DESENHA TODOS OS CARTÕES E ESCREVE O README.md
// =============================================================================
//
// O que faz, em uma frase:
//   Lê profile/config.json (seus dados) + profile/data/github.json (números
//   reais, se existir) e desenha cada cartão DUAS vezes (claro e escuro) em
//   profile/cards/, depois reescreve o README.md da raiz apontando pra eles.
//
// Como rodar:
//   node profile/render.mjs            (ou: npm run render)
//
// Perguntas rápidas (já respondidas):
//   - "Por que SVG e não HTML/JS?" -> o README do GitHub NÃO roda JavaScript.
//     Ele só mostra imagens. Mas um SVG pode carregar a PRÓPRIA animação em
//     CSS (@keyframes) lá dentro — é esse o truque do projeto inteiro.
//   - "Por que cada link é um cartão separado?" -> SVG carregado como imagem
//     não tem nada clicável por dentro. Então cada projeto e cada botão é um
//     arquivo próprio, embrulhado num <a href> lá no README.
//   - "Por que a fonte vai em base64 dentro do SVG?" -> SVG como imagem não
//     pode baixar arquivo de fora. A JetBrains Mono vai embutida, cortada só
//     com as letras que aquele cartão usa (fica leve).
//   - "E se não tiver dados do GitHub?" -> usa dados de EXEMPLO e coloca o
//     selo "Sample data" nos cartões que dependem deles. Nunca inventa número.
//   - "Como funciona o loop?" -> todo cartão tem um ciclo de 8 s:
//     constrói (quadrados pipocando em onda) -> fica parado e legível ->
//     limpa -> constrói de novo. Sem animação (prefers-reduced-motion), mostra
//     o cartão pronto e parado.
//   - "Quero outra cor" -> troque as cores em THEMES lá embaixo.
// =============================================================================

import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createRequire as nodeCreateRequire } from "node:module";
import sharp from "sharp";
import * as simpleIcons from "simple-icons";
import subsetFont from "subset-font";

// ---------------------------------------------------------------------------
// 0) CAMINHOS
// ---------------------------------------------------------------------------
const HERE = dirname(fileURLToPath(import.meta.url)); // .../profile
const ROOT = join(HERE, ".."); // raiz do repositório
const CARDS_DIR = join(HERE, "cards"); // onde os SVGs são escritos
const DATA_FILE = join(HERE, "data", "github.json"); // números reais (do fetch.mjs)
const require = nodeCreateRequire(import.meta.url);

// ---------------------------------------------------------------------------
// 1) CORES (claro / escuro) — exatamente as do modelo
// ---------------------------------------------------------------------------
// card = fundo do cartão, border = borda, text = texto principal,
// muted = texto secundário, levels = quadrados do vazio (0) ao cheio (4).
const THEMES = {
  light: {
    card: "#FBF3EC",
    border: "#EAD3CC",
    text: "#1E0B0C",
    muted: "#7A5E5A",
    levels: ["#F1E2DD", "#F7C6BF", "#F08A80", "#E1141A", "#9A0B10"],
  },
  dark: {
    card: "#140A0B",
    border: "#2E1A1C",
    text: "#FBF3EC",
    muted: "#A98F8B",
    levels: ["#24100F", "#5A0D12", "#9A1218", "#E1141A", "#FF5A5E"],
  },
};

// Larguras do modelo: cartão inteiro 1280, meio cartão 630.
const FULL = 1280;
const HALF = 630;

// ---------------------------------------------------------------------------
// 2) TEMPO DA ANIMAÇÃO
// ---------------------------------------------------------------------------
// Um ciclo inteiro dura 8 s. Tudo constrói nos primeiros ~3-4 s, fica pronto
// e parado até 6,4 s e então limpa em onda e recomeça (no stack, passa pra
// próxima face). As animações em si (o pop, o flip, a queda) têm a mesma
// velocidade de antes: só o tempo PARADO entre uma rodada e outra encurtou.
// Quer mais rápido ou mais lento? Mexa só nesses dois números (o CLEAR_AT
// precisa ficar uns 1,6 s antes do fim do CYCLE, pra dar tempo de limpar).
const CYCLE = 8000; // ms
const CLEAR_AT = 6400; // ms — quando começa a limpar
const POP = 380; // ms — quanto dura o "pop" de cada quadrado

// ---------------------------------------------------------------------------
// 3) UTILITÁRIOS PEQUENOS
// ---------------------------------------------------------------------------

// Escapa texto pra dentro do XML do SVG (& < > " ').
const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Arredonda número pra caber bonito no SVG (menos bytes).
const n2 = (v) => Math.round(v * 100) / 100;

// JetBrains Mono é monoespaçada: cada letra ocupa 0,6 do tamanho da fonte.
// Isso deixa a gente medir texto sem navegador (pra alinhar e quebrar linha).
const textWidth = (s, size) => String(s).length * size * 0.6;

// Gerador de números "aleatórios" com semente: sempre sai igual pra mesma
// semente, então o cartão não muda à toa a cada execução (e não gera commit).
function seededRandom(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mistura duas cores hex (t = 0 -> a, t = 1 -> b).
function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return (
    "#" +
    pa
      .map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

// 7 tons do acento, saindo dos 4 níveis "cheios" (1..4) da paleta.
// No claro vai do mais clarinho ao mais escuro; no escuro, do mais apagado ao
// mais aceso. Assim o tom [0] é sempre o "mais perto do fundo".
function ramp7(theme) {
  const stops = theme.levels.slice(1); // 4 cores
  const out = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * (stops.length - 1);
    const k = Math.min(Math.floor(pos), stops.length - 2);
    out.push(mix(stops[k], stops[k + 1], pos - k));
  }
  return out;
}

// Hash curto de commit feito a partir do texto (igual ao git: 7 caracteres).
const shortHash = (text) => createHash("sha1").update(text).digest("hex").slice(0, 7);

// Meses em português, pra datas como "12 mar 2026".
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

// ---------------------------------------------------------------------------
// 4) FONTE EMBUTIDA (JetBrains Mono em base64, só com as letras usadas)
// ---------------------------------------------------------------------------
const FONT_DIR = dirname(require.resolve("@fontsource/jetbrains-mono/package.json"));
const FONT_400 = await readFile(join(FONT_DIR, "files", "jetbrains-mono-latin-400-normal.woff2"));
const FONT_700 = await readFile(join(FONT_DIR, "files", "jetbrains-mono-latin-700-normal.woff2"));

// Recebe todo o texto do cartão e devolve o CSS @font-face com a fonte
// cortada (subset) só com aquelas letras — normal (400) e negrito (700).
async function fontCSS(allText) {
  const chars = [...new Set(allText + " 0123456789")].join("");
  const [r, b] = await Promise.all([
    subsetFont(FONT_400, chars, { targetFormat: "woff2" }),
    subsetFont(FONT_700, chars, { targetFormat: "woff2" }),
  ]);
  return (
    `@font-face{font-family:'JBM';font-weight:400;src:url(data:font/woff2;base64,${r.toString("base64")}) format('woff2')}` +
    `@font-face{font-family:'JBM';font-weight:700;src:url(data:font/woff2;base64,${b.toString("base64")}) format('woff2')}`
  );
}

// ---------------------------------------------------------------------------
// 5) ANIMAÇÕES (CSS @keyframes dentro de cada SVG)
// ---------------------------------------------------------------------------
// Cada elemento recebe uma classe que diz QUANDO ele aparece. Os momentos são
// arredondados de 50 em 50 ms, então um cartão tem poucas dezenas de
// @keyframes, não milhares. Todos limpam juntos perto do fim do ciclo, com uma
// leve onda — assim o loop é sempre: constrói, segura, limpa, constrói.
//
// Tipos:
//   pop  -> quadrado cresce de 20% pra 115% e assenta em 100%
//   fade -> texto sobe 8px e aparece
//   drop -> bloco cai de cima e quica de leve (torres do stats)
//   flip -> peça vira no eixo X (tiles da stack)
//   dim  -> quadrado aleatório do header: aparece e depois apaga até 16%
//   draw -> linha que se desenha (galho do git log)
//
// cycle: duração do loop inteiro. Normalmente 8 s; o cartão de stack, que
// tem várias faces, usa a soma das faces (cada uma com 1 s parada no máximo).
function makeAnimator(cycle = CYCLE) {
  const blocks = new Map();
  const pct = (ms) => n2((ms / cycle) * 100);

  // clearMs (opcional) = quando esse elemento começa a sumir. Sem ele, some
  // perto do fim do ciclo de 8 s, em onda, na mesma ordem em que apareceu.
  function frames(type, ms, clearMs) {
    const a = pct(ms);
    const mid = pct(ms + POP * 0.6);
    const p = pct(ms + POP);
    const clear = clearMs ?? CLEAR_AT + ms * 0.12; // limpa em onda, na mesma ordem
    const c = pct(clear);
    const e = pct(clear + 320);
    switch (type) {
      case "pop":
        return `0%,${a}%{opacity:0;transform:scale(.2)}${mid}%{opacity:1;transform:scale(1.15)}${p}%,${c}%{opacity:1;transform:scale(1)}${e}%,100%{opacity:0;transform:scale(.2)}`;
      case "fade":
        return `0%,${a}%{opacity:0;transform:translateY(8px)}${p}%,${c}%{opacity:1;transform:translateY(0)}${e}%,100%{opacity:0;transform:translateY(8px)}`;
      case "drop":
        return `0%,${a}%{opacity:0;transform:translateY(-70px)}${mid}%{opacity:1;transform:translateY(3px)}${p}%,${c}%{opacity:1;transform:translateY(0)}${e}%,100%{opacity:0;transform:translateY(0)}`;
      case "flip":
        return `0%,${a}%{opacity:0;transform:scaleX(0)}${mid}%{opacity:1;transform:scaleX(-.4)}${p}%,${c}%{opacity:1;transform:scaleX(1)}${e}%,100%{opacity:0;transform:scaleX(0)}`;
      case "dim": {
        // aparece como gráfico de contribuição e apaga quando o nome acende
        const d1 = pct(1100);
        const d2 = pct(1700);
        return `0%,${a}%{opacity:0;transform:scale(.2)}${mid}%{opacity:1;transform:scale(1.1)}${p}%,${d1}%{opacity:1;transform:scale(1)}${d2}%,${c}%{opacity:.16;transform:scale(1)}${e}%,100%{opacity:0;transform:scale(.2)}`;
      }
      case "draw": {
        const d = pct(ms + 1900); // a linha leva ~1,9 s pra descer inteira
        return `0%,${a}%{stroke-dashoffset:1}${d}%,${c}%{stroke-dashoffset:0}${e}%,100%{stroke-dashoffset:1}`;
      }
      default:
        throw new Error("tipo de animação desconhecido: " + type);
    }
  }

  return {
    // Devolve o nome da classe pra usar no elemento (ex.: class="a p12").
    cls(type, ms, clearMs) {
      const q = Math.max(0, Math.round(ms / 50) * 50);
      const cq = clearMs === undefined ? undefined : Math.round(clearMs / 50) * 50;
      const name = `${type[0]}${type[1]}${q / 50}` + (cq === undefined ? "" : `_${cq / 50}`);
      if (!blocks.has(name)) {
        blocks.set(
          name,
          `@keyframes ${name}{${frames(type, q, cq)}}.${name}{animation:${name} ${cycle}ms ease-in-out infinite}`
        );
      }
      return `a ${name}`;
    },
    css() {
      return [...blocks.values()].join("");
    },
  };
}

// Monta o SVG final: fundo do cartão, borda, fonte, animações e o miolo.
// O "estado de repouso" (sem animação) é sempre o cartão pronto.
async function svgCard({ w, h, theme, body, anim, text, extraCSS = "" }) {
  const t = THEMES[theme];
  const font = await fontCSS(text);
  const css =
    font +
    `text{font-family:'JBM',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}` +
    `.a{transform-box:fill-box;transform-origin:center}` +
    anim.css() +
    extraCSS +
    `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">` +
    `<style>${css}</style>` +
    `<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="16" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>` +
    body +
    `</svg>`
  );
}

// Título padrão no topo de cada cartão: "nome" em negrito + comando em cinza,
// com um quadradinho do acento na frente (tudo é quadrado aqui).
function titleBar(t, name, cmd, x = 32, y = 44) {
  const nameW = textWidth(name, 18);
  return (
    `<rect x="${x}" y="${y - 13}" width="12" height="12" rx="2.5" fill="${t.levels[3]}"/>` +
    `<text x="${x + 22}" y="${y}" font-size="18" font-weight="700" fill="${t.text}">${esc(name)}</text>` +
    (cmd
      ? `<text x="${x + 22 + nameW + 14}" y="${y}" font-size="15" fill="${t.muted}">${esc(cmd)}</text>`
      : "")
  );
}

// Selo "Sample data" no canto de cima à direita (só quando não há dados reais).
function sampleBadge(t, w) {
  const label = "Sample data";
  const bw = textWidth(label, 12) + 20;
  return (
    `<rect x="${w - 24 - bw}" y="24" width="${bw}" height="24" rx="6" fill="none" stroke="${t.levels[3]}" stroke-width="1.2"/>` +
    `<text x="${w - 24 - bw / 2}" y="40" font-size="12" text-anchor="middle" fill="${t.levels[3]}">${label}</text>`
  );
}

// ---------------------------------------------------------------------------
// 6) ÍCONES
// ---------------------------------------------------------------------------
// Logos vêm do simple-icons (por slug). Quando a marca não está lá (dbt,
// AWS, Power BI, Iceberg, LinkedIn, ...), desenha um ícone simples de linha.
const ICONS_BY_SLUG = {};
for (const icon of Object.values(simpleIcons)) if (icon && icon.slug) ICONS_BY_SLUG[icon.slug] = icon;

// Ícones de linha desenhados à mão numa caixa 24x24 (traço, sem preenchimento).
const LINE_ICONS = {
  database:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  cloud: '<path d="M7 19h10a5 5 0 0 0 .6-9.96A7 7 0 0 0 4.3 11.2 4 4 0 0 0 7 19z"/>',
  chart: '<rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/>',
  code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6"/>',
  layers: '<path d="M12 3 2 8l10 5 10-5-10-5z"/><path d="m2 13 10 5 10-5"/><path d="m2 18 10 5 10-5" opacity=".6"/>',
  iceberg: '<path d="M2 12h20" opacity=".6"/><path d="M8 12 11 5l2 3 2-2 3 6"/><path d="M5 12l3 8h8l3-8"/>',
  terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3M12 15h6"/>',
  linkedin:
    '<rect x="2" y="2" width="20" height="20" rx="4"/><path d="M7 10v7M7 7v.01M11 17v-7M11 13a3 3 0 0 1 6 0v4"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7"/>',
};

// Devolve o <g> do ícone já posicionado (x,y) e no tamanho pedido.
function iconSVG({ slug, line }, x, y, size, color) {
  const brand = slug && ICONS_BY_SLUG[slug];
  if (brand) {
    const s = size / 24;
    return `<g transform="translate(${n2(x)} ${n2(y)}) scale(${n2(s)})"><path d="${brand.path}" fill="${color}"/></g>`;
  }
  const s = size / 24;
  const shape = LINE_ICONS[line] || LINE_ICONS.terminal;
  return `<g transform="translate(${n2(x)} ${n2(y)}) scale(${n2(s)})" fill="none" stroke="${color}" stroke-width="${n2(2 / Math.max(s, 0.6) * s * 1.1)}" stroke-linecap="round" stroke-linejoin="round">${shape}</g>`;
}

// ---------------------------------------------------------------------------
// 7) FONTE DE PIXEL 5x7 (pro nome no header)
// ---------------------------------------------------------------------------
// Cada letra = 7 linhas de 5 colunas; "1" = quadrado aceso.
const PIXEL_FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
};

// ---------------------------------------------------------------------------
// 8) DADOS: reais (github.json) ou de exemplo
// ---------------------------------------------------------------------------
const config = JSON.parse(await readFile(join(HERE, "config.json"), "utf-8"));

let data = null;
if (existsSync(DATA_FILE)) {
  try {
    data = JSON.parse(await readFile(DATA_FILE, "utf-8"));
  } catch {
    data = null;
  }
}
const SAMPLE = !data; // true = sem números reais -> selo "Sample data"

// Dados de exemplo: só pra ver o visual antes do primeiro fetch.
// São claramente marcados como "Sample data" nos cartões.
function sampleData() {
  const rnd = seededRandom("sample:" + config.username);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  // começa num domingo, 52 semanas atrás (igual ao GitHub)
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364 - today.getUTCDay());
  const days = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const weekday = d.getUTCDay();
    const busy = weekday > 0 && weekday < 6 ? 0.72 : 0.3;
    const count = rnd() < busy ? Math.floor(rnd() * 9) + 1 : 0;
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  // garante uma sequência longa no meio do ano, pra mostrar o efeito
  for (let i = 150; i < 178; i++) days[i].count = Math.max(days[i].count, 2);
  return {
    stats: { commits: 412, prs: 23, issues: 9, stars: 31, repos: 26 },
    totalContributions: days.reduce((s, d) => s + d.count, 0),
    days,
    languages: {
      Python: 52000,
      "Jupyter Notebook": 31000,
      JavaScript: 14000,
      SQL: 9000,
      HTML: 7000,
      Shell: 2000,
    },
  };
}
const D = data || sampleData();

// Sequências (streaks): atual e a maior, com datas de início e fim.
function computeStreaks(days) {
  let longest = { len: 0, start: null, end: null, from: -1 };
  let run = 0;
  let runStart = 0;
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (run === 0) runStart = i;
      run++;
      if (run > longest.len)
        longest = { len: run, start: days[runStart].date, end: d.date, from: runStart };
    } else run = 0;
  });
  // atual: conta de trás pra frente; se hoje ainda está zerado, começa ontem
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let end = i;
  while (i >= 0 && days[i].count > 0) i--;
  const current =
    end > i
      ? { len: end - i, start: days[i + 1].date, end: days[end].date }
      : { len: 0, start: null, end: null };
  return { longest, current };
}

// ---------------------------------------------------------------------------
// 9) OS CARTÕES
// ---------------------------------------------------------------------------
// Cada função recebe o tema ("light"/"dark") e devolve o SVG pronto.

// ----- 9.1 HEADER (1280x420): rosto em grade 40x40 + nome em fonte de pixel
async function loadFaceGrid() {
  // Lê a foto, recorta (se config.photo.crop existir) e reduz pra 40x40.
  const file = join(HERE, config.photo?.file || "avatar.jpg");
  let img = sharp(file).rotate();
  const meta = await img.metadata();
  const crop = config.photo?.crop;
  if (crop) {
    img = img.extract({
      left: Math.round(crop.left * meta.width),
      top: Math.round(crop.top * meta.height),
      width: Math.round(crop.width * meta.width),
      height: Math.round(crop.height * meta.height),
    });
  }
  const { data: px } = await img
    .resize(40, 40, { fit: "cover", position: "centre" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const N = 40;
  const rgb = (i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  // Cor do fundo = média dos pixels da borda (o fundo liso e claro).
  const border = [];
  for (let k = 0; k < N; k++) border.push(k, (N - 1) * N + k, k * N, k * N + N - 1);
  const bg = [0, 1, 2].map((c) => border.reduce((s, i) => s + rgb(i)[c], 0) / border.length);
  const dist = (i) => Math.hypot(...rgb(i).map((v, c) => v - bg[c]));
  // "Inundação" a partir da borda: o que é parecido com o fundo E encosta na
  // borda vira quadrado vazio. Assim pele clara no meio do rosto não some.
  const empty = new Uint8Array(N * N);
  const stack = border.filter((i) => dist(i) < 42);
  stack.forEach((i) => (empty[i] = 1));
  while (stack.length) {
    const i = stack.pop();
    const x = i % N;
    const y = Math.floor(i / N);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      if (!empty[j] && dist(j) < 42) {
        empty[j] = 1;
        stack.push(j);
      }
    }
  }
  // Brilho de cada pixel do rosto, esticado pro contraste ficar bom.
  const lum = [];
  for (let i = 0; i < N * N; i++) {
    const [r, g, b] = rgb(i);
    lum.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }
  const faceLum = lum.filter((_, i) => !empty[i]).sort((a, b) => a - b);
  const lo = faceLum[Math.floor(faceLum.length * 0.03)] ?? 0;
  const hi = faceLum[Math.floor(faceLum.length * 0.97)] ?? 255;
  return lum.map((v, i) => (empty[i] ? null : Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)))));
}
const FACE = await loadFaceGrid();

async function headerCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const shades = ramp7(t);
  const W = FULL;
  const H = 420;
  let body = "";

  // Rosto: 40x40 quadrados. Claro: pele clara = tom claro, cabelo = escuro.
  // Escuro: invertido (pele acesa, cabelo apagado) — sempre lê como rosto.
  const cell = 9;
  const sq = 7.4;
  const ox = 48;
  const oy = 30;
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const v = FACE[y * 40 + x];
      const fill =
        v === null ? t.levels[0] : shades[Math.round((theme === "light" ? 1 - v : v) * 6)];
      // onda saindo do centro do rosto
      const delay = Math.hypot(x - 20, y - 18) * 42;
      body += `<rect class="${anim.cls("pop", delay)}" x="${ox + x * cell}" y="${oy + y * cell}" width="${sq}" height="${sq}" rx="1.6" fill="${fill}"/>`;
    }
  }

  // Nome: grade que começa como gráfico de contribuição aleatório; depois as
  // casas do nome acendem da esquerda pra direita e uma luz passa por cima.
  const name = (config.name || "").toUpperCase().slice(0, 8);
  const letters = [...name].map((ch) => PIXEL_FONT[ch] || PIXEL_FONT[" "]);
  const nameCols = letters.length * 6 - 1;
  const cols = Math.max(44, nameCols + 4);
  const rows = 11;
  const ncell = Math.min(17, (W - 470 - 40) / cols);
  const nsq = ncell * 0.78;
  const gx = 470;
  const gy = 52;
  const startCol = Math.floor((cols - nameCols) / 2);
  const lit = new Set();
  letters.forEach((g, li) => {
    g.forEach((row, ry) =>
      [...row].forEach((bit, rx) => {
        if (bit === "1") lit.add(`${startCol + li * 6 + rx},${2 + ry}`);
      })
    );
  });
  const rnd = seededRandom("header:" + config.username);
  let nameSquares = "";
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = n2(gx + c * ncell);
      const y = n2(gy + r * ncell);
      const level = Math.floor(rnd() * 5);
      // fundo: gráfico aleatório (apaga até 16% quando o nome acende)
      body += `<rect class="${anim.cls("dim", c * 14 + r * 10)}" style="opacity:.16" x="${x}" y="${y}" width="${n2(nsq)}" height="${n2(nsq)}" rx="2" fill="${t.levels[level]}"/>`;
      if (lit.has(`${c},${r}`)) {
        nameSquares += `<rect class="${anim.cls("pop", 1300 + (c - startCol) * 42 + r * 8)}" x="${x}" y="${y}" width="${n2(nsq)}" height="${n2(nsq)}" rx="2" fill="${t.levels[theme === "light" ? 3 : 4]}"/>`;
      }
    }
  }
  body += nameSquares;

  // Luz suave que varre o nome (um degradê branco translúcido que passa).
  const sweepY = gy - 6;
  const sweepH = rows * ncell + 12;
  body +=
    `<defs><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/>` +
    `<stop offset=".5" stop-color="#fff" stop-opacity="${theme === "light" ? 0.55 : 0.35}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="nameclip"><rect x="${gx}" y="${sweepY}" width="${n2(cols * ncell)}" height="${n2(sweepH)}"/></clipPath></defs>` +
    `<g clip-path="url(#nameclip)"><rect class="sweep" x="${gx - 200}" y="${sweepY}" width="180" height="${n2(sweepH)}" fill="url(#sw)"/></g>`;
  // a luz passa logo depois que o nome terminou de acender (~3 s a 4,2 s)
  const sp = (ms) => n2((ms / CYCLE) * 100);
  const sweepCSS =
    `.sweep{opacity:0;animation:sweep ${CYCLE}ms linear infinite}` +
    `@keyframes sweep{0%,${sp(3000)}%{opacity:0;transform:translateX(0)}${sp(3150)}%{opacity:1}${sp(4050)}%{opacity:1}${sp(4200)}%,100%{opacity:0;transform:translateX(${n2(cols * ncell + 220)}px)}}`;

  // Cargo e cidade embaixo do nome.
  const role = config.role || "";
  const loc = config.location || "";
  const ty = gy + rows * ncell + 62;
  body += `<g class="${anim.cls("fade", 2600)}"><text x="${gx}" y="${n2(ty)}" font-size="28" font-weight="700" fill="${t.text}">${esc(role)}</text></g>`;
  body +=
    `<g class="${anim.cls("fade", 2800)}"><rect x="${gx}" y="${n2(ty + 30)}" width="12" height="12" rx="2.5" fill="${t.levels[3]}"/>` +
    `<text x="${gx + 22}" y="${n2(ty + 42)}" font-size="20" fill="${t.muted}">${esc(loc)}</text></g>`;

  return svgCard({ w: W, h: H, theme, body, anim, text: role + loc, extraCSS: sweepCSS });
}

// ----- 9.2 ABOUT: painel git log --graph
async function aboutCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const items = config.about || [];
  const top = 92;
  const step = 54;
  const H = top + Math.max(0, items.length - 1) * step + 52;
  const W = FULL;
  const gx = 52; // x do "galho"
  let body = titleBar(t, "about", "git log --graph --oneline");
  let text = "aboutgit log --graph --oneline(HEAD -> main)";

  // Galho vertical que desce conforme os commits aparecem.
  if (items.length > 1) {
    body += `<path class="${anim.cls("draw", 200)}" d="M${gx} ${top} V${top + (items.length - 1) * step}" pathLength="1" stroke-dasharray="1" stroke="${t.levels[2]}" stroke-width="3" stroke-linecap="round"/>`;
  }
  items.forEach((it, i) => {
    const y = top + i * step;
    const d = 200 + i * 520;
    const hash = shortHash(it.message);
    const head = i === 0 ? "(HEAD -> main) " : "";
    text += hash + it.message + it.date;
    // nó quadrado no galho
    body += `<rect class="${anim.cls("pop", d)}" x="${gx - 9}" y="${y - 9}" width="18" height="18" rx="4" fill="${i === 0 ? t.levels[4] : t.levels[3]}" stroke="${t.card}" stroke-width="3"/>`;
    // linha do commit: hash, (HEAD -> main), mensagem ... data
    const x0 = gx + 30;
    const hashW = textWidth(hash + " ", 18);
    const headW = textWidth(head, 18);
    body +=
      `<g class="${anim.cls("fade", d + 120)}">` +
      `<text x="${x0}" y="${y + 6}" font-size="18" font-weight="700" fill="${t.levels[3]}">${hash}</text>` +
      (head
        ? `<text x="${x0 + hashW}" y="${y + 6}" font-size="18" font-weight="700" fill="${t.levels[theme === "light" ? 4 : 4]}">${esc(head)}</text>`
        : "") +
      `<text x="${x0 + hashW + headW}" y="${y + 6}" font-size="18" fill="${t.text}">${esc(it.message)}</text>` +
      `<text x="${W - 36}" y="${y + 6}" font-size="16" text-anchor="end" fill="${t.muted}">${esc(it.date)}</text>` +
      `</g>`;
  });
  return svgCard({ w: W, h: H, theme, body, anim, text });
}

// ----- 9.3 STACK: cartão de VÁRIAS FACES que vira sozinho
// Face 1 = engenharia de dados (a área atuante); as outras = o resto.
// Cada face tem até 16 ferramentas (8 por linha): os tiles viram um a um,
// a face fica parada no máximo STACK_HOLD (1 s), limpa e entra a próxima.
// Cada face dura só o necessário (face com menos tiles passa mais rápido).
// Sem animação (prefers-reduced-motion) mostra só a face 1, parada.
function stackFaces() {
  const st = config.stack || [];
  // aceita o formato antigo (lista simples) como uma face só
  if (st.length && !st[0].items) return [{ title: "stack", items: st }];
  return st;
}
const STACK_HOLD = 1000; // ms parado com a face pronta (máximo 1 s)
const STACK_STEP = 150; // ms entre um tile e o próximo
// Linha do tempo das faces: quando cada uma começa, quando começa a limpar,
// e a duração total do loop (soma das faces).
function stackTimeline(faces) {
  let t = 0;
  const out = faces.map((face) => {
    const n = Math.min(16, face.items.length);
    const builtAt = 150 + (n - 1) * STACK_STEP + POP; // último tile assentou
    const clearAt = builtAt + STACK_HOLD; // fica parada no máximo 1 s
    const length = clearAt + (n - 1) * 30 + 320 + 120; // limpa em onda + respiro
    const slot = { start: t, clearAt: t + clearAt };
    t += length;
    return slot;
  });
  return { slots: out, total: t };
}
async function stackCard(theme) {
  const t = THEMES[theme];
  const faces = stackFaces();
  const timeline = stackTimeline(faces);
  const anim = makeAnimator(timeline.total);
  const W = FULL;
  const perRow = 8;
  const gap = 16;
  const pad = 32;
  const tile = (W - pad * 2 - gap * (perRow - 1)) / perRow;
  const top = 72;
  const maxItems = Math.max(...faces.map((f) => Math.min(16, f.items.length)));
  const rowsN = Math.ceil(maxItems / perRow);
  const H = top + rowsN * tile + (rowsN - 1) * gap + 32;
  const iconColor = theme === "light" ? t.levels[3] : t.levels[4];
  let body = titleBar(t, "stack", "ls ~/stack --área-atuante");
  let text = "stackls ~/stack --área-atuante/";
  let hideCSS = "";
  faces.forEach((face, f) => {
    const start = timeline.slots[f].start; // quando essa face começa
    const tools = face.items.slice(0, 16);
    const faceClear = (i) => timeline.slots[f].clearAt + i * 30; // some em onda no fim da face
    let g = "";
    // nome da face no canto direito: "data engineering  1/3"
    const label = `${face.title}  ${f + 1}/${faces.length}`;
    text += label;
    g += `<g class="${anim.cls("fade", start + 50, faceClear(0))}"><text x="${W - 32}" y="44" font-size="15" text-anchor="end" fill="${t.muted}">${esc(label)}</text></g>`;
    tools.forEach((tool, i) => {
      const x = pad + (i % perRow) * (tile + gap);
      const y = top + Math.floor(i / perRow) * (tile + gap);
      text += tool.name;
      const iconSize = 50;
      g +=
        `<g class="${anim.cls("flip", start + 150 + i * STACK_STEP, faceClear(i))}">` +
        `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(tile)}" height="${n2(tile)}" rx="14" fill="${t.levels[0]}" stroke="${t.border}" stroke-width="1.2"/>` +
        iconSVG({ slug: tool.icon, line: tool.line }, x + tile / 2 - iconSize / 2, y + 26, iconSize, iconColor) +
        `<text x="${n2(x + tile / 2)}" y="${n2(y + tile - 22)}" font-size="15" text-anchor="middle" fill="${t.text}">${esc(tool.name)}</text>` +
        `</g>`;
    });
    body += `<g class="face${f}">${g}</g>`;
    if (f > 0) hideCSS += `.face${f}`;
    if (f > 0 && f < faces.length - 1) hideCSS += ",";
  });
  // sem animação: só a face 1 aparece (as outras ficam escondidas)
  const extraCSS = hideCSS ? `@media (prefers-reduced-motion:reduce){${hideCSS}{display:none}}` : "";
  return svgCard({ w: W, h: H, theme, body, anim, text, extraCSS });
}

// ----- 9.4 STATS (meio cartão): torres de blocos em escala logarítmica
async function statsCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = HALF;
  const H = 360;
  const s = D.stats;
  const items = [
    ["commits", s.commits],
    ["PRs", s.prs],
    ["issues", s.issues],
    ["stars", s.stars],
    ["repos", s.repos],
  ];
  const MAXB = 9; // altura máxima da torre, em blocos
  const max = Math.max(...items.map(([, v]) => v), 1);
  // escala log: números pequenos ainda aparecem com pelo menos 1 bloco
  const blocksFor = (v) =>
    v <= 0 ? 0 : max <= 1 ? 1 : Math.max(1, Math.round(1 + ((MAXB - 1) * Math.log10(v)) / Math.log10(max)));
  const b = 18;
  const g = 4;
  const colW = (W - 64) / items.length;
  const base = 306;
  let body = titleBar(t, "stats", "gh api user");
  if (SAMPLE) body += sampleBadge(t, W);
  let text = "statsgh api userSample data";
  items.forEach(([label, v], i) => {
    const n = blocksFor(v);
    const cx = 32 + colW * i + colW / 2;
    const x0 = cx - (3 * b + 2 * g) / 2;
    text += label + v.toLocaleString("en-US");
    // bloco "vazio" na base pra torre de 0 não sumir
    if (n === 0) {
      for (let k = 0; k < 3; k++)
        body += `<rect x="${n2(x0 + k * (b + g))}" y="${base - b}" width="${b}" height="${b}" rx="3" fill="${t.levels[0]}"/>`;
    }
    for (let r = 0; r < n; r++) {
      const level = Math.min(4, 2 + Math.floor((r / MAXB) * 3));
      for (let k = 0; k < 3; k++) {
        body += `<rect class="${anim.cls("drop", 150 + i * 260 + r * 90 + k * 20)}" x="${n2(x0 + k * (b + g))}" y="${base - (r + 1) * (b + g) + g}" width="${b}" height="${b}" rx="3" fill="${t.levels[level]}"/>`;
      }
    }
    const topY = base - Math.max(n, 1) * (b + g) - 10;
    const numDelay = 150 + i * 260 + n * 90 + 80;
    body += `<g class="${anim.cls("fade", numDelay)}"><text x="${n2(cx)}" y="${topY}" font-size="22" font-weight="700" text-anchor="middle" fill="${t.text}">${v.toLocaleString("en-US")}</text></g>`;
    body += `<text x="${n2(cx)}" y="${base + 30}" font-size="15" text-anchor="middle" fill="${t.muted}">${label}</text>`;
  });
  return svgCard({ w: W, h: H, theme, body, anim, text });
}

// ----- 9.5 LANGUAGES (meio cartão): grade 10x10, cada quadrado = 1%
async function languagesCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = HALF;
  const H = 360;
  const entries = Object.entries(D.languages || {}).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  // top 5 + "Other" com o resto
  let groups = entries.slice(0, 5).map(([k, v]) => [k, v]);
  const rest = entries.slice(5).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) groups.push(["Other", rest]);
  // maiores restos: os 100 quadrados fecham exatamente em 100
  const raw = groups.map(([k, v]) => [k, (v / total) * 100]);
  const squares = raw.map(([k, p]) => [k, Math.floor(p), p - Math.floor(p)]);
  let left = 100 - squares.reduce((s, [, f]) => s + f, 0);
  [...squares].sort((a, b) => b[2] - a[2]).forEach((sItem) => {
    if (left > 0) {
      sItem[1]++;
      left--;
    }
  });
  // uma cor por linguagem (do mais forte pro mais fraco); "Other" = nível 1
  const shades = ramp7(t);
  const palette = theme === "light" ? [shades[6], shades[4], shades[2], shades[5], shades[3]] : [shades[6], shades[3], shades[1], shades[5], shades[2]];
  const colorOf = (k, i) => (k === "Other" ? t.levels[1] : palette[i % palette.length]);

  let body = titleBar(t, "languages", "1 ■ = 1%");
  if (SAMPLE) body += sampleBadge(t, W);
  let text = "languages1 ■ = 1%Sample dataOther";
  const cell = 22;
  const sq = 19;
  const ox = 32;
  const oy = 78;
  let idx = 0;
  squares.forEach(([k, count], gi) => {
    for (let c = 0; c < count; c++, idx++) {
      const x = ox + (idx % 10) * cell;
      const y = oy + Math.floor(idx / 10) * cell;
      body += `<rect class="${anim.cls("pop", 150 + idx * 26)}" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${colorOf(k, gi)}"/>`;
    }
  });
  // legenda
  const lx = 290;
  squares.forEach(([k, count], gi) => {
    const y = oy + 8 + gi * 36;
    const label = k.length > 18 ? k.slice(0, 17) + "…" : k;
    text += label + count + "%";
    body +=
      `<g class="${anim.cls("fade", 300 + gi * 180)}">` +
      `<rect x="${lx}" y="${y}" width="16" height="16" rx="3.5" fill="${colorOf(k, gi)}"/>` +
      `<text x="${lx + 28}" y="${y + 13}" font-size="16" fill="${t.text}">${esc(label)}</text>` +
      `<text x="${W - 32}" y="${y + 13}" font-size="16" font-weight="700" text-anchor="end" fill="${t.muted}">${count}%</text>` +
      `</g>`;
  });
  return svgCard({ w: W, h: H, theme, body, anim, text });
}

// ----- 9.6 STREAK: ano inteiro + a maior sequência acendendo dia a dia
async function streakCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = FULL;
  const H = 272;
  const days = D.days;
  const { longest, current } = computeStreaks(days);
  // níveis 1-4 por quartis do maior valor (como o GitHub faz)
  const maxC = Math.max(...days.map((d) => d.count), 1);
  const levelOf = (c) => (c <= 0 ? 0 : Math.min(4, Math.ceil((c / maxC) * 4)));
  const firstDow = new Date(days[0].date + "T00:00:00Z").getUTCDay();
  const cell = 15;
  const sq = 12;
  const ox = 32;
  const oy = 96;
  let body = titleBar(t, "streak", "git log --since=1.year");
  if (SAMPLE) body += sampleBadge(t, W);
  let text = "streakgit log --since=1.yearSample datatotal contributionscurrent streaklongest streakdays–" + MONTHS.join("");

  // rótulos dos meses em cima
  let lastMonth = -1;
  days.forEach((d, i) => {
    const col = Math.floor((i + firstDow) / 7);
    const m = Number(d.date.slice(5, 7)) - 1;
    if (m !== lastMonth && (i + firstDow) % 7 === 0) {
      lastMonth = m;
      body += `<text x="${ox + col * cell}" y="${oy - 10}" font-size="12" fill="${t.muted}">${MONTHS[m]}</text>`;
    }
  });
  // o gráfico do ano, construindo em onda de coluna em coluna
  days.forEach((d, i) => {
    const pos = i + firstDow;
    const col = Math.floor(pos / 7);
    const row = pos % 7;
    body += `<rect class="${anim.cls("pop", 100 + col * 22 + row * 6)}" x="${ox + col * cell}" y="${oy + row * cell}" width="${sq}" height="${sq}" rx="2.5" fill="${t.levels[levelOf(d.count)]}"/>`;
  });
  // a maior sequência acende um dia de cada vez (contorno + cor cheia)
  if (longest.len > 0) {
    const stepMs = Math.min(90, 3200 / longest.len);
    for (let k = 0; k < longest.len; k++) {
      const pos = longest.from + k + firstDow;
      const col = Math.floor(pos / 7);
      const row = pos % 7;
      body += `<rect class="${anim.cls("pop", 1500 + k * stepMs)}" x="${ox + col * cell - 1}" y="${oy + row * cell - 1}" width="${sq + 2}" height="${sq + 2}" rx="3" fill="${t.levels[4]}" stroke="${t.text}" stroke-width="1.2"/>`;
    }
  }
  // painel da direita: total, atual e maior, com datas
  const px = 880;
  const range = (a, b) => (a ? `${fmtDate(a)} – ${fmtDate(b)}` : "—");
  const blocks = [
    ["total contributions", D.totalContributions.toLocaleString("en-US"), range(days[0].date, days[days.length - 1].date)],
    ["current streak", `${current.len} days`, range(current.start, current.end)],
    ["longest streak", `${longest.len} days`, range(longest.start, longest.end)],
  ];
  blocks.forEach(([label, value, sub], i) => {
    const y = 82 + i * 68;
    text += value + sub;
    body +=
      `<g class="${anim.cls("fade", 600 + i * 300)}">` +
      `<text x="${px}" y="${y}" font-size="13" fill="${t.muted}">${label}</text>` +
      `<text x="${px}" y="${y + 28}" font-size="26" font-weight="700" fill="${i === 2 ? t.levels[theme === "light" ? 3 : 4] : t.text}">${esc(value)}</text>` +
      `<text x="${W - 32}" y="${y + 28}" font-size="13" text-anchor="end" fill="${t.muted}">${esc(sub)}</text>` +
      `</g>`;
  });
  return svgCard({ w: W, h: H, theme, body, anim, text });
}

// ----- 9.7 PROJECTS: cartão de título + 4 cartões de meio tamanho
async function projectsHeadingCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = FULL;
  const H = 76;
  let body = titleBar(t, "projects", "gh repo list --pinned", 32, 46);
  // fileira de quadradinhos decorativa à direita
  for (let i = 0; i < 24; i++) {
    const level = 1 + ((i * 7) % 4);
    body += `<rect class="${anim.cls("pop", 100 + i * 45)}" x="${W - 32 - (24 - i) * 17}" y="29" width="13" height="13" rx="2.5" fill="${t.levels[level]}"/>`;
  }
  return svgCard({ w: W, h: H, theme, body, anim, text: "projectsgh repo list --pinned" });
}

// Quebra a descrição em até 2 linhas que caibam na largura.
function wrap(textIn, size, maxW, maxLines = 2) {
  const words = String(textIn).split(/\s+/);
  const lines = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    const next = cur ? cur + " " + w : w;
    if (textWidth(next, size) <= maxW) lines[lines.length - 1] = next;
    else if (lines.length < maxLines) lines.push(w);
    else {
      lines[lines.length - 1] = cur.replace(/.?$/, "…");
      break;
    }
  }
  return lines;
}

async function projectCard(theme, p, index) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = HALF;
  const H = 210;
  let body = "";
  let text = p.name + p.description + p.language + (p.tags || []).join("");
  // nome com quadradinho na frente
  body +=
    `<g class="${anim.cls("fade", 100)}">` +
    `<rect x="32" y="35" width="14" height="14" rx="3" fill="${t.levels[3]}"/>` +
    `<text x="56" y="48" font-size="21" font-weight="700" fill="${t.text}">${esc(p.name)}</text></g>`;
  // mini grade de quadrados no canto (cada projeto tem o seu desenho)
  const rnd = seededRandom("proj:" + p.name);
  for (let c = 0; c < 6; c++)
    for (let r = 0; r < 3; r++) {
      const level = 1 + Math.floor(rnd() * 4);
      body += `<rect class="${anim.cls("pop", 200 + c * 60 + r * 30)}" x="${W - 32 - (6 - c) * 13}" y="${30 + r * 13}" width="10" height="10" rx="2" fill="${t.levels[level]}"/>`;
    }
  // descrição em até 2 linhas
  wrap(p.description, 15, W - 64).forEach((line, i) => {
    body += `<g class="${anim.cls("fade", 300 + i * 120)}"><text x="32" y="${86 + i * 24}" font-size="15" fill="${t.muted}">${esc(line)}</text></g>`;
  });
  // rodapé: ponto (quadrado) da linguagem + tags
  const fy = 170;
  let x = 32;
  body +=
    `<g class="${anim.cls("fade", 560)}">` +
    `<rect x="${x}" y="${fy - 11}" width="12" height="12" rx="6" fill="${t.levels[theme === "light" ? 3 : 4]}"/>` +
    `<text x="${x + 20}" y="${fy}" font-size="14" fill="${t.text}">${esc(p.language)}</text></g>`;
  x += 20 + textWidth(p.language, 14) + 18;
  (p.tags || []).slice(0, 3).forEach((tag, i) => {
    const tw = textWidth(tag, 13) + 18;
    if (x + tw > W - 32) return;
    body +=
      `<g class="${anim.cls("pop", 680 + i * 120)}">` +
      `<rect x="${n2(x)}" y="${fy - 17}" width="${n2(tw)}" height="24" rx="6" fill="${t.levels[0]}" stroke="${t.border}"/>` +
      `<text x="${n2(x + tw / 2)}" y="${fy}" font-size="13" text-anchor="middle" fill="${t.text}">${esc(tag)}</text></g>`;
    x += tw + 8;
  });
  return svgCard({ w: W, h: H, theme, body, anim, text });
}

// ----- 9.8 LINKS: 4 botões pequenos com logo
const LINKS = [
  { key: "instagram", label: "Instagram", icon: { slug: "instagram" } },
  { key: "github", label: "GitHub", icon: { slug: "github" } },
  { key: "linkedin", label: "LinkedIn", icon: { line: "linkedin" } },
  { key: "email", label: "Email", icon: { slug: "gmail" } },
];
async function linkCard(theme, link, i) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = 300;
  const H = 84;
  const color = theme === "light" ? t.levels[3] : t.levels[4];
  const labelW = textWidth(link.label, 20);
  const total = 32 + 14 + labelW;
  const x0 = (W - total) / 2;
  const body =
    `<g class="${anim.cls("pop", 150 + i * 160)}">` +
    iconSVG(link.icon, x0, H / 2 - 16, 32, color) +
    `</g>` +
    `<g class="${anim.cls("fade", 300 + i * 160)}"><text x="${n2(x0 + 46)}" y="${H / 2 + 7}" font-size="20" font-weight="700" fill="${t.text}">${esc(link.label)}</text></g>`;
  return svgCard({ w: W, h: H, theme, body, anim, text: link.label });
}

// ----- 9.9 FOOTER: git push, barra de quadrados enchendo, "Everything up-to-date"
async function footerCard(theme) {
  const t = THEMES[theme];
  const anim = makeAnimator();
  const W = FULL;
  const H = 200;
  const n = 48;
  const cell = (W - 64) / n;
  const sq = cell - 4;
  let body =
    `<g class="${anim.cls("fade", 100)}">` +
    `<text x="32" y="56" font-size="20" font-weight="700" fill="${t.levels[3]}">$</text>` +
    `<text x="56" y="56" font-size="20" fill="${t.text}">git push origin main</text></g>`;
  for (let i = 0; i < n; i++) {
    const x = n2(32 + i * cell);
    body += `<rect x="${x}" y="84" width="${n2(sq)}" height="${n2(sq)}" rx="3" fill="${t.levels[0]}"/>`;
    const level = 2 + Math.floor((i / n) * 3);
    body += `<rect class="${anim.cls("pop", 700 + i * 50)}" x="${x}" y="84" width="${n2(sq)}" height="${n2(sq)}" rx="3" fill="${t.levels[Math.min(4, level)]}"/>`;
  }
  body += `<g class="${anim.cls("fade", 700 + n * 50 + 200)}"><text x="32" y="${84 + sq + 46}" font-size="20" fill="${t.muted}">Everything up-to-date</text></g>`;
  return svgCard({ w: W, h: H, theme, body, anim, text: "$git push origin mainEverything up-to-date" });
}

// ---------------------------------------------------------------------------
// 10) ESCREVE OS ARQUIVOS
// ---------------------------------------------------------------------------
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Lista de todos os cartões: nome do arquivo + função que desenha.
const cards = [
  ["header", (th) => headerCard(th)],
  ["about", (th) => aboutCard(th)],
  ["stack", (th) => stackCard(th)],
  ["stats", (th) => statsCard(th)],
  ["languages", (th) => languagesCard(th)],
  ["streak", (th) => streakCard(th)],
  ["projects", (th) => projectsHeadingCard(th)],
  ...(config.projects || []).slice(0, 4).map((p, i) => [`project-${slug(p.name)}`, (th) => projectCard(th, p, i)]),
  ...LINKS.map((l, i) => [`link-${l.key}`, (th) => linkCard(th, l, i)]),
  ["footer", (th) => footerCard(th)],
];

// Limpa a pasta de cartões (pra não sobrar SVG velho) e escreve tudo de novo.
await rm(CARDS_DIR, { recursive: true, force: true });
await mkdir(CARDS_DIR, { recursive: true });
for (const [name, draw] of cards) {
  for (const theme of ["light", "dark"]) {
    await writeFile(join(CARDS_DIR, `${name}-${theme}.svg`), await draw(theme), "utf-8");
  }
}

// ---------------------------------------------------------------------------
// 11) README.md
// ---------------------------------------------------------------------------
// <picture> troca claro/escuro sozinho conforme o tema de quem está vendo.
// Larguras do modelo: inteiro 100%, pares (stats/languages e projetos) 49%,
// botões de link 23%. Toda imagem tem texto alternativo (alt).
const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
const linked = (href, inner) => `<a href="${esc(href)}">${inner}</a>`;

const s = D.stats;
const { longest, current } = computeStreaks(D.days);
const sampleNote = SAMPLE ? " (sample data)" : "";
const projects = (config.projects || []).slice(0, 4);
const linkHref = (l) => {
  const v = config.links?.[l.key] || "";
  return l.key === "email" && !v.startsWith("mailto:") ? `mailto:${v}` : v;
};

const readme = [
  `<!-- Este arquivo é gerado por profile/render.mjs. Não edite à mão: edite profile/config.json. -->`,
  ``,
  `<p align="center">`,
  pic("header", `${config.name} — ${config.role}, ${config.location}`, "100%"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("about", "git log: " + (config.about || []).map((a) => `${a.message} (${a.date})`).join("; "), "100%"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("stack", "Stack — " + stackFaces().map((f) => `${f.title}: ${f.items.map((x) => x.name).join(", ")}`).join(" | "), "100%"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("stats", `${s.commits} commits, ${s.prs} PRs, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos${sampleNote}`, "49%"),
  pic("languages", `Linguagens, cada quadrado é 1% do código${sampleNote}`, "49%"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("streak", `${D.totalContributions} contribuições no último ano, sequência atual de ${current.len} dias, maior sequência de ${longest.len} dias${sampleNote}`, "100%"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("projects", "Projetos", "100%"),
  `</p>`,
  ``,
  `<p align="center">`,
  projects.slice(0, 2).map((p) => linked(p.url, pic(`project-${slug(p.name)}`, `${p.name}: ${p.description}`, "49%"))).join("\n"),
  `</p>`,
  ``,
  `<p align="center">`,
  projects.slice(2, 4).map((p) => linked(p.url, pic(`project-${slug(p.name)}`, `${p.name}: ${p.description}`, "49%"))).join("\n"),
  `</p>`,
  ``,
  `<p align="center">`,
  LINKS.map((l) => linked(linkHref(l), pic(`link-${l.key}`, l.label, "23%"))).join("\n"),
  `</p>`,
  ``,
  `<p align="center">`,
  pic("footer", "git push origin main — Everything up-to-date", "100%"),
  `</p>`,
  ``,
].join("\n");

await writeFile(join(ROOT, "README.md"), readme, "utf-8");

const files = await readdir(CARDS_DIR);
console.log(`[render] OK — ${files.length} SVGs em profile/cards/ e README.md reescrito.${SAMPLE ? " (dados de EXEMPLO: rode o fetch.mjs com GITHUB_TOKEN pra números reais)" : ""}`);
