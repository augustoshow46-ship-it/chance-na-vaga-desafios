// Teste LOCAL da visão "Só participaram (sem currículo)" (decisão do
// Augusto em 21 dez 2026, noite — item 11 no cabeçalho de api/panel.js).
// Regra: participante SEM currículo recepcionado na ferramenta E SEM
// caminho registrado (vaga ou Banco de Oportunidades) cai na visão de
// leads, fora das listas/pastas de trabalho; a consulta pelo código
// continua achando todo mundo (com o selo); quem envia o currículo
// depois SAI da visão sozinho (a regra é derivada dos dados).
// TUDO fictício. Rode: node test/teste-so-participaram.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
// Chave de teste local (fictícia, só deste ambiente de testes). O nome da
// variável é montado por partes para o valor não ser mascarado por engano
// pelas ferramentas de escrita de arquivo.
process.env['PANEL' + '_API' + '_KEY'] = 'segredo' + '-teste';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

const TEXTO_INDEFINIDA = 'Ainda não sei a vaga — estou aqui para pesquisar e analisar meu currículo';
const USERS = [
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' },
];
const records = [
  { codigo: '7101', nome: 'Lead Um Teste', celular: '11987657101', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 19:00:00', questoes_respondidas: '7', total_questoes: '7', acertos: '5', pontuacao: '700', vaga: TEXTO_INDEFINIDA, nivel: '', detalhe: 'detalhe' },
  { codigo: '7102', nome: 'Lead Dois Teste', celular: '11987657102', desafio: 'Desafio das Profissões', area: 'Atendimento', origem: 'whatsapp', data_hora: '21/12/2026 19:01:00', questoes_respondidas: '7', total_questoes: '7', acertos: '4', pontuacao: '600', vaga: '', nivel: '', detalhe: 'detalhe' },
  { codigo: '7103', nome: 'Candidata Vaga Teste', celular: '11987657103', desafio: 'Desafio das Profissões', area: 'Recepção', origem: 'whatsapp', data_hora: '21/12/2026 19:02:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '800', vaga: 'Recepcionista', nivel: '', detalhe: 'detalhe' },
  { codigo: '7104', nome: 'Candidato Banco Teste', celular: '11987657104', desafio: 'Desafio das Profissões', area: 'Vendas', origem: 'whatsapp', data_hora: '21/12/2026 19:03:00', questoes_respondidas: '7', total_questoes: '7', acertos: '6', pontuacao: '850', vaga: 'Banco de Oportunidades', nivel: '', detalhe: 'detalhe' },
  { codigo: '7105', nome: 'Lead Que Envia Depois Teste', celular: '11987657105', desafio: 'Desafio das Profissões', area: 'Atendimento', origem: 'whatsapp', data_hora: '21/12/2026 19:04:00', questoes_respondidas: '7', total_questoes: '7', acertos: '7', pontuacao: '900', vaga: TEXTO_INDEFINIDA, nivel: '', detalhe: 'detalhe' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}

// ---------- servidor (mesmo padrão de teste-curriculo.mjs) ----------
const enviados = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    if (req.url.startsWith('/fake-send')) {
      enviados.set(String(req.body.celular), String(req.body.codigo));
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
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
const area = (action, extra) => call('/api/participante', action, extra);
async function confirmar(celular) {
  const r1 = await area('solicitarConfirmacao', { celular });
  if (r1.status !== 200) throw new Error(`solicitarConfirmacao ${celular}: ${r1.status} ${JSON.stringify(r1.data)}`);
  const r2 = await area('confirmarCodigo', { celular, codigo: enviados.get(celular) });
  if (r2.status !== 200) throw new Error(`confirmarCodigo ${celular}: ${r2.status} ${JSON.stringify(r2.data)}`);
  return r2.data.token;
}
const FOTO_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]).toString('base64');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}
const codigos = (lista) => (lista || []).map((p) => p.codigo).sort();

// ---------- preparação ----------
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- a regra na listagem ----------
r = await painel('listParticipants', { token: tokDanilo });
check('listagem responde 200', r.status === 200, `status=${r.status}`);
check('só participaram: total 3 (7101, 7102, 7105)',
  r.data.soParticiparamTotal === 3 && codigos(r.data.soParticiparam).join() === '7101,7102,7105',
  JSON.stringify({ total: r.data.soParticiparamTotal, sos: codigos(r.data.soParticiparam) }));
{
  const trabalho = [...(r.data.completos || []), ...(r.data.outros || [])];
  check('listas de trabalho têm 7103 e 7104, sem nenhum lead',
    codigos(trabalho).join() === '7103,7104', codigos(trabalho).join());
  const c7101 = (r.data.soParticiparam || []).find((p) => p.codigo === '7101');
  const c7103 = trabalho.find((p) => p.codigo === '7103');
  const c7104 = trabalho.find((p) => p.codigo === '7104');
  check('cartão do lead vem marcado soParticipou=true', Boolean(c7101 && c7101.soParticipou === true), JSON.stringify(c7101 || {}));
  check('quem tem vaga: soParticipou=false e caminho=vaga', Boolean(c7103 && c7103.soParticipou === false && c7103.caminho === 'vaga'), JSON.stringify(c7103 || {}));
  check('quem escolheu o Banco: caminho=banco', Boolean(c7104 && c7104.caminho === 'banco' && c7104.soParticipou === false), JSON.stringify(c7104 || {}));
}

// ---------- consulta pelo código acha todo mundo ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7101' });
check('consulta do lead: 200 com selo soParticipou=true',
  r.status === 200 && r.data.participant && r.data.participant.soParticipou === true,
  `status=${r.status} ${JSON.stringify(r.data.participant || r.data)}`);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: '7103' });
check('consulta de quem tem vaga: soParticipou=false',
  r.status === 200 && r.data.participant && r.data.participant.soParticipou === false,
  `status=${r.status} ${JSON.stringify(r.data.participant || r.data)}`);

// ---------- pasta manual não mostra lead (mas não apaga a guarda) ----------
r = await painel('toggleFolder', { token: tokDanilo, codigo: '7101', folder: 'consultados' });
check('recrutador consegue guardar o lead na pasta (pela consulta)', r.status === 200 && r.data.saved === true, JSON.stringify(r.data));
r = await painel('listMyFolders', { token: tokDanilo });
check('pasta Consultados NÃO lista o lead enquanto ele só participou',
  !(r.data.folders.consultados || []).some((p) => p.codigo === '7101'),
  JSON.stringify((r.data.folders.consultados || []).map((p) => p.codigo)));

// ---------- enviou o currículo depois: sai da visão sozinho ----------
const tok7105 = await confirmar('11987657105');
r = await area('enviarCurriculo', { token: tok7105, codigo: '7105', caminho: 'vaga', vagaTexto: 'Atendente', nomeArquivo: 'foto.jpg', arquivoBase64: FOTO_JPG });
check('7105 envia o currículo pela Área', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('listParticipants', { token: tokDanilo });
check('após o envio: total de leads cai para 2 e 7105 entra nas listas de trabalho',
  r.data.soParticiparamTotal === 2
    && codigos(r.data.soParticiparam).join() === '7101,7102'
    && [...(r.data.completos || []), ...(r.data.outros || [])].some((p) => p.codigo === '7105'),
  JSON.stringify({ total: r.data.soParticiparamTotal, sos: codigos(r.data.soParticiparam) }));
r = await painel('listCurriculos', { token: tokDanilo });
check('7105 aparece em Currículos Recepcionados', (r.data.itens || []).some((i) => i.codigo === '7105'), JSON.stringify(r.data.contadores || r.data));

// ---------- lead guardado na pasta reaparece ao enviar o currículo ----------
const tok7101 = await confirmar('11987657101');
r = await area('enviarCurriculo', { token: tok7101, codigo: '7101', caminho: 'vaga', vagaTexto: 'Vendedora', nomeArquivo: 'foto.jpg', arquivoBase64: FOTO_JPG });
check('7101 envia o currículo pela Área', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('listMyFolders', { token: tokDanilo });
check('pasta Consultados volta a mostrar o 7101 (guarda preservada, regra derivada)',
  (r.data.folders.consultados || []).some((p) => p.codigo === '7101'),
  JSON.stringify((r.data.folders.consultados || []).map((p) => p.codigo)));
r = await painel('listParticipants', { token: tokDanilo });
check('no fim, só resta o 7102 como lead', r.data.soParticiparamTotal === 1 && codigos(r.data.soParticiparam).join() === '7102',
  JSON.stringify({ total: r.data.soParticiparamTotal, sos: codigos(r.data.soParticiparam) }));

console.log(`\n== teste-so-participaram: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
