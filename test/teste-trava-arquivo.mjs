// Teste LOCAL da TRAVA DO ARQUIVO DE CURRÍCULOS (ACD) — ordem do
// Augusto em 30 dez 2026, 10:27 ("eu te autorizo agora a travar").
// A coleção Arquivo de Currículos (os antigos importados) nasce
// TRAVADA: enquanto a flag 'panel:acd:travado' não for '0' no KV, a
// coleção inteira (aba, cartões, textos, arquivos e a presença dela
// nas buscas) só existe para a sessão do PRÓPRIO Augusto com o
// desbloqueio da segunda senha ativo. O que este teste prova:
// (a) recrutador comum: lista/cartão/texto/download do Arquivo → 403
//     "em manutenção"; buscas (nome, celular, cargo, CEP, Perto da
//     vaga e Pesquisa avançada) NÃO trazem nenhum registro do
//     Arquivo; a consulta pelo código IMP responde como se ele não
//     existisse; 'me' diz arquivoLiberado=false. O participante de
//     sempre continua achável (a trava não quebra o resto do painel).
// (b) diretoria de OUTRA pessoa (Aline desbloqueada): as mesmas
//     recusas — nem importar nem excluir o Arquivo ("quem destrava
//     sou eu").
// (c) Augusto logado SEM desbloquear a segunda senha: as mesmas
//     recusas (o desbloqueio é por sessão).
// (d) Augusto desbloqueado: tudo abre — lista, texto, consulta pelo
//     código, buscas com o Arquivo dentro, download; 'me' diz
//     arquivoLiberado=true.
// (e) LIBERAÇÃO pela flag: gravando '0' na chave 'panel:acd:travado',
//     as regras antigas voltam (pasta visível a todos, diretoria
//     importa); voltando a '1', a trava fecha de novo.
// Front: quadrado discreto (ACD pequeno + "em manutenção" + o
// TOTAL da base — Etapa 108, 31 dez 2026, 23:47: "Pode contar e
// mostrar os 66 mil — só não permita consultar eles"), aba e
// legenda com o nome novo, bloco de manutenção na aba.
// TUDO fictício. Rode: node test/teste-trava-arquivo.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = 'chave-local-trava-arquivo';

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
const TEXTO_ARQUIVO = [
  'Carlos Eduardo Mendes',
  'E-mail: carlos.mendes@teste.com',
  'WhatsApp: (11) 98888-7777',
  'Nascimento: 22/07/1985',
  'CEP: 01311-200',
  'São Paulo - SP',
  'Experiência como vendedor e representante comercial.',
];

const USERS = [
  { id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026', senha2: '24681357' },
  { id: 'aline', label: 'Aline', role: 'recruiter', master: true, senha: 'Teste!Aline#2026', senha2: '13572468' },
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

// ---------- front: quadrado discreto + nome novo + versão ----------
{
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  const versao = JSON.parse(readFileSync(new URL('../painel/versao.json', import.meta.url), 'utf-8'));
  check('front: quadrado só com ACD pequeno + "em manutenção"', html.includes('<span class="acd-sigla">ACD</span>') && html.includes('<span class="acd-manut">🔧 em manutenção</span>'));
  check('front: quadrado MOSTRA o total (só a contagem — Etapa 108)', html.includes('id="cont-importados"') && html.includes('currículos arquivados'));
  check('front: botão da aba com o nome novo e sem contador', html.includes('<button data-aba="importados">📥 Arquivo de Currículos</button>') && !html.includes('id="contador-imp"'));
  check('front: título da aba = Arquivo de Currículos', html.includes('<h2>📥 Arquivo de Currículos</h2>'));
  check('front: legenda do gráfico = Arquivo de Currículos', html.includes('id="graf-leg-imp"') && html.includes('</span> Arquivo de Currículos</button>'));
  check('front: bloco de manutenção da aba + trava da vitrine', html.includes('id="imp-manutencao"') && html.includes('Arquivo de Currículos em manutenção') && html.includes('aplicarTravaArquivo()') && html.includes('window._arqLiberado'));
  check('front: versão 94.4 (constante + versao.json)', html.includes("var VERSAO_PAINEL = '94.4'") && versao.versao === '94.4');
}

// ---------- seed + logins ----------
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
const identDe = (nome, cargo, cnpj) => ({ nome, cargo, nomeFantasia: 'Empresa Teste', cnpj, centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });

const lgDanilo = await login('danilo');
await painel('saveIdentification', { token: lgDanilo.token, ...identDe('Danilo Teste', 'Recrutador', cnpjTeste('445556660001')) });
const tokDanilo = lgDanilo.token;

const lgAline = await login('aline');
await painel('saveIdentification', { token: lgAline.token, ...identDe('Aline Teste', 'Diretora de RH', cnpjTeste('112223330001')), senha2: '13572468' });
const tokAline = lgAline.token;

// Augusto sessão 1: identifica COM a segunda senha → desbloqueado.
const lgAugusto1 = await login('augusto');
await painel('saveIdentification', { token: lgAugusto1.token, ...identDe('Augusto Teste', 'CEO', cnpjTeste('778889990001')), senha2: '24681357' });
const tokAugustoLivre = lgAugusto1.token;
// Augusto sessão 2: login novo, SEM desbloqueio (desbloqueio é por sessão).
const lgAugusto2 = await login('augusto');
const tokAugustoTravado = lgAugusto2.token;

// ---------- semeia o Arquivo (só o Augusto desbloqueado importa) ----------
let idImp = null, codigoImp = null;
{
  const r = await painel('importCurriculos', { token: tokAugustoLivre, arquivos: [{ nomeArquivo: 'cv-carlos.pdf', arquivoBase64: b64(pdfFake(TEXTO_ARQUIVO)) }] });
  check('(d) Augusto desbloqueado importa para o Arquivo', r.status === 200 && r.data.importados === 1, `status=${r.status} ${JSON.stringify(r.data)}`);
  const res0 = (r.data.resultados || [])[0] || {};
  idImp = res0.id; codigoImp = res0.codigo;
  check('importado ganhou código da série IMP', /^IMP-\d+$/.test(String(codigoImp || '')), String(codigoImp));
}
const digitosImp = String(codigoImp || '').replace(/\D/g, '').replace(/^0+/, '') || '1';

// ---------- (a) recrutador comum ----------
{
  const me = await painel('me', { token: tokDanilo });
  check('(a) me do Danilo: arquivoLiberado=false', me.data.arquivoLiberado === false, JSON.stringify(me.data.arquivoLiberado));
  let r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
  check('(a) Danilo: listar o Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('textoCurriculoImportado', { token: tokDanilo, id: idImp });
  check('(a) Danilo: texto do Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  r = await painel('registrarConsultaImportado', { token: tokDanilo, id: idImp });
  check('(a) Danilo: abrir cartão do Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  r = await painel('toggleFolderImportado', { token: tokDanilo, id: idImp, folder: 'entrevista' });
  check('(a) Danilo: pasta em registro do Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  const dl = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=<redacted>&id=${encodeURIComponent(idImp)}`);
  check('(a) Danilo: download do Arquivo → 403', dl.status === 403, `status=${dl.status}`);
  const ver = await fetch(`${base}/api/panel?action=verCurriculoImportado&token=<redacted>&id=${encodeURIComponent(idImp)}`);
  check('(a) Danilo: ver arquivo do Arquivo → 403', ver.status === 403, `status=${ver.status}`);
  r = await painel('lookupParticipant', { token: tokDanilo, codigo: digitosImp });
  check('(a) Danilo: consulta pelo código IMP → 404 (como se não existisse)', r.status === 404 && !r.data.curriculoImportado, `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('buscarPorNome', { token: tokDanilo, nome: 'Carlos Eduardo' });
  check('(a) Danilo: busca por nome NÃO traz o Arquivo', r.status === 404 || ((r.data.importados || []).length === 0), `status=${r.status} ${JSON.stringify(r.data.importados)}`);
  r = await painel('buscarPorNome', { token: tokDanilo, nome: 'Maria Clara' });
  check('(a) Danilo: busca por nome ainda acha a PARTICIPANTE (trava não quebra o resto)', r.status === 200 && (r.data.participantes || []).length === 1 && (r.data.importados || []).length === 0, `status=${r.status}`);
  r = await painel('buscarPorCelular', { token: tokDanilo, celular: '11988887777' });
  check('(a) Danilo: busca por celular do Arquivo → 404', r.status === 404, `status=${r.status}`);
  r = await painel('buscarPorCelular', { token: tokDanilo, celular: '11987654321' });
  check('(a) Danilo: busca por celular da participante → 200 sem importados', r.status === 200 && (r.data.importados || []).length === 0, `status=${r.status}`);
  r = await painel('buscarPorCargo', { token: tokDanilo, cargo: 'vendedor' });
  check('(a) Danilo: busca por cargo NÃO traz o Arquivo', r.status !== 200 || (r.data.importados || []).length === 0, `status=${r.status} ${JSON.stringify(r.data.importados)}`);
  r = await painel('buscarPorCep', { token: tokDanilo, cep: '01311-200', raioKm: 10 });
  check('(a) Danilo: busca por CEP NÃO traz o Arquivo', r.status !== 200 || !(r.data.itens || []).some((i) => i.origem === 'importado'), `status=${r.status}`);
  r = await painel('buscarCepCargo', { token: tokDanilo, cargo: 'vendedor' });
  check('(a) Danilo: Perto da vaga NÃO traz o Arquivo', r.status !== 200 || !(r.data.itens || []).some((i) => i.origem === 'importado'), `status=${r.status}`);
  r = await painel('pesquisaAvancada', { token: tokDanilo, cargo: 'vendedor' });
  check('(a) Danilo: Pesquisa avançada marca arquivoBloqueado e NÃO traz o Arquivo', r.status === 200 && r.data.arquivoBloqueado === true && !(r.data.itens || []).some((i) => i.origem === 'importado'), `status=${r.status} bloq=${r.data.arquivoBloqueado}`);
}

// ---------- (b) diretoria de outra pessoa, desbloqueada ----------
{
  const me = await painel('me', { token: tokAline });
  check('(b) Aline está diretoria-desbloqueada, mas arquivoLiberado=false', me.data.diretoriaDesbloqueada === true && me.data.arquivoLiberado === false, JSON.stringify({ d: me.data.diretoriaDesbloqueada, a: me.data.arquivoLiberado }));
  let r = await painel('listCurriculosImportados', { token: tokAline, busca: '', uf: '' });
  check('(b) Aline desbloqueada: listar o Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv2.pdf', arquivoBase64: b64(pdfFake(TEXTO_ARQUIVO)) }] });
  check('(b) Aline desbloqueada: importar → 403 manutenção (quem destrava é o Augusto)', ehManutencao(r), `status=${r.status} ${JSON.stringify(r.data)}`);
  r = await painel('excluirCurriculoImportado', { token: tokAline, id: idImp });
  check('(b) Aline desbloqueada: excluir do Arquivo → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  r = await painel('buscarPorNome', { token: tokAline, nome: 'Carlos Eduardo' });
  check('(b) Aline: busca por nome NÃO traz o Arquivo', r.status === 404 || ((r.data.importados || []).length === 0), `status=${r.status}`);
}

// ---------- (c) Augusto sem desbloquear ----------
{
  const me = await painel('me', { token: tokAugustoTravado });
  check('(c) Augusto sessão nova: diretoria travada e arquivoLiberado=false', me.data.diretoriaDesbloqueada === false && me.data.arquivoLiberado === false, JSON.stringify({ d: me.data.diretoriaDesbloqueada, a: me.data.arquivoLiberado }));
  let r = await painel('listCurriculosImportados', { token: tokAugustoTravado, busca: '', uf: '' });
  check('(c) Augusto sem desbloquear: listar → 403 manutenção', ehManutencao(r), `status=${r.status}`);
  r = await painel('buscarPorNome', { token: tokAugustoTravado, nome: 'Carlos Eduardo' });
  check('(c) Augusto sem desbloquear: busca NÃO traz o Arquivo', r.status === 404 || ((r.data.importados || []).length === 0), `status=${r.status}`);
}

// ---------- (d) Augusto desbloqueado ----------
{
  const me = await painel('me', { token: tokAugustoLivre });
  check('(d) me do Augusto desbloqueado: arquivoLiberado=true', me.data.arquivoLiberado === true, JSON.stringify(me.data.arquivoLiberado));
  let r = await painel('listCurriculosImportados', { token: tokAugustoLivre, busca: '', uf: '' });
  check('(d) Augusto desbloqueado: lista o Arquivo com o registro', r.status === 200 && (r.data.itens || []).some((i) => i.codigo === codigoImp), `status=${r.status} total=${r.data.itens && r.data.itens.length}`);
  r = await painel('textoCurriculoImportado', { token: tokAugustoLivre, id: idImp });
  check('(d) Augusto desbloqueado: texto do Arquivo → 200', r.status === 200 && /Carlos Eduardo/.test(String(r.data.texto || '')), `status=${r.status}`);
  r = await painel('lookupParticipant', { token: tokAugustoLivre, codigo: digitosImp });
  check('(d) Augusto desbloqueado: consulta pelo código acha o Arquivo', r.status === 200 && r.data.curriculoImportado && r.data.curriculoImportado.codigo === codigoImp, `status=${r.status}`);
  r = await painel('buscarPorNome', { token: tokAugustoLivre, nome: 'Carlos Eduardo' });
  check('(d) Augusto desbloqueado: busca por nome traz o Arquivo', r.status === 200 && (r.data.importados || []).length >= 1, `status=${r.status}`);
  r = await painel('pesquisaAvancada', { token: tokAugustoLivre, cargo: 'vendedor' });
  check('(d) Augusto desbloqueado: Pesquisa avançada sem bloqueio e com o Arquivo', r.status === 200 && r.data.arquivoBloqueado === false && (r.data.itens || []).some((i) => i.origem === 'importado'), `status=${r.status} bloq=${r.data.arquivoBloqueado}`);
  const dl = await fetch(`${base}/api/panel?action=downloadCurriculoImportado&token=<redacted>&id=${encodeURIComponent(idImp)}`);
  check('(d) Augusto desbloqueado: download do Arquivo → 200', dl.status === 200, `status=${dl.status}`);
}

// ---------- (e) liberação pela flag ----------
{
  const kv = globalThis.__panelLocalKv;
  kv.set('panel:acd:travado', { value: '0', exp: null });
  let r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
  check('(e) flag=0: Danilo volta a ver a pasta (regra antiga)', r.status === 200, `status=${r.status}`);
  r = await painel('buscarPorNome', { token: tokDanilo, nome: 'Carlos Eduardo' });
  check('(e) flag=0: busca do Danilo volta a trazer o Arquivo', r.status === 200 && (r.data.importados || []).length >= 1, `status=${r.status}`);
  r = await painel('importCurriculos', { token: tokAline, arquivos: [{ nomeArquivo: 'cv3.pdf', arquivoBase64: b64(pdfFake(TEXTO_ARQUIVO)) }] });
  check('(e) flag=0: Aline (diretoria) volta a importar', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  const me = await painel('me', { token: tokDanilo });
  check('(e) flag=0: me do Danilo diz arquivoLiberado=true', me.data.arquivoLiberado === true, JSON.stringify(me.data.arquivoLiberado));
  kv.set('panel:acd:travado', { value: '1', exp: null });
  r = await painel('listCurriculosImportados', { token: tokDanilo, busca: '', uf: '' });
  check('(e) flag=1 de novo: a trava fecha outra vez', ehManutencao(r), `status=${r.status}`);
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
