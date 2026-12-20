<!--
O banner tambem e um SVG animado (igual a todos os outros cartoes abaixo),
nao mais um PNG estatico -- o retrato e o nome "REYNAS" sao desenhados em
quadrados que builds/holds/clears/rebuild em loop pra sempre. Gerado pelo
make_banner_svg.py (fora do pipeline do Node porque usa rembg/OpenCV pra
recortar o retrato -- so precisa rodar de novo se a foto mudar).
-->

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
  <img src="assets/banner-light.svg" alt="Reynas — Engenheiro de Dados @ Xerlock Smart Gov, Recife, Brasil" width="100%" />
</picture>

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&pause=1000&color=FF2B2E&center=true&vCenter=true&width=600&lines=Bem-vindo+ao+meu+universo+de+c%C3%B3digo;Engenheiro+de+Dados+%40+Xerlock+Smart+Gov;Lakehouse+%2B+IA+%2B+Automa%C3%A7%C3%A3o;Sempre+aprendendo+algo+novo" alt="Typing SVG" />

</div>

## 📜 about `git log --graph`

<!--
Esse cartão (igual aos de stats/streak/stack abaixo) é um SVG animado gerado
pelo scripts/generate-readme-assets.mjs — a trajetória profissional desenhada
como um git log de verdade, com os nós em loop (aparecem, ficam, somem,
aparecem de novo). Pra corrigir um fato, edite o array ABOUT_LOG no script.
-->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/about-dark.svg" />
  <img src="assets/about-light.svg" alt="trajetória: Engenheiro de Dados na Xerlock Smart Gov (atual) -> freelancer em dev web e automação (RadixG Tech) -> estagiário de Data Science na ATI-PE -> QA + Machine Learning na Stringhini Varejo -> formado em Sistemas de Informação (UNINASSAU) -> início em Recife" width="100%" />
</picture>

## 🛠️ stack `ls ~/stack --área-atuante`

<!--
Cartão de 2 faces que vira sozinho sem parar: a frente mostra a stack da
minha área (engenharia de dados), o verso mostra o resto que também uso.
Nada da lista antiga foi removido — só reorganizado em 2 telas.
-->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stack-dark.svg" />
  <img src="assets/stack-light.svg" alt="engenharia de dados: Python, SQL, PostgreSQL, dbt, DuckDB, Spark, Trino, Iceberg, SeaweedFS, AWS, Power BI, Docker, Git, Jupyter — e, no verso do cartão: JavaScript, TypeScript, Java, React, Node.js, Express, Flask, FastAPI, PHP, MySQL, MongoDB, Figma, Vite, Tailwind, Supabase, GitHub, VS Code, LangChain, n8n, Obsidian, Chart.js" width="100%" />
</picture>

## 📊 stats & 🗂️ languages & 🔥 streak

<!--
Esses três cartões são gerados sozinhos pelo GitHub Actions
(.github/workflows/update-readme-assets.yml), puxando meus dados REAIS do
GitHub todo dia -- não são imagens estáticas. Ver README-ASSETS-SETUP.md pra
configurar o token na primeira vez. O <picture> troca a versão escura/clara
sozinho conforme o tema do GitHub de quem está vendo. O cartão "languages"
(grade 10x10 = 100 quadrados, cada um 1% do código) era antes um mosaico
pequeno espremido dentro do "stats" -- virou cartão próprio pra bater com o
prompt original (Neev) de forma exata.
-->

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-dark.svg" />
  <img src="assets/stats-light.svg" alt="GitHub stats" width="100%" />
</picture>

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/languages-dark.svg" />
  <img src="assets/languages-light.svg" alt="Linguagens de código, 1 quadrado = 1%" width="100%" />
</picture>

</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/streak-dark.svg" />
  <img src="assets/streak-light.svg" alt="GitHub streak" width="100%" />
</picture>

## 🚀 projects `gh repo list --pinned`

<!--
Cada projeto é 1 arquivo SVG próprio (igual aos ícones de contato lá
embaixo) -- nome, descrição e linguagem vêm direto da API do GitHub (puxados
pelo mesmo generate-readme-assets.mjs), só as tags são escritas à mão aqui no
script. Um <a> por fora de cada <picture>, porque um SVG carregado como
imagem não deixa nada clicável por dentro.
-->

<table>
<tr>
<td width="50%" valign="top">

<a href="https://github.com/Reinaldo-rNeto/Churn_Preditivo_ATI"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/project-churn-preditivo-ati-dark.svg" /><img src="assets/project-churn-preditivo-ati-light.svg" alt="Churn_Preditivo_ATI" width="100%" /></picture></a>

</td>
<td width="50%" valign="top">

<a href="https://github.com/Reinaldo-rNeto/Hipotese_Churn"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/project-hipotese-churn-dark.svg" /><img src="assets/project-hipotese-churn-light.svg" alt="Hipotese_Churn" width="100%" /></picture></a>

</td>
</tr>
<tr>
<td width="50%" valign="top">

<a href="https://github.com/Reinaldo-rNeto/Jarvis"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/project-jarvis-dark.svg" /><img src="assets/project-jarvis-light.svg" alt="Jarvis" width="100%" /></picture></a>

</td>
<td width="50%" valign="top">

<a href="https://github.com/TacitoF/Finlu"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/project-finlu-dark.svg" /><img src="assets/project-finlu-light.svg" alt="Finlu" width="100%" /></picture></a>

</td>
</tr>
<tr>
<td width="50%" valign="top">

<a href="https://github.com/Reinaldo-rNeto/Reinaldo-rNeto"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/project-reinaldo-rneto-dark.svg" /><img src="assets/project-reinaldo-rneto-light.svg" alt="Reinaldo-rNeto" width="100%" /></picture></a>

</td>
<td width="50%" valign="top">

**📁 Hubbi** `Governo de PE`

PWA hub mobile-first para aplicações web do Governo de Pernambuco (sem repositório público — por isso não vira cartão animado, pra não inventar dado nenhum).

🔴 Vite · React · TypeScript

</td>
</tr>
</table>

### Mais projetos profissionais — ATI-PE (Governo de Pernambuco)

*Ferramentas internas em produção/desenvolvimento na Agência Estadual de Tecnologia da Informação — código proprietário do Governo de PE, sem repositório público.*

| Projeto | Descrição | Stack |
|---|---|---|
| 📧 AutoMail | App desktop para disparo em massa de e-mails, com roteamento automático institucional/externo | Python, CustomTkinter, smtplib |
| 🤖 Extrator de Dados IA | Extração estruturada de dados (PDF, imagem, URL) com LLM, OCR e web scraping, exportável em CSV/Excel | Python, Streamlit, Groq (Llama 3.3), Playwright |
| 📋 Extrator ClickUp | Extração completa de workspace ClickUp (tarefas, anexos, metadados) para PDF/Excel/BI | Python, CustomTkinter, ClickUp API |
| 🔄 RedmineHG / RedmineJKS | Importação ClickUp → Redmine e robô de relatórios automatizados (planilhas, PDFs executivos, e-mail agendado) | Python, Flask, Redmine API, xhtml2pdf |
| 📊 PBIRS Gestores | Dashboard Power BI para gestores setoriais, publicado no Power BI Report Server | Power BI Desktop, PBIRS |
| 🔐 PBIRS Manager | Extensão de navegador para gestão de permissões de usuários no Power BI Report Server via API REST | Chrome Extension (Manifest V3), REST API |
| ⚖️ Detetive | API que analisa termos de serviço em busca de cláusulas abusivas ou suspeitas | Python, FastAPI |
| 🛡️ Scanner | App + API de verificação de desinformação — links suspeitos, fake news e deepfakes | React Native (Expo), Node.js, Express |

## 💼 Experiência & 🎓 Formação

**Xerlock Smart Gov** · Engenheiro de Dados · nov/2026 – atualmente
Pipelines e rotinas de engenharia de dados (extração, tratamento, carga e qualidade) nas plataformas de Governo de Pernambuco operadas pela Xerlock — BigDataPE e Power BI Report Server (PBIRS) — com lakehouse em Trino, Spark, Iceberg e SeaweedFS, modelagem com dbt.

**ATI-PE — Agência Estadual de Tecnologia da Informação** · Estagiário de Data Science · out/2025 – out/2026
Modelagem preditiva e testes de hipótese, automação de processos com IA/OCR/web scraping, dashboards de BI no PBIRS, sistemas web e APIs REST — em paralelo com o freelancer em desenvolvimento web e automação de processos (RadixG Tech).

**Stringhini Varejo LTDA** · QA & Machine Learning · ago/2024 – ago/2025
Testes de homologação de sistemas (Involves Eye3) e tratamento/análise de dados com Machine Learning.

**Formação:** Bacharelado em Sistemas de Informação — UNINASSAU, formado em 2026. Cursos: Power BI para Business Intelligence e Data Science, Fundamentos de Engenharia de Dados, Fundamentos de Data Science & IA *(Data Science Academy)*, Bootcamp AWS – Cloud Amazon Web Services (DIO, 73h), Google AI Essentials, Cibersegurança e Machine Learning for Data Science (IBM SkillsBuild), Dados com Python & IA (DIO), dbt Fundamentals *(dbt Labs, em andamento)* e a trilha Claude Academy (Claude 101, Claude Code 101/in Action, Claude Platform 101, AI Fluency).

## 📡 contato

<!--
3 arquivos separados (um por rede), nao 1 SVG so com os 3 -- um link <a>
DENTRO de um SVG carregado via <picture>/<img> nao fica clicavel (o
navegador trata o SVG como imagem pura). Por isso cada icone e envolvido
aqui por fora, num <a href="..."> do proprio README.
-->

<div align="center">

<a href="https://github.com/Reinaldo-rNeto"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/contact-github-dark.svg" /><img src="assets/contact-github-light.svg" alt="GitHub" /></picture></a>
<a href="https://www.linkedin.com/in/reinaldo-rodrigues-49b850225"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/contact-linkedin-dark.svg" /><img src="assets/contact-linkedin-light.svg" alt="LinkedIn" /></picture></a>
<a href="mailto:reinaldo.rneto941@gmail.com"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/contact-email-dark.svg" /><img src="assets/contact-email-light.svg" alt="E-mail" /></picture></a>

</div>

<!--
Rodape animado no estilo do video de referencia: "$ git push origin main" +
barra de progresso feita de quadrados que enche e esvazia pra sempre.
Substitui o antigo banner_footer.png estatico.
-->

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/footer-dark.svg" />
  <img src="assets/footer-light.svg" alt="$ git push origin main — Writing objects: 100% (2,400/2,400), done." width="100%" />
</picture>

</div>
