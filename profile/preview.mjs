// =============================================================================
// profile/preview.mjs — PRÉVIA LOCAL (claro e escuro, na largura do README)
// =============================================================================
//
// O que faz:
//   Sobe um servidorzinho local e abre uma página que mostra o README do
//   jeitinho que o GitHub vai mostrar: os mesmos cartões, nas mesmas larguras
//   (100%, 49% e 23%), lado a lado no tema CLARO e no tema ESCURO.
//
// Como usar:
//   1) node profile/render.mjs      (desenha os cartões)
//   2) node profile/preview.mjs     (sobe a prévia)
//   3) abra http://localhost:4173 no navegador
//   Ctrl+C no terminal pra parar.
//
// Perguntas rápidas:
//   - "Por que não abrir o README.md direto?" -> o navegador não renderiza
//     Markdown, e o <picture> só escolhe UM tema. Aqui você vê os dois.
//   - "Por que 838px?" -> é mais ou menos a largura da coluna do README no
//     seu perfil do GitHub em tela de computador.
// =============================================================================

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PORT = Number(process.env.PORT || 4173);

// Monta a página a partir do README.md gerado: para cada tema, troca os
// <picture> por <img> apontando direto pro SVG daquele tema.
async function page() {
  const md = await readFile(join(ROOT, "README.md"), "utf-8");
  const forTheme = (theme) =>
    md
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<picture>[\s\S]*?<img src="profile\/cards\/([^"]+)-light\.svg" (alt="[^"]*") (width="[^"]*")><\/picture>/g,
        (_, name, alt, width) => `<img src="/profile/cards/${name}-${theme}.svg" ${alt} ${width}>`);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prévia do README</title>
<style>
  body{margin:0;font-family:system-ui,sans-serif;background:#888;}
  .wrap{display:flex;flex-wrap:wrap;gap:24px;justify-content:center;padding:24px}
  .col{width:838px;max-width:100%;padding:24px;border-radius:12px}
  .col h2{margin:0 0 12px;font-size:14px;font-weight:600}
  .light{background:#ffffff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}
  .col p{margin:0 0 8px;text-align:center;line-height:0}
  .col img{vertical-align:top}
</style></head><body><div class="wrap">
<div class="col light"><h2>GitHub claro</h2>${forTheme("light")}</div>
<div class="col dark"><h2>GitHub escuro</h2>${forTheme("dark")}</div>
</div></body></html>`;
}

const TYPES = { ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8", ".jpg": "image/jpeg" };

createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (url === "/" || url === "/index.html") {
      res.writeHead(200, { "Content-Type": TYPES[".html"] });
      return res.end(await page());
    }
    // só serve arquivos de dentro do repositório (nada de ../)
    const file = normalize(join(ROOT, url));
    if (!file.startsWith(ROOT)) throw new Error("fora do repositório");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("não encontrado");
  }
}).listen(PORT, () => console.log(`[preview] Abra http://localhost:${PORT}  (Ctrl+C pra parar)`));
