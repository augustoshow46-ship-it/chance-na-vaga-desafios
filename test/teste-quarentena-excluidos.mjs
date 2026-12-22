// Teste de ponta a ponta LOCAL da TRAVA DE RETORNO DE EXCLUÍDOS —
// QUARENTENA DA DIRETORIA (item 23 de api/panel.js; ordem do Augusto
// em 22 dez 2026, 10:50). O que prova:
// - front: a aba da quarentena existe, nasce ESCONDIDA e só aparece
//   com o nível diretoria desbloqueado; as três ações estão na tela;
// - importar arquivo de importado EXCLUÍDO → NÃO entra na base: vai
//   para a quarentena (erro "quarentena" no relatório do lote) e uma
//   segunda importação aponta a MESMA espera (não duplica);
// - recrutador comum NÃO vê a quarentena (403) e diretoria com a
//   sessão TRAVADA também não (403) — só desbloqueada lista;
// - "Autorizar retorno" com a segunda senha (sessão desbloqueada):
//   o arquivo entra na base como importado NOVO (número IMP novo) e
//   a quarentena esvazia;
// - excluir de novo + "Manter excluído": o item sai da espera, mas a
//   IMPRESSÃO fica — importar de novo cai na quarentena outra vez;
// - arquivo NOVO com o celular de um PARTICIPANTE excluído →
//   quarentena pelo celular; readmitir levanta as lápides dele;
// - candidato excluído que tenta um ENVIO novo: continua barrado
//   (403 de sempre), a tentativa é registrada na quarentena (origem
//   "envio", tentativas contam) e a readmissão levanta as lápides —
//   o envio seguinte entra, com código NOVO;
// - semeadura do registro a partir do backup (ação com a chave do
//   painel): grava uma vez, é idempotente e exige a chave; arquivo
//   com o hash semeado cai na quarentena ao importar.
// TUDO fictício. Rode: node test/teste-quarentena-excluidos.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-quarentena';
process.env.PANEL_LOGIN_LOCK_S = '3';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

// ---------- fixture: PDF mínimo legível (mesmo padrão dos outros testes) ----------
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
const TEXTO_A = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_B = [
  'João Pedro Santos',
  'E-mail: joao.pedro@teste.com',
  'WhatsApp: (21) 98765-0002',
  'Nascimento: 10/01/1988',
  'CEP: 20040-020',
  'Rio de Janeiro - RJ',
  'Experiência com cobrança e atendimento.',
];
const TEXTO_C = [
  'Semeado da Limpeza',
  'E-mail: semeado@teste.com',
  'WhatsApp: (41) 97777-6666',
  'Nascimento: 05/05/1992',
  'CEP: 80010-000',
  'Curitiba - PR',
  'Experiência em logística.',
];
const TEXTO_MARIA = [
  'Maria Clara Souza',
  'E-mail: maria.clara@teste.com',
  'WhatsApp: (11) 98765-4321',
  'Nascimento: 15/03/1990',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas.',
];

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
];
const records = [
  { codigo: '7001', nome: 'Maria Clara Souza', celular: '11987654321', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 18:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '900', vaga: 'Vendedora', nivel: '', detalhe: 'detalhe' },
  { codigo: '7002', nome: 'João Pedro Santos', celular: '21987650002', desafio: 'Desafio das Profissões', area: 'Cobrança', origem: 'instagram', data_hora: '21/12/2026 18:05:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: 'Agente de Cobrança', nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

// ---------- servidor ----------
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/api/participante')) return participante(req, res);
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(rota, action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(`${base}${rota}`, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call('/api/panel', action, extra, key);
const area = (action, extra) => call('/api/participante', action, extra);
const b64 = (buf) => buf.toString('base64');
const KEY = process.env.PANEL_API_KEY;

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- front-end: a aba nasce escondida e é da diretoria ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('front: aba da quarentena existe e nasce ESCONDIDA', html.includes('id="aba-quarentena-btn" class="escondido"'));
  check('front: seção da quarentena existe', html.includes('id="aba-quarentena"') && html.includes('id="quar-lista"'));
  check('front: aba só aparece com o nível diretoria desbloqueado', html.includes("$('aba-quarentena-btn').classList.toggle('escondido', !me.diretoriaDesbloqueada)"));
  check('front: as três ações da quarentena estão na tela', html.includes("api('listarQuarentena'") && html.includes("api('readmitirQuarentena'") && html.includes("api('manterExcluidoQuarentena'"));
  check('front: a troca de abas conhece a quarentena', html.includes("'quarentena'") && html.includes("b.dataset.aba === 'quarentena'"));
}

// ---------- seed + base ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.master ? { master: true } : {}),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, KEY);
await painel('syncParticipants', { records }, KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const identDe = (nome, cargo, cnpj) => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// Danilo (RH comum): identificado, sem segunda senha.
const lgDanilo = await login('danilo');
await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', cnpjTeste('445556660001')) });

// Aline (diretoria): identificação com a segunda senha + desbloqueio.
const lgAline = await login('aline');
await painel('saveIdentification', { token: lgAline.token, ...identDe('Aline Teste', 'Diretora de RH', cnpjTeste('112223330001')), senha2: '13572468' });
const tokAline = lgAline.token;
await painel('unlockDiretoria', { token: tokAline, senha2: '13572468' });

const importar = (token, buf, nomeArquivo) => painel('importCurriculos', { token, arquivos: [{ nomeArquivo, arquivoBase64: b64(buf) }] });
const listarImp = (token) => painel('listCurriculosImportados', { token, busca: '', uf: '' });
const listarQuar = (token) => painel('listarQuarentena', { token });
const lapides = async () => (await painel('listTombstones', {}, KEY)).data.tombstones || [];

// ---------- quem NÃO pode ver a quarentena ----------
{
  let r = await listarQuar(lgDanilo.token);
  check('Danilo (RH comum): listarQuarentena → 403', r.status === 403, `status=${r.status}`);
  r = await painel('readmitirQuarentena', { token: lgDanilo.token, id: 'quar-aaaa-bbbbbbbb' });
  check('Danilo: readmitirQuarentena → 403 (o portão vem antes da validação)', r.status === 403, `status=${r.status}`);
  r = await painel('manterExcluidoQuarentena', { token: lgDanilo.token, id: 'quar-aaaa-bbbbbbbb' });
  check('Danilo: manterExcluidoQuarentena → 403', r.status === 403, `status=${r.status}`);
  const lgAline2 = await login('aline'); // sessão nova = travada
  r = await listarQuar(lgAline2.token);
  check('Aline com a sessão TRAVADA: listarQuarentena → 403', r.status === 403, `status=${r.status}`);
  r = await listarQuar(tokAline);
  check('Aline desbloqueada: listarQuarentena → 200 e vazia', r.status === 200 && r.data.total === 0, `status=${r.status} ${JSON.stringify(r.data)}`);
}

// ---------- importado excluído volta → QUARENTENA (pelo hash) ----------
const bufA = pdfFake(TEXTO_A);
let idImpA = '';
{
  let r = await importar(tokAline, bufA, 'carlos-mendes.pdf');
  check('importação inicial do arquivo A → 1 guardado (IMP-0001)', r.status === 200 && r.data.importados === 1 && r.data.resultados[0].codigo === 'IMP-0001', JSON.stringify(r.data));
  const lista = await listarImp(tokAline);
  idImpA = lista.data.itens[0].id;
  r = await painel('excluirCurriculoImportado', { token: tokAline, id: idImpA });
  check('Aline exclui o importado A → 200', r.status === 200, `status=${r.status}`);
  const depois = await listarImp(tokAline);
  check('base sem o importado A depois da exclusão', depois.data.itens.length === 0, JSON.stringify(depois.data.contadores));

  r = await importar(tokAline, bufA, 'carlos-mendes.pdf');
  check('reimportar o arquivo EXCLUÍDO → quarentena (não entra, não é repetido)', r.status === 200 && r.data.importados === 0 && r.data.emQuarentena === 1 && r.data.resultados[0].erro === 'quarentena', JSON.stringify(r.data));
  const qid1 = r.data.resultados[0].quarentenaId;
  r = await importar(tokAline, bufA, 'carlos-mendes.pdf');
  check('reimportar de novo → aponta a MESMA quarentena (não duplica)', r.status === 200 && r.data.emQuarentena === 1 && r.data.resultados[0].quarentenaId === qid1, JSON.stringify(r.data));
  const baseImp = await listarImp(tokAline);
  check('a base continua SEM o arquivo A (quarentena não é base)', baseImp.data.itens.length === 0);

  const q = await listarQuar(tokAline);
  check('quarentena: 1 item, com nome/celular e DE QUAL EXCLUSÃO veio', q.data.total === 1 && q.data.itens[0].nome === 'Carlos Eduardo Mendes' && q.data.itens[0].celular === '31988887777' && q.data.itens[0].exclusao.codigoImp === 'IMP-0001' && q.data.itens[0].origemQuarentena === 'importacao', JSON.stringify(q.data.itens));

  r = await painel('readmitirQuarentena', { token: tokAline, id: qid1 });
  check('Autorizar retorno → 200, entra como importado NOVO (IMP-0002)', r.status === 200 && r.data.readmitido === true && r.data.codigo === 'IMP-0002', JSON.stringify(r.data));
  const baseImp2 = await listarImp(tokAline);
  check('o arquivo A voltou para a base como IMP-0002', baseImp2.data.itens.length === 1 && baseImp2.data.itens[0].codigo === 'IMP-0002', JSON.stringify(baseImp2.data.itens));
  const q2 = await listarQuar(tokAline);
  check('quarentena vazia depois da readmissão', q2.data.total === 0, JSON.stringify(q2.data));
  idImpA = baseImp2.data.itens[0].id;
}

// ---------- manter excluído: a impressão FICA ----------
{
  let r = await painel('excluirCurriculoImportado', { token: tokAline, id: idImpA });
  check('Aline exclui o readmitido (IMP-0002) → 200', r.status === 200, `status=${r.status}`);
  r = await importar(tokAline, bufA, 'carlos-mendes.pdf');
  const qid = r.data.resultados[0].quarentenaId;
  check('importar de novo → quarentena outra vez (impressão nova da exclusão)', r.data.emQuarentena === 1 && Boolean(qid), JSON.stringify(r.data));
  r = await painel('manterExcluidoQuarentena', { token: tokAline, id: qid });
  check('Manter excluído → 200 e o item sai da espera', r.status === 200 && r.data.mantidoExcluido === true, JSON.stringify(r.data));
  const q = await listarQuar(tokAline);
  check('quarentena vazia depois do "manter"', q.data.total === 0, JSON.stringify(q.data));
  r = await importar(tokAline, bufA, 'carlos-mendes.pdf');
  check('importar depois do "manter" → quarentena DE NOVO (a impressão ficou)', r.status === 200 && r.data.emQuarentena === 1, JSON.stringify(r.data));
  // limpa a espera para os próximos blocos
  const q2 = await listarQuar(tokAline);
  await painel('manterExcluidoQuarentena', { token: tokAline, id: q2.data.itens[0].id });
}

// ---------- arquivo novo com celular de PARTICIPANTE excluído ----------
const bufB = pdfFake(TEXTO_B);
{
  let r = await painel('excluirParticipante', { token: tokAline, codigo: '7002' });
  check('Aline exclui o participante 7002 → 200 (lápide gravada)', r.status === 200, `status=${r.status}`);
  check('lápide do 7002 existe', (await lapides()).some((t) => t.codigo === '7002'));
  r = await importar(tokAline, bufB, 'joao-pedro.pdf');
  check('arquivo NOVO com o celular do excluído → quarentena pelo celular', r.status === 200 && r.data.importados === 0 && r.data.emQuarentena === 1 && r.data.resultados[0].erro === 'quarentena', JSON.stringify(r.data));
  const q = await listarQuar(tokAline);
  const item = q.data.itens.find((i) => i.celular === '21987650002');
  check('item da quarentena aponta a exclusão do participante 7002', Boolean(item) && item.exclusao.codigo === '7002' && item.motivo === 'celular-excluido', JSON.stringify(q.data.itens));
  r = await painel('readmitirQuarentena', { token: tokAline, id: item.id });
  check('readmitir o item do celular → o arquivo entra na base', r.status === 200 && r.data.readmitido === true && /^IMP-\d+$/.test(r.data.codigo || ''), JSON.stringify(r.data));
  check('readmissão levantou a lápide do 7002', !(await lapides()).some((t) => t.codigo === '7002'));
}

// ---------- candidato excluído tenta ENVIO novo ----------
{
  let r = await painel('excluirParticipante', { token: tokAline, codigo: '7001' });
  check('Aline exclui a participante 7001 → 200', r.status === 200, `status=${r.status}`);
  const bufMaria = pdfFake(TEXTO_MARIA);
  const tentarEnvio = async () => {
    const st = await area('estagiarCurriculo', { nomeArquivo: 'maria.pdf', arquivoBase64: b64(bufMaria) });
    if (st.status !== 200) throw new Error(`estagiar: ${st.status}`);
    return area('concluirEnvio', {
      celular: '11987654321', stagedToken: st.data.stagedToken, nome: 'Maria Clara Souza',
      destinos: { banco: { area: 'Vendas' } },
    });
  };
  r = await tentarEnvio();
  check('envio novo do celular excluído → 403 de sempre (não ressuscita)', r.status === 403, `status=${r.status} ${JSON.stringify(r.data)}`);
  let q = await listarQuar(tokAline);
  let item = q.data.itens.find((i) => i.origemQuarentena === 'envio' && i.celular === '11987654321');
  check('a tentativa foi registrada na quarentena (origem "envio", exclusão do 7001)', Boolean(item) && item.exclusao.codigo === '7001' && item.tentativas === 1, JSON.stringify(q.data.itens));
  r = await tentarEnvio();
  check('segunda tentativa → 403 de novo', r.status === 403, `status=${r.status}`);
  q = await listarQuar(tokAline);
  const itensEnvio = q.data.itens.filter((i) => i.origemQuarentena === 'envio' && i.celular === '11987654321');
  check('tentativa repetida NÃO duplica: mesmo item, tentativas = 2', itensEnvio.length === 1 && itensEnvio[0].tentativas === 2, JSON.stringify(itensEnvio));
  item = itensEnvio[0];
  r = await painel('readmitirQuarentena', { token: tokAline, id: item.id });
  check('readmitir a tentativa de envio → 200 (tipo envio)', r.status === 200 && r.data.tipo === 'envio', JSON.stringify(r.data));
  check('lápides da 7001 levantadas', !(await lapides()).some((t) => t.codigo === '7001'));
  r = await tentarEnvio();
  check('envio depois da readmissão → 200, com código NOVO (o antigo não é reemitido)', r.status === 200 && r.data.ok === true && /^\d+$/.test(String(r.data.codigo)) && String(r.data.codigo) !== '7001', `status=${r.status} ${JSON.stringify(r.data)}`);
}

// ---------- semeadura do registro (backup da limpeza) ----------
{
  const bufC = pdfFake(TEXTO_C);
  const hashC = crypto.createHash('sha256').update(bufC).digest('hex');
  let r = await painel('semearRegistroExcluidos', { registros: [{ hash: hashC, nome: 'Semeado da Limpeza', celular: '41977776666', nomeArquivo: 'semeado.pdf', codigoImp: 'IMP-0099' }] });
  check('semear SEM a chave → 401', r.status === 401, `status=${r.status}`);
  r = await painel('semearRegistroExcluidos', { registros: [{ hash: hashC, nome: 'Semeado da Limpeza', celular: '41977776666', nomeArquivo: 'semeado.pdf', codigoImp: 'IMP-0099' }] }, KEY);
  check('semear com a chave → grava 1', r.status === 200 && r.data.gravados === 1, JSON.stringify(r.data));
  r = await painel('semearRegistroExcluidos', { registros: [{ hash: hashC, nome: 'Semeado da Limpeza', celular: '41977776666', nomeArquivo: 'semeado.pdf', codigoImp: 'IMP-0099' }] }, KEY);
  check('semear de novo → idempotente (jaExistiam 1, gravados 0)', r.status === 200 && r.data.gravados === 0 && r.data.jaExistiam === 1, JSON.stringify(r.data));
  r = await importar(tokAline, bufC, 'semeado.pdf');
  check('importar arquivo com hash semeado → quarentena', r.status === 200 && r.data.emQuarentena === 1 && r.data.resultados[0].erro === 'quarentena', JSON.stringify(r.data));
  const q = await listarQuar(tokAline);
  const item = q.data.itens.find((i) => i.celular === '41977776666');
  check('item semeado mostra DE QUAL EXCLUSÃO veio (IMP-0099)', Boolean(item) && item.exclusao.codigoImp === 'IMP-0099', JSON.stringify(q.data.itens));
}

console.log(`\nQUARENTENA: ${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
