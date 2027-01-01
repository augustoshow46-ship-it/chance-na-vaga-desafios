// Teste LOCAL da ETAPA 108 — TOTAL DO ARQUIVO VISÍVEL × CONSULTA
// TRAVADA (ordem do Augusto em 31 dez 2026, 23:47: "Pode contar e
// mostrar os 66 mil — só não permita consultar eles. Somente eu.
// Sábado a gente trava de novo.").
// O que este teste prova:
// (front) o quadrado ACD mostra o TOTAL (só a contagem): o elemento
//     #cont-importados dentro do botão, o rótulo "currículos
//     arquivados", o selo "🔧 em manutenção" e o preenchimento pelo
//     campo importados do resumoInicio (mostrarTotalArquivo).
// (a) recrutador comum: o resumoInicio DEVOLVE o total real da
//     coleção (contadores.importados = nº de importados semeados) —
//     é esse número que aparece no quadrado dele — mas a CONSULTA
//     segue 403 "em manutenção" (lista, texto e download), a busca
//     por nome NÃO traz nenhum registro do Arquivo e a resposta do
//     resumo NÃO vaza nome nem código IMP de ninguém (só o número).
// (b) Augusto SEM desbloquear a 2ª senha: o mesmo total no resumo,
//     a mesma consulta travada.
// (c) Augusto desbloqueado: consulta abre (lista 200 com os
//     registros) — "somente eu" segue valendo.
// A flag 'panel:acd:travado' NÃO é tocada por esta etapa.
// TUDO fictício. Rode: node test/teste-acd-total-visivel.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-acd-total';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

function pdfFake(linhas, numPaginas = 1) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  for (let i = 0; i < numPaginas; i++) kids.push(`${4 + i * 2} 0 R`);
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${numPaginas} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < numPaginas; i++) {
    const pageObj = 4 + i * 2;
    const contObj = 5 + i * 2;
    objs[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contObj} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    const c = i === 0 ? content : '';
    objs[contObj] = `<< /Length ${Buffer.byteLength(c, 'latin1')} >>\nstream\n${c}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const total = 3 + numPaginas * 2;
  for (let n = 1; n <= total; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}
const cvDe = (nome, cel) => [
  nome,
  `E-mail: ${nome.split(' ')[0].toLowerCase()}@teste.com`,
  `WhatsApp: ${cel}`,
  'Nascimento: 22/07/1985',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência como vendedor e representante comercial.',
];

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) { res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); return res.end('{"ok":true}'); }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.CONFIRM_WEBHOOK_URL = `${base}/fake-send`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const b64 = (buf) => buf.toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const ehManutencao = (r) => r.status === 403 && /manutenção/i.test(String((r.data && r.data.error) || ''));

// ---------- front: o quadrado MOSTRA o total (só a contagem) ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  const versao = JSON.parse(readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf-8'));
  const btn = (html.match(/<button class="inicio-contador importados"[\s\S]*?<\/button>/) || [''])[0];
  check('front: quadrado ACD com o total (id="cont-importados" dentro do botão)', btn.includes('id="cont-importados"'), btn.slice(0, 200));
  check('front: rótulo "currículos arquivados" junto do número', btn.includes('currículos arquivados'));
  check('front: selo "🔧 em manutenção" continua no quadrado', btn.includes('<span class="acd-manut">🔧 em manutenção</span>'));
  check('front: sigla ACD continua pequena e discreta', btn.includes('<span class="acd-sigla">ACD</span>'));
  check('front: total preenchido pelo resumoInicio (mostrarTotalArquivo)', html.includes("mostrarTotalArquivo(el('cont-importados'), c.importados);"));
  check('front: versão 94.9 (constante + versao.json)', html.includes("var VERSAO_PAINEL = '94.9'") && versao.versao === '94.9');
}

// ---------- seed + logins ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const identDe = (nome, cargo, cnpj) => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const lgDanilo = await login('danilo');
await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', cnpjTeste('445556660001')) });
const tokDanilo = lgDanilo.token;

const lgAugusto1 = await login('augusto');
await painel('saveIdentification', { token: lgAugusto1.token, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001')), senha2: '24681357' });
const tokAugustoLivre = lgAugusto1.token;
const lgAugusto2 = await login('augusto');
const tokAugustoTravado = lgAugusto2.token;

// ---------- semeia o Arquivo: 3 importados (só o Augusto desbloqueado) ----------
let idImp = null;
{
  const arquivos = [
    { nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(cvDe('Carlos Eduardo Mendes', '(11) 98888-7777'))) },
    { nomeArquivo: 'cv-ana.pdf', arquivoBase64: b64(pdfFake(cvDe('Ana Beatriz Lima', '(11) 97777-6666'))) },
    { nomeArquivo: 'cv-joao.pdf', arquivoBase64: b64(pdfFake(cvDe('Joao Pedro Alves', '(11) 96666-5555'))) },
  ];
  let okTotal = 0;
  for (const a of arquivos) {
    const r = await painel('importCurriculos', { token: tokAugustoLivre, arquivos: [a] });
    if (r.status === 200 && r.data.importados === 1) { okTotal++; if (!idImp) idImp = (r.data.resultados || [])[0].id; }
  }
  check('setup: 3 currículos importados para o Arquivo', okTotal === 3, `ok=${okTotal}`);
}

// ---------- (a) recrutador comum: total visível × consulta travada ----------
{
  const r = await painel('resumoInicio', { token: tokDanilo });
  check('(a) Danilo: resumoInicio devolve o TOTAL real (importados = 3)', r.status === 200 && r.data.contadores && r.data.contadores.importados === 3, `status=${r.status} ${JSON.stringify(r.data.contadores)}`);
  const bruto = JSON.stringify(r.data);
  check('(a) Danilo: o resumo NÃO vaza nome nem código IMP (só o número)', !/Carlos Eduardo|Ana Beatriz|Joao Pedro|IMP-/.test(bruto));
  const me = await painel('me', { token: tokDanilo });
  check('(a) Danilo: arquivoLiberado segue false', me.data.arquivoLiberado === false);
  let c = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
  check('(a) Danilo: listar o Arquivo → 403 manutenção', ehManutencao(c), `status=${c.status}`);
  c = await painel('textoCurriculoImportado', { token: tokDanilo, id: idImp });
  check('(a) Danilo: texto do Arquivo → 403 manutenção', ehManutencao(c), `status=${c.status}`);
  const dl = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=` + tokDanilo + `&id=${encodeURIComponent(idImp)}`);
  check('(a) Danilo: download do Arquivo → 403', dl.status === 403, `status=${dl.status}`);
  c = await painel('buscarPorNome', { token: tokDanilo, nome: 'Carlos Eduardo' });
  check('(a) Danilo: busca por nome NÃO traz o Arquivo', c.status === 404 || ((c.data.importados || []).length === 0), `status=${c.status}`);
}

// ---------- (b) Augusto sem desbloquear: idem ----------
{
  const r = await painel('resumoInicio', { token: tokAugustoTravado });
  check('(b) Augusto sem desbloquear: resumo também mostra o total (3)', r.status === 200 && r.data.contadores && r.data.contadores.importados === 3, `status=${r.status}`);
  const c = await painel('listCurriculosImportados', { token: tokAugustoTravado, busca: '', uf: '' });
  check('(b) Augusto sem desbloquear: listar → 403 manutenção', ehManutencao(c), `status=${c.status}`);
}

// ---------- (c) Augusto desbloqueado: somente ele consulta ----------
{
  const c = await painel('listCurriculosImportados', { token: tokAugustoLivre, busca: '', uf: '' });
  check('(c) Augusto desbloqueado: lista abre com os 3 registros', c.status === 200 && (c.data.itens || []).length === 3, `status=${c.status} itens=${c.data.itens && c.data.itens.length}`);
  const t = await painel('textoCurriculoImportado', { token: tokAugustoLivre, id: idImp });
  check('(c) Augusto desbloqueado: texto abre', t.status === 200 && /Carlos Eduardo/.test(String(t.data.texto || '')), `status=${t.status}`);
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
