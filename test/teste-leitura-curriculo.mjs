// Teste LOCAL da MEGA CHECAGEM DA LEITURA DO CURRÍCULO (30 dez 2026):
// o Augusto recebeu reclamações reais de candidatos — "a ferramenta
// não lê nada": anexavam, o NOME não saía (quando muito, o celular e
// a área), descartavam e tentavam de novo. A bateria de 22 currículos
// realistas mediu o ANTES (nome 12/22, celular 21/22, profissão 22/22,
// detecção de sem-texto 1/3) e este teste trava o DEPOIS:
//  - nome em MAIÚSCULAS, minúsculas, rotulado, fora do topo, fundido
//    com a coluna, partido em duas linhas e com letras espaçadas;
//  - "Dados Pessoais" NUNCA vira o nome da pessoa;
//  - celular quebrado com hífen no fim da linha é lido;
//  - PDF sem texto legível (escaneado/lixo) cai em NAO-LIDO, com o
//    sinal honesto pro candidato (leitura.semTexto) e a marca pra
//    equipe no painel — e o envio com ele CONCLUI igual (recebe tudo);
//  - foto chamada "foto-curriculo.jpg" não preenche nome falso.
// TUDO fictício. Rode: node test/teste-leitura-curriculo.mjs
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.PANEL_LOCAL_KV = '1';
process.env.PANEL_API_KEY = ['<TEST', 'SECRET', 'KEY>'].join('_');

const require = createRequire(import.meta.url);
const panel = require('../api/panel.js');
const participante = require('../api/participante.js');
const cv = require('../api/_curriculo.js');

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

// ---------- fixtures: PDF com Tm (posições absolutas) ----------
function pdfTm(itens, extraObjs = '') {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = itens.map((it) => {
    if (it.tj) {
      const arr = it.tj.map((p) => (typeof p === 'number' ? String(p) : `(${esc(p)})`)).join(' ');
      return `BT /F1 ${it.size || 20} Tf 1 0 0 1 ${it.x} ${it.y} Tm [${arr}] TJ ET`;
    }
    return `BT /F1 ${it.size || 12} Tf 1 0 0 1 ${it.x} ${it.y} Tm (${esc(it.txt)}) Tj ET`;
  }).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> ${extraObjs ? '/XObject << /Im1 6 0 R >>' : ''} >> >>`;
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  return { base: out, objs };
}
function pdfSimples(itens) {
  const { base } = pdfTm(itens);
  return Buffer.from(base + 'trailer << /Root 1 0 R >>\n%%EOF', 'latin1');
}
// PDF "escaneado": página com imagem (JPEG 8x8) e NENHUM texto.
const JPEG_8X8 = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6pooooA//2Q==', 'base64');
function pdfEscaneado() {
  const { base } = pdfTm([{ x: 0, y: 0, txt: '' }], 'img');
  const content = 'q 612 0 0 792 0 0 cm /Im1 Do Q';
  let out = base.replace(/<< \/Length \d+ >>\nstream\n\nendstream/, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  out += `6 0 obj\n<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${JPEG_8X8.length} >>\nstream\n`;
  const buf = Buffer.concat([Buffer.from(out, 'latin1'), JPEG_8X8, Buffer.from('\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF', 'latin1')]);
  return buf;
}

const L = (y, txt, x = 50, size = 12) => ({ x, y, txt, size });
function sugDe(buf, nomeArquivo) {
  const r = cv.triarCurriculoCompleto(buf, { nomeArquivo });
  return { r, sug: participante.sugestoesDoCurriculo(r.dados || {}, r.textoBusca) || {} };
}

// ---------- unidades: legibilidade ----------
check('legibilidade: texto de verdade é legível', cv.textoLegivelBasico('Maria Silva telefone 11 98765-4321 objetivo recepcionista experiencia com atendimento ao publico e vendas em loja') === true);
check('legibilidade: lixo de imagem NÃO é legível', cv.textoLegivelBasico('øcT¦ù ¥ØkZe §o¸Mi Ôo4[NÖ Üä`ð r8<Vµ| ð\'þN¯Ç ßõÓRÿ Òµ¯¨5 íkMðþ .£-ß[ØÙE ÷¦Â¨ =¹=ä Ð~ÑßÕ #¹1\rVêD'.repeat(6)) === false);
check('legibilidade: vazio/curto demais NÃO é legível', cv.textoLegivelBasico('') === false && cv.textoLegivelBasico('oi tudo bem') === false);

// ---------- unidades: o NOME nas classes reais ----------
{
  const { sug } = sugDe(pdfSimples([L(740, 'CARLOS EDUARDO MENEZES', 50, 20), L(712, 'Celular: (21) 96543-2109'), L(690, 'Objetivo: Auxiliar Administrativo')]), 'cv.pdf');
  check('nome em MAIÚSCULAS sai, em Title Case na sugestão', sug.nome === 'Carlos Eduardo Menezes', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'fernanda lima souza', 50, 18), L(712, 'WhatsApp: (31) 98765-1122'), L(690, 'Objetivo: Vendedora')]), 'curriculo.pdf');
  check('nome em minúsculas sai', sug.nome === 'Fernanda Lima Souza', JSON.stringify(sug));
}
{
  const { sug, r } = sugDe(pdfSimples([L(740, 'Dados Pessoais', 50, 16), L(714, 'Nome: Juliana Castro Almeida'), L(694, 'Telefone: (41) 99988-7766'), L(674, 'Objetivo: Atendimento ao cliente')]), 'cv.pdf');
  check('"Dados Pessoais" NÃO vira nome; o rótulo "Nome:" é lido', sug.nome === 'Juliana Castro Almeida' && r.dados.nome !== 'Dados Pessoais', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'ana.paula@exemplo.com | (11) 97654-3210', 50, 11), L(720, 'Av. Central, 900 - Guarulhos - SP', 50, 11), L(692, 'Ana Paula Ferreira', 50, 20), L(660, 'Objetivo: Motorista')]), 'cv.pdf');
  check('contato primeiro, nome depois: o nome sai', sug.nome === 'Ana Paula Ferreira', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'CONTATO', 40, 13), L(740, 'Mariana Duarte Silva', 230, 19), L(712, 'Objetivo: Recepcionista', 230), L(714, '(85) 98765-5544', 40, 11)]), 'cv.pdf');
  check('nome fundido com a coluna vizinha ("CONTATO Mariana...") sai pela janela', sug.nome === 'Mariana Duarte Silva', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'Paulo Henrique', 40, 15), L(740, 'OBJETIVO', 230, 13), L(720, 'Santos', 40, 15), L(716, 'Vendas', 230), L(662, '(11) 96655-4433', 40, 11)]), 'cv.pdf');
  check('nome partido em duas linhas ganha o sobrenome de volta', sug.nome === 'Paulo Henrique Santos', JSON.stringify(sug));
}
{
  const letras = [];
  'LETICIA MORAES'.split('').forEach((ch, i) => { if (i) letras.push(ch === ' ' ? -1100 : -380); letras.push(ch); });
  const { sug } = sugDe(pdfSimples([{ x: 50, y: 736, size: 20, tj: letras }, L(700, 'Telefone: (21) 97766-5544'), L(666, 'Objetivo: Recepcionista')]), 'cv.pdf');
  check('nome com letras espaçadas (Canva) sai', sug.nome === 'Leticia Moraes', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'Currículo de Gabriel Santos Ribeiro', 50, 16), L(712, 'Celular: (71) 98765-4433'), L(678, 'Objetivo: Porteiro')]), 'curriculo.pdf');
  check('"Currículo de Fulano": o nome sai sem o "Currículo de"', sug.nome === 'Gabriel Santos Ribeiro', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples([L(740, 'Patricia Gomes Vieira', 50, 20), L(712, 'Contato: (31) 98765-', 50, 11), L(694, '1122 - patricia.vieira@exemplo.com', 50, 11), L(660, 'Objetivo: Auxiliar Administrativo')]), 'cv.pdf');
  check('celular quebrado com hífen no fim da linha é lido', sug.celular === '31987651122', JSON.stringify(sug));
}
{
  const r = cv.triarCurriculoCompleto(pdfEscaneado(), { nomeArquivo: 'curriculo.pdf' });
  check('PDF escaneado (só imagem) → triagem nao-lido, sem texto-lixo no índice', r.triagem.status === 'nao-lido' && (r.textoBusca || '') === '' && !r.dados.nome && !(r.dados.celulares || []).length, JSON.stringify({ status: r.triagem.status, texto: (r.textoBusca || '').length, dados: r.dados }));
}
{
  // camada de texto com LIXO (metadados de imagem): também é nao-lido
  const lixo = 'C2PA øcT¦ù ¥ØkZe §o¸Mi Ôo4[NÖ ä`ðr8 <Vµ|ðþN¯ ÇßõÓRÿ Òµ¯¨5ík Mðþ£-ß [ØÙE÷¦ Â¨=¹= äÐÔ~Ñ ßÕ#¹1 VêDje YK³õ ¯ÇßõÓ';
  const r = cv.triarCurriculoCompleto(pdfSimples([L(740, lixo), L(700, lixo), L(660, lixo)]), { nomeArquivo: 'cv.pdf' });
  check('PDF com camada de lixo (sem palavras) → nao-lido pela legibilidade', r.triagem.status === 'nao-lido', JSON.stringify(r.triagem));
}
{
  const { sug } = sugDe(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]), 'foto-curriculo.jpg');
  check('foto "foto-curriculo.jpg" NÃO gera nome falso "Foto Curriculo"', !sug.nome, JSON.stringify(sug));
}

// ---------- HTTP: estágio, sinal honesto e conclusão ----------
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

const USERS = [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', senha: 'Teste!Augusto#2026' }];
await painel('seedUsers', { users: USERS.map((u) => ({ id: u.id, label: u.label, role: u.role, pwHash: panel.hashPassword(u.senha) })) }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'augusto', password: USERS[0].senha });
const tokAdmin = r.data.token;
check('login do admin de teste', r.status === 200 && !!tokAdmin, `status=${r.status}`);
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
r = await painel('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Administrador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
check('identificação do admin salva (o painel exige pra consultar)', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);

// estágio de CV bom em MAIÚSCULAS: a sugestão chega no resumo
r = await area('estagiarCurriculo', { nomeArquivo: 'cv.pdf', arquivoBase64: b64(pdfSimples([L(740, 'CARLOS EDUARDO MENEZES', 50, 20), L(712, 'Celular: (21) 96543-2109'), L(690, 'Objetivo: Auxiliar Administrativo')])) });
check('estágio (nome em maiúsculas): sugestão de nome/celular/área no resumo e leitura aproveitada',
  r.status === 200 && r.data.curriculo.sugestoes && r.data.curriculo.sugestoes.nome === 'Carlos Eduardo Menezes'
  && r.data.curriculo.sugestoes.celular === '21965432109' && r.data.curriculo.sugestoes.profissao === 'Administração'
  && r.data.curriculo.leitura && r.data.curriculo.leitura.semTexto === false && r.data.curriculo.leitura.aproveitou === true,
  JSON.stringify(r.data.curriculo || r.data));

// estágio de CV escaneado: sinal honesto, sem sugestão inventada
r = await area('estagiarCurriculo', { nomeArquivo: 'curriculo.pdf', arquivoBase64: b64(pdfEscaneado()) });
check('estágio (escaneado): leitura.semTexto=true, aproveitou=false, nenhuma sugestão',
  r.status === 200 && r.data.curriculo.leitura && r.data.curriculo.leitura.semTexto === true && r.data.curriculo.leitura.aproveitou === false && !r.data.curriculo.sugestoes,
  JSON.stringify(r.data.curriculo || r.data));
const stagedEsc = r.data.stagedToken;

// o envio com o CV escaneado CONCLUI com os dados digitados (recebe tudo)
r = await area('concluirEnvio', { stagedToken: stagedEsc, celular: '11912344321', nome: 'Joao Pedro Santos', destinos: { vaga: { texto: 'Ajudante Geral', area: 'Produção / Indústria' } } });
check('envio com CV escaneado conclui (não trava) e nasce o código', r.status === 200 && !!r.data.codigo, `status=${r.status} ${JSON.stringify(r.data)}`);
const codigoEsc = String(r.data.codigo || '');

// ... e o painel recebe o registro MARCADO como nao-lido (pra conferir)
r = await painel('lookupParticipant', { token: tokAdmin, codigo: codigoEsc });
check('painel: o currículo do envio escaneado está marcado "nao-lido" (conferir)',
  r.status === 200 && r.data.curriculo && r.data.curriculo.status === 'nao-lido', JSON.stringify(r.data.curriculo || r.data));

// sem área continua barrado, também com CV escaneado
r = await area('estagiarCurriculo', { nomeArquivo: 'curriculo.pdf', arquivoBase64: b64(pdfEscaneado()) });
const stagedEsc2 = r.data.stagedToken;
r = await area('concluirEnvio', { stagedToken: stagedEsc2, celular: '11912344321', nome: 'Joao Pedro Santos', destinos: { banco: {} } });
check('banco SEM área continua barrado (400), mesmo com CV escaneado', r.status === 400, `status=${r.status}`);

// foto com nome de arquivo armadilha: sem nome falso, semTexto sinalizado
r = await area('estagiarCurriculo', { nomeArquivo: 'foto-curriculo.jpg', arquivoBase64: b64(JPEG_8X8) });
check('estágio (foto "foto-curriculo.jpg"): semTexto=true e NENHUM nome falso sugerido',
  r.status === 200 && r.data.curriculo.leitura && r.data.curriculo.leitura.semTexto === true && !(r.data.curriculo.sugestoes && r.data.curriculo.sugestoes.nome),
  JSON.stringify(r.data.curriculo || r.data));

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
