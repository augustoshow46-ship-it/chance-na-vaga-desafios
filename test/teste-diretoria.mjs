// Teste de ponta a ponta LOCAL do NÍVEL DIRETORIA (item 13 de
// api/panel.js): segunda senha de 8 dígitos para quem se identifica com
// cargo de diretoria. O que prova:
// - cargoEhDiretoria: a lista do Augusto casa sem caixa/acento (diretor,
//   diretor geral, diretor de RH, gerente geral, gerente geral de RH,
//   presidente, CEO + femininos); cargo comum de RH NÃO casa;
// - o front-end só MOSTRA o campo da segunda senha com cargo de
//   diretoria (caixa escondida por padrão, ligada ao campo cargo) e tem
//   a caixa de desbloqueio + os botões de exclusão;
// - RH comum entra e salva a identificação SEM segunda senha (não é
//   incomodado) e continua sem poder: importar/excluir → 403, e
//   unlockDiretoria sem senha cadastrada → 403;
// - quem tem segunda senha e cargo de diretoria: salvar a identificação
//   EXIGE a senha2 (sem → 400; errada → 401; certa → 200 desbloqueado);
// - a marca MASTER sozinha não importa mais: sessão nova nasce travada;
// - erro na segunda senha conta para a MESMA trava do login (5 erros →
//   trava; nem a senha certa entra durante a trava; depois que a trava
//   vence, a certa volta a funcionar);
// - com o desbloqueio: importa currículos, importa/retira lista do
//   grupo, exclui currículo importado, exclui currículo recebido e
//   exclui o participante de forma definitiva (lápide: a sincronização
//   NÃO ressuscita);
// - o desbloqueio é POR SESSÃO: logout + login novo = travado de novo;
// - re-seed sem o campo dirHash PRESERVA a segunda senha cadastrada.
// TUDO fictício. Rode: node test/teste-diretoria.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-diretoria';
process.env.PANEL_LOGIN_LOCK_S = '3'; // trava curta, para o teste da trava não demorar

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
const TEXTO_VERDE = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (31) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 30130-010',
  'Belo Horizonte - MG',
  'Experiência como vendedor e representante comercial.',
];
const TEXTO_CANDIDATO = [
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
  { id: 'sueli', label: 'Sueli', role: 'recruiter', senha: 'Teste!Sueli#2026', senha2: '97531864' },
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
const CNPJ_ALINE = cnpjTeste('112223330001');
const RAIZ_ALINE = CNPJ_ALINE.slice(0, 8);

// ---------- servidor ----------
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
const b64 = (buf) => buf.toString('base64');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- unidade: reconhecimento do cargo ----------
{
  const sim = ['Diretor', 'DIRETOR GERAL', 'Diretor de Recursos Humanos', 'diretor de rh', 'Diretora', 'Diretor Comercial', 'Gerente Geral', 'Gerente Geral de Recursos Humanos', 'gerente geral de rh', 'Presidente', 'presidenta', 'CEO', 'ceo'];
  check('cargoEhDiretoria: toda a lista do Augusto casa (sem caixa/acento)', sim.every((c) => panel.cargoEhDiretoria(c)), sim.filter((c) => !panel.cargoEhDiretoria(c)).join(','));
  const nao = ['Analista de RH', 'Gerente de RH', 'Gerente de Recursos Humanos', 'Recrutador', 'Recrutadora', 'Supervisor de vendas', 'Coordenador', '', 'Diretoria consultiva externa'];
  check('cargoEhDiretoria: cargo comum de RH NÃO casa', nao.every((c) => !panel.cargoEhDiretoria(c)), nao.filter((c) => panel.cargoEhDiretoria(c)).join(','));
}

// ---------- front-end: o campo só aparece com cargo de diretoria ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('front: caixa da segunda senha existe e nasce ESCONDIDA', html.includes('id="ident-senha2-box" class="escondido"'));
  check('front: caixa da segunda senha fica DEPOIS do campo cargo', html.indexOf('id="id-cargo"') > 0 && html.indexOf('id="ident-senha2-box"') > html.indexOf('id="id-cargo"'));
  check('front: campo da segunda senha é numérico de 8 dígitos', html.includes('id="id-senha2"') && html.includes('maxlength="8"'));
  check('front: regra de cargo no navegador + ligação com o campo cargo', html.includes('cargoEhDiretoriaFront') && html.includes("$('id-cargo').addEventListener('input', atualizarCampoSenha2)"));
  check('front: caixa de desbloqueio no painel + ação unlockDiretoria', html.includes('id="diretoria-box"') && html.includes('unlockDiretoria'));
  check('front: botões de exclusão definitiva presentes', html.includes('excluirParticipanteDef()') && html.includes('excluirCv(') && html.includes('excluirCvImp('));
}

// ---------- seed + base ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.master ? { master: true } : {}),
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
const identDe = (nome, cargo, cnpj, centro = 'Matriz') => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: centro, emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- RH comum: entra sem segunda senha e continua sem poderes ----------
const lgDanilo = await login('danilo');
{
  const me = await painel('me', { token: lgDanilo.token });
  check('Danilo: me diz que NÃO tem segunda senha nem cargo de diretoria', me.data.temSenhaDiretoria === false && me.data.diretoriaCargo === false, JSON.stringify(me.data));
  let r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', cnpjTeste('445556660001')) });
  check('Danilo (RH comum) salva a identificação SEM segunda senha → 200 (não é incomodado)', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('unlockDiretoria', { token: lgDanilo.token, senha2: '12345678' });
  check('Danilo: unlockDiretoria sem senha cadastrada → 403', r.status === 403, `status=${r.status}`);
  r = await painel('importCurriculos', { token: lgDanilo.token, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
  check('Danilo: importar currículos → 403', r.status === 403, `status=${r.status}`);
  r = await painel('excluirParticipante', { token: lgDanilo.token, codigo: '7001' });
  check('Danilo: excluir participante → 403', r.status === 403, `status=${r.status}`);
  r = await painel('excluirCurriculoImportado', { token: lgDanilo.token, id: 'imp-aaaa-bbbbbbbb' });
  check('Danilo: excluir currículo importado → 403 (o portão vem antes da validação)', r.status === 403, `status=${r.status}`);
  r = await painel('lookupParticipant', { token: lgDanilo.token, codigo: '7001' });
  check('Danilo: consultar continua liberado (RH mantém o trabalho normal)', r.status === 200, `status=${r.status}`);
}

// ---------- Aline: identificação de diretoria EXIGE a segunda senha ----------
const lgAline = await login('aline');
let tokAline = lgAline.token;
{
  let r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_ALINE) });
  check('Aline: identificação de diretoria SEM a segunda senha → 400', r.status === 400, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_ALINE), senha2: '00001111' });
  check('Aline: segunda senha ERRADA na identificação → 401 (e nada é salvo)', r.status === 401, `status=${r.status}`);
  const me = await painel('me', { token: tokAline });
  check('Aline: após o erro, continua sem identificação salva', me.data.needsIdentification === true, JSON.stringify(me.data));
  r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_ALINE), senha2: '13572468' });
  check('Aline: segunda senha certa → 200 e sessão desbloqueada', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const me2 = await painel('me', { token: tokAline });
  check('Aline: me mostra diretoria desbloqueada + canImportCurriculos', me2.data.diretoriaDesbloqueada === true && me2.data.canImportCurriculos === true && me2.data.diretoriaCargo === true, JSON.stringify(me2.data));
}

// ---------- Aline importa e exclui o importado; Danilo não ----------
let idImportado = null;
{
  let r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
  check('Aline desbloqueada importa currículo', r.status === 200 && r.data.importados === 1, `status=${r.status} ${JSON.stringify(r.data)}`);
  idImportado = ((r.data.resultados || [])[0] || {}).id;
  r = await painel('excluirCurriculoImportado', { token: lgDanilo.token, id: idImportado });
  check('Danilo: excluir o importado da Aline → 403', r.status === 403, `status=${r.status}`);
  r = await painel('excluirCurriculoImportado', { token: tokAline, id: idImportado });
  check('Aline desbloqueada exclui o importado', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const resp = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=${encodeURIComponent(tokAline)}&id=${encodeURIComponent(idImportado)}`);
  check('download do importado excluído → 404', resp.status === 404, `status=${resp.status}`);
}

// ---------- Augusto: lista do grupo só com desbloqueio ----------
const lgAugusto = await login('augusto');
{
  let r = await painel('saveIdentification', { token: lgAugusto.token, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001'), 'Central') });
  check('Augusto: identificação CEO sem a segunda senha → 400', r.status === 400, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgAugusto.token, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001'), 'Central'), senha2: '24681357' });
  check('Augusto: segunda senha certa na identificação → desbloqueado', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status}`);
  r = await painel('importGroupList', { token: lgAugusto.token, groupId: RAIZ_ALINE, arquivoNome: 'lista.pdf', linhas: [{ nome: 'Fulano da Lista', celular: '(11) 99999-0001' }] });
  check('Augusto desbloqueado importa a lista do grupo', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const lote = r.data.batchId;
  r = await painel('removeGroupImportBatch', { token: lgDanilo.token, groupId: RAIZ_ALINE, batchId: lote });
  check('Danilo: retirar lote importado → 403', r.status === 403, `status=${r.status}`);
  r = await painel('removeGroupImportBatch', { token: lgAugusto.token, groupId: RAIZ_ALINE, batchId: lote });
  check('Augusto desbloqueado retira o lote', r.status === 200 && r.data.ok === true, `status=${r.status}`);
}

// ---------- currículo recebido: excluir o arquivo sem apagar a ficha ----------
// A candidata 7001 envia o currículo pela Área (fluxo real).
{
  const r1 = await area('solicitarConfirmacao', { celular: '11987654321' });
  const r2 = await area('confirmarCodigo', { celular: '11987654321', codigo: enviados.get('11987654321') });
  if (r1.status !== 200 || r2.status !== 200) throw new Error('confirmação do candidato falhou');
  const r = await area('enviarCurriculo', { token: r2.data.token, codigo: '7001', caminho: 'vaga', vagaTexto: 'Vendedora', nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_CANDIDATO)) });
  check('candidata 7001 envia o currículo pela ferramenta', r.status === 200, `status=${r.status}`);
  let rr = await painel('excluirCurriculo', { token: lgDanilo.token, codigo: '7001' });
  check('Danilo: excluir currículo recebido → 403', rr.status === 403, `status=${rr.status}`);
}

// ---------- Sueli: trava após 5 erros na segunda senha ----------
const lgSueli = await login('sueli');
let tokSueli = lgSueli.token;
{
  const campos = identDe('Sueli Teste', 'Diretora', cnpjTeste('223344550001'));
  let r;
  for (let i = 0; i < 5; i++) {
    r = await painel('saveIdentification', { token: tokSueli, ...campos, senha2: '11112222' });
    if (r.status !== 401) break;
  }
  check('Sueli: 5ª segunda senha errada → 401 (e a trava arma)', r.status === 401, `status=${r.status}`);
  r = await painel('saveIdentification', { token: tokSueli, ...campos, senha2: '97531864' });
  check('Sueli: durante a trava, nem a senha CERTA entra → 429', r.status === 429, `status=${r.status}`);
  await sleep(3400); // PANEL_LOGIN_LOCK_S=3 neste teste
  r = await painel('saveIdentification', { token: tokSueli, ...campos, senha2: '97531864' });
  check('Sueli: vencida a trava, a senha certa salva e desbloqueia', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status} ${JSON.stringify(r.data)}`);
}

// ---------- Sueli exclui o currículo e depois o participante ----------
{
  let r = await painel('excluirCurriculo', { token: tokSueli, codigo: '7001' });
  check('Sueli desbloqueada exclui o currículo recebido da 7001', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const resp = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${encodeURIComponent(tokSueli)}&codigo=7001`);
  check('download do currículo excluído → 404', resp.status === 404, `status=${resp.status}`);
  r = await painel('lookupParticipant', { token: tokSueli, codigo: '7001' });
  check('a FICHA da 7001 continua (só o currículo saiu)', r.status === 200, `status=${r.status}`);
  r = await painel('excluirParticipante', { token: tokSueli, codigo: '7001' });
  check('Sueli desbloqueada exclui a participante 7001 definitivamente', r.status === 200 && r.data.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('lookupParticipant', { token: tokSueli, codigo: '7001' });
  check('consulta da excluída → 404', r.status === 404, `status=${r.status}`);
  r = await painel('syncParticipants', { records }, process.env.PANEL_API_KEY);
  check('sincronização NÃO ressuscita a excluída (lápide respeitada)', r.status === 200 && r.data.skippedExcluidos >= 1, JSON.stringify(r.data));
  r = await painel('lookupParticipant', { token: tokSueli, codigo: '7001' });
  check('depois da sincronização, a excluída continua fora → 404', r.status === 404, `status=${r.status}`);
  r = await painel('listParticipants', { token: tokSueli });
  const todos = [...(r.data.completos || []), ...(r.data.outros || []), ...(r.data.soParticiparam || [])];
  check('a lista de participantes não mostra a excluída (e mostra a 7002)', !todos.some((p) => p.codigo === '7001') && todos.some((p) => p.codigo === '7002'), JSON.stringify(todos.map((p) => p.codigo)));
}

// ---------- o desbloqueio é POR SESSÃO ----------
{
  await painel('logout', { token: tokAline });
  const lg2 = await login('aline');
  tokAline = lg2.token;
  const me = await painel('me', { token: tokAline });
  check('Aline em sessão nova: diretoria travada de novo', me.data.diretoriaDesbloqueada === false && me.data.canImportCurriculos === false, JSON.stringify(me.data));
  let r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfFake(TEXTO_VERDE)) }] });
  check('Aline em sessão nova: importar → 403 até desbloquear', r.status === 403, `status=${r.status}`);
  // E com cargo COMUM na mesma sessão travada, salvar não pede senha2
  // nem desbloqueia nada (o campo nem aparece para cargo comum).
  r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Gerente de RH', CNPJ_ALINE), senha2: '' });
  check('Aline com cargo comum (sessão travada): salva sem senha2 e segue sem poderes', r.status === 200 && r.data.diretoriaCargo === false && r.data.diretoriaDesbloqueada === false, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('saveIdentification', { token: tokAline, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_ALINE), senha2: '13572468' });
  check('Aline volta a diretora + senha2 → desbloqueia de novo', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status}`);
}

// ---------- re-seed sem dirHash preserva a segunda senha ----------
{
  await painel('seedUsers', {
    users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha), ...(u.master ? { master: true } : {}) })),
  }, process.env.PANEL_API_KEY);
  const lg3 = await login('aline');
  const r = await painel('unlockDiretoria', { token: lg3.token, senha2: '13572468' });
  check('re-seed antigo (sem dirHash) PRESERVA a segunda senha da Aline', r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status} ${JSON.stringify(r.data)}`);
}

console.log(`\n== teste-diretoria: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
