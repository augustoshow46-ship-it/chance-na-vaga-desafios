// Teste LOCAL da ETAPA 100 — VARREDURA DA LEITURA DE VERDADE
// (30 dez 2026, ordem do Augusto em vídeo testando no MacBook dele):
// ele anexou currículos REAIS da pasta Downloads e a leitura falhou —
// "Curriculo_.pdf.docx" não preencheu NADA; o DOCX do Raif veio sem
// telefone; o da Mariana (Financeiro) também. Diagnóstico provado
// nesta bateria (um fixture por modo de falha):
//  1. telefone em CABEÇALHO/RODAPÉ/NOTA do DOCX — a leitura antiga só
//     abria word/document.xml (corpo); o pacote inteiro é varrido agora;
//  2. telefone PARTIDO entre runs do XML — a tag virar espaço fatiava
//     o número ("(11) 987 65-4321"); agora os runs de um parágrafo se
//     COLAM (são fragmentos do mesmo fluxo) e a cadeia de grupos do
//     caça-telefone fecha o resto;
//  3. formatos digitados pela pessoa: "(11) 9 8765-4321" (9 separado),
//     "11 9 8765 4321", telefone em duas linhas — a passada em cadeia
//     ancora no DDD e consome os grupos até fechar 10/11 dígitos
//     (com guarda anti-CPF: CPF fatiado NÃO vira telefone);
//  4. document.xml em UTF-16 (conversor exótico — o caso do
//     "Curriculo_.pdf.docx"): lido como UTF-8 virava lixo → nao-lido
//     → NADA preenchido. A decodificação detecta a codificação.
//  5. extensão trocada/dupla: o tipo é farejado pelos BYTES (já era);
//     os fixtures provam PDF chamado .docx, DOCX chamado .pdf e os
//     dois chamados "Curriculo_.pdf.docx".
// TUDO fictício. Rode: node test/teste-leitura-varredura-100.mjs
import http from 'node:http';
import zlib from 'node:zlib';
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

// ---------- fixtures: ZIP/DOCX com partes controláveis ----------
function zipFake(entries) {
  const locals = []; const centrals = []; let offset = 0;
  for (const e of entries) {
    const comp = zlib.deflateRawSync(e.data);
    const nomeBuf = Buffer.from(e.nome, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    locals.push(local, nomeBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
const P = (txt) => `<w:p><w:r><w:t xml:space="preserve">${txt}</w:t></w:r></w:p>`;
function docxPartes({ corpo = '', header = null, footer = null, notas = null } = {}) {
  const entries = [
    { nome: 'word/document.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo}</w:body></w:document>`, 'utf8') },
    { nome: 'docProps/app.xml', data: Buffer.from('<?xml version="1.0"?><Properties><Pages>1</Pages></Properties>', 'utf8') },
  ];
  if (header != null) entries.push({ nome: 'word/header1.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${header}</w:hdr>`, 'utf8') });
  if (footer != null) entries.push({ nome: 'word/footer1.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${footer}</w:ftr>`, 'utf8') });
  if (notas != null) entries.push({ nome: 'word/footnotes.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p><w:r><w:t>${notas}</w:t></w:r></w:p></w:footnote></w:footnotes>`, 'utf8') });
  return zipFake(entries);
}
function pdfSimples(linhas) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const content = linhas.map((t, i) => `BT /F1 12 Tf 1 0 0 1 50 ${740 - i * 24} Tm (${esc(t)}) Tj ET`).join('\n');
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [4 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> >>';
  objs[5] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  let out = '%PDF-1.4\n';
  for (let n = 1; n <= 5; n++) out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  return Buffer.from(out + 'trailer << /Root 1 0 R >>\n%%EOF', 'latin1');
}
function sugDe(buf, nomeArquivo) {
  const r = cv.triarCurriculoCompleto(buf, { nomeArquivo });
  return { r, sug: participante.sugestoesDoCurriculo(r.dados || {}, r.textoBusca) || {} };
}
const TEL = '11987654321';

// ---------- 1. telefone fora do corpo do DOCX ----------
{
  const { r, sug } = sugDe(docxPartes({
    corpo: P('Raif Monteiro G. Gomes') + P('Objetivo: Auxiliar de Logística') + P('Experiência em estoque e separação de mercadorias por dois anos.'),
    header: P('Celular: (11) 98765-4321'),
  }), 'raif.docx');
  check('DOCX fone no CABEÇALHO: nome+telefone saem', sug.nome === 'Raif Monteiro G. Gomes' && sug.celular === TEL, JSON.stringify({ dados: r.dados, sug }));
}
{
  const { sug } = sugDe(docxPartes({
    corpo: P('Beatriz Ramos Vieira') + P('Objetivo: Recepcionista') + P('Atendimento ao público e organização de agenda em clínica odontológica.'),
    footer: P('Contato: (21) 97654-3210'),
  }), 'bia.docx');
  check('DOCX fone no RODAPÉ: nome+telefone saem', sug.nome === 'Beatriz Ramos Vieira' && sug.celular === '21976543210', JSON.stringify(sug));
}
{
  const { sug } = sugDe(docxPartes({
    corpo: P('Luciana Ferreira Gomes') + P('Objetivo: Auxiliar de Limpeza') + P('Limpeza e conservação de escritórios e áreas comuns.'),
    notas: 'Contato: (11) 96543-2109',
  }), 'luciana.docx');
  check('DOCX fone em NOTA (footnotes): nome+telefone saem', sug.nome === 'Luciana Ferreira Gomes' && sug.celular === '11965432109', JSON.stringify(sug));
}
{
  // Mariana: caixa de texto no corpo — nome, área E telefone.
  const caixa = `<w:p><w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:txbx><w:txbxContent><w:p><w:r><w:t>WhatsApp: (31) 98877-6655</w:t></w:r></w:p></w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent><w:p><w:r><w:t>WhatsApp: (31) 98877-6655</w:t></w:r></w:p></w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
  const { r, sug } = sugDe(docxPartes({
    corpo: P('Mariana Ester Vieira De Moura') + P('Objetivo: Financeiro') + P('Contas a pagar e receber, conciliação bancária e emissão de notas fiscais.') + caixa,
  }), 'mariana.docx');
  check('DOCX fone em CAIXA DE TEXTO: nome+telefone saem, sem duplicar o número', sug.nome === 'Mariana Ester Vieira De Moura' && sug.celular === '31988776655' && (r.dados.celulares || []).length === 1, JSON.stringify({ dados: r.dados, sug }));
}

// ---------- 2. telefone partido entre runs ----------
{
  const partido = `<w:p><w:r><w:t xml:space="preserve">Celular: (11) 987</w:t></w:r><w:r><w:t>65-4321</w:t></w:r></w:p>`;
  const { sug } = sugDe(docxPartes({ corpo: P('Carlos Menezes Prado') + partido + P('Objetivo: Motorista') + P('Carteira D, experiência com entregas urbanas e roteirização.') }), 'carlos.docx');
  check('DOCX fone PARTIDO entre runs (987|65): sai inteiro', sug.celular === TEL && sug.nome === 'Carlos Menezes Prado', JSON.stringify(sug));
}
{
  const partido = `<w:p><w:r><w:t xml:space="preserve">Tel: (11) 9</w:t></w:r><w:r><w:t xml:space="preserve"> 8765</w:t></w:r><w:r><w:t>-4321</w:t></w:r></w:p>`;
  const { sug } = sugDe(docxPartes({ corpo: P('Fernanda Lopes Prado') + partido + P('Objetivo: Vendas') + P('Vendas internas e prospecção ativa de clientes por telefone.') }), 'fernanda.docx');
  check('DOCX fone PARTIDO (9|8765|-4321): sai inteiro', sug.celular === TEL && sug.nome === 'Fernanda Lopes Prado', JSON.stringify(sug));
}
{
  const partido = `<w:p><w:r><w:t xml:space="preserve">WhatsApp (11)</w:t></w:r><w:r><w:tab/><w:t>98765-4321</w:t></w:r></w:p>`;
  const { sug } = sugDe(docxPartes({ corpo: P('Juliana Castro Almeida') + partido + P('Objetivo: Atendimento') + P('Atendimento presencial e telefônico em loja de varejo.') }), 'juliana.docx');
  check('DOCX fone com TAB entre DDD e número: sai inteiro', sug.celular === TEL, JSON.stringify(sug));
}

// ---------- 3. formatos digitados pela pessoa ----------
const formatos = [
  ['(11) 9 8765-4321', 'espaço depois do 9'],
  ['+55 11 98765-4321', 'internacional com espaços'],
  ['11 9 8765 4321', 'tudo separado por espaço'],
  ['Cel/Whats: 11987654321', 'rótulo Cel/Whats, número colado'],
  ['11.98765.4321', 'com pontos'],
  ['(11) 3456-7890 / (11) 98765-4321', 'fixo + celular juntos (só o celular entra)'],
];
for (const [fone, rotulo] of formatos) {
  const { r, sug } = sugDe(docxPartes({
    corpo: P('Paulo Santos Ferreira') + P(`Contato: ${fone}`) + P('Objetivo: Porteiro') + P('Portaria de condomínio residencial, controle de acesso e encomendas.'),
  }), 'paulo.docx');
  check(`formato "${rotulo}": celular sai`, sug.celular === TEL && (r.dados.celulares || []).length === 1, JSON.stringify({ fone, dados: r.dados }));
}
{
  const { sug } = sugDe(docxPartes({
    corpo: P('Ana Paula Ferreira') + P('Celular: (11) 98765') + P('4321') + P('Objetivo: Motorista') + P('Entregas e coletas na região metropolitana de São Paulo.'),
  }), 'ana.docx');
  check('fone em DUAS LINHAS (sem hífen): sai inteiro', sug.celular === TEL && sug.nome === 'Ana Paula Ferreira', JSON.stringify(sug));
}
{
  // guarda anti-CPF: o CPF fatiado NÃO pode virar "celular"
  const achados = cv.celularesValidosDeTexto ? cv.celularesValidosDeTexto('CPF: 529.982.247-25 Nome: Teste Da Silva') : [];
  check('guarda anti-CPF: "529.982.247-25" fatiado NÃO entra como celular', !achados.includes('52998224725'), JSON.stringify(achados));
}
{
  // guardas da cadeia (a reauditoria de DDD pegou na primeira versão):
  // "9 a mais" sobre fixo (Etapa 53-A) e número moderno truncado.
  const a1 = cv.celularesValidosDeTexto('Contato: 11 9 2450-7370');
  check('guarda 53-A: "11 9 2450-7370" (9 separado + fixo) NÃO vira celular', !a1.includes('11924507370') && a1.length === 0, JSON.stringify(a1));
  const a2 = cv.celularesValidosDeTexto('Contato: 11 98765-432');
  check('guarda truncado: "11 98765-432" (5+3) NÃO ganha dígito inventado', a2.length === 0, JSON.stringify(a2));
}

// ---------- 4/5. codificação e extensão trocada/dupla ----------
{
  const docUtf8 = `<?xml version="1.0" encoding="UTF-16" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${P('Sandra Regina Batista')}${P('Celular: (85) 98765-5544')}${P('Objetivo: Cozinheira')}${P('Cozinha industrial e preparo de refeições coletivas.')}</w:body></w:document>`;
  const buf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(docUtf8, 'utf16le')]);
  const { r, sug } = sugDe(zipFake([
    { nome: 'word/document.xml', data: buf16 },
    { nome: 'docProps/app.xml', data: Buffer.from('<?xml version="1.0"?><Properties><Pages>1</Pages></Properties>', 'utf8') },
  ]), 'Curriculo_.pdf.docx');
  check('DOCX UTF-16LE chamado "Curriculo_.pdf.docx": LÊ (nome+telefone), não cai em nao-lido', r.triagem.status !== 'nao-lido' && sug.nome === 'Sandra Regina Batista' && sug.celular === '85987655544', JSON.stringify({ status: r.triagem.status, sug }));
}
{
  const { sug } = sugDe(pdfSimples(['Gabriel Santos Ribeiro', 'Celular: (71) 98765-4433', 'Objetivo: Porteiro', 'Vigilância patrimonial e portaria de empresa.']), 'curriculo.docx');
  check('PDF com nome .docx: farejado pelos bytes, lê tudo', sug.nome === 'Gabriel Santos Ribeiro' && sug.celular === '71987654433', JSON.stringify(sug));
}
{
  const { sug } = sugDe(docxPartes({
    corpo: P('Patricia Gomes Vieira') + P('Contato: (31) 98765-1122') + P('Objetivo: Auxiliar Administrativo') + P('Rotinas administrativas, arquivo e atendimento telefônico.'),
  }), 'curriculo.pdf');
  check('DOCX com nome .pdf: farejado pelos bytes, lê tudo', sug.nome === 'Patricia Gomes Vieira' && sug.celular === '31987651122', JSON.stringify(sug));
}
{
  const { sug } = sugDe(pdfSimples(['Leticia Moraes Silva', 'Telefone: (21) 97766-5544', 'Objetivo: Recepcionista', 'Recepção e agendamento em clínica médica.']), 'Curriculo_.pdf.docx');
  check('PDF chamado "Curriculo_.pdf.docx": lê tudo', sug.nome === 'Leticia Moraes Silva' && sug.celular === '21977665544', JSON.stringify(sug));
}
{
  // o "caso dele" combinado: UTF-16 + telefone no cabeçalho + extensão dupla
  const header = P('WhatsApp: (11) 97654-3210');
  const docUtf8 = `<?xml version="1.0" encoding="UTF-16"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${P('Roberto Alves Nunes')}${P('Objetivo: Estoquista')}${P('Conferência, armazenagem e inventário de mercadorias.')}</w:body></w:document>`;
  const buf = zipFake([
    { nome: 'word/document.xml', data: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(docUtf8, 'utf16le')]) },
    { nome: 'word/header1.xml', data: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${header}</w:hdr>`, 'utf8') },
    { nome: 'docProps/app.xml', data: Buffer.from('<?xml version="1.0"?><Properties><Pages>1</Pages></Properties>', 'utf8') },
  ]);
  const { sug } = sugDe(buf, 'Curriculo_.pdf.docx');
  check('CASO DELE combinado (UTF-16 + fone no cabeçalho + ".pdf.docx"): nome+telefone saem', sug.nome === 'Roberto Alves Nunes' && sug.celular === '11976543210', JSON.stringify(sug));
}
{
  // controle DrawingML (conversores que desenham em formas, texto em a:t)
  const doc = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body><w:p><w:r><w:drawing><a:graphic><a:graphicData><a:p><a:r><a:t>Tiago Ferreira Costa</a:t></a:r></a:p><a:p><a:r><a:t>Celular: (51) 98765-9090</a:t></a:r></a:p><a:p><a:r><a:t>Objetivo: Eletricista</a:t></a:r></a:p></a:graphicData></a:graphic></w:drawing></w:r></w:p></w:body></w:document>`;
  const { sug } = sugDe(zipFake([
    { nome: 'word/document.xml', data: Buffer.from(doc, 'utf8') },
    { nome: 'docProps/app.xml', data: Buffer.from('<?xml version="1.0"?><Properties><Pages>1</Pages></Properties>', 'utf8') },
  ]), 'tiago.docx');
  check('DOCX texto só em a:t (DrawingML): nome+telefone saem', sug.nome === 'Tiago Ferreira Costa' && sug.celular === '51987659090', JSON.stringify(sug));
}

// ---------- HTTP: caminho real do envio + limpeza ----------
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

const SENHA2 = '87654321';
await painel('seedUsers', { users: [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', pwHash: panel.hashPassword('Teste!Augusto#2026'), dirHash: panel.hashPassword(SENHA2) }] }, process.env.PANEL_API_KEY);
let r = await painel('login', { username: 'augusto', password: 'Teste!Augusto#2026' });
const tokAdmin = r.data.token;
check('login do admin de teste', r.status === 200 && !!tokAdmin, `status=${r.status}`);
function cnpjTeste(base12) {
  const dig = (b) => { let s = 0, p = 2; for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; } const rr = s % 11; return rr < 2 ? 0 : 11 - rr; };
  return base12 + String(dig(base12)) + String(dig(base12 + dig(base12)));
}
r = await painel('saveIdentification', { token: tokAdmin, nome: 'Augusto Teste', cargo: 'Administrador', nomeFantasia: 'Empresa Teste', cnpj: cnpjTeste('112223330001'), centroCusto: 'Matriz', emailRecuperacao: 'recuperacao@teste.com', celularRecuperacao: '11987650000' });
check('identificação do admin salva', r.status === 200, `status=${r.status}`);

// estágio REAL: DOCX com telefone no cabeçalho (caso Raif)
r = await area('estagiarCurriculo', {
  nomeArquivo: 'raif.docx',
  arquivoBase64: b64(docxPartes({
    corpo: P('Raif Monteiro G. Gomes') + P('Objetivo: Auxiliar de Logística') + P('Experiência em estoque e separação de mercadorias por dois anos.'),
    header: P('Celular: (11) 98765-4321'),
  })),
});
check('ESTÁGIO REAL (fone no cabeçalho): sugestões nome+celular no resumo',
  r.status === 200 && r.data.curriculo.sugestoes && r.data.curriculo.sugestoes.nome === 'Raif Monteiro G. Gomes'
  && r.data.curriculo.sugestoes.celular === TEL && r.data.curriculo.leitura.aproveitou === true,
  JSON.stringify(r.data.curriculo || r.data));

// estágio REAL: DOCX com telefone partido entre runs
r = await area('estagiarCurriculo', {
  nomeArquivo: 'fernanda.docx',
  arquivoBase64: b64(docxPartes({
    corpo: P('Fernanda Lopes Prado') + `<w:p><w:r><w:t xml:space="preserve">Tel: (11) 9</w:t></w:r><w:r><w:t xml:space="preserve"> 8765</w:t></w:r><w:r><w:t>-4321</w:t></w:r></w:p>` + P('Objetivo: Vendas') + P('Vendas internas e prospecção ativa de clientes por telefone.'),
  })),
});
check('ESTÁGIO REAL (fone partido entre runs): sugestões nome+celular no resumo',
  r.status === 200 && r.data.curriculo.sugestoes && r.data.curriculo.sugestoes.nome === 'Fernanda Lopes Prado'
  && r.data.curriculo.sugestoes.celular === TEL && r.data.curriculo.leitura.aproveitou === true,
  JSON.stringify(r.data.curriculo || r.data));
const stagedPartido = r.data.stagedToken;

// conclui um envio com o fixture partido → nasce participante de teste
r = await area('concluirEnvio', { stagedToken: stagedPartido, celular: TEL, nome: 'Fernanda Lopes Prado', destinos: { banco: { area: 'Vendas' } } });
check('envio com DOCX de fone partido CONCLUI e nasce o código', r.status === 200 && !!r.data.codigo, `status=${r.status} ${JSON.stringify(r.data)}`);
const codigoTeste = String(r.data.codigo || '');

// limpa o participante de teste (diretoria) e prova o 404
r = await painel('unlockDiretoria', { token: tokAdmin, senha2: SENHA2 });
check('diretoria desbloqueada pra limpeza', r.status === 200, `status=${r.status}`);
r = await painel('excluirParticipante', { token: tokAdmin, codigo: codigoTeste });
check('participante de teste EXCLUÍDO ao fim', r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
r = await painel('lookupParticipant', { token: tokAdmin, codigo: codigoTeste });
check('reconsulta do participante de teste → 404', r.status === 404, `status=${r.status}`);

console.log(`\n${pass} PASS · ${fail} FAIL`);
server.close();
process.exit(fail ? 1 : 0);
