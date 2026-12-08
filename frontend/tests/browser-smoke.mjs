// Optional UI smoke test: uses existing Vite and a disposable Chromium profile.
// BROWSER_PATH can point to a local Chrome/Chromium executable. All API data is fictional.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { access, mkdtemp, readFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, extname } from "node:path";
import { spawn } from "node:child_process";
import { build } from "vite";

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const browserPaths = [process.env.BROWSER_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].filter(Boolean);
let executable;
for (const path of browserPaths) {
  try { await access(path); executable = path; break; } catch { /* Try the next local browser. */ }
}
assert.ok(executable, "Set BROWSER_PATH to an existing Chrome/Chromium executable.");

const temp = await mkdtemp(join(tmpdir(), "balance-ui-"));
assert.equal(dirname(resolve(temp)), resolve(tmpdir()));
const out = join(temp, "dist");
const profile = join(temp, "chrome-profile");
const now = new Date();
const year = now.getFullYear(), month = now.getMonth() + 1;
const period = `${year}-${String(month).padStart(2, "0")}`;
const fixture = { category: "Food", category_id: 7, person: " Alice ", payment: "Debito", bank: "Example", day: `${period}-05`, is_projected: false, tx_type: "normal", is_budget_eligible: true };
const rows = [
  { ...fixture, id: 1, value: -50, event: "Expense fixture" },
  { ...fixture, id: 2, value: 200, event: "Income fixture", day: `${period}-06` },
  { ...fixture, id: 3, value: -900, event: "Third party excluded", person: "Other", payment: "Credito", is_budget_eligible: false },
  { ...fixture, id: 4, value: -800, event: "Projected excluded", is_projected: true, is_budget_eligible: false },
  { ...fixture, id: 5, value: 100, event: "Special refund excluded", tx_type: "reembolso_debito", is_budget_eligible: false },
  { ...fixture, id: 6, value: -100, event: "Historical debit", person: "Ana", bank: "Old bank", day: `${year - 1}-01-10`, is_budget_eligible: false },
  { ...fixture, id: 7, value: -50, event: "Another debit", person: "Ana", category: "Other category", is_budget_eligible: false },
  { ...fixture, id: 8, value: 40, event: "Partial repayment", person: "Ana", is_budget_eligible: false },
  { ...fixture, id: 9, value: -80, event: "Independent debit", person: "Bruno", is_budget_eligible: false },
  { ...fixture, id: 10, value: 200, event: "Overpayment", person: "Overpaid", is_budget_eligible: false },
  { ...fixture, id: 11, value: 1000, event: "Credit refund cannot repay debit", person: "Ana", tx_type: "reembolso_credito", is_budget_eligible: false },
  { ...fixture, id: 12, value: 1000, event: "Other payment excluded", person: "Ana", tx_type: "reembolso_debito", payment: "Pix", is_budget_eligible: false },
];
const budgets = [7, 8].map((id, index) => ({ id: index + 1, category: { id, name: index ? "Empty" : "Food" }, year, month, amount: 500, planned: 500, actual: index ? 0 : -150, remaining: index ? 500 : 650, gross_actual: index ? 0 : 50, reimbursements: index ? 0 : 200, usage_percent: index ? 0 : -30, over_budget: false }));
const posts = [];
let failNext = null;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const reply = (data, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
    if (url.pathname === "/whoami") return reply({ owner: "Alice" });
    if (url.pathname === "/profile") return reply({ username: "Alice", initial_balance: 1000, banks: [{ id: 1, name: "Example", closing_day: 10, investments_only: false }] });
    if (url.pathname === "/transactions/options") return reply({ categories: ["Food", "Empty"], banks: ["Example"], people: ["Alice", "Other"], payment_methods: ["Credito", "Debito"] });
    if (url.pathname === "/transactions/reference-data") return reply({ categories: [{ id: 7, name: "Food" }, { id: 8, name: "Empty" }], banks: [], people: [], payment_methods: [] });
    if (url.pathname === "/budgets" || url.pathname === "/budgets/summary") return reply({ items: budgets });
    if (url.pathname === "/transactions" && req.method === "GET") return reply(rows);
    if (url.pathname === "/transactions" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const payload = JSON.parse(body);
      posts.push(payload);
      if (failNext === "network") return req.socket.destroy();
      const fail = failNext;
      failNext = null;
      if (fail === "api") return reply({ message: "Backend validation fixture" }, 400);
      await pause(200);
      const id = rows.length + 1;
      rows.push({ ...payload, id, category_id: null, is_budget_eligible: false, person: payload.person || "Alice" });
      return reply({ ids: [id], created: 1 }, 201);
    }
    const file = join(out, url.pathname.includes(".") ? url.pathname : "/index.html");
    const content = await readFile(file);
    res.writeHead(200, { "Content-Type": extname(file) === ".js" ? "application/javascript" : extname(file) === ".css" ? "text/css" : "text/html" });
    res.end(content);
  } catch { res.writeHead(500); res.end("Fixture error"); }
});

let browser, ws;
try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.VITE_API_URL = base;
  await build({ configLoader: "runner", build: { outDir: out } });
  await mkdir(profile);
  browser = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  let browserPort;
  for (let i = 0; i < 100; i++) {
    try { browserPort = Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; } catch { await pause(100); }
  }
  assert.ok(browserPort, "Chromium DevTools started");
  const targets = await (await fetch(`http://127.0.0.1:${browserPort}/json/list`)).json();
  ws = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((done, reject) => { ws.onopen = done; ws.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!pending.has(message.id)) return;
    const { done, reject } = pending.get(message.id);
    pending.delete(message.id);
    message.error ? reject(new Error(JSON.stringify(message.error))) : done(message.result);
  };
  const cdp = (method, params = {}) => new Promise((done, reject) => {
    const id = ++sequence;
    pending.set(id, { done, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  async function until(expression) {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await pause(100); }
    const message = await evaluate("document.querySelector('.swal2-html-container')?.textContent ?? document.body.innerText.slice(0, 200)");
    throw new Error(`Timeout: ${expression}; fixture UI: ${message}`);
  }
  const clickText = (text) => evaluate(`(()=>{const e=[...document.querySelectorAll('button,[role="tab"]')].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!e)throw Error('Button missing: '+${JSON.stringify(text)});e.click();})()`);
  const findInput = (label) => `[...document.querySelectorAll('input')].find(e=>document.querySelector('label[for="'+e.id+'"]')?.textContent.includes(${JSON.stringify(label)}))`;
  const fill = async (label, value) => {
    await evaluate(`(()=>{const e=${findInput(label)};if(!e)throw Error('Input missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await pause(40);
  };
  const inputValue = (label) => evaluate(`(${findInput(label)})?.value`);
  const selectFilter = async (label, value) => {
    await evaluate(`(()=>{const label=[...document.querySelectorAll('label')].filter(e=>e.textContent.trim()===${JSON.stringify(label)}).at(-1);const control=[...document.querySelectorAll('[role=combobox]')].find(e=>e.getAttribute('aria-labelledby')?.split(' ').includes(label.id));if(!control)throw Error('Filter missing');control.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));})()`);
    await until("Boolean(document.querySelector('[role=listbox]'))");
    await evaluate(`(()=>{const option=[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.trim()===${JSON.stringify(value)});if(!option)throw Error('Option missing');option.click();})()`);
    await until("!document.querySelector('[role=listbox]')");
  };
  const closeSwal = async () => { await evaluate("document.querySelector('.swal2-confirm').click()"); await until("!document.querySelector('.swal2-container')"); };
  const closeDetails = async () => { await clickText("Fechar"); await until("!document.querySelector('#budget-details-title')"); };
  const submit = async () => { await clickText("ADICIONAR"); await until("document.querySelector('button[type=submit]')?.textContent.trim()==='ADICIONAR'"); };
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: base });
  await until("Boolean(document.querySelector('input'))");
  await evaluate("localStorage.setItem('access_token','isolated-fixture-token')");
  await cdp("Page.navigate", { url: `${base}/cash-flow` });
  await until("document.body.textContent.includes('Saldo disponivel')");
  const debitSection = "document.querySelector('section[aria-label=\"A receber no débito\"]')";
  const creditCard = "[...document.querySelectorAll('.MuiCard-root')].find(e=>e.textContent.includes('Fatura selecionada'))";
  const creditLabels = () => evaluate(`[...(${creditCard}).querySelectorAll('.MuiChip-label')].slice(0,3).map(e=>e.textContent)`);
  const debitSnapshot = await evaluate(`(${debitSection}).textContent`);
  assert.match(debitSnapshot, /Total pendente:.*190,00/);
  assert.match(debitSnapshot, /Ana.*110,00/);
  assert.match(debitSnapshot, /Bruno.*80,00/);
  assert.deepEqual(await evaluate(`[...(${debitSection}).querySelectorAll('li .MuiListItemText-root')].map(e=>e.textContent)`), ["Ana", "Bruno"]);
  const originalCreditLabels = await creditLabels();
  await fill("De", `${period}-01`); await fill("Até", `${period}-28`);
  for (const [label, value] of [["Banco", "Example"], ["Categoria", "Food"], ["Pessoa", "Other"], ["Pagamento", "Credito"]]) await selectFilter(label, value);
  assert.equal(await evaluate(`(${debitSection}).textContent`), debitSnapshot);
  assert.deepEqual(await creditLabels(), originalCreditLabels);
  const debitCardBackground = await evaluate(`getComputedStyle((${debitSection}).closest('.MuiCard-root')).backgroundColor`);
  await evaluate("document.querySelector('[aria-label=\"Alternar tema claro/escuro\"]').click()");
  await until(`getComputedStyle((${debitSection}).closest('.MuiCard-root')).backgroundColor!==${JSON.stringify(debitCardBackground)}`);
  assert.equal(await evaluate(`(${debitSection}).textContent`), debitSnapshot);
  await evaluate("document.querySelector('[aria-label=\"Alternar tema claro/escuro\"]').click()");
  const settled = rows.filter((row) => [6, 7, 8, 9].includes(row.id));
  const originalValues = settled.map((row) => row.value);
  settled.forEach((row) => { row.value = 0; });
  await cdp("Page.navigate", { url: `${base}/cash-flow` });
  await until(`document.body.textContent.includes('Fatura selecionada')&&!(${debitSection})`);
  assert.equal(await evaluate(`(${creditCard}).querySelectorAll('.MuiDivider-root').length`), 1);
  assert.deepEqual(await creditLabels(), originalCreditLabels);
  settled.forEach((row, index) => { row.value = originalValues[index]; });
  await cdp("Page.navigate", { url: `${base}/cash-flow` });
  await until(`Boolean(${debitSection})`);
  assert.equal(await evaluate(`(${debitSection}).textContent`), debitSnapshot);
  console.log("PASS: debit receivables, historical debt, filters independent, unchanged credit, themes, hidden section/divider when settled");
  await fill("Evento", "Form fixture"); await fill("Dia", `${period}-07`); await fill("Valor (", "79,9.9");
  await clickText("ADICIONAR"); await until("document.querySelector('.swal2-title')?.textContent==='Valor inválido'");
  assert.equal(posts.length, 0); assert.equal(await inputValue("Valor ("), "79,9.9"); await closeSwal();
  await fill("Valor (", "-79,99"); failNext = "api"; await clickText("ADICIONAR");
  await until("document.querySelector('.swal2-html-container')?.textContent==='Backend validation fixture'");
  assert.equal(await inputValue("Valor ("), "-79,99"); assert.equal(await inputValue("Evento"), "Form fixture"); await closeSwal();
  failNext = "network"; await clickText("ADICIONAR");
  await until("document.querySelector('.swal2-html-container')?.textContent.includes('conexão')"); await closeSwal(); failNext = null;
  const before = posts.length;
  await evaluate("(()=>{const f=document.querySelector('form');f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()");
  await until("document.querySelector('button[type=submit]')?.textContent.trim()==='ADICIONAR'");
  assert.equal(posts.length, before + 1); assert.equal(posts.at(-1).value, -79.99); assert.equal(posts.at(-1).is_projected, false);
  assert.equal(await inputValue("Valor ("), ""); assert.equal(await inputValue("Evento"), ""); assert.equal(await inputValue("Dia"), `${period}-07`);
  console.log("PASS: cash-flow comma, API/network errors, preserved fields, duplicate guard, success reset");

  await cdp("Page.navigate", { url: `${base}/projection` });
  await until("Boolean(document.querySelector('button[aria-label^=\"Ver transações\"]'))");
  await cdp("Page.bringToFront");
  await evaluate("document.querySelector('button[aria-label^=\"Ver transações\"]').focus()");
  assert.equal(await evaluate("document.activeElement?.getAttribute('aria-label')?.startsWith('Ver transações')"), true);
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", unmodifiedText: "\r", windowsVirtualKeyCode: 13 });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await until("Boolean(document.querySelector('#budget-details-title'))");
  const detail = await evaluate("document.querySelector('[role=dialog]').textContent");
  assert.ok(detail.includes("Expense fixture") && detail.includes("Income fixture"));
  assert.ok(!detail.includes("Third party excluded") && !detail.includes("Projected excluded") && !detail.includes("Special refund excluded"));
  assert.match(detail, /Total líquido consumido:.*-R\$.*150/); assert.ok(detail.includes("2 transações"));
  assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=dialog] tbody tr')].map(r=>r.children[1].textContent)"), ["Income fixture", "Expense fixture"]);
  assert.equal(await evaluate("document.querySelectorAll('[role=dialog] button').length"), 1);
  const light = await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).backgroundColor");
  await closeDetails(); await evaluate("document.querySelector('[aria-label=\"Alternar tema claro/escuro\"]').click()");
  await evaluate("document.querySelector('button[aria-label^=\"Ver transações\"]').click()"); await until("Boolean(document.querySelector('#budget-details-title'))");
  const dark = await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).backgroundColor");
  assert.notEqual(light, dark);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true }); await pause(200);
  assert.ok(await evaluate("document.querySelector('[role=dialog]').getBoundingClientRect().width<=window.innerWidth"));
  await closeDetails();
  await evaluate("document.querySelector('button[aria-label^=\"Ver transações\"][aria-label*=Empty]').click()");
  await until("document.body.textContent.includes('Nenhuma transação compõe')"); await closeDetails();
  await clickText("Editar"); await until("Boolean([...document.querySelectorAll('[role=dialog]')].find(e=>e.textContent.includes('Editar orçamento')))");
  assert.equal(await evaluate("Boolean(document.querySelector('#budget-details-title'))"), false); await clickText("Cancelar");
  await until("!document.querySelector('[role=dialog]')");
  await clickText("Excluir"); await until("Boolean(document.querySelector('.swal2-title'))");
  assert.equal(await evaluate("Boolean(document.querySelector('#budget-details-title'))"), false);
  await evaluate("document.querySelector('.swal2-cancel').click()"); await until("!document.querySelector('.swal2-container')");
  console.log("PASS: budget keyboard, eligible rows, ordering, negative total, empty state, edit/delete, themes, mobile");

  await clickText("Contas previstas"); await until("Boolean(document.querySelector('form'))");
  await fill("Evento", "Projection fixture"); await fill("Dia", `${period}-07`); await fill("Valor (", "150,50"); await submit();
  assert.equal(posts.at(-1).value, 150.5); assert.equal(posts.at(-1).is_projected, true);
  await fill("Valor (", "-79.99"); await fill("Evento", "Projection dot"); await submit(); assert.equal(posts.at(-1).value, -79.99);
  console.log("PASS: projection positive comma and negative dot, projected status preserved");
  await cdp("Browser.close");
} finally {
  if (ws) ws.close();
  if (browser && !browser.killed) browser.kill();
  await new Promise((done) => server.close(done));
  for (let i = 0; i < 20; i++) {
    try { await rm(temp, { recursive: true, force: true }); break; }
    catch (error) { if (i === 19) throw error; await pause(200); }
  }
}
