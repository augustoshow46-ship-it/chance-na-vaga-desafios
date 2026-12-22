// Teste de ponta a ponta LOCAL dos CONTATOS DE RECUPERAÇÃO DE SENHA
// (item 19 de api/panel.js; Etapa 17 da ARQUITETURA): todo usuário do
// painel cadastra e-mail + celular de recuperação, cobrados na
// identificação de quem ainda não tem. O que prova:
// - unidade: validação de e-mail/celular e o mascaramento (a visão
//   pública nunca contém os valores completos);
// - o front-end tem os campos, o aviso com as palavras do Augusto e
//   envia os dois campos no salvar;
// - login/"me" de usuário novo: needsRecuperacao=true, recuperacao=null;
// - identificação SEM os contatos → 400 (needsRecuperacao) e NÃO
//   conclui: a identificação segue sem salvar (o portão responde 403);
// - com os dois VÁLIDOS → 200, grava, e as respostas (login, "me" e o
//   próprio salvar) trazem só a visão MASCARADA — o e-mail e o celular
//   completos não aparecem em NENHUMA resposta;
// - e-mail inválido → 400; celular inválido (curto/longo) → 400;
// - quem já cadastrou NÃO é cobrado de novo: salvar sem os campos →
//   200 e os contatos ficam os mesmos;
// - ATUALIZAR exige os dois de novo: só um campo → 400; os dois novos
//   válidos → 200 e a máscara muda para os novos valores;
// - re-seed preserva os contatos cadastrados;
// - diretoria: sem os contatos, a identificação de quem tem cargo de
//   diretoria é barrada pela cobrança (400 needsRecuperacao) ANTES da
//   conferência da segunda senha — nem a senha2 certa salva sem os
//   contatos, e a errada nem é conferida; com os contatos + senha2
//   certa → 200 desbloqueado.
// A cobrança mora no saveIdentification e olha SÓ para os contatos
// (não para a identificação): o caso real do Augusto — identificação
// antiga já salva, contatos vazios — cai no mesmo ramo quando ele
// salvar a identificação de novo ("Editar minha identificação").
// NENHUM envio de recuperação é testado: ele não existe nesta leva.
// TUDO fictício. Rode: node test/teste-recuperacao.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-teste';

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');

// ---------- usuários fictícios ----------
const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
  { id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' },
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

// ---------- unidade: validação e mascaramento ----------
{
  check('email: válido simples passa e normaliza', panel.emailRecuperacaoValido('  Pessoa@Teste.COM ') === 'pessoa@teste.com');
  check('email: sem @, sem domínio e com espaço são inválidos',
    panel.emailRecuperacaoValido('pessoa') === null
    && panel.emailRecuperacaoValido('pessoa@teste') === null
    && panel.emailRecuperacaoValido('pes soa@teste.com') === null
    && panel.emailRecuperacaoValido('') === null);
  check('celular: 11 dígitos com máscara passa e sai só dígitos', panel.celularRecuperacaoValido('(11) 98765-1111') === '11987651111');
  check('celular: 10 dígitos (fixo com DDD) passa', panel.celularRecuperacaoValido('1132651111') === '1132651111');
  check('celular: curto (9) e longo (12) são inválidos',
    panel.celularRecuperacaoValido('119876511') === null
    && panel.celularRecuperacaoValido('119876511112') === null
    && panel.celularRecuperacaoValido('') === null);
  const u = { recuperacao: { email: 'danilo.recuperacao@teste.com', celular: '11987651111' } };
  const pub = panel.publicRecuperacao(u);
  check('máscara: e-mail esconde o miolo e mantém o domínio', pub.emailMascarado === 'da•••@teste.com', pub.emailMascarado);
  check('máscara: celular mostra só os 4 últimos dígitos', pub.celularMascarado === '(••) •••••-1111', pub.celularMascarado);
  check('máscara: a visão pública NÃO contém os valores completos',
    !JSON.stringify(pub).includes('danilo.recuperacao@teste.com') && !JSON.stringify(pub).includes('11987651111'));
  check('sem contatos: temRecuperacao=false e visão pública=null',
    panel.temRecuperacao({ recuperacao: null }) === false && panel.publicRecuperacao({ recuperacao: null }) === null);
}

// ---------- front-end: campos, aviso e envio ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  check('front: campos de e-mail e celular de recuperação existem na identificação',
    html.includes('id="id-rec-email"') && html.includes('id="id-rec-celular"'));
  check('front: aviso com as palavras do Augusto está na página',
    html.includes('Para concluir seu acesso, cadastre um e-mail e um celular seus — são eles que recuperam sua senha se você esquecer.'));
  check('front: salvar envia emailRecuperacao e celularRecuperacao',
    html.includes('emailRecuperacao:') && html.includes('celularRecuperacao:'));
  check('front: a cobrança/máscara é montada por atualizarCamposRecuperacao',
    html.includes('atualizarCamposRecuperacao') && html.includes('emailMascarado') && html.includes('celularMascarado'));
}

// ---------- seed + login ----------
await painel('seedUsers', {
  users: USERS.map((u) => ({
    id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
    ...(u.master ? { master: true } : {}),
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
const REC_DANILO = { emailRecuperacao: 'danilo.recuperacao@teste.com', celularRecuperacao: '(11) 98765-1111' };

// ---------- Danilo: a cobrança no primeiro acesso ----------
const lgDanilo = await login('danilo');
{
  check('login: usuário novo vem com needsRecuperacao=true e recuperacao=null',
    lgDanilo.needsRecuperacao === true && lgDanilo.recuperacao === null, JSON.stringify(lgDanilo));
  let r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B) });
  check('sem os contatos: salvar a identificação → 400 com needsRecuperacao',
    r.status === 400 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('me', { token: lgDanilo.token });
  check('não concluiu: "me" segue needsIdentification=true após o 400',
    r.data.needsIdentification === true, JSON.stringify(r.data));
  r = await painel('listParticipants', { token: lgDanilo.token });
  check('não concluiu: ação depois do portão segue barrada (403 needsIdentification)',
    r.status === 403 && r.data.needsIdentification === true, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), emailRecuperacao: 'danilo-sem-dominio', celularRecuperacao: '11987651111' });
  check('e-mail inválido → 400', r.status === 400, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), emailRecuperacao: 'danilo.recuperacao@teste.com', celularRecuperacao: '987651111' });
  check('celular inválido (sem DDD) → 400', r.status === 400, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), emailRecuperacao: 'danilo.recuperacao@teste.com' });
  check('só o e-mail (sem o celular) → 400', r.status === 400, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), ...REC_DANILO });
  check('com os dois válidos: salvar → 200 e a resposta traz só a máscara',
    r.status === 200 && r.data.needsRecuperacao === false
    && r.data.recuperacao && r.data.recuperacao.emailMascarado === 'da•••@teste.com'
    && r.data.recuperacao.celularMascarado === '(••) •••••-1111',
    `status=${r.status} ${JSON.stringify(r.data)}`);
  check('a resposta do salvar NÃO contém os valores completos',
    !JSON.stringify(r.data).includes('danilo.recuperacao@teste.com') && !JSON.stringify(r.data).includes('11987651111'));
}

// ---------- Danilo: já cadastrado não é cobrado; atualizar exige os dois ----------
{
  let r = await painel('me', { token: lgDanilo.token });
  check('"me": needsRecuperacao=false e máscara presente (sem valores completos)',
    r.data.needsRecuperacao === false && r.data.recuperacao.emailMascarado === 'da•••@teste.com'
    && !JSON.stringify(r.data).includes('danilo.recuperacao@teste.com')
    && !JSON.stringify(r.data).includes('11987651111'), JSON.stringify(r.data));
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B) });
  check('já cadastrado: salvar SEM os campos → 200 (não é cobrado de novo)', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('me', { token: lgDanilo.token });
  check('já cadastrado: os contatos continuam os mesmos depois de salvar sem os campos',
    r.data.recuperacao.celularMascarado === '(••) •••••-1111', JSON.stringify(r.data.recuperacao));
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), emailRecuperacao: 'danilo.novo@teste.com' });
  check('atualizar com SÓ um campo → 400', r.status === 400, `status=${r.status}`);
  r = await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', CNPJ_B), emailRecuperacao: 'danilo.novo@teste.com', celularRecuperacao: '21987652222' });
  check('atualizar com os DOIS novos válidos → 200 e a máscara muda',
    r.status === 200 && r.data.recuperacao.emailMascarado === 'da•••@teste.com'
    && r.data.recuperacao.celularMascarado === '(••) •••••-2222',
    `status=${r.status} ${JSON.stringify(r.data)}`);
  check('a resposta da atualização NÃO contém os valores completos novos',
    !JSON.stringify(r.data).includes('danilo.novo@teste.com') && !JSON.stringify(r.data).includes('21987652222'));
}

// ---------- re-seed preserva os contatos ----------
{
  await painel('seedUsers', {
    users: USERS.map((u) => ({
      id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha),
      ...(u.master ? { master: true } : {}),
      ...(u.senha2 ? { dirHash: panel.hashPassword(u.senha2) } : {}),
    })),
  }, process.env.PANEL_API_KEY);
  const r = await painel('me', { token: lgDanilo.token });
  check('re-seed: os contatos de recuperação do Danilo sobrevivem',
    r.data.needsRecuperacao === false && r.data.recuperacao.celularMascarado === '(••) •••••-2222',
    JSON.stringify(r.data));
}

// ---------- Aline (diretoria): a cobrança vem ANTES da segunda senha ----------
const lgAline = await login('aline');
{
  let r = await painel('saveIdentification', { token: lgAline.token, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_A), senha2: '13572468' });
  check('diretoria sem contatos: nem com a senha2 CERTA salva → 400 needsRecuperacao',
    r.status === 400 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('saveIdentification', { token: lgAline.token, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_A), senha2: '00000000' });
  check('diretoria sem contatos: a senha2 ERRADA nem é conferida → 400 needsRecuperacao (não 401)',
    r.status === 400 && r.data.needsRecuperacao === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('saveIdentification', {
    token: lgAline.token, ...identDe('Aline Teste', 'Diretora de RH', CNPJ_A), senha2: '13572468',
    emailRecuperacao: 'aline.recuperacao@teste.com', celularRecuperacao: '11987653333',
  });
  check('diretoria com contatos + senha2 certa → 200 e desbloqueada',
    r.status === 200 && r.data.diretoriaDesbloqueada === true && r.data.needsRecuperacao === false,
    `status=${r.status} ${JSON.stringify(r.data)}`);
  check('a resposta da Aline NÃO contém os contatos completos dela',
    !JSON.stringify(r.data).includes('aline.recuperacao@teste.com') && !JSON.stringify(r.data).includes('11987653333'));
}

console.log(`\n== teste-recuperacao: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
