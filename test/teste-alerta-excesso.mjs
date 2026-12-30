// Teste LOCAL da ETAPA 94 — ALERTA VERMELHO DO EXCESSO (ordem do
// Augusto, 30 dez 2026, 12:30): a varredura do currículo enviado
// encontra CPF, RG e/ou endereço completo →
//   (a) o resumo do ESTÁGIO já carrega os TIPOS (só rótulos — nunca
//       os valores) pra página acender o colchete vermelho na hora;
//   (b) o envio CONCLUI IGUAL (código nasce, nada bloqueia) e a
//       resposta repete os tipos pra tela de recebido;
//   (c) o painel vê o selo discriminado no cartão (lookup + listas);
//   (d) o REENVIO corrigido do mesmo celular SUBSTITUI o currículo
//       guardado (mesmo código) e o alerta SOME dos dois lados.
// CV limpo NÃO pode gerar alerta nenhum. TUDO fictício.
// Rode: node test/teste-alerta-excesso.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['chave', 'local', 'de', 'teste'].join('-');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');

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

// Currículo LIMPO: só o que o currículo certo traz (nome, ano de
// nascimento, WhatsApp, e-mail, CEP, cidade/UF) + experiência.
const cvLimpo = (cel) => [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (' + cel.slice(0, 2) + ') ' + cel.slice(2, 7) + '-' + cel.slice(7),
  'Nascimento: 10/05/1995',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas e atendimento ao público.',
];
// Currículo COM EXCESSO: os três tipos de uma vez (CPF válido de
// teste, RG formatado, endereço completo com logradouro + número).
const cvExcesso = (cel) => [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (' + cel.slice(0, 2) + ') ' + cel.slice(2, 7) + '-' + cel.slice(7),
  'Nascimento: 10/05/1995',
  'CPF: 529.982.247-25',
  'RG: 12.345.678-9',
  'Rua das Flores, 123 - Centro',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência com vendas em loja de calçados.',
];
// Só CPF (discriminação: o alerta lista só o que achou).
const cvSoCpf = (cel) => [
  'Juliana Amostra Teste',
  'E-mail: juliana.teste@exemplo.com',
  'WhatsApp: (' + cel.slice(0, 2) + ') ' + cel.slice(2, 7) + '-' + cel.slice(7),
  'Nascimento: 10/05/1995',
  'CPF: 529.982.247-25',
  'CEP: 01311-200',
  'São Paulo - SP',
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

// ---------- preparação: recrutador para conferir o painel ----------
const USERS = [{ id: 'danilo', label: 'Danilo', role: 'recruiter', senha: 'Teste!Danilo#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'danilo', password: USERS[0].senha });
const tokDanilo = r.data.token;
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
await painel('saveIdentification', { token: tokDanilo, nome: 'Danilo Teste', cargo: 'Recrutador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const CEL_EXCESSO = '11911112222';
const CEL_LIMPO = '21963334444';
const CEL_SOCPF = '31955556666';

// ---------- 1) CV com os 3 excessos: estágio já sinaliza ----------
r = await area('estagiarCurriculo', { nomeArquivo: 'cv-excesso.pdf', arquivoBase64: b64(pdfFake(cvExcesso(CEL_EXCESSO))) });
check('estágio (CPF+RG+endereço): resumo traz excesso com os 3 TIPOS, nesta ordem',
  r.status === 200 && r.data.curriculo && r.data.curriculo.excesso
  && JSON.stringify(r.data.curriculo.excesso.tipos) === JSON.stringify(['CPF', 'RG', 'endereço completo']),
  JSON.stringify(r.data.curriculo));
check('estágio: NENHUM valor do documento/endereço vaza no resumo (só rótulos)',
  r.status === 200 && !/529|247-25|345\.678|Flores/.test(JSON.stringify(r.data.curriculo)),
  JSON.stringify(r.data.curriculo));
const stagedExcesso = r.data.stagedToken;
r = await area('estagiadoResumo', { stagedToken: stagedExcesso });
check('estagiadoResumo (recarregar a página): o alerta continua lá — tipos persistem no resumo',
  r.status === 200 && r.data.curriculo.excesso && r.data.curriculo.excesso.tipos.length === 3,
  JSON.stringify(r.data.curriculo));

// ---------- 2) conclusão com excesso: envia IGUAL, código nasce ----------
r = await area('concluirEnvio', {
  stagedToken: stagedExcesso, celular: CEL_EXCESSO, nome: 'Juliana Amostra Teste',
  destinos: { banco: { area: 'Vendas' } },
});
check('concluir com excesso → 200 e código nasce (alerta nunca bloqueia)',
  r.status === 200 && /^\d{8}$/.test(String(r.data.codigo || '')), JSON.stringify(r.data));
check('resposta da conclusão repete os 3 tipos (tela de recebido)',
  JSON.stringify(r.data.excessoTipos) === JSON.stringify(['CPF', 'RG', 'endereço completo']),
  JSON.stringify(r.data.excessoTipos));
const codigoExcesso = String(r.data.codigo);

// ---------- 3) painel: selo discriminado no cartão e nas listas ----------
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoExcesso });
check('painel (consulta): participant.excessoTipos = [CPF, RG, endereço completo]',
  r.status === 200 && JSON.stringify(r.data.participant.excessoTipos) === JSON.stringify(['CPF', 'RG', 'endereço completo']),
  JSON.stringify(r.data.participant && r.data.participant.excessoTipos));
check('painel (consulta): registro interno p.excessoDados.tipos gravado junto',
  r.status === 200 && r.data.participant.excessoDados && JSON.stringify(r.data.participant.excessoDados.tipos) === JSON.stringify(['CPF', 'RG', 'endereço completo']),
  JSON.stringify(r.data.participant && r.data.participant.excessoDados));
r = await painel('listParticipants', { token: tokDanilo });
{
  const todos = [...(r.data.completos || []), ...(r.data.outros || [])];
  const c = todos.find((p) => p.codigo === codigoExcesso);
  check('painel (listas): o cartão-resumo também traz excessoTipos',
    Boolean(c) && JSON.stringify(c.excessoTipos) === JSON.stringify(['CPF', 'RG', 'endereço completo']),
    JSON.stringify(c || {}));
}

// ---------- 4) REENVIO corrigido: substitui e o alerta some ----------
r = await area('estagiarCurriculo', { nomeArquivo: 'cv-corrigido.pdf', arquivoBase64: b64(pdfFake(cvLimpo(CEL_EXCESSO))) });
check('reenvio: estágio do CV corrigido NÃO traz excesso',
  r.status === 200 && r.data.curriculo && r.data.curriculo.excesso === null,
  JSON.stringify(r.data.curriculo));
const stagedCorrigido = r.data.stagedToken;
r = await area('concluirEnvio', {
  stagedToken: stagedCorrigido, celular: CEL_EXCESSO, nome: 'Juliana Amostra Teste',
  destinos: { banco: { area: 'Vendas' } },
});
check('reenvio conclui → MESMO código (o celular mantém o código)',
  r.status === 200 && String(r.data.codigo) === codigoExcesso, JSON.stringify(r.data));
check('reenvio: resposta sem tipos de excesso (alerta apagou)',
  Array.isArray(r.data.excessoTipos) && r.data.excessoTipos.length === 0,
  JSON.stringify(r.data.excessoTipos));
r = await painel('textoCurriculo', { token: tokDanilo, codigo: codigoExcesso });
check('SUBSTITUIÇÃO: o texto guardado é o do CV NOVO (marcador novo presente, CPF fora)',
  r.status === 200 && /atendimento ao público/.test(r.data.texto || '') && !/529\.982/.test(r.data.texto || '') && !/Rua das Flores/.test(r.data.texto || ''),
  String(r.data.texto || '').slice(0, 200));
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoExcesso });
check('painel pós-correção: excessoTipos vazio e excessoDados removido',
  r.status === 200 && Array.isArray(r.data.participant.excessoTipos) && r.data.participant.excessoTipos.length === 0
  && !r.data.participant.excessoDados,
  JSON.stringify(r.data.participant && { t: r.data.participant.excessoTipos, e: r.data.participant.excessoDados }));

// ---------- 5) CV limpo desde o começo: nenhum alerta em lugar nenhum ----------
r = await area('estagiarCurriculo', { nomeArquivo: 'cv-limpo.pdf', arquivoBase64: b64(pdfFake(cvLimpo(CEL_LIMPO))) });
check('CV limpo: estágio sem excesso (excesso = null)',
  r.status === 200 && r.data.curriculo && r.data.curriculo.excesso === null, JSON.stringify(r.data.curriculo));
const stagedLimpo = r.data.stagedToken;
r = await area('concluirEnvio', {
  stagedToken: stagedLimpo, celular: CEL_LIMPO, nome: 'Juliana Amostra Teste',
  destinos: { banco: { area: 'Vendas' } },
});
check('CV limpo: conclui com código e excessoTipos vazio',
  r.status === 200 && /^\d{8}$/.test(String(r.data.codigo || '')) && Array.isArray(r.data.excessoTipos) && r.data.excessoTipos.length === 0,
  JSON.stringify(r.data));
const codigoLimpo = String(r.data.codigo);
r = await painel('lookupParticipant', { token: tokDanilo, codigo: codigoLimpo });
check('CV limpo: painel sem selo (excessoTipos vazio, sem excessoDados)',
  r.status === 200 && Array.isArray(r.data.participant.excessoTipos) && r.data.participant.excessoTipos.length === 0 && !r.data.participant.excessoDados,
  JSON.stringify(r.data.participant && r.data.participant.excessoTipos));

// ---------- 6) discriminação: só CPF → só CPF ----------
r = await area('estagiarCurriculo', { nomeArquivo: 'cv-so-cpf.pdf', arquivoBase64: b64(pdfFake(cvSoCpf(CEL_SOCPF))) });
check('só CPF no CV → o alerta lista SÓ CPF',
  r.status === 200 && r.data.curriculo && r.data.curriculo.excesso
  && JSON.stringify(r.data.curriculo.excesso.tipos) === JSON.stringify(['CPF']),
  JSON.stringify(r.data.curriculo && r.data.curriculo.excesso));
const stagedSoCpf = r.data.stagedToken;
r = await area('concluirEnvio', {
  stagedToken: stagedSoCpf, celular: CEL_SOCPF, nome: 'Juliana Amostra Teste',
  destinos: { banco: { area: 'Vendas' } },
});
check('só CPF: conclui igual e a resposta traz só [CPF]',
  r.status === 200 && JSON.stringify(r.data.excessoTipos) === JSON.stringify(['CPF']),
  JSON.stringify(r.data.excessoTipos));

console.log(`\n== ETAPA 94: ${pass} PASS, ${fail} FAIL ==`);
server.close();
process.exit(fail ? 1 : 0);
