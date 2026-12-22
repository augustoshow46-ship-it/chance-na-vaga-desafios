// Teste de ponta a ponta LOCAL do PORTÃO DE ENTRADA DOS CONTATOS DE
// RECUPERAÇÃO (item 22 de api/panel.js; correção exigida pelo Augusto
// em 22 dez 2026, 02:51). A Etapa 17 (teste-recuperacao.mjs) cobrava
// os contatos só no SALVAR a identificação — o Augusto, com a
// identificação antiga já salva, entrou com login + segunda senha de
// diretoria e NÃO foi cobrado. Este teste prova a correção:
// - o ESTADO LEGADO é construído de verdade: identificação salva e
//   contatos apagados direto no KV local (como ficou o registro de
//   quem se identificou antes da Etapa 17 existir);
// - com identificação e SEM contatos: "me" responde (é a exceção que
//   avisa a tela), mas TODA ação do painel — consulta, pastas,
//   unlockDiretoria (mesmo com a senha2 CERTA) e até o download por
//   GET — responde 403 com needsRecuperacao;
// - as exceções são só saveIdentification, "me" e logout: completar
//   o cadastro pelo saveIdentification LIBERA o painel na hora
//   (consulta volta a responder e o unlockDiretoria volta a aceitar
//   a senha2);
// - quem NUNCA teve identificação cai primeiro no portão antigo
//   (403 needsIdentification) — precedência preservada;
// - quem já cadastrou os contatos nunca vê o portão: consulta e GET
//   passam direto (400/404 das validações normais, nunca 403 da
//   cobrança);
// - a tela: entrar/abrirPainel desviam para completar o cadastro
//   quando needsRecuperacao, com o aviso do portão.
// TUDO fictício. Rode: node test/teste-recuperacao-portao.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-teste-portao';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'legado', label: 'Legado (admin)', role: 'admin', senha: 'Teste!Legado#2026', senha2: '24681357' },
  { id: 'novo', label: 'Novo', role: 'recruiter', senha: 'Teste!Novo#2026' },
  { id: 'completo', label: 'Completo', role: 'recruiter', senha: 'Teste!Completo#2026' },
];
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
const CNPJ_A = cnpjTeste('112223330001');
const CNPJ_B = cnpjTeste('445556660001');

// ---------- servidor ----------
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    return panel(req, res);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(action, extra = {}, key = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['x-panel-key'] = key;
  const resp = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ action, ...extra }) });
  return { status: resp.status, data: await resp.json().catch(() => ({})) };
}
const painel = (action, extra, key) => call(action, extra, key);

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- front-end: o desvio para completar o cadastro ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('front: existe a função mostrarCompletarCadastro', html.includes('mostrarCompletarCadastro'));
  check('front: entrar desvia quando needsRecuperacao', html.includes('r.needsIdentification || r.needsRecuperacao'));
  check('front: abrirPainel desvia quando needsRecuperacao', html.includes('me.needsIdentification || me.needsRecuperacao'));
  check('front: aviso do portão presente, com o título de completar o cadastro',
    html.includes('ident-aviso-portao') && html.includes('Falta completar o seu cadastro')
    && html.includes('Complete seu cadastro para continuar'));
}

// ---------- seed + login ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
  })),
}, process.env.PANEL_API_KEY);

async function login(id) {
  const u = USERS.find((x) => x.id === id);
  const r = await painel('login', { username: id, password: u.senha });
  if (r.status !== 200) throw new Error(`login ${id}: ${r.status}`);
  return r.data;
}
const identDe = (nome, cargo, cnpj, centro = 'Matriz') => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: centro });
const REC = { emailRecuperacao: 'portao.teste@teste.com', celularRecuperacao: '(11) 98765-4444' };

// ---------- LEGADO: o caso do Augusto (identificação salva, contatos vazios) ----------
const lgLegado = await login('legado');
const tkLegado = lgLegado.token;
{
  // Primeiro salva a identificação COM os contatos (único caminho que a
  // Etapa 17 deixa) — depois o teste APAGA os contatos direto no KV,
  // reproduzindo o registro de quem se identificou antes da Etapa 17.
  let r = await painel('saveIdentification', {
    token: tkLegado, ...identDe('Legado Teste', 'Diretor', CNPJ_A), senha2: '24681357', ...REC,
  });
  check('legado: preparação — salvar identificação com contatos + senha2 → 200', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('listParticipants', { token: lgLegado.token });
  check('legado: preparação — com contatos, a consulta responde 200', r.status === 200, `status=${r.status}`);

  const kv = globalThis.__panelLocalKv;
  const item = kv.get('panel:user:legado');
  const registro = JSON.parse(item.value);
  registro.recuperacao = null;
  kv.set('panel:user:legado', { value: JSON.stringify(registro), exp: item.exp });
  check('legado: estado legado construído — tem identificação e NÃO tem contatos',
    Boolean(registro.ident) && panel.temRecuperacao(registro) === false);

  r = await painel('me', { token: lgLegado.token });
  check('portão: "me" responde (exceção) com needsRecuperacao=true e needsIdentification=false',
    r.status === 200 && r.data.needsRecuperacao === true && r.data.needsIdentification === false,
    `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('listParticipants', { token: lgLegado.token });
  check('portão: consulta (listParticipants) → 403 needsRecuperacao',
    r.status === 403 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('lookupParticipant', { token: lgLegado.token, codigo: '7001' });
  check('portão: consulta por código (lookupParticipant) → 403 needsRecuperacao',
    r.status === 403 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('listMyFolders', { token: lgLegado.token });
  check('portão: pastas (listMyFolders) → 403 needsRecuperacao',
    r.status === 403 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('unlockDiretoria', { token: lgLegado.token, senha2: '24681357' });
  check('portão: unlockDiretoria mesmo com a senha2 CERTA → 403 needsRecuperacao (a senha nem é conferida)',
    r.status === 403 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  const dl = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${tkLegado}&codigo=7001`);
  const dlData = await dl.json().catch(() => ({}));
  check('portão: download por GET → 403 needsRecuperacao',
    dl.status === 403 && dlData.needsRecuperacao === true, `status=${dl.status} ${JSON.stringify(dlData)}`);

  // Completar o cadastro pela exceção (saveIdentification) libera tudo.
  r = await painel('saveIdentification', { token: lgLegado.token, ...identDe('Legado Teste', 'Diretor', CNPJ_A), ...REC });
  check('liberação: completar o cadastro (saveIdentification com os contatos) → 200, needsRecuperacao=false',
    r.status === 200 && r.data.needsRecuperacao === false, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('listParticipants', { token: lgLegado.token });
  check('liberação: a consulta volta a responder 200 depois de cadastrar', r.status === 200, `status=${r.status}`);
  r = await painel('unlockDiretoria', { token: lgLegado.token, senha2: '24681357' });
  check('liberação: unlockDiretoria com a senha2 certa volta a funcionar → 200',
    r.status === 200 && r.data.diretoriaDesbloqueada === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('logout', { token: lgLegado.token });
  check('exceção: logout responde 200', r.status === 200, `status=${r.status}`);
}

// ---------- NOVO: sem identificação, o portão antigo vem primeiro ----------
const lgNovo = await login('novo');
{
  let r = await painel('listParticipants', { token: lgNovo.token });
  check('precedência: sem identificação, a consulta cai no 403 needsIdentification de sempre (não no da recuperação)',
    r.status === 403 && r.data.needsIdentification === true && r.data.needsRecuperacao !== true,
    `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('saveIdentification', { token: lgNovo.token, ...identDe('Novo Teste', 'Recrutador', CNPJ_B) });
  check('novo: salvar sem os contatos segue 400 needsRecuperacao (Etapa 17 intacta)',
    r.status === 400 && r.data.needsRecuperacao === true, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgNovo.token, ...identDe('Novo Teste', 'Recrutador', CNPJ_B), ...REC });
  check('novo: salvar com os contatos → 200', r.status === 200, `status=${r.status}`);
  r = await painel('listParticipants', { token: lgNovo.token });
  check('novo: depois de completar, a consulta responde 200 (o portão não prende quem completou)',
    r.status === 200, `status=${r.status}`);
}

// ---------- COMPLETO: quem já cadastrou nunca vê o portão ----------
const lgCompleto = await login('completo');
const tkCompleto = lgCompleto.token;
{
  let r = await painel('saveIdentification', { token: lgCompleto.token, ...identDe('Completo Teste', 'Recrutador', CNPJ_B), ...REC });
  check('completo: preparação — salvar com os contatos → 200', r.status === 200, `status=${r.status}`);
  r = await painel('listParticipants', { token: lgCompleto.token });
  check('completo: consulta responde 200 direto, sem cobrança', r.status === 200 && r.data.needsRecuperacao !== true, `status=${r.status}`);
  const dlRuim = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${tkCompleto}&codigo=abc`);
  check('completo: GET com código inválido → 400 da validação normal (passou pelo portão)',
    dlRuim.status === 400, `status=${dlRuim.status}`);
  const dlSem = await fetch(`${base}/api/panel?action=downloadCurriculo&token=${tkCompleto}&codigo=7001`);
  check('completo: GET de participante sem currículo → 404 (passou pelo portão, não é 403 da cobrança)',
    dlSem.status === 404, `status=${dlSem.status}`);
}

console.log(`\n== teste-recuperacao-portao: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
