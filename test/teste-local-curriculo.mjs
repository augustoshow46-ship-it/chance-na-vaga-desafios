// Teste LOCAL da ETAPA 96 — LOCAL DO CURRÍCULO NO REGISTRO (sugestão
// do Fábio, assessor de imprensa, relay do Augusto em 30 dez 2026):
// além de nome/telefone/profissão, a varredura aproveita o que quase
// todo currículo traz — CEP, bairro, cidade e UF — e grava no
// REGISTRO do participante (o "formulário" dele):
//   (a) extração: CEP (00000-000 e rotulado 00000000), cidade, UF
//       (sigla OU nome do estado) e BAIRRO (rotulado ou colado na
//       cidade no endereço) — sem o dado no texto, nada é inventado;
//   (b) endereço completo continua EXCESSO (Etapa 94): logradouro +
//       número NUNCA vira campo de local — só o nome do bairro entra;
//   (c) o registro nasce com cep/bairro/cidade/uf e o painel enxerga:
//       cartão (lookup), listas, busca por CEP+raio (buscarCepCargo)
//       e Pesquisa Avançada (cidade, UF e CEP+raio);
//   (d) SÓ PREENCHE CAMPO VAZIO: reenvio com outro local NÃO
//       sobrescreve o que já estava gravado; reenvio com local
//       completa o registro que nasceu sem.
// TUDO fictício. Rode: node test/teste-local-curriculo.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['local', 'test', 'key'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const curriculo = require('../api/_curriculo.js');

// ---------- fixture: PDF mínimo (mesma técnica dos demais testes) ----------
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
const telFmt = (cel) => '(' + cel.slice(0, 2) + ') ' + cel.slice(2, 7) + '-' + cel.slice(7);

// CV com local completo E endereço completo (rua + número = excesso
// da Etapa 94): o bairro é o "Centro"; rua/número não viram campo.
const cvLocalCompleto = (cel) => [
  'Marina Local Teste',
  'E-mail: marina.teste@exemplo.com',
  'WhatsApp: ' + telFmt(cel),
  'Nascimento: 10/05/1995',
  'Rua das Flores, 123 - Centro',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
// CV limpo com OUTRO local (bairro rotulado, CEP de Moema).
const cvOutroLocal = (cel) => [
  'Marina Local Teste',
  'E-mail: marina.teste@exemplo.com',
  'WhatsApp: ' + telFmt(cel),
  'Nascimento: 10/05/1995',
  'Bairro: Moema',
  'CEP: 04077-000',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
// CV sem local nenhum.
const cvSemLocal = (cel) => [
  'Marina Local Teste',
  'E-mail: marina.teste@exemplo.com',
  'WhatsApp: ' + telFmt(cel),
  'Nascimento: 10/05/1995',
  'Experiência com vendas e atendimento ao público.',
];
// CV com UF por extenso e bairro rotulado (Campinas/SP).
const cvUfNome = (cel) => [
  'Marina Local Teste',
  'E-mail: marina.teste@exemplo.com',
  'WhatsApp: ' + telFmt(cel),
  'Nascimento: 10/05/1995',
  'Bairro: Cambuí',
  'CEP: 13010-000',
  'Campinas - São Paulo',
  'Experiência com vendas e atendimento ao público.',
];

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

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- preparação: recrutador ----------
const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

// ---------- U) unidades de extração ----------
{
  const d = curriculo.extrairDados(cvLocalCompleto('11911112222').join('\n'), 'cv.pdf');
  check('U1: CEP/cidade/UF/bairro do endereço completo (bairro = Centro)',
    d.cep === '01311-200' && d.cidade === 'São Paulo' && d.uf === 'SP' && d.bairro === 'Centro',
    JSON.stringify({ cep: d.cep, cidade: d.cidade, uf: d.uf, bairro: d.bairro }));
  check('U1b: logradouro e número NÃO entram em campo nenhum de local',
    !/Flores|123/.test([d.cep, d.bairro, d.cidade, d.uf].join(' ')),
    JSON.stringify({ cep: d.cep, bairro: d.bairro, cidade: d.cidade, uf: d.uf }));
}
{
  const d = curriculo.extrairDados(cvUfNome('11911112222').join('\n'), 'cv.pdf');
  check('U2: UF pelo NOME do estado ("Campinas - São Paulo" → SP) + bairro rotulado',
    d.uf === 'SP' && d.cidade === 'Campinas' && d.bairro === 'Cambuí' && d.cep === '13010-000',
    JSON.stringify({ cep: d.cep, cidade: d.cidade, uf: d.uf, bairro: d.bairro }));
}
{
  const d = curriculo.extrairDados('Rui Tavares\nCidade: Recife\nEstado: Pernambuco\nCEP: 50010-000\n(81) 99988-7766', 'cv.pdf');
  check('U3: "Estado: Pernambuco" por extenso → PE, cidade rotulada',
    d.uf === 'PE' && d.cidade === 'Recife', JSON.stringify({ cidade: d.cidade, uf: d.uf }));
}
{
  const d = curriculo.extrairDados(cvSemLocal('11911112222').join('\n'), 'cv.pdf');
  check('U4: CV sem local → os 4 campos vazios (nada inventado)',
    d.cep === '' && d.cidade === '' && d.uf === '' && d.bairro === '',
    JSON.stringify({ cep: d.cep, cidade: d.cidade, uf: d.uf, bairro: d.bairro }));
}
{
  const d = curriculo.extrairDados('Leo Dias\nBairro: Moema\nCEP: 04077000\nSão Paulo - SP\n(11) 94444-5555', 'cv.pdf');
  check('U5: CEP de 8 dígitos rotulado (04077000) normaliza para 04077-000',
    d.cep === '04077-000' && d.bairro === 'Moema', JSON.stringify({ cep: d.cep, bairro: d.bairro }));
}

async function enviar(cel, linhas, nomeArquivo) {
  const st = await area('estagiarCurriculo', { nomeArquivo, arquivoBase64: b64(pdfFake(linhas)) });
  if (st.status !== 200) return st;
  return area('concluirEnvio', {
    stagedToken: st.data.stagedToken, celular: cel, nome: 'Marina Local Teste',
    destinos: { banco: { area: 'Vendas' } },
  });
}

// ---------- F1) nascimento com local completo ----------
const CEL_A = '11911112222';
r = await enviar(CEL_A, cvLocalCompleto(CEL_A), 'cv-local.pdf');
check('F1: conclui com código (o excesso do endereço não bloqueia — Etapa 94)',
  r.status === 200 && /^\d{8}$/.test(String(r.data.codigo || '')), JSON.stringify(r.data));
check('F1b: excessoTipos segue discriminando o endereço completo (Etapa 94 intacta)',
  Array.isArray(r.data.excessoTipos) && r.data.excessoTipos.includes('endereço completo'),
  JSON.stringify(r.data.excessoTipos));
const codA = String(r.data.codigo);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codA });
{
  const p = r.data.participant || {};
  check('F2: REGISTRO nasce com cep/bairro/cidade/uf do currículo',
    p.cep === '01311-200' && p.bairro === 'Centro' && p.cidade === 'São Paulo' && p.uf === 'SP',
    JSON.stringify({ cep: p.cep, bairro: p.bairro, cidade: p.cidade, uf: p.uf }));
  check('F2b: rua e número não aparecem em nenhum campo de local do registro',
    !/Flores|123/.test([p.cep, p.bairro, p.cidade, p.uf].join(' ')),
    JSON.stringify({ cep: p.cep, bairro: p.bairro, cidade: p.cidade, uf: p.uf }));
}
r = await painel('listParticipants', { token: tokDanilo });
{
  const todos = [...(r.data.completos || []), ...(r.data.outros || [])];
  const c = todos.find((p) => p.codigo === codA);
  check('F3: listas do painel carregam o local do registro',
    Boolean(c) && c.cep === '01311-200' && c.bairro === 'Centro' && c.cidade === 'São Paulo' && c.uf === 'SP',
    JSON.stringify(c || {}));
}

// ---------- F4/F5) buscas enxergam quem só tem o local do currículo ----------
r = await painel('buscarCepCargo', { token: tokDanilo, cep: '01311-200', raioKm: 10, cargo: 'vendas' });
{
  const dentro = r.data.dentro || [];
  const it = dentro.find((i) => i.codigo === codA);
  check('F4: busca CEP+raio acha o participante (distância medida) com o bairro no item',
    r.status === 200 && Boolean(it) && it.bairro === 'Centro' && typeof it.distanciaKm === 'number',
    `status=${r.status} dentro=${JSON.stringify(dentro.map((i) => i.codigo))} ${JSON.stringify(r.data).slice(0, 200)}`);
}
r = await painel('pesquisaAvancada', { token: tokDanilo, cidade: 'São Paulo' });
check('F5: Pesquisa Avançada por CIDADE acha o participante',
  r.status === 200 && (r.data.itens || []).some((i) => i.codigo === codA),
  `status=${r.status} itens=${JSON.stringify((r.data.itens || []).map((i) => i.codigo))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, uf: 'SP' });
check('F5b: Pesquisa Avançada por UF acha o participante',
  r.status === 200 && (r.data.itens || []).some((i) => i.codigo === codA),
  `status=${r.status} itens=${JSON.stringify((r.data.itens || []).map((i) => i.codigo))}`);
r = await painel('pesquisaAvancada', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
check('F5c: Pesquisa Avançada por CEP+raio acha o participante',
  r.status === 200 && (r.data.itens || []).some((i) => i.codigo === codA),
  `status=${r.status} itens=${JSON.stringify((r.data.itens || []).map((i) => i.codigo))} ${JSON.stringify(r.data).slice(0, 200)}`);

// ---------- F6) sem local: nada inventado ----------
const CEL_B = '21963334444';
r = await enviar(CEL_B, cvSemLocal(CEL_B), 'cv-sem-local.pdf');
const codB = String(r.data.codigo || '');
check('F6: CV sem local conclui igual, com código',
  r.status === 200 && /^\d{8}$/.test(codB), JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codB });
{
  const p = r.data.participant || {};
  check('F6b: registro sem local — os 4 campos vazios',
    !p.cep && !p.bairro && !p.cidade && !p.uf,
    JSON.stringify({ cep: p.cep, bairro: p.bairro, cidade: p.cidade, uf: p.uf }));
}

// ---------- F7) reenvio completa o que estava vazio ----------
r = await enviar(CEL_B, cvOutroLocal(CEL_B), 'cv-outro-local.pdf');
check('F7: reenvio do mesmo celular mantém o código', r.status === 200 && String(r.data.codigo) === codB, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codB });
{
  const p = r.data.participant || {};
  check('F7b: campos vazios foram COMPLETADOS pelo reenvio (Moema/04077-000)',
    p.cep === '04077-000' && p.bairro === 'Moema' && p.cidade === 'São Paulo' && p.uf === 'SP',
    JSON.stringify({ cep: p.cep, bairro: p.bairro, cidade: p.cidade, uf: p.uf }));
}

// ---------- F8) o gravado MANDA: reenvio com outro local não sobrescreve ----------
r = await enviar(CEL_A, cvOutroLocal(CEL_A), 'cv-troca-local.pdf');
check('F8: reenvio conclui no mesmo código', r.status === 200 && String(r.data.codigo) === codA, JSON.stringify(r.data));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codA });
{
  const p = r.data.participant || {};
  check('F8b: local ORIGINAL preservado (01311-200/Centro — o do registro manda)',
    p.cep === '01311-200' && p.bairro === 'Centro',
    JSON.stringify({ cep: p.cep, bairro: p.bairro }));
  check('F8c: o CV novo (limpo) substituiu o guardado — excesso apagou, como sempre',
    Array.isArray(p.excessoTipos) && p.excessoTipos.length === 0 && !p.excessoDados,
    JSON.stringify({ t: p.excessoTipos, e: p.excessoDados }));
}

// ---------- F9) UF por extenso ponta a ponta ----------
const CEL_C = '31955556666';
r = await enviar(CEL_C, cvUfNome(CEL_C), 'cv-uf-nome.pdf');
const codC = String(r.data.codigo || '');
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codC });
{
  const p = r.data.participant || {};
  check('F9: registro com cidade Campinas, UF SP (do nome do estado), bairro Cambuí, CEP 13010-000',
    p.cidade === 'Campinas' && p.uf === 'SP' && p.bairro === 'Cambuí' && p.cep === '13010-000',
    JSON.stringify({ cep: p.cep, bairro: p.bairro, cidade: p.cidade, uf: p.uf }));
}

console.log(`\n== teste-local-curriculo: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
