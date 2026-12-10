// Abre a página de agendamento do Google de cada closer e lê os horários que
// ela oferece, para a Central comparar com a própria agenda.
// Roda na tarefa agendada do GitHub (.github/workflows/conferir-agendas.yml):
//   1. pede ao GitHub o token que identifica esta tarefa;
//   2. GET  /api/cron/paginas  -> período e links das páginas;
//   3. abre cada página num Chrome sem janela e guarda os horários que a
//      própria página recebe para mostrar na tela;
//   4. POST /api/cron/paginas  -> horários lidos (a Central compara e avisa).
// Teste local, sem falar com a Central:
//   node scripts/conferir-paginas.mjs --link <url> [--dias 14]
import puppeteer from "puppeteer-core";

const SITE = process.env.CENTRAL_SITE ?? "https://central-power.vercel.app";
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Todos os instantes (segundos, em texto) que aparecem na resposta da página.
function instantes(valor, lista = []) {
  if (typeof valor === "string" && /^\d{10}$/.test(valor)) lista.push(Number(valor));
  else if (Array.isArray(valor)) for (const v of valor) instantes(v, lista);
  return lista;
}

async function lerPagina(browser, link, de, ate) {
  const page = await browser.newPage();
  await page.emulateTimezone("America/Sao_Paulo");
  await page.setViewport({ width: 1600, height: 1100 });
  const horarios = new Set();
  let coberto = 0;
  let respostas = 0;
  page.on("response", async (r) => {
    if (!r.url().includes("ListAvailableSlots") || r.request().method() !== "POST") return;
    try {
      const corpo = JSON.parse(await r.text());
      const pedido = JSON.parse(r.request().postData() ?? "[]");
      const fim = Number(pedido?.[4]?.[1]?.[0] ?? 0);
      coberto = Math.max(coberto, fim * 1000);
      for (const s of instantes(corpo)) horarios.add(s * 1000);
      respostas++;
    } catch {
      // resposta que não é a lista de horários
    }
  });
  try {
    await page.goto(link, { waitUntil: "networkidle0", timeout: 60_000 });
    await espera(2000);
    // A página pede um mês por vez: avança até cobrir o período.
    for (let i = 0; i < 3 && coberto < ate; i++) {
      const antes = respostas;
      const clicou = await page.evaluate(() => {
        const b = document.querySelector('[aria-label="Próximo mês"],[aria-label="Next month"]');
        if (!b) return false;
        b.click();
        return true;
      });
      if (!clicou) break;
      for (let t = 0; t < 20 && respostas === antes; t++) await espera(500);
    }
    if (!respostas) throw new Error("A página abriu, mas não mostrou a lista de horários.");
    if (coberto < ate) throw new Error("Não consegui ler todos os dias da página.");
    const texto = await page.evaluate(() => document.body.innerText);
    const duracao = Number(texto.match(/(\d{2,3})\s*min/)?.[1] ?? 0) || null;
    const lista = [...horarios].filter((t) => t >= de && t < ate).sort((a, b) => a - b);
    return { horarios: lista.map((t) => new Date(t).toISOString()), duracao };
  } finally {
    await page.close();
  }
}

async function tokenDoGitHub() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const pedido = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !pedido) throw new Error("Sem token do GitHub (a tarefa precisa de permissions: id-token: write).");
  const r = await fetch(`${url}&audience=central-power`, { headers: { Authorization: `Bearer ${pedido}` } });
  if (!r.ok) throw new Error(`GitHub não deu o token: ${r.status}`);
  return (await r.json()).value;
}

const args = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--lang=pt-BR"] });
try {
  if (args[0] === "--link") {
    const dias = Number(args[args.indexOf("--dias") + 1] || 14);
    const de = Date.now();
    const r = await lerPagina(browser, args[1], de, de + dias * 86_400_000);
    console.log(`duração: ${r.duracao} min, ${r.horarios.length} horários`);
    for (const h of r.horarios)
      console.log(new Date(h).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));
  } else {
    const token = await tokenDoGitHub();
    const cab = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const pedido = await fetch(`${SITE}/api/cron/paginas`, { headers: cab });
    if (!pedido.ok) throw new Error(`A Central recusou o pedido: ${pedido.status}`);
    const { de, ate, paginas } = await pedido.json();
    const resultados = [];
    for (const p of paginas) {
      try {
        const r = await lerPagina(browser, p.link, new Date(de).getTime(), new Date(ate).getTime());
        console.log(`${p.nome}: ${r.horarios.length} horários, ${r.duracao ?? "?"} min`);
        resultados.push({ closer_id: p.closer_id, ...r });
      } catch (erro) {
        console.log(`${p.nome}: ERRO ${erro.message}`);
        resultados.push({ closer_id: p.closer_id, erro: erro.message });
      }
    }
    const envio = await fetch(`${SITE}/api/cron/paginas`, { method: "POST", headers: cab, body: JSON.stringify({ resultados }) });
    console.log("Central:", envio.status, await envio.text());
    if (!envio.ok) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
