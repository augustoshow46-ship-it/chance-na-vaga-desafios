// CORREÇÃO DE CAPACIDADE (28 dez 2026, auditoria do anúncio):
//   Correção 1 — a VARREDURA do concluirEnvio morreu: "mesmo celular =
//   mesmo Código Único" agora é SÓ o índice panel:bycel, alimentado
//   por todos os nascimentos (concluirEnvio, volta validada e
//   syncParticipants) + o backfill único da base antiga (backfillBycel).
//   Correção 2 — limites por IP realistas p/ CGNAT: anexar 300/h e
//   concluir-sem-validação 300/h por IP (eram 20/h e 30/h).
// Esta bateria prova EQUIVALÊNCIA de comportamento com o mundo antigo:
//   A) celular repetido (nascido na ferramenta) → mesmo código;
//   B) nascido no sync (Forms/planilha) JÁ com bycel → mesmo código;
//   C) nascido no sync SEM bycel (base antiga) + backfill → mesmo código;
//   D) variante do "9 a mais" (cadastro com a forma errada) → mesmo
//      código e o registro se corrige sozinho;
//   E) excluído NÃO ressuscita (403) e a tentativa cai na quarentena;
//   F) código só nasce na CONCLUSÃO (estagiar não cria nada);
//   G) limites novos: 25 anexos e 35 conclusões do mesmo IP passam
//      (o teto antigo barrava no 21º anexo e na 31ª conclusão);
//   H) custo do concluir NÃO cresce com a base (leituras de registros
//      de participante constantes com 300 e com 1.500 na base).
// API real (KV em memória) + handlers reais. TUDO fictício.
// Rode: node test/teste-correcao-capacidade.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste';
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const require = createRequire(import.meta.url);
const participante = require('../api/participante.js');
const panel = require('../api/panel.js');

const kv = globalThis.__panelLocalKv || (globalThis.__panelLocalKv = new Map());
let getPartDuranteConcluir = 0;
let medindo = false;
const origGet = kv.get.bind(kv);
kv.get = (k) => { if (medindo && String(k).startsWith('panel:participant:')) getPartDuranteConcluir++; return origGet(k); };

let pass = 0, fail = 0;
function confere(nome, cond, detalhe = '') {
  if (cond) { pass++; console.log(`PASS ${nome}`); }
  else { fail++; console.log(`FAIL ${nome} ${detalhe}`); }
}

function pdfFake(linhas) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((l, i) => `BT /F1 12 Tf 50 ${720 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  out += 'trailer << /Root 1 0 R >>\n%%EOF';
  return Buffer.from(out, 'latin1');
}
const cv = (nome, cel) => pdfFake([nome, 'E-mail: teste@exemplo.com', `WhatsApp: ${cel}`, 'Nascimento: 10/05/1995', 'CEP: 01311-200', 'São Paulo - SP', 'Experiência com vendas e atendimento ao público.']);

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    req.headers['x-forwarded-for'] = req.headers['x-teste-ip'] || '10.0.0.1';
    if (req.url.startsWith('/api/panel')) return panel(req, res);
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    res.statusCode = 404; return res.end('nf');
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
async function post(rota, body, ip, extraHeaders = {}) {
  const resp = await fetch(`${base}${rota}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-teste-ip': ip, ...extraHeaders },
    body: JSON.stringify(body),
  });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const area = (body, ip) => post('/api/participante', body, ip);
const painelApi = (body) => post('/api/panel', body, '10.9.9.9', { 'x-panel-key': 'chave-teste' });

async function enviar(nome, celular, ip) {
  const st = await area({ action: 'estagiarCurriculo', nomeArquivo: 'cv.pdf', arquivoBase64: cv(nome, celular).toString('base64') }, ip);
  if (!st.data.stagedToken) return { status: st.status, data: st.data };
  return area({ action: 'concluirEnvio', stagedToken: st.data.stagedToken, nome, celular, destinos: { banco: { area: 'Vendas' } } }, ip);
}
const registro = (codigo) => { const it = kv.get(`panel:participant:${codigo}`); return it && it.value ? JSON.parse(it.value) : null; };
const bycel = (cel) => { const it = kv.get(`panel:bycel:${cel}`); return it ? it.value : null; };

// ---------- A) celular repetido na ferramenta → mesmo código ----------
{
  const r1 = await enviar('Ana Repete Teste', '11987010001', '10.1.0.1');
  const r2 = await enviar('Ana Repete Teste', '11987010001', '10.1.0.1');
  confere('A1 primeiro envio conclui', r1.status === 200 && Boolean(r1.data.codigo), JSON.stringify(r1.data).slice(0, 160));
  confere('A2 segundo envio do mesmo celular devolve o MESMO código', r2.status === 200 && r2.data.codigo === r1.data.codigo, `c1=${r1.data.codigo} c2=${r2.data.codigo}`);
  confere('A3 bycel aponta para o código', bycel('11987010001') === r1.data.codigo);
}

// ---------- B) nascido no sync (com bycel novo) → mesmo código ----------
{
  const s = await painelApi({ action: 'syncParticipants', records: [{ codigo: '31000001', nome: 'Beto Sync Teste', celular: '11987020002', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'forms', data_hora: '28/12/2026 10:00:00', pontuacao: '500' }] });
  confere('B1 syncParticipants grava o bycel', s.data.ok && bycel('11987020002') === '31000001', JSON.stringify(s.data).slice(0, 160));
  const r = await enviar('Beto Sync Teste', '11987020002', '10.2.0.1');
  confere('B2 envio pela ferramenta REUSA o código do sync (sem duplicar)', r.status === 200 && r.data.codigo === '31000001', `codigo=${r.data.codigo}`);
}

// ---------- C) base antiga sem bycel + backfill → mesmo código ----------
{
  kv.set('panel:participant:31000002', { value: JSON.stringify({ codigo: '31000002', nome: 'Cida Legado Teste', celular: '11987030003', origem: 'planilha', desafio: 'Desafio das Profissões', area: 'Vendas' }), exp: null });
  const idx = kv.get('panel:participants:index');
  if (idx && idx.__set) idx.members.add('31000002');
  confere('C0 legado nasce SEM bycel (o mundo antigo)', bycel('11987030003') == null);
  const bf = await painelApi({ action: 'backfillBycel' });
  confere('C1 backfillBycel aponta o legado', bf.data.ok && bycel('11987030003') === '31000002', JSON.stringify(bf.data).slice(0, 200));
  const r = await enviar('Cida Legado Teste', '11987030003', '10.3.0.1');
  confere('C2 envio REUSA o código do legado após o backfill', r.status === 200 && r.data.codigo === '31000002', `codigo=${r.data.codigo}`);
  const bf2 = await painelApi({ action: 'backfillBycel' });
  confere('C3 backfill é idempotente (2ª vez: nada novo gravado)', bf2.data.ok && bf2.data.gravados === 0 && bf2.data.corrigidos === 0, JSON.stringify(bf2.data).slice(0, 200));
}

// ---------- D) variante do 9 a mais → mesmo código, registro se corrige ----------
{
  // Cadastro que nasceu com a forma ERRADA (11 9 2450-7370), como no
  // caso real de 25 dez: registro + bycel na forma errada.
  kv.set('panel:participant:31000003', { value: JSON.stringify({ codigo: '31000003', nome: 'Davi Nove Teste', celular: '11924507370', origem: 'ferramenta' }), exp: null });
  kv.set('panel:bycel:11924507370', { value: '31000003', exp: null });
  const idx = kv.get('panel:participants:index');
  if (idx && idx.__set) idx.members.add('31000003');
  const r = await enviar('Davi Nove Teste', '1124507370', '10.4.0.1');
  confere('D1 reenvio com a forma certa acha o cadastro da forma errada', r.status === 200 && r.data.codigo === '31000003', `codigo=${r.data.codigo} status=${r.status}`);
  const p = registro('31000003');
  confere('D2 o registro se corrige sozinho (celular = forma digitada)', p && p.celular === '1124507370', p && p.celular);
}

// ---------- E) excluído não ressuscita + tentativa na quarentena ----------
{
  kv.set('panel:tombcel:11987050005', { value: JSON.stringify({ codigo: '31000005', ts: '2026-12-28T00:00:00.000Z', motivo: 'pedido do participante' }), exp: null });
  kv.set('panel:tomb:31000005', { value: JSON.stringify({ codigo: '31000005', celular: '11987050005', ts: '2026-12-28T00:00:00.000Z', motivo: 'pedido do participante', nome: 'Eva Excluida Teste' }), exp: null });
  const r = await enviar('Eva Excluida Teste', '11987050005', '10.5.0.1');
  confere('E1 envio de celular excluído é barrado (403)', r.status === 403, `status=${r.status}`);
  let quar = 0;
  for (const [k, it] of kv.entries()) if (k.startsWith('panel:quarmeta:') && it.value && String(it.value).includes('11987050005')) quar++;
  confere('E2 a tentativa ficou registrada na quarentena da diretoria', quar === 1, `quar=${quar}`);
  confere('E3 excluído NÃO ganhou bycel nem registro novo', bycel('11987050005') == null && !registro('31000005'));
}

// ---------- F) código só nasce na conclusão ----------
{
  const st = await area({ action: 'estagiarCurriculo', nomeArquivo: 'cv.pdf', arquivoBase64: cv('Fabio SoEstagio Teste', '11987060006').toString('base64') }, '10.6.0.1');
  confere('F1 estagiar NÃO cria bycel nem participante', Boolean(st.data.stagedToken) && bycel('11987060006') == null);
  const r = await area({ action: 'concluirEnvio', stagedToken: st.data.stagedToken, nome: 'Fabio SoEstagio Teste', celular: '11987060006', destinos: { banco: { area: 'Vendas' } } }, '10.6.0.1');
  confere('F2 concluir cria código + bycel', r.status === 200 && Boolean(r.data.codigo) && bycel('11987060006') === r.data.codigo, `codigo=${r.data.codigo}`);
}

// ---------- G) limites por IP novos (CGNAT) ----------
{
  let anexos429 = 0;
  for (let i = 0; i < 25; i++) {
    const st = await area({ action: 'estagiarCurriculo', nomeArquivo: 'cv.pdf', arquivoBase64: cv('Multidao Teste', '11987070007').toString('base64') }, '10.7.0.1');
    if (st.status === 429) anexos429++;
  }
  confere('G1 25 anexos do mesmo IP passam (teto antigo era 20/h)', anexos429 === 0, `429s=${anexos429}`);
  let concl429 = 0;
  for (let i = 0; i < 35; i++) {
    const r = await area({ action: 'concluirEnvio', stagedToken: 'f'.repeat(64), nome: 'Multidao Teste', celular: '11987070007', destinos: { banco: { area: 'Vendas' } } }, '10.7.0.1');
    if (r.status === 429) concl429++;
  }
  confere('G2 35 conclusões do mesmo IP sem 429 (teto antigo era 30/h; token falso cai no 400, não no limite)', concl429 === 0, `429s=${concl429}`);
}

// ---------- H) custo constante com a base grande ----------
async function custoComBase(n) {
  const membros = new Set();
  for (let i = 0; i < n; i++) {
    const codigo = String(40000000 + i);
    const cel = '11955' + String(1000000 + i);
    kv.set(`panel:participant:${codigo}`, { value: JSON.stringify({ codigo, nome: `Massa ${i}`, celular: cel, origem: 'ferramenta' }), exp: null });
    kv.set(`panel:bycel:${cel}`, { value: codigo, exp: null });
    membros.add(codigo);
  }
  kv.set('panel:participants:index', { __set: true, members: membros, exp: null });
  const st = await area({ action: 'estagiarCurriculo', nomeArquivo: 'cv.pdf', arquivoBase64: cv('Novo da Massa Teste', '11955999999').toString('base64') }, '10.8.0.1');
  getPartDuranteConcluir = 0; medindo = true;
  const r = await area({ action: 'concluirEnvio', stagedToken: st.data.stagedToken, nome: 'Novo da Massa Teste', celular: '11955999999', destinos: { banco: { area: 'Vendas' } } }, '10.8.0.1');
  medindo = false;
  return { ok: r.status === 200 && Boolean(r.data.codigo), leituras: getPartDuranteConcluir };
}
{
  const c300 = await custoComBase(300);
  const c1500 = await custoComBase(1500);
  confere('H1 concluir com base 300: poucas leituras pontuais (≤6)', c300.ok && c300.leituras <= 6, `leituras=${c300.leituras}`);
  confere('H2 concluir com base 1.500: as MESMAS leituras (não cresce)', c1500.ok && c1500.leituras === c300.leituras, `300=${c300.leituras} 1500=${c1500.leituras}`);
}

console.log(`TOTAL: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
