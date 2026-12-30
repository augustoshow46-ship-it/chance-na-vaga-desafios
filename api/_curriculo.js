// Currículo dentro da ferramenta + triagem automática ("pré-varredura") —
// módulo compartilhado entre api/participante.js (envio pelo candidato) e
// api/panel.js (pasta "Currículos Recepcionados", selo na ficha e download).
// Especificação: CURRICULO-UPLOAD-TRIAGEM.md (neste pacote).
//
// ARMAZENAMENTO (decisão de 21 dez 2026, registrada no log da virada):
// o projeto NÃO tem Vercel Blob configurado (sonda de ambiente: a variável
// BLOB_READ_WRITE_TOKEN não existe). O arquivo fica então no PRÓPRIO KV
// (Upstash), em pedaços base64 de ~400 KB — mesmo cofre e mesmas regras do
// painel: só recrutador logado baixa, e a exclusão definitiva do
// participante apaga arquivo + triagem. Chaves:
//   panel:cvmeta:<codigo>        metadados + resultado da triagem (JSON)
//   panel:cvfile:<codigo>:<n>    pedaço n do arquivo (base64)
//   panel:cv:index               SET de códigos com currículo guardado
// Limite de plataforma: a requisição de uma função na Vercel corta em
// ~4,5 MB; como o envio vai em base64 (infla ~33%), o envio prático pelo
// navegador é de arquivos até ~3,2 MB. O limite OFICIAL validado aqui é o
// da spec sobre o arquivo decodificado: até 4 páginas OU 5 MB (o que
// bater primeiro). Currículo real tem 200 KB–1 MB e 2–3 páginas.
//
// REGRAS DA TRIAGEM (spec + adendos do Augusto de 21 dez 2026):
// - Confere PRESENÇA E FORMATO de 7 dados: nome completo, e-mail,
//   WhatsApp (DDD + 9 dígitos), nascimento (data completa, só o ano
//   com contexto de nascimento, ou só a idade escrita — as 3 formas
//   valem; régua do Augusto de 23 dez 2026, 16:26, em
//   detectarNascimento), CEP, cidade e UF.
// - 🟢 VERDE = 7/7. 🟡 AMARELO = faltam 1–2 (lista quais).
// - 🟠 ORIENTAR O CANDIDATO = faltam 3+ OU o texto traz dado sensível
//   (CPF, RG, PIS, CNH, número de cartão, dados bancários ou endereço
//   completo da casa): é fila de orientação, NUNCA recusa.
// - 📷 FOTO (JPG/PNG) = aceita, cai em "foto — conferir à mão".
// - ❔ ILEGÍVEL = "não consegui ler — conferir" (nunca vira "bagunçado").
// - VERMELHO não existe na triagem: vermelho é SÓ o alerta do grupo.
// - NADA é recusado na entrada: o que entra é guardado; os únicos bloqueios
//   são os da própria spec (formato fora da lista, >4 páginas, >5 MB),
//   que são travas do sistema no ato do envio, com explicação na tela.
//
// IMPORTADOS DE OUTRAS BASES (21 dez 2026, noite — pedido do Augusto):
// a MESMA triagem serve os currículos que chegam de bases externas
// (importação feita só por admin/master no painel). Eles vivem numa
// COLEÇÃO SEPARADA — nunca se misturam com os recepcionados:
//   panel:cvimpmeta:<id>         metadados + triagem + dados extraídos
//   panel:cvimpfile:<id>:<n>     pedaço n do arquivo (base64)
//   panel:cvimp:index            SET de ids importados
//   panel:cvimp:bycel:<celular>  SET de ids importados com aquele celular
//   panel:cvimp:byhash:<sha256>  id importado dono daquele CONTEÚDO
//                                (trava de repetidos da importação: o
//                                hash é dos bytes exatos do arquivo —
//                                arquivo idêntico NÃO é guardado 2 vezes)
// O <id> é gerado na importação ("imp-...") — importado NÃO tem código de
// participação e NÃO aparece na Área do Participante. O importado TEM um
// código próprio, de OUTRA série: "IMP-0001", "IMP-0002", ... (contador
// atômico panel:cvimp:seq, gerado no painel) — a origem fica óbvia em
// qualquer consulta ou relatório, sem nunca colidir com os códigos
// numéricos dos participantes. O índice por celular
// fica pronto para um cruzamento futuro na consulta (a fusão em si é
// decisão futura — ver ARQUITETURA.md, Etapa 7).

const zlib = require('zlib');
const crypto = require('crypto');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PAGINAS = 4;
const PEDACO_BYTES = 300 * 1024; // bruto por pedaço (~400 KB em base64)

// ---------------------------------------------------------------- KV adapter
// (mesmo padrão de panel.js/participante.js; em teste local o mapa é
// compartilhado via globalThis com PANEL_LOCAL_KV=1)
const localKv = globalThis.__panelLocalKv || (globalThis.__panelLocalKv = new Map());
async function kvCmd(args) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  if (url && token) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!resp.ok) throw new Error(`KV HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.error) throw new Error(`KV: ${data.error}`);
    return data.result;
  }
  if (process.env.PANEL_LOCAL_KV === '1') {
    const [cmd, key] = args;
    const item0 = localKv.get(key);
    if (item0 && item0.exp && Date.now() > item0.exp) localKv.delete(key);
    if (cmd === 'GET') {
      const it = localKv.get(key);
      if (!it || it.__set) return null;
      return it.value;
    }
    if (cmd === 'SET') {
      const value = args[2];
      const nx = args.includes('NX');
      const exIdx = args.indexOf('EX');
      const exp = exIdx >= 0 ? Date.now() + Number(args[exIdx + 1]) * 1000 : null;
      const atual = localKv.get(key);
      if (nx && atual && !atual.__set) return null;
      localKv.set(key, { value, exp });
      return 'OK';
    }
    if (cmd === 'DEL') { return localKv.delete(key) ? 1 : 0; }
    if (cmd === 'SADD') {
      let it = localKv.get(key);
      if (!it || !it.__set) { it = { __set: true, members: new Set(), exp: null }; localKv.set(key, it); }
      const antes = it.members.size;
      for (const m of args.slice(2)) it.members.add(String(m));
      return it.members.size - antes;
    }
    if (cmd === 'SMEMBERS') {
      const it = localKv.get(key);
      if (!it || !it.__set) return [];
      return [...it.members];
    }
    if (cmd === 'SREM') {
      const it = localKv.get(key);
      if (!it || !it.__set) return 0;
      let n = 0;
      for (const m of args.slice(2)) if (it.members.delete(String(m))) n++;
      return n;
    }
    // ETAPA 86: MGET no KV local (leitura em lote das metas — em
    // produção quem responde é o Upstash, que já tem o comando).
    if (cmd === 'MGET') {
      return args.slice(1).map((k) => {
        const it = localKv.get(k);
        if (!it || it.__set) return null;
        if (it.exp && Date.now() > it.exp) { localKv.delete(k); return null; }
        return it.value;
      });
    }
    throw new Error(`KV local: comando não suportado ${cmd}`);
  }
  throw new Error('KV não configurado.');
}
async function kvGetJson(key, fallback) {
  const raw = await kvCmd(['GET', key]);
  if (raw == null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
async function kvSetJson(key, value, ttlS) {
  const args = ['SET', key, JSON.stringify(value)];
  if (ttlS) args.push('EX', String(ttlS));
  return kvCmd(args);
}
// ETAPA 86 — LEITURA EM LOTE (MGET): devolve um valor por chave, na
// mesma ordem (null onde a chave não existe), em fatias de 400
// chaves por comando. É o que tira as listagens da base grande do
// regime "um GET sequencial por registro" (60 mil importados = 60
// mil viagens) para "poucas viagens grandes".
async function kvMGet(chaves) {
  const saida = new Array(chaves.length).fill(null);
  const LOTE = 400;
  for (let i = 0; i < chaves.length; i += LOTE) {
    const fatia = chaves.slice(i, i + LOTE);
    if (!fatia.length) continue;
    const r = await kvCmd(['MGET', ...fatia]);
    if (Array.isArray(r)) for (let j = 0; j < fatia.length; j++) saida[i + j] = r[j] != null ? r[j] : null;
  }
  return saida;
}
function parseJsonBruto(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
}

// ---------------------------------------------------------------- utilidades
const now = () => new Date().toISOString();
const agoraIso = now; // apelido usado pelo reprocessamento (Etapa 35)
function semAcento(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
}
function normTexto(s) {
  return semAcento(String(s || '')).toLowerCase();
}

// ---------------------------------------------------------------- tipos
const MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  png: 'image/png',
};
// Detecta o tipo REAL pelos primeiros bytes (nunca confia na extensão).
function detectarTipo(buf, nomeArquivo) {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return 'pdf'; // %PDF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) return 'doc'; // OLE
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) { // ZIP
    // DOCX tem word/document.xml; outro ZIP qualquer não é currículo.
    // (Etapa 100: conversores exóticos às vezes nomeiam a parte
    // principal de outro jeito — qualquer parte word/*.xml de texto
    // já caracteriza o pacote como documento Word.)
    if (zipLer(buf, 'word/document.xml')) return 'docx';
    return zipNomes(buf).some((n) => /^word\/(document|header|footer|footnotes|endnotes|comments)\w*\.xml$/i.test(n)) ? 'docx' : null;
  }
  // Última chance: extensão conhecida (arquivos gerados por apps exóticos)
  const ext = String(nomeArquivo || '').toLowerCase().split('.').pop();
  if (['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'].includes(ext)) return ext === 'jpeg' ? 'jpg' : ext;
  return null;
}

// ---------------------------------------------------------------- ZIP (docx)
// Índice do diretório central: [{nome, metodo, tamComp, localOff}].
function zipIndice(buf) {
  const entradas = [];
  let eocd = -1;
  const inicio = Math.max(0, buf.length - 22 - 65536);
  for (let i = buf.length - 22; i >= inicio; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return entradas;
  const total = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < total; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(off + 10);
    const tamComp = buf.readUInt32LE(off + 20);
    const nomeLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const comentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const nome = buf.toString('utf8', off + 46, off + 46 + nomeLen);
    entradas.push({ nome, metodo, tamComp, localOff });
    off += 46 + nomeLen + extraLen + comentLen;
  }
  return entradas;
}
function zipLerEntrada(buf, e) {
  if (!e || e.localOff + 30 > buf.length) return null;
  const lNomeLen = buf.readUInt16LE(e.localOff + 26);
  const lExtraLen = buf.readUInt16LE(e.localOff + 28);
  const dataOff = e.localOff + 30 + lNomeLen + lExtraLen;
  const comp = buf.subarray(dataOff, dataOff + e.tamComp);
  try {
    if (e.metodo === 0) return Buffer.from(comp);
    if (e.metodo === 8) return zlib.inflateRawSync(comp);
  } catch { return null; }
  return null;
}
function zipLer(buf, nomeAlvo) {
  const e = zipIndice(buf).find((x) => x.nome === nomeAlvo);
  return e ? zipLerEntrada(buf, e) : null;
}
function zipNomes(buf) {
  return zipIndice(buf).map((e) => e.nome);
}
function decodificarEntidadesXml(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
// XML do pacote OOXML nem sempre é UTF-8: geradores exóticos e
// conversores (o "Curriculo_.pdf.docx" que o Augusto testou em
// 30 dez 2026) gravam document.xml em UTF-16 — lido como UTF-8 vira
// lixo com \0 no meio, a legibilidade reprova e NADA é extraído
// (nem nome, nem telefone). Detecta BOM e, sem BOM, a assinatura
// estatística do UTF-16LE (byte alto zerado em posição ímpar).
function decodificarXml(buf) {
  if (!buf || !buf.length) return '';
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const trocado = Buffer.allocUnsafe(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) { trocado[i - 2] = buf[i + 1]; trocado[i - 1] = buf[i]; }
    return trocado.toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  const amostra = buf.subarray(0, Math.min(buf.length, 400));
  let zeros = 0, pares = 0;
  for (let i = 1; i < amostra.length; i += 2) { pares++; if (amostra[i] === 0) zeros++; }
  if (pares > 20 && zeros / pares > 0.6) return buf.toString('utf16le');
  return buf.toString('utf8');
}
// Uma parte XML do DOCX vira texto corrido. A régua que mudou na
// Etapa 100: as tags NÃO viram espaço — dentro de um parágrafo, os
// runs (w:t) são FRAGMENTOS do mesmo fluxo de texto (o Word parte a
// frase onde quer: no meio do telefone, inclusive), então eles se
// COLAM; espaço/quebra só entra onde a estrutura manda (fim de
// parágrafo/linha de tabela = quebra; fim de célula = espaço; tab e
// br = tab/quebra). Antes, cada tag virava um espaço e o telefone
// partido entre runs saía "(11) 987 65-4321" — ilegível pras regexes.
// Some também o que não é texto do documento: instruções de campo
// (w:instrText), texto deletado de revisão (w:delText) e o FALLBACK
// VML do AlternateContent (é a MESMA caixa de texto da Choice —
// lendo os dois, o conteúdo duplicava).
function xmlDocxParaTexto(xml) {
  let x = String(xml || '');
  x = x.replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, '');
  x = x.replace(/<w:delText[^>]*>[\s\S]*?<\/w:delText>/g, '');
  x = x.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  x = x.replace(/<\/w:p>/g, '\n').replace(/<\/a:p>/g, '\n');
  x = x.replace(/<\/w:tr>/g, '\n').replace(/<\/a:tr>/g, '\n');
  x = x.replace(/<\/w:tc>/g, ' ').replace(/<\/a:tc>/g, ' ');
  x = x.replace(/<w:tab[^>]*\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<w:cr[^>]*\/>/g, '\n');
  x = x.replace(/<[^>]+>/g, '');
  return decodificarEntidadesXml(x).replace(/[ \t]+/g, ' ');
}
// ETAPA 100 (30 dez 2026, ordem do Augusto em vídeo): a leitura do
// DOCX cobria SÓ o corpo (word/document.xml) — telefone em
// CABEÇALHO, RODAPÉ, NOTA ou COMENTÁRIO sumia (foi o que ele filmou
// com os currículos do Raif e da Mariana: nome vinha, telefone não).
// Agora a varredura cobre o pacote inteiro, na ordem visual da
// página: cabeçalhos (topo) → corpo → notas/comentários → rodapés.
function extrairTextoDocx(buf) {
  const nomes = zipNomes(buf);
  if (!nomes.length) return '';
  const ordem = [];
  for (const n of nomes.filter((x) => /^word\/header\d*\.xml$/i.test(x)).sort()) ordem.push(n);
  if (nomes.includes('word/document.xml')) ordem.push('word/document.xml');
  for (const n of nomes.filter((x) => /^word\/document\d+\.xml$/i.test(x) && x !== 'word/document.xml').sort()) ordem.push(n);
  for (const n of ['word/footnotes.xml', 'word/endnotes.xml', 'word/comments.xml']) if (nomes.includes(n)) ordem.push(n);
  for (const n of nomes.filter((x) => /^word\/footer\d*\.xml$/i.test(x)).sort()) ordem.push(n);
  const partes = [];
  for (const n of ordem) {
    const b = zipLer(buf, n);
    if (b) partes.push(xmlDocxParaTexto(decodificarXml(b)));
  }
  return partes.join('\n');
}
function paginasDocx(buf) {
  const app = zipLer(buf, 'docProps/app.xml');
  if (!app) return null;
  const m = decodificarXml(app).match(/<Pages>(\d+)<\/Pages>/);
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- PDF
function contarPaginasPdf(buf) {
  const s = buf.toString('latin1');
  const paginas = (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (paginas > 0) return paginas;
  const m = s.match(/\/Count\s+(\d+)/);
  return m ? Number(m[1]) : null;
}
function decodificarStringPdf(esc) {
  return esc.replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1');
}
function textoDeContentStream(s) {
  const pedacos = [];
  // Em um content stream, strings literais ( ... ) são o texto exibido
  // (Tj/TJ) na prática totalidade dos casos — coleta todas.
  const re = /\((?:\\.|[^\\()])*\)/g;
  let m;
  while ((m = re.exec(s))) {
    pedacos.push(decodificarStringPdf(m[0].slice(1, -1)));
  }
  // Strings hexadecimais <....> com Tj/TJ
  const reHex = /<([0-9a-fA-F\s]{4,})>\s*(?:Tj|TJ)/g;
  while ((m = reHex.exec(s))) {
    const hex = m[1].replace(/\s/g, '');
    let txt = '';
    for (let i = 0; i + 1 < hex.length; i += 2) txt += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    pedacos.push(txt);
  }
  return pedacos.join(' ');
}
function extrairTextoPdfLegado(buf) {
  const latin = buf.toString('latin1');
  const partes = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(latin))) {
    const start = m.index + m[0].length;
    const end = latin.indexOf('endstream', start);
    if (end < 0) break;
    const bruto = buf.subarray(start, Math.max(start, end - 1));
    try {
      partes.push(textoDeContentStream(zlib.inflateSync(bruto).toString('latin1')));
    } catch {
      try { partes.push(textoDeContentStream(latin.slice(start, end))); } catch { /* stream binário */ }
    }
  }
  if (!partes.join('').trim()) {
    // PDF sem streams legíveis: tenta as strings do arquivo inteiro.
    partes.push(textoDeContentStream(latin));
  }
  return partes.join('\n');
}

// ---------------------------------------------------------------- PDF — LEITURA NOVA (Etapa 35, 23 dez 2026)
// O extrator antigo (hoje "legado", acima) coletava as strings de TODOS
// os streams do arquivo — inclusive os programas de fonte embutidos — e
// NÃO decodificava as fontes Type0/Identity-H: nos PDFs de impressão do
// Chrome/PDFium (Catho 2021, Pandapé, TMK) o resultado era ~150 mil
// caracteres de lixo binário, sem nenhuma palavra real. Consequência:
// textoBusca inútil, nenhum campo extraído (o celular "sumia"), nome
// vindo do nome do arquivo e triagem 🟠 em todo mundo.
// A leitura nova é um mini-interpretador de PDF (só zlib, sem deps):
//   1. separa os objetos indiretos e decodifica os streams (Flate);
//   2. monta o decodificador de cada fonte: mapa ToUnicode (bfchar/
//      bfrange) nas Type0/Identity-H; WinAnsi + Differences nas simples;
//   3. anda a árvore de páginas (com herança de /Resources) e interpreta
//      os content streams (Tf/Tj/TJ/Td/Tm/Do de Form XObject), guardando
//      cada trecho com a sua POSIÇÃO (x, y);
//   4. remonta o texto por página na ordem visual: agrupa por linha,
//      ordena as linhas pela direção vertical da página (matrizes com
//      flip d<0 ⇒ y cresce para baixo) e os trechos por x, inserindo
//      espaço SÓ quando o salto horizontal é muito maior que o avanço
//      típico de um caractere naquela linha (nunca no meio da palavra).
// O U+00AD (soft hyphen, que essas impressões usam no lugar do hífen —
// "11­953377062", "08370­425") vira '-' já no trecho decodificado:
// é a normalização que destrava telefone e CEP nesses arquivos.
// Se a leitura nova não achar texto (PDF exótico), cai no legado.
const PDF_WINANSI_EXTRA = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8A: 'Š', 0x8B: '‹', 0x8C: 'Œ', 0x8E: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9A: 'š', 0x9B: '›', 0x9C: 'œ', 0x9E: 'ž', 0x9F: 'Ÿ' };
const PDF_GLIFOS = { space: ' ', hyphen: '-', minus: '-', period: '.', comma: ',', colon: ':', semicolon: ';', slash: '/', backslash: '\\', parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', braceleft: '{', braceright: '}', ampersand: '&', asterisk: '*', plus: '+', equal: '=', less: '<', greater: '>', question: '?', exclam: '!', at: '@', numbersign: '#', dollar: '$', percent: '%', quotesingle: "'", quotedbl: '"', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', endash: '–', emdash: '—', bullet: '•', ellipsis: '…', fi: 'fi', fl: 'fl', ffi: 'ffi', ffl: 'ffl', ff: 'ff', underscore: '_', bar: '|', degree: '°', plusminus: '±', multiply: '×', divide: '÷', copyright: '©', registered: '®', trademark: '™', ordmasculine: 'º', ordfeminine: 'ª', guillemotleft: '«', guillemotright: '»', Euro: '€', cent: '¢', currency: '¤', yen: '¥', pound: '£', section: '§', paragraph: '¶', dagger: '†', daggerdbl: '‡', perthousand: '‰', mu: 'µ', periodcentered: '·', cedilla: '¸', acute: '´', dieresis: '¨', macron: '¯', breve: '˘', ring: '˚', ogonek: '˛', tilde: '~', circumflex: '^', grave: '`', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', Aacute: 'Á', aacute: 'á', Eacute: 'É', eacute: 'é', Iacute: 'Í', iacute: 'í', Oacute: 'Ó', oacute: 'ó', Uacute: 'Ú', uacute: 'ú', Acircumflex: 'Â', acircumflex: 'â', Ecircumflex: 'Ê', ecircumflex: 'ê', Ocircumflex: 'Ô', ocircumflex: 'ô', Atilde: 'Ã', atilde: 'ã', Otilde: 'Õ', otilde: 'õ', Agrave: 'À', agrave: 'à', Ccedilla: 'Ç', ccedilla: 'ç', Uuml: 'Ü', uuml: 'ü', Ntilde: 'Ñ', ntilde: 'ñ', ugrave: 'ù' };
for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') PDF_GLIFOS[ch] = ch;
function pdfUnicodeDoGlifo(nome) {
  if (PDF_GLIFOS[nome]) return PDF_GLIFOS[nome];
  const m = /^(?:uni|u)([0-9A-Fa-f]{4,6})$/.exec(nome);
  if (m) { const cp = parseInt(m[1], 16); if (cp > 0 && cp <= 0x10FFFF) return String.fromCodePoint(cp); }
  return '';
}
function pdfRefDe(dict, chave) {
  const m = new RegExp(`/${chave}\\s+(\\d+)\\s+(\\d+)\\s+R`).exec(dict);
  return m ? `${Number(m[1])} ${Number(m[2])}` : null;
}
function pdfNomeDe(dict, chave) {
  const m = new RegExp(`/${chave}\\s*\\/([^\\s/<>()\\[\\]{}%]+)`).exec(dict);
  return m ? m[1] : null;
}
function pdfBlocoDe(dict, chave) {
  const i = dict.search(new RegExp(`/${chave}(?![A-Za-z])`));
  if (i < 0) return null;
  const j = dict.indexOf('<<', i);
  if (j < 0) return null;
  let prof = 0;
  for (let k = j; k + 1 < dict.length; k++) {
    if (dict[k] === '<' && dict[k + 1] === '<') { prof++; k++; }
    else if (dict[k] === '>' && dict[k + 1] === '>') { prof--; k++; if (prof === 0) return dict.slice(j, k + 1); }
  }
  return null;
}
function pdfMapaRefs(bloco) {
  const mapa = new Map();
  if (!bloco) return mapa;
  const re = /\/([^\s/<>()\[\]{}%]+)\s+(\d+)\s+(\d+)\s+R/g;
  let m;
  while ((m = re.exec(bloco))) mapa.set(m[1], `${Number(m[2])} ${Number(m[3])}`);
  return mapa;
}
function pdfDecodificarStream(dictHead, bruto) {
  const temFlate = /FlateDecode/.test(dictHead) || pdfNomeDe(dictHead, 'Filter') === 'Fl';
  if (temFlate) {
    for (const cand of [bruto, bruto.subarray(0, Math.max(0, bruto.length - 1)), bruto.subarray(0, Math.max(0, bruto.length - 2))]) {
      try { return zlib.inflateSync(cand); } catch { /* tenta o próximo corte */ }
    }
    return null;
  }
  if (/\/Filter/.test(dictHead)) return null; // DCT/JBIG2 etc.: não é texto
  return bruto;
}
function pdfObjetos(buf) {
  const latin = buf.toString('latin1');
  const objetos = new Map();
  const re = /(\d+)\s+(\d+)\s+obj(?![0-9a-zA-Z])/g;
  let m;
  while ((m = re.exec(latin))) {
    const chave = `${Number(m[1])} ${Number(m[2])}`;
    const ini = m.index + m[0].length;
    const fim = latin.indexOf('endobj', ini);
    if (fim < 0) continue;
    const corpo = latin.slice(ini, fim);
    let dict = corpo;
    let stream = null;
    const sm = /\bstream(\r\n|\r|\n)/.exec(corpo);
    if (sm) {
      const dadosIni = sm.index + sm[0].length;
      const dadosFim = corpo.lastIndexOf('endstream');
      if (dadosFim >= dadosIni) {
        stream = pdfDecodificarStream(corpo.slice(0, sm.index), Buffer.from(corpo.slice(dadosIni, dadosFim), 'latin1'));
        dict = corpo.slice(0, sm.index);
      }
    }
    objetos.set(chave, { dict, stream });
  }
  return objetos;
}
function pdfMapaToUnicode(streamBuf) {
  const s = streamBuf.toString('latin1');
  const mapa = new Map();
  const tams = new Set();
  const dstStr = (hex) => {
    const bytes = [];
    for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
    if (bytes.length >= 2 && bytes.length % 2 === 0) {
      let out = '';
      for (let i = 0; i < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return out;
    }
    return bytes.map((b) => String.fromCharCode(b)).join('');
  };
  let mb;
  const reChar = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((mb = reChar.exec(s))) {
    for (const p of mb[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      mapa.set(parseInt(p[1], 16), dstStr(p[2]));
      tams.add(p[1].length / 2);
    }
  }
  const reRange = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((mb = reRange.exec(s))) {
    const corpo = mb[1];
    for (const ma of corpo.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]*)\]/g)) {
      const lo = parseInt(ma[1], 16);
      tams.add(ma[1].length / 2);
      [...ma[3].matchAll(/<([0-9A-Fa-f]+)>/g)].forEach((x, i) => mapa.set(lo + i, dstStr(x[1])));
    }
    const semArr = corpo.replace(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[[^\]]*\]/g, ' ');
    for (const ma of semArr.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const lo = parseInt(ma[1], 16);
      const hi = parseInt(ma[2], 16);
      tams.add(ma[1].length / 2);
      const base = dstStr(ma[3]);
      for (let c = lo; c <= hi && c - lo <= 20000; c++) {
        mapa.set(c, c === lo ? base : base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (c - lo)));
      }
    }
  }
  if (!tams.size) tams.add(2);
  return { mapa, tams: [...tams].sort((a, b) => b - a) };
}
// Larguras REAIS dos glifos (array /W das fontes CID, /Widths das
// simples, em milésimos de em): é com elas que a remontagem sabe onde
// cada trecho TERMINA de verdade — sem elas, qualquer estimativa de
// "avanço médio" cola rótulo no valor ou parte palavra no meio.
function pdfMapaLarguras(dictFonte, ctx) {
  let dictW = dictFonte;
  const descRef = /\/DescendantFonts\s*\[\s*(\d+)\s+(\d+)\s+R/.exec(dictFonte);
  if (descRef) {
    const dObj = ctx.objetos.get(`${Number(descRef[1])} ${Number(descRef[2])}`);
    if (dObj) dictW = dObj.dict;
  }
  const dwM = /\/DW\s+(\d+(?:\.\d+)?)/.exec(dictW);
  const padrao = dwM ? Number(dwM[1]) : 1000;
  const mapa = new Map();
  const wi = dictW.indexOf('/W');
  if (wi >= 0) {
    const abre = dictW.indexOf('[', wi);
    if (abre >= 0) {
      let prof = 0;
      let fim = -1;
      for (let k = abre; k < dictW.length; k++) {
        if (dictW[k] === '[') prof++;
        else if (dictW[k] === ']') { prof--; if (prof === 0) { fim = k; break; } }
      }
      if (fim > abre) {
        const toks = dictW.slice(abre + 1, fim).match(/\[|\]|-?\d+(?:\.\d+)?/g) || [];
        let p = 0;
        while (p < toks.length) {
          if (toks[p] === '[' || toks[p] === ']') { p++; continue; }
          const c0 = Number(toks[p]);
          if (toks[p + 1] === '[') {
            let q = p + 2;
            let cid = c0;
            while (q < toks.length && toks[q] !== ']') { mapa.set(cid, Number(toks[q])); cid++; q++; }
            p = q + 1;
          } else if (p + 2 < toks.length && toks[p + 1] !== '[' && toks[p + 2] !== '[') {
            const c1 = Number(toks[p + 1]);
            const w = Number(toks[p + 2]);
            for (let cid = c0; cid <= c1 && cid - c0 <= 40000; cid++) mapa.set(cid, w);
            p += 3;
          } else p++;
        }
      }
    }
  }
  let widthsSimples = null;
  let firstChar = 0;
  const wm = /\/Widths\s*\[([\d\s.]+)\]/.exec(dictFonte);
  if (wm) {
    widthsSimples = wm[1].trim().split(/\s+/).map(Number);
    const fc = /\/FirstChar\s+(\d+)/.exec(dictFonte);
    firstChar = fc ? Number(fc[1]) : 0;
  }
  return { mapa, padrao, widthsSimples, firstChar };
}
function pdfDecodificadorFonte(ctx, chaveFonte) {
  if (ctx.fontes.has(chaveFonte)) return ctx.fontes.get(chaveFonte);
  let fonte = { texto: (bytes) => bytes.toString('latin1'), largura: null };
  const obj = ctx.objetos.get(chaveFonte);
  if (obj) {
    const larg = pdfMapaLarguras(obj.dict, ctx);
    const tuRef = pdfRefDe(obj.dict, 'ToUnicode');
    const tuObj = tuRef ? ctx.objetos.get(tuRef) : null;
    if (tuObj && tuObj.stream) {
      const { mapa, tams } = pdfMapaToUnicode(tuObj.stream);
      const codigosDe = (bytes) => {
        const cods = [];
        let i = 0;
        while (i < bytes.length) {
          let ok = false;
          for (const tam of tams) {
            if (i + tam > bytes.length) continue;
            let cod = 0;
            for (let k = 0; k < tam; k++) cod = (cod << 8) | bytes[i + k];
            if (mapa.has(cod)) { cods.push(cod); i += tam; ok = true; break; }
          }
          if (!ok) i += 1;
        }
        return cods;
      };
      fonte = {
        texto: (bytes) => codigosDe(bytes).map((c) => mapa.get(c)).join(''),
        largura: (bytes, fs) => codigosDe(bytes).reduce((s, c) => s + ((larg.mapa.get(c) != null ? larg.mapa.get(c) : larg.padrao) / 1000) * fs, 0),
      };
    } else if (pdfNomeDe(obj.dict, 'Subtype') === 'Type0') {
      // Identity-H sem ToUnicode: melhor esforço — código de 2 bytes
      // tratado como o próprio caractere (geradores que embutem o
      // Unicode no CID).
      const codigosDe = (bytes) => {
        const cods = [];
        for (let i = 0; i + 1 < bytes.length; i += 2) cods.push((bytes[i] << 8) | bytes[i + 1]);
        return cods;
      };
      fonte = {
        texto: (bytes) => codigosDe(bytes).map((c) => String.fromCharCode(c)).join(''),
        largura: (bytes, fs) => codigosDe(bytes).reduce((s, c) => s + ((larg.mapa.get(c) != null ? larg.mapa.get(c) : larg.padrao) / 1000) * fs, 0),
      };
    } else {
      const tabela = new Array(256);
      for (let b = 0; b < 256; b++) tabela[b] = b < 0x80 ? String.fromCharCode(b) : (PDF_WINANSI_EXTRA[b] || String.fromCharCode(b));
      const dif = /\/Differences\s*\[([\s\S]*?)\]/.exec(obj.dict);
      if (dif) {
        let cod = 0;
        for (const tok of dif[1].match(/\/[^\s/\[\]]+|\d+/g) || []) {
          if (tok.startsWith('/')) { const u = pdfUnicodeDoGlifo(tok.slice(1)); if (u) tabela[cod] = u; cod++; }
          else cod = Number(tok);
        }
      }
      fonte = {
        texto: (bytes) => { let out = ''; for (const b of bytes) out += tabela[b]; return out; },
        largura: larg.widthsSimples
          ? (bytes, fs) => { let s = 0; for (const b of bytes) { const w = larg.widthsSimples[b - larg.firstChar]; s += ((w != null ? w : larg.padrao) / 1000) * fs; } return s; }
          : null,
      };
    }
  }
  ctx.fontes.set(chaveFonte, fonte);
  return fonte;
}
function pdfRecursos(ctx, dict) {
  let resDict = null;
  const ref = pdfRefDe(dict, 'Resources');
  if (ref) { const o = ctx.objetos.get(ref); if (o) resDict = o.dict; }
  if (!resDict) resDict = pdfBlocoDe(dict, 'Resources');
  const fontes = new Map();
  const xobjs = new Map();
  if (resDict) {
    const fRef = pdfRefDe(resDict, 'Font');
    const fBloco = fRef ? (ctx.objetos.get(fRef) || {}).dict : pdfBlocoDe(resDict, 'Font');
    for (const [k, v] of pdfMapaRefs(fBloco)) fontes.set(k, v);
    const xRef = pdfRefDe(resDict, 'XObject');
    const xBloco = xRef ? (ctx.objetos.get(xRef) || {}).dict : pdfBlocoDe(resDict, 'XObject');
    for (const [k, v] of pdfMapaRefs(xBloco)) xobjs.set(k, v);
  }
  return { fontes, xobjs };
}
function pdfJuntarRecursos(pai, filho) {
  if (!pai) return filho;
  const fontes = new Map(pai.fontes);
  for (const [k, v] of filho.fontes) fontes.set(k, v);
  const xobjs = new Map(pai.xobjs);
  for (const [k, v] of filho.xobjs) xobjs.set(k, v);
  return { fontes, xobjs };
}
const PDF_DELIM = new Set([' ', '\t', '\r', '\n', '\f', '\0', '(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);
function pdfTextoConteudo(ctx, texto, recursos, profundidade, segs, estado) {
  let fonteAtual = null;
  const pilha = [];
  const mostra = (bytes) => {
    if (fonteAtual && bytes && bytes.length) {
      const fs = estado.fs || 12;
      segs.push({
        x: estado.gx + estado.lx, y: estado.gy + estado.ly,
        s: fonteAtual.texto(bytes).replace(/\u00AD/g, '-'), fs,
        w: fonteAtual.largura ? fonteAtual.largura(bytes, fs) : null,
      });
    }
  };
  let i = 0;
  const n = texto.length;
  while (i < n) {
    const c = texto[i];
    if (c === '%') { while (i < n && texto[i] !== '\n') i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\0') { i++; continue; }
    if (c === '(') {
      let prof = 1;
      let j = i + 1;
      const bytes = [];
      while (j < n && prof > 0) {
        const ch = texto[j];
        if (ch === '\\') {
          const nx = texto[j + 1];
          if (nx === 'n') { bytes.push(10); j += 2; }
          else if (nx === 'r') { bytes.push(13); j += 2; }
          else if (nx === 't') { bytes.push(9); j += 2; }
          else if (nx === 'b') { bytes.push(8); j += 2; }
          else if (nx === 'f') { bytes.push(12); j += 2; }
          else if (nx >= '0' && nx <= '7') { let o = ''; let k = j + 1; while (k < n && o.length < 3 && texto[k] >= '0' && texto[k] <= '7') { o += texto[k]; k++; } bytes.push(parseInt(o, 8)); j = k; }
          else if (nx === '\n') { j += 2; }
          else if (nx === '\r') { j += 2; if (texto[j] === '\n') j++; }
          else if (nx !== undefined) { bytes.push(nx.charCodeAt(0)); j += 2; }
          else { j += 1; }
        } else if (ch === '(') { prof++; bytes.push(40); j++; }
        else if (ch === ')') { prof--; if (prof > 0) bytes.push(41); j++; }
        else { bytes.push(ch.charCodeAt(0) & 0xff); j++; }
      }
      pilha.push(Buffer.from(bytes));
      i = j;
      continue;
    }
    if (c === '<' && texto[i + 1] !== '<') {
      let j = i + 1;
      let hex = '';
      while (j < n && texto[j] !== '>') { if (!/\s/.test(texto[j])) hex += texto[j]; j++; }
      if (hex.length % 2) hex += '0';
      const bytes = [];
      for (let k = 0; k + 1 < hex.length; k += 2) bytes.push(parseInt(hex.slice(k, k + 2), 16));
      pilha.push(Buffer.from(bytes));
      i = j + 1;
      continue;
    }
    if (c === '<' && texto[i + 1] === '<') { pilha.push('<<'); i += 2; continue; }
    if (c === '>' && texto[i + 1] === '>') { pilha.push('>>'); i += 2; continue; }
    if (c === '[') { pilha.push('['); i++; continue; }
    if (c === ']') {
      const arr = [];
      while (pilha.length && pilha[pilha.length - 1] !== '[') arr.unshift(pilha.pop());
      pilha.pop();
      pilha.push(arr);
      i++;
      continue;
    }
    if (c === '/') {
      let j = i + 1;
      while (j < n && !PDF_DELIM.has(texto[j])) j++;
      pilha.push({ nome: texto.slice(i + 1, j) });
      i = j;
      continue;
    }
    let j = i;
    while (j < n && !PDF_DELIM.has(texto[j])) j++;
    const tok = texto.slice(i, j);
    i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) { pilha.push(Number(tok)); continue; }
    const ops = pilha.splice(0, pilha.length);
    const nums = ops.filter((o) => typeof o === 'number');
    const ultimo = ops[ops.length - 1];
    const nomeOp = ops.find((o) => o && typeof o === 'object' && !Buffer.isBuffer(o) && !Array.isArray(o) && o.nome);
    if (tok === 'Tf') {
      const chave = nomeOp ? recursos.fontes.get(nomeOp.nome) : null;
      if (chave) fonteAtual = pdfDecodificadorFonte(ctx, chave);
      if (nums.length) estado.fs = nums[nums.length - 1];
    } else if (tok === 'BT') { estado.lx = 0; estado.ly = 0; }
    else if (tok === 'cm' && nums.length >= 6) { estado.gx += nums[4]; estado.gy += nums[5]; }
    else if (tok === 'q') { estado.pilha.push([estado.gx, estado.gy]); }
    else if (tok === 'Q') { const p = estado.pilha.pop(); if (p) { estado.gx = p[0]; estado.gy = p[1]; } }
    else if (tok === 'Tm' && nums.length >= 6) {
      estado.lx = nums[4]; estado.ly = nums[5];
      // Sinal da direção vertical da página (contado também dentro
      // dos Form XObjects — é lá que o Canva e afins põem o texto).
      if (nums[3] < 0) estado.tmNeg = (estado.tmNeg || 0) + 1;
      else if (nums[3] > 0) estado.tmPos = (estado.tmPos || 0) + 1;
    }
    else if (tok === 'Td' || tok === 'TD') { if (nums.length >= 2) { estado.lx += nums[nums.length - 2]; estado.ly += nums[nums.length - 1]; } }
    else if (tok === 'T*') { estado.ly -= (estado.fs || 12) * 1.2; }
    else if (tok === 'Tj' || tok === "'" || tok === '"') { if (Buffer.isBuffer(ultimo)) mostra(ultimo); }
    else if (tok === 'TJ') {
      if (Array.isArray(ultimo)) {
        let espaco = false;
        for (const el of ultimo) {
          if (Buffer.isBuffer(el)) {
            if (espaco && segs.length && !/\s$/.test(segs[segs.length - 1].s)) segs[segs.length - 1].s += ' ';
            espaco = false;
            mostra(el);
          } else if (typeof el === 'number' && el <= -250) espaco = true;
        }
      }
    } else if (tok === 'Do' && profundidade < 12) {
      const chave = nomeOp ? recursos.xobjs.get(nomeOp.nome) : null;
      const xo = chave ? ctx.objetos.get(chave) : null;
      if (xo && xo.stream && pdfNomeDe(xo.dict, 'Subtype') === 'Form') {
        const recForm = pdfJuntarRecursos(recursos, pdfRecursos(ctx, xo.dict));
        const salvo = { gx: estado.gx, gy: estado.gy, lx: estado.lx, ly: estado.ly };
        pdfTextoConteudo(ctx, xo.stream.toString('latin1'), recForm, profundidade + 1, segs, estado);
        estado.gx = salvo.gx; estado.gy = salvo.gy; estado.lx = salvo.lx; estado.ly = salvo.ly;
      }
    }
  }
  return segs;
}
function extrairTextoPdfNovo(buf) {
  const ctx = { objetos: pdfObjetos(buf), fontes: new Map() };
  if (!ctx.objetos.size) return '';
  let catalogo = null;
  for (const o of ctx.objetos.values()) if (/\/Type\s*\/Catalog(?![A-Za-z])/.test(o.dict)) { catalogo = o; break; }
  const paginas = [];
  const visitar = (chave, recPai, prof) => {
    if (prof > 40) return;
    const o = ctx.objetos.get(chave);
    if (!o) return;
    const rec = pdfJuntarRecursos(recPai, pdfRecursos(ctx, o.dict));
    if (/\/Type\s*\/Page(?![A-Za-z])/.test(o.dict)) { paginas.push({ obj: o, rec }); return; }
    const kb = /\/Kids\s*\[([\s\S]*?)\]/.exec(o.dict);
    if (kb) for (const km of kb[1].matchAll(/(\d+)\s+(\d+)\s+R/g)) visitar(`${Number(km[1])} ${Number(km[2])}`, rec, prof + 1);
  };
  if (catalogo) {
    const pagesRef = pdfRefDe(catalogo.dict, 'Pages');
    if (pagesRef) visitar(pagesRef, null, 0);
  }
  if (!paginas.length) {
    for (const o of ctx.objetos.values()) if (/\/Type\s*\/Page(?![A-Za-z])/.test(o.dict)) paginas.push({ obj: o, rec: pdfRecursos(ctx, o.dict) });
  }
  const partes = [];
  for (const pg of paginas) {
    const streams = [];
    const cRef = pdfRefDe(pg.obj.dict, 'Contents');
    if (cRef) { const co = ctx.objetos.get(cRef); if (co && co.stream) streams.push(co.stream); }
    const arrM = /\/Contents\s*\[([\s\S]*?)\]/.exec(pg.obj.dict);
    if (arrM) for (const rm of arrM[1].matchAll(/(\d+)\s+(\d+)\s+R/g)) { const co = ctx.objetos.get(`${Number(rm[1])} ${Number(rm[2])}`); if (co && co.stream) streams.push(co.stream); }
    if (pg.obj.stream) streams.push(pg.obj.stream);
    const segs = [];
    const estadoPag = { gx: 0, gy: 0, lx: 0, ly: 0, fs: 12, pilha: [], tmNeg: 0, tmPos: 0 };
    for (const st of streams) pdfTextoConteudo(ctx, st.toString('latin1'), pg.rec, 0, segs, estadoPag);
    // Direção vertical DESTA página: matrizes de texto com flip (d<0,
    // ex.: impressão Pandapé e PDFs do Canva) fazem o y crescer PARA
    // BAIXO; sem flip (padrão PDF e impressões Catho) o y cresce
    // para cima. Os sinais são contados pelo próprio interpretador,
    // inclusive dentro dos Form XObjects.
    const dirY = estadoPag.tmNeg > estadoPag.tmPos ? 1 : -1;
    const ordenados = [...segs].sort((a, b) => (dirY * (a.y - b.y)) || (a.x - b.x));
    const linhas = [];
    for (const s of ordenados) {
      const ult = linhas[linhas.length - 1];
      if (ult && Math.abs(ult.y - s.y) <= 3) { ult.itens.push(s); ult.y = s.y; }
      else linhas.push({ y: s.y, itens: [s] });
    }
    const linhasTxt = linhas.map((L) => {
      const itens = L.itens.sort((a, b) => a.x - b.x);
      // Passo típico entre segmentos desta linha (avanço de 1
      // caractere): o espaço sintético só entra quando o salto é MUITO
      // maior que o avanço esperado do segmento anterior — nunca no
      // meio de uma palavra.
      const passos = [];
      for (let k = 1; k < itens.length; k++) {
        const d = itens[k].x - itens[k - 1].x;
        if (d > 0) passos.push(d / Math.max(1, itens[k - 1].s.length));
      }
      passos.sort((a, b) => a - b);
      const passo = passos.length ? passos[Math.floor(passos.length / 2)] : 0;
      let out = '';
      let ant = null;
      for (const s of itens) {
        if (ant) {
          const medido = passos.length >= 2 && passo > 0;
          const base = medido ? passo : (ant.fs || 12) * 0.5;
          let insere;
          if (ant.w != null) {
            // Largura REAL do trecho anterior: o espaço só entra se o
            // vão depois do fim de verdade do trecho é folga de
            // palavra/coluna (nunca no meio de uma palavra).
            insere = (s.x - (ant.x + ant.w)) > Math.max(1.5, (ant.fs || 12) * 0.2);
          } else {
            const extra = (s.x - ant.x) - base * Math.max(1, ant.s.length);
            insere = extra > (medido ? base * 0.85 : 2.5);
          }
          if (insere && out && !/[\s\-\u2013\u2014(]$/.test(out) && !/^[\s\-\u2013\u2014).,;:%]/.test(s.s)) out += ' ';
        }
        out += s.s;
        ant = s;
      }
      return out.replace(/\s+$/, '');
    });
    partes.push(linhasTxt.join('\n'));
  }
  return partes.join('\n');
}
function extrairTextoPdf(buf) {
  let texto = '';
  try { texto = extrairTextoPdfNovo(buf); } catch { texto = ''; }
  if (!texto || texto.replace(/\s/g, '').length < 30) {
    try { texto = extrairTextoPdfLegado(buf); } catch { texto = texto || ''; }
  }
  // Normalização (Etapa 35): o soft hyphen U+00AD vira hífen comum em
  // TODO texto lido de PDF — é ele que escondia telefone/CEP das
  // regexes de extração (que aceitam espaço, ponto e hífen comum).
  // O espaço inseparável U+00A0 (que os mapas de fonte dessas
  // impressões usam como espaço) vira espaço comum.
  return String(texto || '').replace(/\u00AD/g, '-').replace(/\u00A0/g, ' ');
}

// ---------------------------------------------------------------- DOC (OLE)
function extrairTextoDoc(buf) {
  // O texto de um .doc mora em UTF-16LE dentro do arquivo; a varredura por
  // sequências legíveis em UTF-16LE e em latin1 recupera o conteúdo na
  // prática (heurística declarada — .doc é formato legado).
  const partes = [];
  const u16 = buf.toString('utf16le');
  const runs16 = u16.match(/[ -ÿĀ-ſ\s]{4,}/g) || [];
  partes.push(runs16.join(' '));
  const lat = buf.toString('latin1');
  const runsLat = lat.match(/[ -ÿ]{6,}/g) || [];
  partes.push(runsLat.join(' '));
  return partes.join('\n');
}

// ---------------------------------------------------------------- análise
const DDDS = new Set(('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99').split(' '));
// TODOS os celulares válidos do texto (Augusto, 22 dez 2026,
// 08:45): tem currículo com 2–3 números — a conferência compara o
// número da pessoa contra TODOS eles; batendo com QUALQUER um, está
// certo (ela escolhe um como número de acesso).
function celularesValidosDeTexto(texto) {
  // Número QUEBRADO no fim da linha (coluna estreita de modelo de
  // currículo: "(31) 98765-" numa linha e "1122" na seguinte) — a
  // quebra com hífen é colada de volta ANTES das passadas, senão o
  // número some (mega checagem de 30 dez 2026). A cola é estreita:
  // dígito + hífen + quebra + dígito, que em texto corrido é sempre
  // a continuação do mesmo número.
  const t = String(texto || '').replace(/(\d)\s*-\s*\n\s*(\d)/g, '$1-$2');
  const achados = [];
  const incluir = (n) => {
    if (n.length === 11 && DDDS.has(n.slice(0, 2)) && n[2] === '9' && !/^(\d)\1+$/.test(n.slice(2)) && !achados.includes(n)) achados.push(n);
  };
  // ZERO DE TRONCO primeiro (22 dez 2026, alerta do Fábio via
  // Augusto): em currículo aparece MUITO o formato de ligação
  // interurbana — "011 95247-1612", "011 9 5247-1612" (o 9 separado),
  // "021 9 8765-4321", "055 11 95247-1612", "043 9 8765-4321" e o
  // 0 + código da operadora (15/21/31/41/43/55…) + DDD + número
  // ("0 15 11 9 5247-1612"). As passadas comuns FALHAVAM nesses
  // formatos: o 9 separado quebrava a leitura e, no número colado
  // ("011952471612"), a primeira tentativa de leitura consumia os
  // dígitos na ordem errada e o número sumia. Aqui a leitura é
  // estrutural: acha a sequência que começa com 0 (sem dígito antes),
  // tira o 0 — e a operadora, quando ela existe (14/13 dígitos no
  // total) — e valida o DDD+número que sobra, com a regra 10→11.
  const tronco = t.match(/(?<!\d)0[\d\s.\-()]{9,20}/g) || [];
  for (const c of tronco) {
    const n = c.replace(/\D/g, '');
    for (const total of [14, 13, 12, 11]) {
      if (n.length < total) continue;
      const seg = n.slice(0, total);
      let resto = total >= 13 ? seg.slice(3) : seg.slice(1);
      if (resto.length === 10 && '6789'.includes(resto[2])) resto = `${resto.slice(0, 2)}9${resto.slice(2)}`;
      if (resto.length === 11 && DDDS.has(resto.slice(0, 2)) && resto[2] === '9') { incluir(resto); break; }
    }
  }
  // FORMATO INTERNACIONAL primeiro (22 dez 2026, teste real do
  // Augusto): número escrito com o código do Brasil colado —
  // "+5511952471612", "55 11 95247-1612" — a varredura comum lia o
  // "55" como DDD, "comia" os dígitos na ordem errada e o número
  // SUMIA da extração (o currículo dele tinha o WhatsApp escrito
  // assim e a triagem marcou "WhatsApp/celular" como faltante).
  // Esta passada captura o formato internacional, tira o 55 e
  // valida o número nacional que sobra.
  const intl = t.match(/\+?55[\s.\-]?\(?\d{2}\)?[\s.\-]?\d{4,5}[\s.\-]?\d{4}/g) || [];
  for (const c of intl) {
    let n = c.replace(/\D/g, '');
    if (n.startsWith('55') && (n.length === 12 || n.length === 13)) n = n.slice(2);
    if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
    incluir(n);
  }
  const candidatos = t.match(/\(?\d{2}\)?[\s.\-]?\d{4,5}[\s.\-]?\d{4}/g) || [];
  for (const c of candidatos) {
    let n = c.replace(/\D/g, '');
    if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
    incluir(n);
  }
  // CADEIA DE GRUPOS (Etapa 100, 30 dez 2026): os formatos que as
  // passadas de cima perdem porque o número vem fatiado em grupos
  // com separador entre TODOS eles — "(11) 9 8765-4321" (o 9
  // separado, jeito comum de a pessoa digitar), "11 9 8765 4321",
  // e o telefone partido entre linhas/runs que a extração não
  // conseguiu colar por inteiro ("(11) 987 65-4321"). A cadeia
  // ancora no DDD e consome grupos de dígitos separados por
  // espaço/ponto/hífen/quebra; só entra o que fecha 10 ou 11
  // dígitos e passa na validação de sempre (DDD real + 9 de
  // celular, com a regra 10→11). Guardas: CPF fatiado válido
  // ("529.982.247-25" casaria no formato) não vira telefone; o 9
  // separado seguido de fixo (2–4) é o "9 a mais" da Etapa 53-A,
  // não celular; e a regra 10→11 só se aplica no formato antigo
  // 4+4 (5+3 é número moderno truncado, não se inventa dígito).
  const cadeia = t.match(/(?<!\d)\(?(\d{2})\)?((?:[\s.\-]?\d{1,5}){2,5})(?!\d)/g) || [];
  for (const c of cadeia) {
    const grupos = (c.match(/\d+/g) || []).slice(1); // sem o DDD
    let n = c.replace(/\D/g, '');
    if (n.length === 11) {
      if (cpfValido(n)) continue;
      // "9 A MAIS" SOBRE FIXO (Etapa 53-A): o 9 separado seguido de
      // número de fixo (começa em 2–4) NÃO é celular — é o fixo da
      // pessoa com um 9 indevido na frente ("11 9 2450-7370").
      if (grupos[0] === '9' && grupos[1] && '234'.includes(grupos[1][0])) continue;
      incluir(n);
    } else if (n.length === 10 && grupos.length === 2 && grupos[0].length === 4 && grupos[1].length === 4) {
      // A regra 10→11 (número antigo de 8 dígitos) só vale no
      // formato antigo 4+4: "11 98765-432" é número moderno
      // TRUNCADO (5+3), não número antigo — não se inventa dígito.
      if ('6789'.includes(n[2])) incluir(`${n.slice(0, 2)}9${n.slice(2)}`);
    }
  }
  return achados;
}
function celularValidoDeTexto(texto) {
  return celularesValidosDeTexto(texto)[0] || null;
}
function cpfValido(digitos) {
  const n = String(digitos || '').replace(/\D/g, '');
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false;
  const dig = (base) => {
    let s = 0;
    for (let i = 0; i < base.length; i++) s += Number(base[i]) * (base.length + 1 - i);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dig(n.slice(0, 9)) === Number(n[9]) && dig(n.slice(0, 10)) === Number(n[10]);
}
const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
// ETAPA 96 (30 dez 2026): nome do estado → sigla. Currículo também
// escreve o estado POR EXTENSO ("São Paulo - São Paulo", "Estado:
// Rio de Janeiro") — a extração de UF aceita a sigla OU o nome.
const ESTADOS_NOMES = {
  'acre': 'AC', 'alagoas': 'AL', 'amapa': 'AP', 'amazonas': 'AM', 'bahia': 'BA',
  'ceara': 'CE', 'distrito federal': 'DF', 'espirito santo': 'ES', 'goias': 'GO',
  'maranhao': 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', 'para': 'PA', 'paraiba': 'PB', 'parana': 'PR',
  'pernambuco': 'PE', 'piaui': 'PI', 'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN', 'rio grande do sul': 'RS', 'rondonia': 'RO',
  'roraima': 'RR', 'santa catarina': 'SC', 'sao paulo': 'SP', 'sergipe': 'SE',
  'tocantins': 'TO',
};
const normSemAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
function ufDeEstadoNome(s) {
  const n = normSemAcento(s);
  if (UFS.includes(String(s || '').toUpperCase())) return String(s).toUpperCase();
  return ESTADOS_NOMES[n] || '';
}
// Alternância (siglas + nomes por extenso, maiores primeiro) para os
// padrões "Cidade - UF" / "Cidade - Nome do Estado".
const ESTADOS_PROPRIOS = ['Rio Grande do Sul', 'Rio Grande do Norte', 'Mato Grosso do Sul',
  'Distrito Federal', 'Espírito Santo', 'Santa Catarina', 'Rio de Janeiro',
  'Minas Gerais', 'Mato Grosso', 'São Paulo', 'Pernambuco', 'Tocantins',
  'Maranhão', 'Paraíba', 'Rondônia', 'Amazonas', 'Sergipe', 'Alagoas',
  'Roraima', 'Amapá', 'Paraná', 'Piauí', 'Ceará', 'Goiás', 'Pará', 'Bahia', 'Acre'];
const UF_OU_ESTADO_RE = [...UFS, ...ESTADOS_PROPRIOS].sort((a, b) => b.length - a.length).join('|');
// Cópia do texto com os nomes de estado SEM acento grafados do jeito
// certo ("Sao Paulo" → "São Paulo") — só para os padrões de local
// casarem também nesses currículos. ('Para' fica fora de propósito:
// sem acento é preposição comum, não dá pra distinguir do estado.)
const ACENTOS_ESTADO = { 'sao paulo': 'São Paulo', 'ceara': 'Ceará', 'amapa': 'Amapá', 'paraiba': 'Paraíba', 'parana': 'Paraná', 'piaui': 'Piauí', 'rondonia': 'Rondônia', 'goias': 'Goiás', 'maranhao': 'Maranhão', 'espirito santo': 'Espírito Santo' };
function textoComEstadosAcentuados(texto) {
  let t = String(texto || '');
  for (const [sem, com] of Object.entries(ACENTOS_ESTADO)) {
    t = t.replace(new RegExp(`\\b${sem.replace(/ /g, '\\s+')}\\b`, 'gi'), com);
  }
  return t;
}
const CAMPOS_ROTULOS = {
  nome: 'nome completo', email: 'e-mail', whatsapp: 'WhatsApp/celular',
  nascimento: 'data ou ano de nascimento (recomendado: ano de nascimento)', cep: 'CEP', cidade: 'cidade', uf: 'estado (UF)',
};

// ------------------------------------------------------------ nascimento
// RÉGUA DO AUGUSTO (23 dez 2026, 16:26): o item "nascimento" conta
// como PRESENTE em QUALQUER uma destas 3 formas:
//   (a) DATA COMPLETA — "15/03/1990", "15-03-1990", "15.03.1990" ou
//       "15 de março de 1990", sempre com ano plausível de nascimento;
//   (b) só o ANO, com contexto de nascimento — "nascimento: 1990",
//       "nascido em 1990", "ano de nascimento: 1990". Ano SOLTO não
//       conta: ano de curso, de formatura ou de emprego, sem o
//       rótulo/contexto de nascimento, NÃO é nascimento;
//   (c) só a IDADE escrita ("regra da idade") — "tenho 30 anos",
//       "idade: 30 anos", "30 anos de idade" e o "30 anos" seco.
//       NÃO conta quando o "NN anos" mede TEMPO de experiência,
//       atuação, mercado ou formação ("20 anos de experiência",
//       "mais de 15 anos de atuação", "trabalha há 18 anos").
// Ano plausível de nascimento: 1935..(ano atual − 14). Idade
// plausível: 14..90. Sem nenhuma das 3 formas, o item segue FALTANTE
// e o apontamento (rótulo em CAMPOS_ROTULOS) recomenda colocar o ANO
// de nascimento — é o que as vagas novas pedem.
// A ordem data > ano > idade é só a prioridade do registro da forma.
//
// (a) DATA COMPLETA — dois caminhos, NESTA ordem:
//   (a1) data JUNTO do rótulo de nascimento, com qualquer separador
//        — inclusive o ESPAÇO SECO do formato Catho ("Data de
//        nascimento 02/02/1984", seção "Dados Pessoais", sem ":").
//        A janela de 60 caracteres após o rótulo cobre "nascido em
//        15 de março de 1990" e afins;
//   (a2) data SOLTA em qualquer ponto do texto, varrendo TODAS as
//        ocorrências — NÃO só a primeira. (Bug real, Etapa 39: o
//        detector antigo pegava a PRIMEIRA data do documento e
//        desistia se o ano não fosse plausível; como quase todo
//        currículo tem uma data de evento ANTES da de nascimento
//        — "Atualizado em 14/07/2021" —, a de nascimento nunca era
//        alcançada: 214 de 238 importados com falso-faltante.)
//        Data com ano plausível mas em contexto de EVENTO (curso,
//        formatura, emprego, emissão/expedição, atualização...) NÃO
//        conta — é a mesma guarda de contexto da regra da idade.
function detectarNascimento(original, norm) {
  const anoAtual = new Date().getFullYear();
  const anoPlausivel = (a) => a >= 1935 && a <= anoAtual - 14;
  const idadePlausivel = (i) => i >= 14 && i <= 90;

  const MESES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
  const RE_DATA_NUM = /\b(0?[1-9]|[12]\d|3[01])[\/.\-](0?[1-9]|1[0-2])[\/.\-]((?:19|20)\d{2})\b/;
  const RE_DATA_EXT = new RegExp(`\\b(0?[1-9]|[12]\\d|3[01]) de (${MESES}) de ((?:19|20)\\d{2})\\b`);

  // (a1) rótulo de nascimento + data na janela seguinte.
  const reRotulo = /\b(data de nascimento|nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?)\b/g;
  let mRot;
  while ((mRot = reRotulo.exec(norm)) !== null) {
    const janela = norm.slice(mRot.index, mRot.index + 60);
    const md = janela.match(RE_DATA_NUM);
    if (md && anoPlausivel(Number(md[3]))) return { presente: true, forma: 'data' };
    const me = janela.match(RE_DATA_EXT);
    if (me && anoPlausivel(Number(me[3]))) return { presente: true, forma: 'data' };
  }

  // (a2) varredura de TODAS as datas (numéricas no original, por
  // extenso no norm): vale a primeira com ano plausível FORA de
  // contexto de evento.
  const CONTEXTO_EVENTO = /(atualiz|emiss|emitid|exped|validade|venc|conclus|formatur|formad|gradua|curso|faculdade|universidade|escola|admiss|demiss|experi|trabalh|empreg|empresa|inici|termin|desde|contrat|matricula|casam|habilitacao|vacin)/;
  const varre = (texto, reGlobal, grupoAno) => {
    let m;
    while ((m = reGlobal.exec(texto)) !== null) {
      if (!anoPlausivel(Number(m[grupoAno]))) continue;
      const antes = texto.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
      if (CONTEXTO_EVENTO.test(antes)) continue;
      return true;
    }
    return false;
  };
  if (varre(original, new RegExp(RE_DATA_NUM.source, 'g'), 3)) return { presente: true, forma: 'data' };
  if (varre(norm, new RegExp(RE_DATA_EXT.source, 'g'), 3)) return { presente: true, forma: 'data' };

  // (b) ano com rótulo/contexto de nascimento: entre o rótulo e o ano
  // só pode haver separador ou palavra curta ("em", ":", "-") —
  // nenhum outro número no caminho (o vão é [^0-9]).
  const mAno = norm.match(/\b(nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?|idade)\b[^0-9]{0,16}((?:19|20)\d{2})\b/);
  if (mAno && anoPlausivel(Number(mAno[2]))) return { presente: true, forma: 'ano' };

  // (c) idade escrita. Primeiro o rótulo direto: "idade: 30".
  const mIdadeRot = norm.match(/\bidade[:\s]+(\d{1,3})(?!\d)/);
  if (mIdadeRot && idadePlausivel(Number(mIdadeRot[1]))) return { presente: true, forma: 'idade' };
  // Depois, TODAS as ocorrências de "NN anos": vale a primeira que
  // NÃO for medida de tempo (contexto de experiência/formação).
  const reAnos = /\b(\d{1,3})\s*anos\b/g;
  let m;
  while ((m = reAnos.exec(norm)) !== null) {
    if (!idadePlausivel(Number(m[1]))) continue;
    const antes = norm.slice(Math.max(0, m.index - 30), m.index);
    const depois = norm.slice(m.index + m[0].length, m.index + m[0].length + 30);
    // "NN anos de idade" é idade, sempre.
    if (/^\s*de\s+idade\b/.test(depois)) return { presente: true, forma: 'idade' };
    // Medida de TEMPO não é idade: "de experiência/atuação/mercado/
    // formação..." logo depois, ou "experiência de" / "mais de" /
    // "há" logo antes.
    if (/^\s*(de|na|no)\s+(experiencia|atuacao|mercado|carreira|profissao|trabalho|formacao|formado|empresa|ramo|area|tradicao)\b/.test(depois)) continue;
    if (/\b(experiencia|atuacao|tempo|mais)\s+de\s*$/.test(antes)) continue;
    if (/\bha\s*$/.test(antes)) continue;
    return { presente: true, forma: 'idade' };
  }
  return { presente: false, forma: null };
}

// ------------------------------------------------- valor do nascimento
// ETAPA 71 (27 dez 2026): extrairValorNascimento devolve o VALOR que a
// régua de cima só apontava como presente — o ANO de nascimento (forma
// 'data' ou 'ano') ou a IDADE declarada (forma 'idade') — para a faixa
// etária da seleção do convite em lote (api/panel.js, ação
// buscarParaLote). É a MESMA régua do detectarNascimento (mesma
// prioridade data > ano > idade, mesmos contextos de evento que NÃO
// contam, mesmas plausibilidades) — quem não tem nenhuma das 3 formas
// devolve tudo null: a idade NUNCA é chutada. Função nova e aditiva: o
// detectarNascimento (e a triagem que depende dele) não muda em nada.
function extrairValorNascimento(original, norm) {
  original = String(original || '');
  norm = String(norm || '');
  const anoAtual = new Date().getFullYear();
  const anoPlausivel = (a) => a >= 1935 && a <= anoAtual - 14;
  const idadePlausivel = (i) => i >= 14 && i <= 90;

  const MESES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
  const RE_DATA_NUM = /\b(0?[1-9]|[12]\d|3[01])[\/.\-](0?[1-9]|1[0-2])[\/.\-]((?:19|20)\d{2})\b/;
  const RE_DATA_EXT = new RegExp(`\\b(0?[1-9]|[12]\\d|3[01]) de (${MESES}) de ((?:19|20)\\d{2})\\b`);

  // (a1) rótulo de nascimento + data na janela seguinte → o ano.
  const reRotulo = /\b(data de nascimento|nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?)\b/g;
  let mRot;
  while ((mRot = reRotulo.exec(norm)) !== null) {
    const janela = norm.slice(mRot.index, mRot.index + 60);
    const md = janela.match(RE_DATA_NUM);
    if (md && anoPlausivel(Number(md[3]))) return { ano: Number(md[3]), idade: null, forma: 'data' };
    const me = janela.match(RE_DATA_EXT);
    if (me && anoPlausivel(Number(me[3]))) return { ano: Number(me[3]), idade: null, forma: 'data' };
  }

  // (a2) varredura de TODAS as datas fora de contexto de evento → o ano.
  const CONTEXTO_EVENTO = /(atualiz|emiss|emitid|exped|validade|venc|conclus|formatur|formad|gradua|curso|faculdade|universidade|escola|admiss|demiss|experi|trabalh|empreg|empresa|inici|termin|desde|contrat|matricula|casam|habilitacao|vacin)/;
  const varre = (texto, reGlobal, grupoAno) => {
    let m;
    while ((m = reGlobal.exec(texto)) !== null) {
      if (!anoPlausivel(Number(m[grupoAno]))) continue;
      const antes = texto.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
      if (CONTEXTO_EVENTO.test(antes)) continue;
      return Number(m[grupoAno]);
    }
    return null;
  };
  const anoSolto = varre(original, new RegExp(RE_DATA_NUM.source, 'g'), 3)
    ?? varre(norm, new RegExp(RE_DATA_EXT.source, 'g'), 3);
  if (anoSolto) return { ano: anoSolto, idade: null, forma: 'data' };

  // (b) ano com rótulo/contexto de nascimento → o ano.
  const mAno = norm.match(/\b(nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?|idade)\b[^0-9]{0,16}((?:19|20)\d{2})\b/);
  if (mAno && anoPlausivel(Number(mAno[2]))) return { ano: Number(mAno[2]), idade: null, forma: 'ano' };

  // (c) idade escrita → a idade declarada.
  const mIdadeRot = norm.match(/\bidade[:\s]+(\d{1,3})(?!\d)/);
  if (mIdadeRot && idadePlausivel(Number(mIdadeRot[1]))) return { ano: null, idade: Number(mIdadeRot[1]), forma: 'idade' };
  const reAnos = /\b(\d{1,3})\s*anos\b/g;
  let m;
  while ((m = reAnos.exec(norm)) !== null) {
    if (!idadePlausivel(Number(m[1]))) continue;
    const antes = norm.slice(Math.max(0, m.index - 30), m.index);
    const depois = norm.slice(m.index + m[0].length, m.index + m[0].length + 30);
    if (/^\s*de\s+idade\b/.test(depois)) return { ano: null, idade: Number(m[1]), forma: 'idade' };
    if (/^\s*(de|na|no)\s+(experiencia|atuacao|mercado|carreira|profissao|trabalho|formacao|formado|empresa|ramo|area|tradicao)\b/.test(depois)) continue;
    if (/\b(experiencia|atuacao|tempo|mais)\s+de\s*$/.test(antes)) continue;
    if (/\bha\s*$/.test(antes)) continue;
    return { ano: null, idade: Number(m[1]), forma: 'idade' };
  }
  return { ano: null, idade: null, forma: null };
}

// --------------------------------------- BLOQUEIO DE MENOR DE 18
// ETAPA 84 (Augusto, 29 dez 2026, 20:37): "na hora que vai se
// inscrever para a vaga também. Se é menor, não é para aceitar. A
// vaga não tem disponibilidade para menores." Quem usa esta
// avaliação é a inscrição ao vivo (api/participante.js,
// concluirEnvio) — é a ÚNICA exceção ao "recebe tudo, alerta
// depois" da Central Digital: menoridade COMPROVADA recusa o envio
// (nada é gravado, nenhum código nasce, nenhum SMS sai). Decisões:
//   'menor'     — data completa com idade exata < 18 no dia do
//                 envio; OU só o ANO de nascimento >= (ano
//                 atual − 17) — quem nasceu nesse ano tem no
//                 máximo 17; OU idade declarada < 18.
//   'fronteira' — SÓ o ano de nascimento == (ano atual − 18), sem
//                 mês/dia: a pessoa pode ter 18 ou 17 — NÃO prova
//                 menoridade. O envio conclui e o registro nasce
//                 com o alerta âmbar "verificar idade" no painel.
//   'maior'     — data, ano ou idade provam 18 ou mais.
//   'sem-data'  — nenhuma das 3 formas achada (inclui foto e texto
//                 ilegível): fluxo normal, sem alerta. LIMITAÇÃO
//                 DECLARADA: menor SEM data/idade escrita no
//                 currículo não é detectável por este caminho.
// A extração segue a MESMA régua do detectarNascimento e do
// extrairValorNascimento (rótulo primeiro; data solta fora de
// contexto de evento), com dois ajustes próprios: (i) na data
// ROTULADA o ano vale de 1935 até o ano atual — o rótulo é
// explícito, e é assim que a data de um adolescente aparece;
// (ii) com data completa, a decisão é pela IDADE EXATA no dia de
// hoje (fuso America/Sao_Paulo), não pelo ano.
const MESES_NUM_IDADE = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
function hojeSP() {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const o = {};
  for (const p of partes) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { ano: o.year, mes: o.month, dia: o.day };
}
function idadeExataEm(hoje, dia, mes, ano) {
  let i = hoje.ano - ano;
  if (hoje.mes < mes || (hoje.mes === mes && hoje.dia < dia)) i--;
  return i;
}
function avaliarIdadeDoTexto(original, norm, hoje) {
  original = String(original || '');
  norm = String(norm || '');
  hoje = hoje || hojeSP();
  const anoRotuloOk = (a) => a >= 1935 && a <= hoje.ano;
  const anoSoltoOk = (a) => a >= 1935 && a <= hoje.ano - 14;
  const MESES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
  const RE_DATA_NUM = /\b(0?[1-9]|[12]\d|3[01])[\/.\-](0?[1-9]|1[0-2])[\/.\-]((?:19|20)\d{2})\b/;
  const RE_DATA_EXT = new RegExp(`\\b(0?[1-9]|[12]\\d|3[01]) de (${MESES}) de ((?:19|20)\\d{2})\\b`);
  const daData = (dia, mes, ano) => {
    const idade = idadeExataEm(hoje, dia, mes, ano);
    return {
      decisao: idade < 18 ? 'menor' : 'maior', forma: 'data', ano, idade,
      dataNasc: `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`,
    };
  };
  const daIdade = (idade) => ({ decisao: idade < 18 ? 'menor' : 'maior', forma: 'idade', ano: null, idade, dataNasc: '' });

  // (a1) rótulo de nascimento + data na janela seguinte.
  const reRotulo = /\b(data de nascimento|nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?)\b/g;
  let mRot;
  while ((mRot = reRotulo.exec(norm)) !== null) {
    const janela = norm.slice(mRot.index, mRot.index + 60);
    const md = janela.match(RE_DATA_NUM);
    if (md && anoRotuloOk(Number(md[3]))) return daData(Number(md[1]), Number(md[2]), Number(md[3]));
    const me = janela.match(RE_DATA_EXT);
    if (me && anoRotuloOk(Number(me[3]))) return daData(Number(me[1]), MESES_NUM_IDADE[me[2]], Number(me[3]));
  }

  // (a2) data SOLTA fora de contexto de evento (a mesma guarda da
  // régua da casa e o mesmo ano plausível de sempre).
  const CONTEXTO_EVENTO = /(atualiz|emiss|emitid|exped|validade|venc|conclus|formatur|formad|gradua|curso|faculdade|universidade|escola|admiss|demiss|experi|trabalh|empreg|empresa|inici|termin|desde|contrat|matricula|casam|habilitacao|vacin)/;
  const varreData = (texto, reGlobal, extenso) => {
    let m;
    while ((m = reGlobal.exec(texto)) !== null) {
      const ano = Number(m[3]);
      if (!anoSoltoOk(ano)) continue;
      const antes = texto.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
      if (CONTEXTO_EVENTO.test(antes)) continue;
      return extenso ? daData(Number(m[1]), MESES_NUM_IDADE[m[2]], ano) : daData(Number(m[1]), Number(m[2]), ano);
    }
    return null;
  };
  const solta = varreData(original, new RegExp(RE_DATA_NUM.source, 'g'), false)
    || varreData(norm, new RegExp(RE_DATA_EXT.source, 'g'), true);
  if (solta) return solta;

  // (b) só o ANO, com contexto de nascimento: >= ano−17 é menor
  // certo; == ano−18 é a FRONTEIRA (sem mês/dia não dá pra provar).
  const mAno = norm.match(/\b(nascimento|nascid[oa]s?|nasceu|nasci|nasc\.?|idade)\b[^0-9]{0,16}((?:19|20)\d{2})\b/);
  if (mAno && anoRotuloOk(Number(mAno[2]))) {
    const ano = Number(mAno[2]);
    if (ano >= hoje.ano - 17) return { decisao: 'menor', forma: 'ano', ano, idade: null, dataNasc: '' };
    if (ano === hoje.ano - 18) {
      return { decisao: 'fronteira', forma: 'ano', ano, idade: null, dataNasc: '', motivo: `verificar idade — nascimento só com ano ${ano}` };
    }
    return { decisao: 'maior', forma: 'ano', ano, idade: null, dataNasc: '' };
  }

  // (c) idade declarada. O rótulo direto ("idade: 16") é explícito
  // e aceita 5..90; o "NN anos" solto segue as guardas da régua da
  // casa (14..90 e os contextos de tempo que NÃO são idade).
  const mIdadeRot = norm.match(/\bidade[:\s]+(\d{1,3})(?!\d)/);
  if (mIdadeRot && Number(mIdadeRot[1]) >= 5 && Number(mIdadeRot[1]) <= 90) return daIdade(Number(mIdadeRot[1]));
  const reAnos = /\b(\d{1,3})\s*anos\b/g;
  let m;
  while ((m = reAnos.exec(norm)) !== null) {
    const idade = Number(m[1]);
    if (idade < 14 || idade > 90) continue;
    const antes = norm.slice(Math.max(0, m.index - 30), m.index);
    const depois = norm.slice(m.index + m[0].length, m.index + m[0].length + 30);
    if (/^\s*de\s+idade\b/.test(depois)) return daIdade(idade);
    if (/^\s*(de|na|no)\s+(experiencia|atuacao|mercado|carreira|profissao|trabalho|formacao|formado|empresa|ramo|area|tradicao)\b/.test(depois)) continue;
    if (/\b(experiencia|atuacao|tempo|mais)\s+de\s*$/.test(antes)) continue;
    if (/\bha\s*$/.test(antes)) continue;
    return daIdade(idade);
  }
  return { decisao: 'sem-data', forma: null, ano: null, idade: null, dataNasc: '' };
}
function avaliarIdadeDoArquivo(buf, tipo) {
  const semData = { decisao: 'sem-data', forma: null, ano: null, idade: null, dataNasc: '' };
  if (!buf || !buf.length || tipo === 'jpg' || tipo === 'png') return semData;
  let texto = '';
  try { texto = extrairTextoDoArquivo(buf, tipo); } catch { texto = ''; }
  if (!textoLegivelBasico(texto)) return semData;
  return avaliarIdadeDoTexto(texto, normTexto(texto));
}

function analisarTexto(texto, nomeEsperado) {
  const original = String(texto || '');
  const norm = normTexto(original);
  const campos = { nome: false, email: false, whatsapp: false, nascimento: false, cep: false, cidade: false, uf: false };

  // 1) Nome completo: confere contra o nome registrado do participante
  // (primeiro + último nome presentes no texto). Sem nome esperado, vale a
  // heurística: duas+ palavras capitalizadas seguidas no começo do texto.
  const esperado = normTexto(nomeEsperado || '').split(/\s+/).filter((t) => t.length >= 2);
  if (esperado.length >= 2) {
    campos.nome = norm.includes(esperado[0]) && norm.includes(esperado[esperado.length - 1]);
  } else if (esperado.length === 1) {
    campos.nome = norm.includes(esperado[0]);
  } else {
    campos.nome = /[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+/.test(original.slice(0, 600));
  }

  // 2) E-mail
  campos.email = /[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i.test(original);

  // 3) WhatsApp/celular válido (DDD + 9 dígitos)
  campos.whatsapp = Boolean(celularValidoDeTexto(original));

  // 4) Nascimento: régua das 3 formas (data completa, ano com
  // contexto, idade escrita) — ver detectarNascimento acima.
  const nasc = detectarNascimento(original, norm);
  campos.nascimento = nasc.presente;

  // 5) CEP
  campos.cep = /\b\d{5}-\d{3}\b/.test(original) || /\bcep[:\s]*\d{5}-?\d{3}\b/i.test(original);

  // 6+7) Cidade e UF: o padrão forte é "Cidade - UF" / "Cidade/UF" (os dois
  // juntos). Sem ele, UF vale por rótulo ("Estado: SP") ou vizinhança do
  // CEP; cidade vale por rótulo ("Cidade: ...").
  const ufAlt = UFS.join('|');
  const mCidadeUf = original.match(new RegExp(`([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\wáéíóúâêôãõç'.]*(?:\\s+(?:de|da|do|das|dos)\\s+|\\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ]?[\\wáéíóúâêôãõç'.]*)\\s*[-–/|]\\s*(${ufAlt})\\b`));
  if (mCidadeUf) { campos.cidade = true; campos.uf = true; }
  if (!campos.uf) {
    if (new RegExp(`\\b(estado|uf)[:\\s]+(${ufAlt})\\b`, 'i').test(original)) campos.uf = true;
    else {
      const mCep = original.match(/\b\d{5}-\d{3}\b/);
      if (mCep) {
        const janela = original.slice(Math.max(0, mCep.index - 60), mCep.index + 60);
        if (new RegExp(`\\b(${ufAlt})\\b`).test(janela)) campos.uf = true;
      }
    }
  }
  if (!campos.cidade) {
    const mRot = original.match(/\b(cidade|localidade)[:\s]+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+){0,3})/i);
    if (mRot) campos.cidade = true;
  }

  // ---- dados sensíveis (marca "orientar o candidato", nunca recusa)
  const sensiveis = [];
  const cpfFormatado = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(original);
  let cpfSolto = false;
  if (!cpfFormatado) {
    const seqs = original.replace(/[^\d]+/g, ' ').split(' ').filter((s) => s.length === 11);
    cpfSolto = seqs.some((s) => cpfValido(s) && !celularValidoDeTexto(s));
  }
  if (cpfFormatado || cpfSolto) sensiveis.push('CPF');
  if (/\b\d{1,2}\.\d{3}\.\d{3}-[\dXx]\b/.test(original) || /\brg[:\s]*[\d.\-xX]{6,}/i.test(original)) sensiveis.push('RG');
  // PIS: formato próprio (000.00000.00-0) ou o rótulo PIS/PASEP com
  // número — documento pessoal, nunca aceito no currículo.
  if (/\b\d{3}\.\d{5}\.\d{2}-\d\b/.test(original) || /\bpis(\/pasep)?\b[:\s]*[\d.\-]{8,}/.test(norm)) sensiveis.push('PIS');
  // CNH: o que dispara é o NÚMERO da habilitação (9+ dígitos depois
  // do rótulo). O rótulo sozinho NÃO dispara: "CNH B" e "habilitação
  // categoria B" são informação profissional normal de motorista.
  const mCnh = norm.match(/\b(cnh|habilitacao)\b\s*(n[ºo]\s*)?[:\s]*([\d.\- ]{8,})/);
  if (mCnh && mCnh[3].replace(/\D/g, '').length >= 9) sensiveis.push('CNH');
  // CARTÃO: 4 blocos de 4 dígitos (o formato do número do cartão) ou
  // o rótulo "cartão" seguido de número longo (13+ dígitos).
  const mCartao = norm.match(/\bcartao\b[:\s]*([\d\s.\-]{12,})/);
  if (/\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b/.test(original)
    || (mCartao && mCartao[1].replace(/\D/g, '').length >= 13)) sensiveis.push('número de cartão');
  // DADOS BANCÁRIOS: agência com ":", conta corrente/poupança/
  // bancária com número, "conta:" com número longo, as siglas de
  // banco (ag./cc:) ou o rótulo "dados bancários". "Conta" solta,
  // sem contexto de banco ("por conta própria", "conta de luz"),
  // NÃO dispara.
  if (/\bagencia\s*(n[ºo]\s*)?[:.]\s*\d{3,}/.test(norm)
    || /\bconta\s+(corrente|poupanca|bancaria)\b[^0-9]{0,12}\d{3,}/.test(norm)
    || /\bconta\s*[:]\s*(n[ºo]\s*)?\d{4,}/.test(norm)
    || /\b(ag|cc)\s*[:.]\s*\d{3,}/.test(norm)
    || /\bdados\s+bancarios\b/.test(norm)) sensiveis.push('dados bancários');
  // ENDEREÇO COMPLETO DA CASA (regra do Augusto, 23 dez 2026, 15:43):
  // logradouro + número da residência NÃO é "currículo em ordem" — é
  // item de ORIENTAÇÃO, como CPF/RG: o candidato deve deixar só
  // cidade/UF e CEP (que CONTINUAM campos esperados — são os que a
  // busca por proximidade usa). Sem número não é endereço completo:
  // nome da rua sozinho, bairro ou o rótulo "Endereço:" sem número
  // NÃO disparam o apontamento.
  // CRITÉRIO DO BAIRRO (Augusto, 23 dez 2026, 16:31): bairro é
  // ACEITO — bairro sozinho, com ou sem cidade/UF/CEP, NUNCA dispara
  // o apontamento; ele só existe com logradouro (rua/avenida/...) +
  // número da casa. Rua sem número acompanhada de bairro também não
  // dispara. E o "número" que um padrão achou só é número DA CASA
  // quando não é outra coisa:
  //  - CEP ("Rua X, 01311-200", "Endereço: Bairro Y, 01311-200"):
  //    o CEP é campo esperado, não número da casa;
  //  - ANO de período ("Rua X, 2015 a 2019"): é onde a pessoa
  //    TRABALHOU, não onde mora.
  const numeroPareceDaCasa = (texto, m) => {
    const iDig = m[0].search(/\d/);
    if (iDig < 0) return true;
    const num = /\d{1,6}/.exec(m[0].slice(iDig));
    if (!num) return true;
    const depois = texto.slice(m.index + iDig + num[0].length, m.index + iDig + num[0].length + 14);
    if (num[0].length === 5 && /^-\d{3}\b/.test(depois)) return false; // CEP (00000-000), não número da casa
    if (/^(19|20)\d{2}$/.test(num[0]) && /^\s*(a|até|-|–)\s*(19|20)\d{2}/.test(depois)) return false; // ano de período
    return true;
  };
  const testaEndereco = (re, texto = original) => { const m = re.exec(texto); return Boolean(m) && numeroPareceDaCasa(texto, m); };
  // O endereço rotulado costuma QUEBRAR de linha no meio ("Endereço:
  // Rua X," numa linha, "Quadra 100, Bairro" na seguinte): os padrões
  // com rótulo rodam também sobre a variante com a linha do rótulo
  // colada na próxima.
  const textoEnd = original.replace(/(endere[çc]o|logradouro)([:\s]+[^\n]*)\n\s*/gi, '$1$2 ');
  const endereco = testaEndereco(/\b(rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|pra[çc]a|largo|beco)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^,\n]{2,50},?\s*(n[ºo.]?\s*)?\d+/i)
    || /\b(rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|pra[çc]a|largo|beco)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^,\n]{2,50},\s*(quadra|qd\.?|lote|lt\.?)\s*\d+/i.test(textoEnd) // "Rua X, Quadra 100" também é endereço completo da casa
    || testaEndereco(/(endere[çc]o|logradouro)[:\s]+[^\n]{2,80}?(,\s*(n[ºo°.]?\s*)?\d{1,6}\b|\bn[ºo°]\s*\d{1,6}\b|\s\d{1,6}\s*[-–/]|\s\d{1,6},)/i, textoEnd)
    || /(endere[çc]o)[:\s]+[^\n]{2,80}\n\s*n[úu]mero[:\s]+\d{1,6}\b/i.test(original); // padrão Catho: "Endereço Rua X" + linha "Número 91"
  if (endereco) sensiveis.push('endereço completo da casa — orientar a deixar só cidade/UF e CEP');

  // FILIAÇÃO (Etapa 40, ordem do Augusto em 23 dez 2026): nome do
  // pai ou da mãe PREENCHIDO no currículo é dado pessoal em excesso.
  // NÃO entra em `sensiveis` (a triagem de quem já foi recepcionado
  // continua exatamente igual) — é campo próprio, usado pelo
  // BARRAMENTO do envio (motivosExcessoPessoais). Só dispara com o
  // rótulo ("Filiação:", "Pai:", "Mãe:", "Nome do pai:") seguido de
  // um nome de verdade (nome + sobrenome): "mãe" solta no texto
  // ("sou mãe de dois filhos") NÃO dispara.
  const nomeProprio = '(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+|[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,})';
  const filiacao = new RegExp(`\\b(filia[çc][aã]o|pai|m[ãa]e)\\s*[:\\-]\\s*${nomeProprio}(?:\\s+(?:d[aeo]s?\\s+)?${nomeProprio}){1,4}`, 'i').test(original)
    || /\bnome\s+d[oa]\s+(pai|m[ãa]e)\s*[:\-]\s*\S+/i.test(original);

  const faltantes = Object.keys(campos).filter((k) => !campos[k]);
  return { campos, faltantes, sensiveis, nascimentoForma: nasc.forma, filiacao };
}

// ETAPA 40 — MOTIVOS DE BARRAMENTO NO ENVIO (dado pessoal em
// excesso, desenho do Augusto de 23 dez 2026, 18:12–18:38): recebe o
// resultado de analisarTexto OU a triagem guardada (os dois têm
// `sensiveis` e `filiacao`) e devolve os motivos na linguagem
// simples do candidato. SÓ três famílias barram: (a) endereço
// completo da casa; (b) número de documento pessoal (CPF, RG, nº da
// CNH, nº do PIS, nº de cartão, dados bancários); (c) nome do
// pai/mãe. O TELEFONE nunca é motivo (ordem dele: o celular só se
// confere no segundo acesso, o acompanhar).
function motivosExcessoPessoais(analiseOuTriagem) {
  const a = analiseOuTriagem || {};
  const sens = a.sensiveis || [];
  const motivos = [];
  if (sens.some((s) => /endere[çc]o completo/i.test(String(s)))) motivos.push('endereço completo da sua casa');
  if (sens.some((s) => /^(CPF|RG|PIS|CNH)$/i.test(String(s)) || /cart[ãa]o/i.test(String(s)) || /banc[áa]rios/i.test(String(s)))) motivos.push('número de documento pessoal');
  if (a.filiacao) motivos.push('nome do pai/mãe');
  return motivos;
}

// ETAPA 94 — TIPOS DO EXCESSO PRO CANDIDATO (ordem do Augusto, 30 dez
// 2026, 12:30): a MESMA varredura de analisarTexto, recortada nos
// TRÊS tipos que o candidato reconhece no próprio currículo — CPF,
// RG e endereço completo — sempre nesta ordem e SÓ com os rótulos:
// o VALOR achado (o número do documento, a rua e o número da casa)
// NUNCA sai desta função. É o que alimenta (a) o ALERTA VERMELHO do
// candidato na hora do envio (colchete na tela de envio e na tela de
// recebido — ciência e orientação, nunca barreira: o envio conclui
// igual) e (b) o selo discriminado do cartão do painel ("dados em
// excesso no currículo: CPF, RG, endereço completo"). PIS, CNH,
// cartão, dados bancários e filiação seguem existindo SÓ no registro
// interno (motivosExcessoPessoais/p.excessoDados), como sempre.
function tiposExcessoCandidato(triagemOuAnalise) {
  const sens = (triagemOuAnalise && triagemOuAnalise.sensiveis) || [];
  const tipos = [];
  if (sens.some((s) => String(s) === 'CPF')) tipos.push('CPF');
  if (sens.some((s) => String(s) === 'RG')) tipos.push('RG');
  if (sens.some((s) => /endere[çc]o completo/i.test(String(s)))) tipos.push('endereço completo');
  return tipos;
}

// Extração de texto por tipo de arquivo (usada pela triagem e, para os
// importados, também pela extração de dados para busca).
function extrairTextoDoArquivo(buf, tipo) {
  if (tipo === 'pdf') return extrairTextoPdf(buf);
  if (tipo === 'docx') return extrairTextoDocx(buf);
  if (tipo === 'doc') return extrairTextoDoc(buf);
  return '';
}

// ------------------------------------------------- legibilidade do texto
// O texto extraído é LEGÍVEL de verdade? PDF escaneado (só a imagem,
// sem camada de texto) fazia o extrator legado devolver MILHARES de
// caracteres de LIXO (os bytes do JPEG lidos como texto) — e o lixo
// passava no critério antigo (só comprimento ≥ 30), então o arquivo
// era tratado como "lido, mas ruim" em vez de "não consegui ler":
// a triagem mentia, o texto-lixo ia pro índice de busca e nenhuma
// orientação honesta chegava ao candidato (mega checagem de 30 dez
// 2026, ordem do Augusto: candidatos reclamando que "não lê nada").
// Régua calibrada na bateria de currículos realistas do mesmo dia:
// textos reais têm fração de tokens com cara de palavra entre 0,45 e
// 0,79; o lixo da imagem tem 0,00–0,06. Token "bom" = palavra de
// verdade (tem letra), com a pontuação das BORDAS aparada antes de
// julgar ("Celular:" e "(21)" contam) — a primeira versão da régua
// (≥5 bons sem aparar) marcava o currículo MÍNIMO de uma página
// (nome + telefone + objetivo ≈ 6 bons, fração ~0,75) como "não
// lido"; pego no teste da própria missão e corrigido no mesmo dia.
function textoLegivelBasico(texto) {
  // Títulos com letras espaçadas (exportação do Canva: "L E T I C I A")
  // viram palavras de novo antes de julgar — senão o CV inteiro era
  // só tokens de 1 letra e a régua o marcava como lixo.
  const t = String(texto || '').replace(/([a-zà-ÿ0-9](?: [a-zà-ÿ0-9]){2,})/gi, (m) => m.replace(/ /g, ''));
  if (t.replace(/\s/g, '').length < 30) return false;
  let total = 0, bons = 0;
  for (const bruto of t.split(/\s+/)) {
    const tok = bruto.replace(/^[^a-zà-ÿ0-9]+/i, '').replace(/[^a-zà-ÿ0-9]+$/i, '');
    if (tok.length < 2) continue;
    total++;
    if (/^[a-zà-ÿ0-9][a-zà-ÿ0-9.\-/]*$/i.test(tok) && /[a-zà-ÿ]/i.test(tok)) bons++;
  }
  if (!total) return false;
  return bons >= 4 && bons / total >= 0.34;
}

// ---------------------------------------------------------------- triagem
const ROTULOS_STATUS = {
  verde: '🟢 Em ordem',
  amarelo: '🟡 Corrigir',
  orientar: '🟠 Orientar o candidato',
  foto: '📷 Foto — conferir à mão',
  'nao-lido': '❔ Não consegui ler — conferir',
};
function triarCurriculo(buf, { nomeArquivo = '', nomeEsperado = '' } = {}) {
  const tipo = detectarTipo(buf, nomeArquivo);
  if (!tipo) return { ok: false, erro: 'formato' };
  if (buf.length > MAX_BYTES) return { ok: false, erro: 'tamanho', tipo };
  let paginas = null;
  if (tipo === 'pdf') paginas = contarPaginasPdf(buf);
  if (tipo === 'docx') paginas = paginasDocx(buf);
  if (paginas && paginas > MAX_PAGINAS) return { ok: false, erro: 'paginas', tipo, paginas };

  const base = { tipo, paginas, tamanhoBytes: buf.length };
  if (tipo === 'jpg' || tipo === 'png') {
    return { ok: true, ...base, triagem: { status: 'foto', rotulo: ROTULOS_STATUS.foto, faltantes: [], sensiveis: [], campos: null, filiacao: false } };
  }
  let texto = '';
  try { texto = extrairTextoDoArquivo(buf, tipo); } catch { texto = ''; }
  if (!textoLegivelBasico(texto)) {
    return { ok: true, ...base, triagem: { status: 'nao-lido', rotulo: ROTULOS_STATUS['nao-lido'], faltantes: [], sensiveis: [], campos: null, filiacao: false } };
  }
  const a = analisarTexto(texto, nomeEsperado);
  let status;
  if (a.sensiveis.length) status = 'orientar';
  else if (a.faltantes.length === 0) status = 'verde';
  else if (a.faltantes.length <= 2) status = 'amarelo';
  else status = 'orientar';
  return {
    ok: true, ...base,
    triagem: {
      status, rotulo: ROTULOS_STATUS[status],
      faltantes: a.faltantes.map((k) => CAMPOS_ROTULOS[k]),
      faltantesChaves: a.faltantes,
      sensiveis: a.sensiveis, campos: a.campos,
      nascimentoForma: a.nascimentoForma || null,
      filiacao: Boolean(a.filiacao),
    },
  };
}

// ------------------------------------------------- extração de dados (busca)
// Para os IMPORTADOS não há registro de participante: nome/celular/e-mail/
// CEP/cidade/UF saem do PRÓPRIO texto do currículo (mesmos padrões da
// análise de presença acima), para a busca futura na pasta de importados.
// É extração de melhor esforço: o que não se acha fica '' — a triagem
// (presença/formato) continua sendo a fonte do semáforo.
// Palavras que são do ARQUIVO, não da pessoa: "foto-curriculo.jpg"
// gerava o "nome" FALSO "Foto Curriculo" (que ainda era sugerido ao
// candidato!) e "cv-carlos.pdf" gerava "cv carlos" (mega checagem de
// 30 dez 2026). Elas saem da lista antes de montar o nome-resgate.
const PALAVRAS_ARQUIVO = new Set(['curriculo', 'curriculum', 'vitae', 'cv', 'foto', 'imagem', 'arquivo', 'documento', 'doc', 'pdf', 'meu', 'minha', 'novo', 'nova', 'final', 'completo', 'atualizado', 'atualizada', 'scan', 'escaneado', 'anexo']);
function nomeDoNomeArquivo(nomeArquivo) {
  const base = String(nomeArquivo || '').replace(/\.[a-z0-9]+$/i, '');
  const limpo = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const palavras = limpo.split(' ').filter((p) => /^[A-Za-zÀ-ÿ'.]{2,}$/.test(p) && !PALAVRAS_ARQUIVO.has(semAcento(p.toLowerCase())));
  return palavras.length >= 2 ? palavras.join(' ') : '';
}
// ------------------------------------------------- nome do candidato
// EXTRAÇÃO DO NOME REFORÇADA (mega checagem de 30 dez 2026, ordem do
// Augusto: candidatos reclamando que "a ferramenta não lê nada" — na
// bateria de 22 currículos realistas, o nome só saía em 12). A régua
// antiga exigia o nome no COMECINHO do texto, em Title Case, e caía
// nas classes reais dos modelos que o povo usa:
//  - nome em MAIÚSCULAS ou minúsculas (geradores/Canva);
//  - nome ROTULADO ("Nome: Fulana") — e o cabeçalho "Dados Pessoais"
//    era devolvido COMO SE FOSSE o nome da pessoa;
//  - nome fora do topo (contato primeiro, caixa de texto do Word
//    que o extrator joga pro fim, tabela com CONTATO na 1ª célula);
//  - nome FUNDIDO com a coluna vizinha ("CONTATO Mariana Duarte
//    Silva") ou PARTIDO em duas linhas ("Paulo Henrique" / "Santos");
//  - nome com LETRAS ESPAÇADAS de título de Canva ("L E T I C I A");
//  - "Currículo de Fulano" (o "de" colava no nome).
// A extração nova: (1) procura o rótulo "Nome:"; (2) varre as
// primeiras linhas testando a linha inteira e JANELAS de palavras
// (o que resolve a fusão de colunas), com validação estrita do que
// é nome de pessoa; (3) anexa o sobrenome partido na linha seguinte
// quando é seguro. Quem valida é pareceNomeDePessoa — a lista de
// palavras-que-nunca-são-nome (seções, cargos, contatos) é o que
// impede o falso positivo de transformar cabeçalho em nome.
const PALAVRAS_NAO_NOME = new Set(('dados pessoais pessoal informacoes informacao contato contatos objetivo objetivos resumo perfil profissional experiencia experiencias formacao academica educacao escolaridade habilidades competencias historico qualificacoes cursos curso idiomas idioma referencias referencia endereco enderecos telefone telefones celular celulares email mail nacionalidade civil profissao cargo funcao area pretensao salarial disponibilidade curriculo curriculum vitae sobre apresentacao projetos certificacoes atividades complementares redes sociais ensino medio superior fundamental completo incompleta incompleto cursando brasileiro brasileira solteiro solteira casado casada viuvo viuva divorciado divorciada vendas atendimento recepcao limpeza estoque producao cozinha logistica seguranca portaria caixa loja restaurante auxiliar assistente operador operadora ajudante tecnico tecnica analista supervisor supervisora gerente coordenador coordenadora recepcionista vendedor vendedora motorista porteiro porteira vigilante estoquista balconista zelador zeladora copeira copeiro garcom garconete pedreiro pintor soldador eletricista encanador manicure barbeiro professor professora cuidador cuidadora entregador entregadora motoboy digitadora digitador camareira camareiro faxineira faxineiro cozinheiro cozinheira padeiro vigia secretaria secretario repositor repositora frentista costureira costureiro marceneiro serralheiro borracheiro lavador lavadora passadeira servente').split(' '));
const PALAVRAS_FRASE = new Set(('ao aos com para por sem meu minha sou anos trabalho busco procuro atuando mora moro resido nascido nascida natural').split(' '));
function palavraDeNome(w) {
  if (/^(de|da|do|das|dos|e)$/i.test(w)) return 'conector';
  if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:-[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+|['’][A-ZÁÉÍÓÚÂÊÔÃÕÇa-záéíóúâêôãõç]+)?$/.test(w)) return 'title';
  if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,}$/.test(w)) return 'caps';
  if (/^[a-záéíóúâêôãõç]{2,}$/.test(w)) return 'lower';
  if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]\.$/.test(w)) return 'inicial';
  return '';
}
function pareceNomeDePessoa(palavras, { permiteLower = false } = {}) {
  if (!palavras || palavras.length < 2 || palavras.length > 6) return false;
  let cheias = 0;
  for (let i = 0; i < palavras.length; i++) {
    const w = palavras[i];
    const tipo = palavraDeNome(w);
    if (!tipo) return false;
    const chave = semAcento(w.toLowerCase());
    if (tipo === 'conector') {
      if (i === 0 || i === palavras.length - 1) return false;
      continue;
    }
    if (PALAVRAS_NAO_NOME.has(chave) || PALAVRAS_FRASE.has(chave)) return false;
    if (tipo === 'lower' && !permiteLower) return false;
    cheias++;
  }
  return cheias >= 2;
}
// Linhas candidatas: colapsa o nome com letras espaçadas de título
// ("L E T I C I A  M O R A E S" — um espaço entre letras, dois ou
// mais entre palavras) e descarta o miolo vazio.
function linhasParaNome(texto) {
  return String(texto || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 40)
    .map((l) => {
      const toks = l.split(/\s+/);
      if (toks.length >= 4 && toks.every((t) => t.length === 1)) {
        return l.split(/\s{2,}/).map((g) => g.replace(/\s/g, '')).join(' ');
      }
      return l;
    });
}
function extrairNomeDoTexto(original) {
  const linhas = linhasParaNome(original);
  // 1) RÓTULO "Nome:" / "Nome completo:" — o mais confiável.
  for (const l of linhas.slice(0, 15)) {
    const m = l.match(/^nome(?:\s+completo)?\s*[:\-]\s*(.+)$/i);
    if (m) {
      const cand = m[1].replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (pareceNomeDePessoa(cand, { permiteLower: true })) return cand.join(' ');
    }
  }
  // 2) VARREDURA das primeiras linhas (linha inteira, depois janelas).
  const total = Math.min(linhas.length, 15);
  for (let i = 0; i < total; i++) {
    let l = linhas[i];
    if (/^(curr[ií]culo|curriculum\s+vitae|cv)$/i.test(l)) continue; // título sozinho
    // Linha ROTULADA que não é "Nome:" (Objetivo:, Telefone:,
    // Experiência:...) não é fonte de nome — o que vem depois do
    // rótulo é o conteúdo da seção, não a pessoa.
    if (/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ ]{1,24}:\s/.test(l)) continue;
    l = l.replace(/^(curr[ií]culo|curriculum\s+vitae|cv)\s+(de|do|da)\s+/i, '');
    const palavras = l.split(/\s+/).filter(Boolean);
    if (palavras.length < 2) continue;
    // Linha de LOCAL ("São Paulo - SP", "Guarulhos SP"): termina em
    // UF solta — nome de pessoa não termina assim.
    if (UFS.includes(palavras[palavras.length - 1].toUpperCase()) && /^[A-Z]{2}$/.test(palavras[palavras.length - 1])) continue;
    const permiteLower = i < 3;
    const tentarAnexo = (candPalavras, comecoDaLinha) => {
      let nome = candPalavras.join(' ');
      // Sobrenome PARTIDO na linha seguinte (nome em duas linhas na
      // coluna estreita): anexa UMA palavra quando o nome achado tem
      // exatamente 2 palavras cheias e a linha seguinte é uma única
      // palavra de nome próprio que não é seção nem profissão.
      const cheias = candPalavras.filter((p) => palavraDeNome(p) !== 'conector').length;
      if (comecoDaLinha && cheias === 2) {
        const prox = (linhas[i + 1] || '').split(/\s+/).filter(Boolean);
        if (prox.length === 1 && palavraDeNome(prox[0]) === 'title'
          && !PALAVRAS_NAO_NOME.has(semAcento(prox[0].toLowerCase()))) {
          nome += ` ${prox[0]}`;
        }
      }
      return nome;
    };
    if (pareceNomeDePessoa(palavras, { permiteLower })) return tentarAnexo(palavras, true);
    // Janelas contíguas: nome fundido com a coluna vizinha ou com
    // palavra de seção sem dois-pontos ("CONTATO Mariana Duarte
    // Silva", "Paulo Henrique OBJETIVO"). Prefere a janela mais
    // longa e, nela, a que começa mais cedo na linha.
    let achou = null;
    for (let tam = Math.min(6, palavras.length); tam >= 2 && !achou; tam--) {
      for (let ini = 0; ini + tam <= palavras.length; ini++) {
        const jan = palavras.slice(ini, ini + tam);
        if (pareceNomeDePessoa(jan, { permiteLower })) { achou = { jan, ini }; break; }
      }
    }
    if (achou) return tentarAnexo(achou.jan, achou.ini === 0);
  }
  return '';
}

// ETAPA 96: limpeza/validação de um candidato a BAIRRO. Bairro é
// dado ACEITO (nunca é excesso — critério de 23 dez 2026), mas o que
// se guarda é SÓ o nome do bairro: logradouro e número da casa são
// EXCESSO (Etapa 94) e nunca entram aqui. Rejeita: vazio, segmento
// que começa com logradouro (rua/avenida/...), CEP ou sequência
// longa de dígitos (número da casa/telefone/documento), rótulos e
// lixo de layout.
const BAIRRO_REJEITA_INICIO = /^(rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|pra[çc]a|largo|beco|endere[çc]o|logradouro|cep|cidade|estado|bairro|quadra|qd\.?|lote|lt\.?|n[ºo.]?|apto?\.?|bloco|complemento)\b/i;
function limparBairro(cand) {
  let b = String(cand || '').replace(/\s+/g, ' ').trim();
  b = b.replace(/^[-–—:;•·]+/, '').replace(/[-–—:;•·]+$/, '').trim();
  if (b.length < 2 || b.length > 45) return '';
  if (BAIRRO_REJEITA_INICIO.test(b)) return '';
  if (/\d{5}-?\d{3}/.test(b)) return '';            // CEP não é bairro
  if (/\d{4,}/.test(b)) return '';                  // número longo (casa/telefone) não é bairro
  if (/[@:|/\\]/.test(b)) return '';
  const palavras = b.split(' ').filter(Boolean);
  if (palavras.length > 6) return '';
  if (!/[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç]/.test(b)) return '';
  return b;
}
// Bairro do texto do currículo: (1) ROTULADO ("Bairro: X" /
// "Bairro X,") ou (2) o segmento colado na cidade no endereço
// ("... - Bela Vista, São Paulo - SP" / "Centro, São Paulo - SP").
// Os padrões de segmento só valem no BLOCO DO ENDEREÇO (começo do
// texto ou linha com "endereço"/CEP) — fora dele, "Trabalhei em
// loja, São Paulo - SP" não vira bairro. Tudo passa pela limpeza
// acima; sem o dado no texto, devolve ''.
function extrairBairroDoTexto(original, cidade, uf) {
  const mRot = original.match(/\bbairro\s*[:\-–]?\s*([^\n,;]{2,45})/i);
  if (mRot) { const b = limparBairro(mRot[1]); if (b) return b; }
  if (!cidade) return '';
  const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cidRe = escRe(cidade);
  const ufRe = uf ? `\\s*[-–/|]\\s*${escRe(uf)}` : '';
  const zonas = [];
  const cabeca = original.slice(0, 900);
  if (cabeca) zonas.push(cabeca);
  for (const linha of original.split('\n')) {
    if (/(endere[çc]o|cep)/i.test(linha)) zonas.push(linha);
  }
  const padroes = [
    // "..., 123 - Centro, São Paulo - SP" e a variante com a cidade
    // na linha seguinte ("..., 123 - Centro\nSão Paulo - SP"): o
    // separador entre o bairro e a cidade pode ser vírgula ou a
    // quebra de linha — o traço antes do bairro é a marca do
    // endereço, então o risco de falso positivo é baixo.
    new RegExp(`[-–]\\s*([^,\\n;]{2,45}?)\\s*[,\\n]\\s*${cidRe}\\b${ufRe}`, 'i'),
    new RegExp(`(?:^|\\n)\\s*([^,\\n;]{2,45}?)\\s*,\\s*${cidRe}\\b${ufRe}`, 'i'),
  ];
  // O padrão de INÍCIO de linha é o mais ambíguo ("Trabalhei em
  // loja, São Paulo - SP" é prosa, não endereço): segmento de no
  // máximo 3 palavras e nunca começando com verbo/frase comum.
  const INICIO_PROSA = /^(trabalhei|trabalho|atuei|atua[çc][ãa]o|experi[êe]ncia|objetivo|procuro|busco|sou|tenho|estou|resumo|forma[çc][ãa]o|curso|cursando|graduado|formado)\b/i;
  for (const zona of zonas) {
    const mTraco = zona.match(padroes[0]);
    if (mTraco) { const b = limparBairro(mTraco[1]); if (b) return b; }
    const mIni = zona.match(padroes[1]);
    if (mIni) {
      const cand = String(mIni[1] || '').trim();
      if (cand.split(/\s+/).length <= 3 && !INICIO_PROSA.test(cand)) {
        const b = limparBairro(cand);
        if (b) return b;
      }
    }
  }
  // (3) Linha do logradouro com a cidade/UF em OUTRA linha
  // ("Rua das Flores, 123 - Centro" e o "São Paulo - SP" vem duas
  // linhas depois, com o CEP no meio): o bairro é o segmento final
  // depois do traço, numa linha que tem cara de endereço (começa
  // com logradouro ou com "Endereço:"). Nome de estado/UF sozinho
  // no segmento não é bairro.
  for (const linha of original.split('\n')) {
    if (!/^\s*(endere[çc]o|logradouro|rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|pra[çc]a|largo|beco)\b/i.test(linha)) continue;
    const mFim = linha.match(/[-–]\s*([^,\n;]{2,45}?)\s*$/);
    if (mFim && !ufDeEstadoNome(mFim[1])) { const b = limparBairro(mFim[1]); if (b) return b; }
  }
  return '';
}

function extrairDados(texto, nomeArquivo) {
  const original = String(texto || '');
  const dados = { nome: '', celular: '', celularSemDdd: '', celulares: [], celularesSemDdd: [], email: '', cep: '', cidade: '', uf: '', bairro: '' };
  // TODOS os números do currículo (pode ter 2–3): o primeiro segue
  // sendo "o" celular principal (triagem/painel como sempre), e a
  // lista completa alimenta a conferência (envio e volta).
  dados.celulares = celularesValidosDeTexto(original);
  if (dados.celulares.length) dados.celular = dados.celulares[0];
  // Números SEM o DDD (9 dígitos começando por 9): a extração estrita
  // não aceita (falta o DDD), mas a CONFERÊNCIA do celular
  // (api/participante.js) usa estes achados para tratar o caso como
  // correção simples ("só falta o DDD"), nunca como erro grave.
  // Ignora os que já são a cauda de um número completo achado.
  const mTodos = original.match(/\b9\d{4}[\s.\-]?\d{4}\b/g) || [];
  for (const m of mTodos) {
    const n = m.replace(/\D/g, '');
    if (dados.celulares.some((c) => c.endsWith(n))) continue;
    if (!dados.celularesSemDdd.includes(n)) dados.celularesSemDdd.push(n);
  }
  if (dados.celularesSemDdd.length) dados.celularSemDdd = dados.celularesSemDdd[0];
  const mEmail = original.match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i);
  if (mEmail) dados.email = mEmail[0].toLowerCase();
  const mCep = original.match(/\b\d{5}-\d{3}\b/);
  if (mCep) dados.cep = mCep[0];
  else {
    const mCepRot = original.match(/\bcep[:\s]*(\d{5})-?(\d{3})\b/i);
    if (mCepRot) dados.cep = `${mCepRot[1]}-${mCepRot[2]}`;
  }
  // LOCAL (ETAPA 96): cidade/UF pelo padrão "Cidade - UF", com a UF
  // como SIGLA ou NOME DO ESTADO ("São Paulo - São Paulo" vale);
  // a busca roda no texto e na cópia com os estados acentuados
  // ("Sao Paulo" → "São Paulo"). "Cidade:" rotulada e "Estado:"
  // (sigla ou nome) completam o que faltar — sem o dado no texto,
  // os campos ficam vazios (nada é inventado).
  const textoLocal = textoComEstadosAcentuados(original);
  // O grupo da cidade NÃO cruza quebra de linha ([ \t], não \s):
  // senão o sobrenome da linha de cima vira "cidade" quando o
  // estado vem por extenso ("Clara Nunes\nCampinas - São Paulo").
  const reCidadeUf = new RegExp(`([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\wáéíóúâêôãõç'.]*(?:[ \\t]+(?:de|da|do|das|dos)[ \\t]+|[ \\t]+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ]?[\\wáéíóúâêôãõç'.]*)\\s*[-–/|]\\s*(${UF_OU_ESTADO_RE})\\b`);
  for (const fonte of [original, textoLocal]) {
    const mCidadeUf = fonte.match(reCidadeUf);
    if (mCidadeUf) {
      dados.cidade = mCidadeUf[1].trim();
      dados.uf = ufDeEstadoNome(mCidadeUf[2]);
      break;
    }
  }
  if (!dados.uf) {
    const mUf = textoLocal.match(new RegExp(`\\b(estado|uf)[:\\s]+(${UF_OU_ESTADO_RE})\\b`, 'i'));
    if (mUf) dados.uf = ufDeEstadoNome(mUf[2]);
  }
  if (!dados.cidade) {
    // Os espaços ENTRE as palavras da cidade são horizontais
    // ([ \t]): com \s, o rótulo da linha seguinte ("Estado:")
    // vazava pra dentro da cidade ("São Paulo\nEstado").
    const mRot = original.match(/\b(cidade|localidade)[:\s]+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+(?:[ \t]+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+){0,3})/i);
    if (mRot) dados.cidade = mRot[2].trim();
  }
  // BAIRRO (ETAPA 96): rotulado ou colado na cidade no endereço —
  // só o NOME do bairro entra (logradouro + número é EXCESSO,
  // Etapa 94, e nunca é guardado aqui).
  dados.bairro = extrairBairroDoTexto(original, dados.cidade, dados.uf)
    || extrairBairroDoTexto(textoLocal, dados.cidade, dados.uf);
  // Nome: extração reforçada (extrairNomeDoTexto acima — rótulo,
  // varredura de linhas/janelas, maiúsculas/minúsculas, colunas,
  // letras espaçadas). Sem nome no texto, vale o nome do arquivo.
  dados.nome = extrairNomeDoTexto(original);
  if (!dados.nome) dados.nome = nomeDoNomeArquivo(nomeArquivo);
  return dados;
}
// Triagem + dados extraídos + texto (para a busca por cargo/profissão na
// pasta de importados). O texto guardado é truncado: é índice de busca,
// não cópia do currículo (o arquivo original fica nos pedaços).
const TEXTO_BUSCA_MAX = 12000;
function triarCurriculoCompleto(buf, { nomeArquivo = '', nomeEsperado = '' } = {}) {
  const t = triarCurriculo(buf, { nomeArquivo, nomeEsperado });
  if (!t.ok) return t;
  let texto = '';
  if (t.tipo !== 'jpg' && t.tipo !== 'png') {
    try { texto = extrairTextoDoArquivo(buf, t.tipo); } catch { texto = ''; }
  }
  const legivel = textoLegivelBasico(texto);
  return {
    ...t,
    dados: extrairDados(legivel ? texto : '', nomeArquivo),
    textoBusca: normTexto(legivel ? texto : '').slice(0, TEXTO_BUSCA_MAX),
  };
}

// ---------------------------------------------------------------- guarda/ler
// O armazenamento é genérico por COLEÇÃO (recebidos x importados): mesma
// mecânica de pedaços base64, chaves diferentes — as coleções nunca se
// misturam porque nem o índice é compartilhado.
const COLECAO_RECEBIDOS = {
  meta: (id) => `panel:cvmeta:${id}`,
  file: (id, n) => `panel:cvfile:${id}:${n}`,
  index: 'panel:cv:index',
  campoId: 'codigo',
};
const COLECAO_IMPORTADOS = {
  meta: (id) => `panel:cvimpmeta:${id}`,
  file: (id, n) => `panel:cvimpfile:${id}:${n}`,
  index: 'panel:cvimp:index',
  campoId: 'id',
};
// QUARENTENA DA DIRETORIA (item 23 de api/panel.js): arquivos que
// tentaram VOLTAR depois de uma exclusão definitiva ficam guardados
// NESTA coleção, separados da base, aguardando a decisão da diretoria
// (segunda senha). Não é a base: nada daqui aparece em busca, pasta ou
// consulta — só a lista da quarentena, que é do nível diretoria.
const COLECAO_QUARENTENA = {
  meta: (id) => `panel:quarmeta:${id}`,
  file: (id, n) => `panel:quarfile:${id}:${n}`,
  index: 'panel:quar:index',
  campoId: 'id',
};
// PENDENTES DE VALIDAÇÃO (Etapa 40): o arquivo do currículo que a
// varredura NÃO recepcionou (dado pessoal em excesso) fica guardado
// NESTA coleção, separado da base de recepcionados, só até o
// candidato corrigir, desistir ou o prazo vencer — aí é apagado.
// Nada daqui aparece em busca, pasta ou lista de recepcionados: só
// na pasta "⏳ Aguardando o candidato" do painel.
const COLECAO_PENDENTES = {
  meta: (id) => `panel:cvpendmeta:${id}`,
  file: (id, n) => `panel:cvpendfile:${id}:${n}`,
  index: 'panel:cvpend:index',
  campoId: 'codigo',
};
async function salvarNaColecao(col, id, buf, meta) {
  const anterior = await kvGetJson(col.meta(id), null);
  if (anterior && anterior.pedacos) {
    for (let i = 0; i < anterior.pedacos; i++) await kvCmd(['DEL', col.file(id, i)]);
  }
  const pedacos = Math.max(1, Math.ceil(buf.length / PEDACO_BYTES));
  for (let i = 0; i < pedacos; i++) {
    const parte = buf.subarray(i * PEDACO_BYTES, (i + 1) * PEDACO_BYTES);
    await kvCmd(['SET', col.file(id, i), parte.toString('base64')]);
  }
  const completo = { ...meta, [col.campoId]: String(id), pedacos, guardadoEm: now() };
  await kvSetJson(col.meta(id), completo);
  await kvCmd(['SADD', col.index, String(id)]);
  return completo;
}
async function lerMetaDaColecao(col, id) {
  return kvGetJson(col.meta(id), null);
}
async function lerArquivoDaColecao(col, id) {
  const meta = await lerMetaDaColecao(col, id);
  if (!meta) return null;
  const partes = [];
  for (let i = 0; i < (meta.pedacos || 0); i++) {
    const b64 = await kvCmd(['GET', col.file(id, i)]);
    if (b64 == null) return null; // arquivo incompleto: trata como ausente
    partes.push(Buffer.from(b64, 'base64'));
  }
  return { meta, buffer: Buffer.concat(partes) };
}
async function apagarDaColecao(col, id) {
  const meta = await lerMetaDaColecao(col, id);
  if (meta && meta.pedacos) {
    for (let i = 0; i < meta.pedacos; i++) await kvCmd(['DEL', col.file(id, i)]);
  }
  await kvCmd(['DEL', col.meta(id)]);
  await kvCmd(['SREM', col.index, String(id)]);
  return Boolean(meta);
}
async function listarMetasDaColecao(col) {
  // ETAPA 86: mesmas metas e MESMA ordem de sempre (guardadoEm
  // desc), mas lidas em LOTE (MGET) — antes era um GET sequencial
  // por registro, e com 60 mil importados a lista não respondia.
  const ids = (await kvCmd(['SMEMBERS', col.index])) || [];
  const brutas = await kvMGet(ids.map((id) => col.meta(id)));
  const metas = [];
  for (const bruta of brutas) {
    const meta = parseJsonBruto(bruta, null);
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => String(b.guardadoEm || '').localeCompare(String(a.guardadoEm || '')));
  return metas;
}

// --- coleção RECEBIDOS (currículo enviado pelo candidato na ferramenta)
async function salvarCurriculo(codigo, buf, meta) {
  // ETAPA 85 — HISTÓRICO DE ENVIOS (pedido do Augusto em 29 dez
  // 2026): se já existia currículo guardado deste código, o envio
  // novo SUBSTITUI o arquivo (o fluxo de sempre, sem bloquear nada),
  // mas a meta nova carrega o rastro pra equipe saber o que
  // aconteceu: totalEnvios (quantas vezes a pessoa já enviou,
  // contando esta) e historicoEnvios (quando/como eram os envios
  // anteriores, últimos 5). O painel monta o selo "já tinha
  // currículo — enviou de novo" a partir destes campos
  // (reenvioDaMeta em api/panel.js).
  const anterior = await lerMetaDaColecao(COLECAO_RECEBIDOS, codigo);
  if (anterior) {
    const hist = Array.isArray(anterior.historicoEnvios) ? anterior.historicoEnvios.slice(-4) : [];
    hist.push({ em: anterior.enviadoEm || anterior.guardadoEm || '', nomeArquivo: anterior.nomeArquivo || '' });
    meta = { ...meta, totalEnvios: (Number(anterior.totalEnvios) || 1) + 1, historicoEnvios: hist };
  }
  return salvarNaColecao(COLECAO_RECEBIDOS, codigo, buf, meta);
}
async function lerMetaCurriculo(codigo) {
  return lerMetaDaColecao(COLECAO_RECEBIDOS, codigo);
}
async function lerArquivoCurriculo(codigo) {
  return lerArquivoDaColecao(COLECAO_RECEBIDOS, codigo);
}
async function apagarCurriculo(codigo) {
  return apagarDaColecao(COLECAO_RECEBIDOS, codigo);
}
async function listarMetasCurriculos() {
  return listarMetasDaColecao(COLECAO_RECEBIDOS);
}
// Grava (uma única vez) os dados extraídos na meta de um currículo
// RECEPCIONADO antigo, que foi guardado antes de a extração existir:
// a busca por CEP lê o arquivo, extrai e chama isto — daí em diante a
// meta já carrega os dados e o arquivo não é relido a cada busca.
// Só mexe no JSON da meta (arquivo e triagem ficam intocados).
async function atualizarDadosCurriculo(codigo, dados) {
  const meta = await lerMetaDaColecao(COLECAO_RECEBIDOS, codigo);
  if (!meta) return null;
  meta.dados = dados || {};
  await kvSetJson(COLECAO_RECEBIDOS.meta(codigo), meta);
  return meta;
}
// REPROCESSAMENTO (Etapa 35): relê o arquivo GUARDADO com a leitura
// nova e atualiza triagem/dados/textoBusca da meta — sem tocar no
// arquivo, no código, no dono nem em quem importou. No importado,
// mantém o índice por celular em dia (tira o antigo, põe o novo).
async function atualizarExtracaoImportado(id, extracao) {
  const meta = await lerMetaDaColecao(COLECAO_IMPORTADOS, id);
  if (!meta) return null;
  const celAntigo = meta.dados && meta.dados.celular;
  const nova = {
    ...meta,
    tipo: extracao.tipo || meta.tipo,
    paginas: extracao.paginas != null ? extracao.paginas : meta.paginas,
    tamanhoBytes: extracao.tamanhoBytes || meta.tamanhoBytes,
    triagem: extracao.triagem,
    dados: extracao.dados,
    textoBusca: extracao.textoBusca,
    reprocessadoEm: agoraIso(),
  };
  await kvSetJson(COLECAO_IMPORTADOS.meta(id), nova);
  const celNovo = extracao.dados && extracao.dados.celular;
  if (celAntigo && celAntigo !== celNovo) await kvCmd(['SREM', `panel:cvimp:bycel:${celAntigo}`, String(id)]);
  if (celNovo) await kvCmd(['SADD', `panel:cvimp:bycel:${celNovo}`, String(id)]);
  return nova;
}
// SCORE DO CANDIDATO (Missão 2, 27 dez 2026): o importado guarda o
// score NA PRÓPRIA META (campo `score`), no mesmo espírito do
// registrarConferenciaCurriculo — assim TODAS as listas de importados
// leem a bolinha sem custo extra. Grava { v, score, explicacao,
// areaRef, calculadoEm } ou null (sem leitura). Nunca apaga a meta.
async function atualizarScoreImportado(id, scoreInfo) {
  const meta = await lerMetaDaColecao(COLECAO_IMPORTADOS, id);
  if (!meta) return null;
  const nova = { ...meta, score: scoreInfo || null };
  await kvSetJson(COLECAO_IMPORTADOS.meta(id), nova);
  return nova;
}
async function atualizarExtracaoRecebido(codigo, extracao) {
  const meta = await lerMetaDaColecao(COLECAO_RECEBIDOS, codigo);
  if (!meta) return null;
  const nova = { ...meta, triagem: extracao.triagem, dados: extracao.dados, reprocessadoEm: agoraIso() };
  await kvSetJson(COLECAO_RECEBIDOS.meta(codigo), nova);
  return nova;
}
// Nota INTERNA da conferência do celular (inversão da rota, 22 dez
// 2026): quando o participante valida o celular no acompanhar, a Área
// compara o número extraído DESTE currículo com o validado e grava o
// resultado AQUI, na meta — é nota do PAINEL, o candidato nunca vê
// (resumoPublico não inclui este campo). Só mexe no JSON da meta.
async function registrarConferenciaCurriculo(codigo, conferencia) {
  const meta = await lerMetaDaColecao(COLECAO_RECEBIDOS, codigo);
  if (!meta) return null;
  meta.conferenciaCelular = conferencia || null;
  await kvSetJson(COLECAO_RECEBIDOS.meta(codigo), meta);
  return meta;
}
// Texto COMPLETO extraído do arquivo guardado (sem o truncamento do
// índice de busca): é o que o recrutador lê no "Ver currículo completo"
// quando o formato não abre em tela (Word) ou quando prefere ler o
// texto. Foto (JPG/PNG) não tem texto extraível — devolve ''.
async function textoCompletoDaColecao(col, id) {
  const arq = await lerArquivoDaColecao(col, id);
  if (!arq) return null;
  let texto = '';
  if (arq.meta.tipo !== 'jpg' && arq.meta.tipo !== 'png') {
    try { texto = extrairTextoDoArquivo(arq.buffer, arq.meta.tipo); } catch { texto = ''; }
  }
  return { meta: arq.meta, texto: String(texto || '') };
}
async function textoCompletoCurriculo(codigo) {
  return textoCompletoDaColecao(COLECAO_RECEBIDOS, codigo);
}
async function textoCompletoCurriculoImportado(id) {
  return textoCompletoDaColecao(COLECAO_IMPORTADOS, id);
}

// --- coleção IMPORTADOS (bases externas, importação master no painel)
// TRAVA DE REPETIDOS (22 dez 2026 — pedido do Augusto): o conteúdo de
// cada arquivo importado ganha um SHA-256 dos bytes exatos, guardado no
// meta (hashConteudo) e indexado em panel:cvimp:byhash:<hash> -> id.
// Arquivo EXATAMENTE igual (mesmos bytes) a um já guardado NÃO entra de
// novo — a importação o recusa como "repetido" apontando o IMP original
// (a decisão é do painel, que consulta buscarImportadoPorHash ANTES de
// guardar). Arquivo diferente, mesmo que da mesma pessoa, NÃO é
// repetido: a trava é do arquivo, não da pessoa.
function hashDoConteudo(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
function chaveHashImportado(hash) {
  return `panel:cvimp:byhash:${hash}`;
}
async function buscarImportadoPorHash(hash) {
  const h = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return null;
  const id = await kvCmd(['GET', chaveHashImportado(h)]);
  if (!id) return null;
  return lerMetaDaColecao(COLECAO_IMPORTADOS, id);
}
async function salvarCurriculoImportado(id, buf, meta) {
  const hash = hashDoConteudo(buf);
  // Regravação do MESMO id com conteúdo diferente (não é o fluxo normal
  // da importação, que gera id novo): o hash antigo sai do índice para
  // não apontar para um conteúdo que não é mais o dele.
  const anterior = await lerMetaDaColecao(COLECAO_IMPORTADOS, id);
  if (anterior && anterior.hashConteudo && anterior.hashConteudo !== hash) {
    const dono = await kvCmd(['GET', chaveHashImportado(anterior.hashConteudo)]);
    if (dono === String(id)) await kvCmd(['DEL', chaveHashImportado(anterior.hashConteudo)]);
  }
  const completo = await salvarNaColecao(COLECAO_IMPORTADOS, id, buf, { ...meta, hashConteudo: hash });
  // Índice por celular: se o mesmo celular um dia participar do desafio,
  // o cruzamento na consulta nasce desta chave (a fusão é decisão
  // futura; por enquanto o índice fica pronto e nada é fundido).
  const cel = completo.dados && completo.dados.celular;
  if (cel) await kvCmd(['SADD', `panel:cvimp:bycel:${cel}`, String(id)]);
  // Índice pelo código da série IMP: o código resolve para o registro.
  if (completo.codigo) await kvCmd(['SET', `panel:cvimp:bycode:${completo.codigo}`, String(id)]);
  // Índice pelo hash do conteúdo: é ele que faz a trava de repetidos.
  await kvCmd(['SET', chaveHashImportado(hash), String(id)]);
  return completo;
}
// BACKFILL do índice de hashes (idempotente): os importados que entraram
// ANTES da trava existir não têm hashConteudo nem entrada no índice —
// sem esta passada, a trava não pegaria justamente os repetidos deles.
// Para cada importado sem índice conferido, relê o arquivo guardado,
// calcula o hash dos bytes e popula meta + índice. Rodar de novo não
// refaz nada (quem já confere é pulado). A flag panel:cvimp:hashidx:v1
// marca a passada completa: a importação só varre de novo se a flag
// sumir ou se forcar=true (ação de administração backfillHashImportados).
const FLAG_HASHIDX = 'panel:cvimp:hashidx:v1';
async function garantirIndiceHashImportados({ forcar = false } = {}) {
  if (!forcar) {
    const flag = await kvGetJson(FLAG_HASHIDX, null);
    if (flag) return { pulado: true, total: flag.total || 0, indexados: 0, jaOk: flag.total || 0, semArquivo: 0 };
  }
  const metas = await listarMetasImportados();
  let indexados = 0;
  let jaOk = 0;
  let semArquivo = 0;
  for (const meta of metas) {
    const id = String(meta.id);
    if (meta.hashConteudo) {
      const dono = await kvCmd(['GET', chaveHashImportado(meta.hashConteudo)]);
      if (dono === id) { jaOk++; continue; }
      // GÊMEO PRÉ-TRAVA: outro importado com o MESMO hash já é o dono
      // do índice (arquivo idêntico importado 2 vezes ANTES da trava
      // existir — a primeira leva real tinha desses). O índice aponta
      // para um deles e isso basta: a trava já pega o conteúdo. Sem
      // esta conferência, os gêmeos se reindexariam para sempre,
      // virando o ponteiro um para o outro a cada rodada.
      if (dono) {
        const metaDono = await lerMetaDaColecao(COLECAO_IMPORTADOS, dono);
        if (metaDono && metaDono.hashConteudo === meta.hashConteudo) { jaOk++; continue; }
      }
    }
    const lido = await lerArquivoDaColecao(COLECAO_IMPORTADOS, id);
    if (!lido || !lido.buffer || !lido.buffer.length) { semArquivo++; continue; }
    const hash = hashDoConteudo(lido.buffer);
    if (hash !== meta.hashConteudo) {
      await kvSetJson(COLECAO_IMPORTADOS.meta(id), { ...meta, hashConteudo: hash });
    }
    await kvCmd(['SET', chaveHashImportado(hash), id]);
    indexados++;
  }
  await kvSetJson(FLAG_HASHIDX, { em: now(), total: metas.length, indexados });
  return { pulado: false, total: metas.length, indexados, jaOk, semArquivo };
}
async function lerMetaCurriculoImportado(id) {
  return lerMetaDaColecao(COLECAO_IMPORTADOS, id);
}
async function lerArquivoCurriculoImportado(id) {
  return lerArquivoDaColecao(COLECAO_IMPORTADOS, id);
}
async function apagarCurriculoImportado(id) {
  const meta = await lerMetaDaColecao(COLECAO_IMPORTADOS, id);
  const cel = meta && meta.dados && meta.dados.celular;
  if (cel) await kvCmd(['SREM', `panel:cvimp:bycel:${cel}`, String(id)]);
  if (meta && meta.codigo) await kvCmd(['DEL', `panel:cvimp:bycode:${meta.codigo}`]);
  // O hash do conteúdo excluído sai do índice DA BASE: a trava de
  // repetidos é da base atual, não da história. Quem guarda a memória
  // da exclusão é a IMPRESSÃO DURÁVEL (panel:excl:hash:<hash>, gravada
  // por api/panel.js na exclusão — item 23): se o MESMO arquivo for
  // importado de novo, ele NÃO entra direto nem é recusado em
  // silêncio — cai na QUARENTENA da diretoria.
  if (meta && meta.hashConteudo) {
    const dono = await kvCmd(['GET', chaveHashImportado(meta.hashConteudo)]);
    if (dono === String(id)) await kvCmd(['DEL', chaveHashImportado(meta.hashConteudo)]);
  }
  return apagarDaColecao(COLECAO_IMPORTADOS, id);
}
async function buscarImportadoPorCodigo(codigoImp) {
  const c = String(codigoImp || '').trim().toUpperCase();
  if (!/^IMP-\d+$/.test(c)) return null;
  const id = await kvCmd(['GET', `panel:cvimp:bycode:${c}`]);
  if (!id) return null;
  return lerMetaDaColecao(COLECAO_IMPORTADOS, id);
}
async function listarMetasImportados() {
  return listarMetasDaColecao(COLECAO_IMPORTADOS);
}
async function listarIdsImportadosPorCelular(celular) {
  const cel = String(celular || '').replace(/\D/g, '');
  if (!cel) return [];
  return kvCmd(['SMEMBERS', `panel:cvimp:bycel:${cel}`]);
}

// ------------------------------------------------ ETAPA 86 (29 dez 2026)
// LISTA DE IMPORTADOS PAGINADA NO SERVIDOR. Com ~60 mil importados, a
// ação antiga (listarMetasImportados + montar a lista inteira) fazia
// 60 mil GETs sequenciais + um JSON gigante: em produção não
// respondia (timeout de 240s na varredura geral de 29/12). Agora:
// - os ITENS saem UMA PÁGINA por vez, caminhando pela SÉRIE IMP de
//   trás pra frente (IMP maior = importado mais recente — a mesma
//   ordem prática do guardadoEm desc), resolvendo código→id→meta
//   em lotes MGET e PARANDO assim que a página enche: o custo é o
//   da página, não o da base;
// - os CONTADORES da pasta e os TOTAIS de filtro (status/UF) vêm de
//   uma CONTAGEM em cache (chave panel:cvimp:contcache, 300 s): a
//   contagem caminha a base em lotes MGET descartando cada lote —
//   nunca monta a lista — e o resultado fica guardado pra todas as
//   aberturas seguintes dentro da janela;
// - com BUSCA por texto, o total exato só existe caminhando até o
//   fim: a função devolve totalFiltrado=null + temMais (e, se a
//   caminhada termina, o total exato que contou).
const CONTCACHE_CHAVE = 'panel:cvimp:contcache';
const CONTCACHE_MS = 300 * 1000;
const codigoImpDaSeq = (n) => `IMP-${String(n).padStart(4, '0')}`;
const seqDoCodigoImp = (codigo) => {
  const m = /^IMP-(\d+)$/.exec(String(codigo || '').trim().toUpperCase());
  return m ? Number(m[1]) : null;
};
function textoChaveImp(s) {
  return normTexto(s).trim();
}
// O casamento de uma meta com os filtros da pasta — EXATAMENTE a
// regra que a ação listCurriculosImportados sempre usou (UF exata,
// status da triagem com 'foto' cobrindo foto+não-lido, e a busca por
// texto livre sobre código/nome/arquivo/cidade/texto do currículo,
// com o código IMP exato casando sempre). Devolve o resumo ou null.
function resumoImpSeCasa(meta, { buscaChave = '', impBusca = null, uf = '', filtro = 'todos' } = {}) {
  const r = resumoImportado(meta);
  if (!r) return null;
  if (uf && r.dados.uf !== uf) return null;
  if (filtro && filtro !== 'todos') {
    if (filtro === 'foto') { if (r.status !== 'foto' && r.status !== 'nao-lido') return null; }
    else if (r.status !== filtro) return null;
  }
  if (buscaChave) {
    const alvo = textoChaveImp([r.codigo, r.dados.nome, r.nomeArquivo, r.dados.cidade, meta.textoBusca || ''].join(' '));
    const bateImp = impBusca !== null && r.codigo === impBusca;
    if (!bateImp && !alvo.includes(buscaChave)) return null;
  }
  return r;
}
// Contagem completa da pasta (uma passada em lotes, sem montar
// lista): totais gerais, por status, por UF, por UF×status e quantos
// registros estão FORA da série IMP (semCodigo — legado que a
// caminhada pela série não alcança; hoje é zero, porque toda
// importação e readmissão nasce com INCR da série).
async function contarImportados() {
  const ids = (await kvCmd(['SMEMBERS', COLECAO_IMPORTADOS.index])) || [];
  const porStatus = {};
  const porUf = {};
  const porUfStatus = {};
  let semCodigo = 0;
  const LOTE = 400;
  for (let i = 0; i < ids.length; i += LOTE) {
    const fatia = ids.slice(i, i + LOTE);
    const brutas = await kvMGet(fatia.map((id) => COLECAO_IMPORTADOS.meta(id)));
    for (const bruta of brutas) {
      const meta = parseJsonBruto(bruta, null);
      if (!meta) continue;
      const st = (meta.triagem && meta.triagem.status) || '';
      const ufM = String((meta.dados && meta.dados.uf) || '').toUpperCase();
      porStatus[st] = (porStatus[st] || 0) + 1;
      if (ufM) porUf[ufM] = (porUf[ufM] || 0) + 1;
      if (ufM && st) { const k = `${ufM}|${st}`; porUfStatus[k] = (porUfStatus[k] || 0) + 1; }
      if (seqDoCodigoImp(meta.codigo) === null) semCodigo++;
    }
  }
  const metasContadas = Object.values(porStatus).reduce((a, b) => a + b, 0);
  return {
    em: Date.now(),
    total: ids.length,
    contadores: {
      importados: metasContadas, varridos: 0, verdes: porStatus.verde || 0,
      amarelos: porStatus.amarelo || 0, orientar: porStatus.orientar || 0,
      fotos: porStatus.foto || 0, naoLidos: porStatus['nao-lido'] || 0,
    },
    porStatus, porUf, porUfStatus, semCodigo,
  };
}
async function contagemImportadosCache() {
  const cache = await kvGetJson(CONTCACHE_CHAVE, null);
  if (cache && cache.em && Date.now() - cache.em < CONTCACHE_MS && cache.contadores) return cache;
  const nova = await contarImportados();
  nova.contadores.varridos = nova.contadores.verdes + nova.contadores.amarelos
    + nova.contadores.orientar + nova.contadores.naoLidos;
  await kvSetJson(CONTCACHE_CHAVE, nova);
  return nova;
}
function totalFiltradoDaContagem(contagem, { uf = '', filtro = 'todos' } = {}) {
  const doStatus = (st) => contagem.porStatus[st] || 0;
  const doUfStatus = (u, st) => contagem.porUfStatus[`${u}|${st}`] || 0;
  if (uf && filtro && filtro !== 'todos') {
    if (filtro === 'foto') return doUfStatus(uf, 'foto') + doUfStatus(uf, 'nao-lido');
    return doUfStatus(uf, filtro);
  }
  if (uf) return contagem.porUf[uf] || 0;
  if (filtro && filtro !== 'todos') {
    if (filtro === 'foto') return doStatus('foto') + doStatus('nao-lido');
    return doStatus(filtro);
  }
  return contagem.total;
}
// A PÁGINA em si. pagina/porPagina já vêm saneados do painel.
// Devolve { itens, totalFiltrado, temMais, pagina, totalPaginas,
// contadores } — totalFiltrado/totalPaginas são null quando há busca
// por texto e a caminhada parou cedo (temMais diz se há próxima).
async function listarImportadosPagina({ buscaChave = '', impBusca = null, uf = '', filtro = 'todos', pagina = 1, porPagina = 10 } = {}) {
  const contagem = await contagemImportadosCache();
  const contadores = contagem.contadores;
  const comBusca = Boolean(buscaChave);
  let totalConhecido = comBusca ? null : totalFiltradoDaContagem(contagem, { uf, filtro });
  let totalPaginas = totalConhecido !== null ? Math.max(1, Math.ceil(totalConhecido / porPagina)) : null;
  let pg = pagina;
  if (totalPaginas !== null && pg > totalPaginas) pg = totalPaginas;
  if (pg < 1) pg = 1;
  const inicio = (pg - 1) * porPagina;
  const fim = inicio + porPagina;
  const itens = [];
  let achados = 0;
  let temMais = false;
  let esgotou = false;
  const considerar = (meta) => {
    const r = resumoImpSeCasa(meta, { buscaChave, impBusca, uf, filtro });
    if (!r) return false; // false = continuar caminhando
    achados++;
    if (achados > inicio && itens.length < porPagina) itens.push(r);
    if (achados > fim) { temMais = true; return true; } // achou 1 além da página: para
    return false;
  };
  // Fase 1: a série IMP, do maior pro menor, em lotes de 300.
  const seqTotal = Number(await kvCmd(['GET', 'panel:cvimp:seq'])) || 0;
  const LOTE_SEQ = 300;
  let parou = false;
  for (let topo = seqTotal; topo >= 1 && !parou; topo -= LOTE_SEQ) {
    const base = Math.max(1, topo - LOTE_SEQ + 1);
    const seqs = [];
    for (let s = topo; s >= base; s--) seqs.push(s);
    const ids = await kvMGet(seqs.map((s) => `panel:cvimp:bycode:${codigoImpDaSeq(s)}`));
    const metaChaves = [];
    const ordem = [];
    ids.forEach((id, i) => { if (id) { metaChaves.push(COLECAO_IMPORTADOS.meta(id)); ordem.push(i); } });
    const brutas = metaChaves.length ? await kvMGet(metaChaves) : [];
    const metasPorSeq = new Map();
    brutas.forEach((bruta, j) => { const meta = parseJsonBruto(bruta, null); if (meta) metasPorSeq.set(ordem[j], meta); });
    for (let i = 0; i < seqs.length; i++) {
      const meta = metasPorSeq.get(i);
      if (!meta) continue;
      if (considerar(meta)) { parou = true; break; }
    }
  }
  if (!parou) esgotou = true; // a série inteira foi caminhada
  // Fase 2 (só se a série esgotou e a contagem sabe de registros
  // fora dela): os sem-código entram no fim, na ordem antiga
  // (guardadoEm desc) — caminho de legado, hoje com zero registros.
  if (!parou && esgotou && contagem.semCodigo > 0) {
    const todas = await listarMetasDaColecao(COLECAO_IMPORTADOS);
    for (const meta of todas) {
      if (seqDoCodigoImp(meta.codigo) !== null) continue;
      if (considerar(meta)) { parou = true; break; }
    }
    if (!parou) esgotou = true; else esgotou = false;
  }
  if (esgotou && totalConhecido === null) {
    // A caminhada foi até o fim: o total da busca é o que contou.
    totalConhecido = achados;
    totalPaginas = Math.max(1, Math.ceil(totalConhecido / porPagina));
  }
  if (totalConhecido !== null) temMais = pg < totalPaginas;
  return { itens, totalFiltrado: totalConhecido, temMais, pagina: pg, totalPaginas, contadores };
}

// ------------------------------------------------ ETAPA 88 (30 dez 2026)
// CAMINHADA GENÉRICA DOS IMPORTADOS, do mais recente pro mais antigo
// (série IMP desc), em lotes MGET — a mesma mecânica da Etapa 86,
// exposta pra quem precisa AVALIAR registro a registro sem montar a
// lista inteira (a Pesquisa Avançada do painel): `visita(meta)` é
// chamada uma vez por meta existente e pode devolver 'parar' para
// interromper a caminhada na hora (a página encheu). maxExaminados é
// o teto de segurança por chamada: atingido, a caminhada para e o
// chamador fica sabendo (limiteAtingido) — nada de varredura sem fim.
// Devolve { examinados, esgotou, limiteAtingido }.
async function varrerImportadosRecentes({ loteSeq = 300, maxExaminados = Infinity, visita } = {}) {
  let examinados = 0;
  let esgotou = false;
  let limiteAtingido = false;
  let parou = false;
  const seqTotal = Number(await kvCmd(['GET', 'panel:cvimp:seq'])) || 0;
  for (let topo = seqTotal; topo >= 1 && !parou; topo -= loteSeq) {
    const base = Math.max(1, topo - loteSeq + 1);
    const seqs = [];
    for (let s = topo; s >= base; s--) seqs.push(s);
    const ids = await kvMGet(seqs.map((s) => `panel:cvimp:bycode:${codigoImpDaSeq(s)}`));
    const metaChaves = [];
    const ordem = [];
    ids.forEach((id, i) => { if (id) { metaChaves.push(COLECAO_IMPORTADOS.meta(id)); ordem.push(i); } });
    const brutas = metaChaves.length ? await kvMGet(metaChaves) : [];
    const metasPorSeq = new Map();
    brutas.forEach((bruta, j) => { const meta = parseJsonBruto(bruta, null); if (meta) metasPorSeq.set(ordem[j], meta); });
    for (let i = 0; i < seqs.length; i++) {
      const meta = metasPorSeq.get(i);
      if (!meta) continue;
      examinados++;
      if (await visita(meta) === 'parar') { parou = true; break; }
      if (examinados >= maxExaminados) { limiteAtingido = true; parou = true; break; }
    }
  }
  if (!parou) esgotou = true;
  return { examinados, esgotou, limiteAtingido };
}

// --- coleção QUARENTENA (trava de retorno de excluídos, item 23 do
// painel): mesma mecânica de pedaços das outras coleções, chaves
// próprias. O hash do conteúdo é indexado em panel:quar:byhash:<hash>
// -> id para a conferência da importação achar uma quarentena ABERTA
// do mesmo arquivo (não duplica a espera: o arquivo já aguardando a
// diretoria é apontado, não guardado de novo).
function chaveHashQuarentena(hash) {
  return `panel:quar:byhash:${hash}`;
}
async function salvarQuarentena(id, buf, meta) {
  const hash = buf && buf.length ? hashDoConteudo(buf) : '';
  const anterior = await lerMetaDaColecao(COLECAO_QUARENTENA, id);
  if (anterior && anterior.hashConteudo && anterior.hashConteudo !== hash) {
    const dono = await kvCmd(['GET', chaveHashQuarentena(anterior.hashConteudo)]);
    if (dono === String(id)) await kvCmd(['DEL', chaveHashQuarentena(anterior.hashConteudo)]);
  }
  const completo = await salvarNaColecao(COLECAO_QUARENTENA, id, buf || Buffer.alloc(0), { ...meta, hashConteudo: hash });
  if (hash) await kvCmd(['SET', chaveHashQuarentena(hash), String(id)]);
  return completo;
}
async function lerMetaQuarentena(id) {
  return lerMetaDaColecao(COLECAO_QUARENTENA, id);
}
async function lerArquivoQuarentena(id) {
  return lerArquivoDaColecao(COLECAO_QUARENTENA, id);
}
async function apagarQuarentena(id) {
  const meta = await lerMetaDaColecao(COLECAO_QUARENTENA, id);
  if (meta && meta.hashConteudo) {
    const dono = await kvCmd(['GET', chaveHashQuarentena(meta.hashConteudo)]);
    if (dono === String(id)) await kvCmd(['DEL', chaveHashQuarentena(meta.hashConteudo)]);
  }
  return apagarDaColecao(COLECAO_QUARENTENA, id);
}
async function listarMetasQuarentena() {
  return listarMetasDaColecao(COLECAO_QUARENTENA);
}
async function buscarQuarentenaPorHash(hash) {
  const h = String(hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return null;
  const id = await kvCmd(['GET', chaveHashQuarentena(h)]);
  if (!id) return null;
  return lerMetaDaColecao(COLECAO_QUARENTENA, id);
}
// --- coleção PENDENTES (Etapa 40): arquivo barrado aguardando
// correção do candidato — ver COLECAO_PENDENTES acima.
async function salvarCurriculoPendente(codigo, buf, meta) {
  return salvarNaColecao(COLECAO_PENDENTES, codigo, buf, meta);
}
async function lerMetaCurriculoPendente(codigo) {
  return lerMetaDaColecao(COLECAO_PENDENTES, codigo);
}
async function lerArquivoCurriculoPendente(codigo) {
  return lerArquivoDaColecao(COLECAO_PENDENTES, codigo);
}
async function apagarCurriculoPendente(codigo) {
  return apagarDaColecao(COLECAO_PENDENTES, codigo);
}
async function listarMetasPendentes() {
  return listarMetasDaColecao(COLECAO_PENDENTES);
}
function contadoresDeMetas(metas) {
  const c = { recebidos: metas.length, varridos: 0, verdes: 0, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0, banco: 0 };
  for (const m of metas) {
    const st = m.triagem && m.triagem.status;
    if (st === 'verde') c.verdes++;
    else if (st === 'amarelo') c.amarelos++;
    else if (st === 'orientar') c.orientar++;
    else if (st === 'foto') c.fotos++;
    else if (st === 'nao-lido') c.naoLidos++;
    if (m.caminho === 'banco') c.banco++;
  }
  c.varridos = c.verdes + c.amarelos + c.orientar + c.naoLidos;
  return c;
}
// Resumo público do currículo de um candidato (painel e área): sem o
// conteúdo do arquivo, só o selo e os metadados do envio.
function resumoPublico(meta) {
  if (!meta) return null;
  return {
    codigo: meta.codigo,
    nomeArquivo: meta.nomeArquivo || '',
    tipo: meta.tipo || '',
    tamanhoBytes: meta.tamanhoBytes || 0,
    paginas: meta.paginas || null,
    enviadoEm: meta.enviadoEm || meta.guardadoEm || '',
    caminho: meta.caminho || '',
    // FLUXO NOVO (22 dez 2026): os DOIS destinos do envio, quando houver
    // (caminhos: ['vaga','banco']) + a origem declarada da vaga.
    caminhos: Array.isArray(meta.caminhos) ? meta.caminhos : [],
    vagaTexto: meta.vagaTexto || '',
    origemVaga: meta.origemVaga || '',
    // Área da vaga (obrigatória desde 22 dez 2026, 10:37): o painel
    // mostra a vaga IDENTIFICADA pela área — inclusive área livre,
    // digitada fora da lista.
    areaVaga: meta.areaVaga || '',
    areaInteresse: meta.areaInteresse || '',
    status: meta.triagem ? meta.triagem.status : '',
    rotulo: meta.triagem ? meta.triagem.rotulo : '',
    faltantes: meta.triagem ? (meta.triagem.faltantes || []) : [],
    sensiveis: meta.triagem ? (meta.triagem.sensiveis || []) : [],
  };
}

// Contadores da pasta de IMPORTADOS: mesma semáforo da triagem, sem o
// contador "banco" (importado não tem caminho — não entrou pela ferramenta).
function contadoresDeImportados(metas) {
  const c = contadoresDeMetas(metas);
  return {
    importados: c.recebidos, varridos: c.varridos, verdes: c.verdes,
    amarelos: c.amarelos, orientar: c.orientar, fotos: c.fotos, naoLidos: c.naoLidos,
  };
}
// Resumo público de um currículo IMPORTADO: origem, quem importou e
// quando (responsabilidade registrada) + selo da triagem + dados
// extraídos para a busca. Sem o conteúdo do arquivo.
function resumoImportado(meta) {
  if (!meta) return null;
  const d = meta.dados || {};
  return {
    id: meta.id || '',
    codigo: meta.codigo || '',
    origem: 'importado',
    nomeArquivo: meta.nomeArquivo || '',
    tipo: meta.tipo || '',
    tamanhoBytes: meta.tamanhoBytes || 0,
    paginas: meta.paginas || null,
    importadoEm: meta.importadoEm || meta.guardadoEm || '',
    importadoPor: meta.importadoPor || null,
    lote: meta.lote || '',
    status: meta.triagem ? meta.triagem.status : '',
    rotulo: meta.triagem ? meta.triagem.rotulo : '',
    faltantes: meta.triagem ? (meta.triagem.faltantes || []) : [],
    sensiveis: meta.triagem ? (meta.triagem.sensiveis || []) : [],
    dados: {
      nome: d.nome || '', celular: d.celular || '', email: d.email || '',
      cep: d.cep || '', cidade: d.cidade || '', uf: d.uf || '', bairro: d.bairro || '',
    },
    // SCORE DO CANDIDATO (Missão 2): gravado na meta pelo painel;
    // null = ainda não calculado (a bolinha aparece quando o cartão
    // abrir ou o lote administrativo rodar). INTERNO do painel.
    scoreCandidato: (meta.score && typeof meta.score === 'object')
      ? { score: meta.score.score != null ? meta.score.score : null, explicacao: meta.score.explicacao || '', areaRef: meta.score.areaRef || '', resumoCurto: meta.score.resumoCurto || '', ultimasEmpresas: Array.isArray(meta.score.ultimasEmpresas) ? meta.score.ultimasEmpresas : [], empresasRecentes: Array.isArray(meta.score.empresasRecentes) ? meta.score.empresasRecentes : [], areasIndicadas: Array.isArray(meta.score.areasIndicadas) ? meta.score.areasIndicadas : [] }
      : null,
  };
}

// ------------------------------------------------- quem viu o IMPORTADO
// CONSULTA AUTOMÁTICA DO IMPORTADO (leva de 22 dez 2026): o importado
// não tem panel:cross (não é participante) — as aberturas do cartão
// completo dele ficam na PRÓPRIA meta, no campo visualizacoes: lista de
// {userId, nome, nomeFantasia, ts}, UMA entrada por abertura (abriu de
// novo, registra de novo), guardadas as 50 mais recentes. Só a meta é
// reescrita (o arquivo em pedaços não é tocado). O importado NÃO é
// avisado de nada: ele não entrou pela ferramenta.
const VISUALIZACOES_MAX = 50;
async function registrarVisualizacaoImportado(id, entrada) {
  const meta = await lerMetaDaColecao(COLECAO_IMPORTADOS, id);
  if (!meta) return null;
  const lista = Array.isArray(meta.visualizacoes) ? meta.visualizacoes : [];
  lista.push(entrada);
  meta.visualizacoes = lista.slice(-VISUALIZACOES_MAX);
  await kvSetJson(COLECAO_IMPORTADOS.meta(id), meta);
  return meta;
}
// Resumo do importado COM a lista de quem viu (mais recente primeiro) —
// usado só onde o cartão completo é exibido; as listas da pasta seguem
// com o resumo enxuto de sempre (resumoImportado).
function resumoImportadoComVistas(meta) {
  const r = resumoImportado(meta);
  if (!r) return null;
  const vistas = Array.isArray(meta.visualizacoes) ? meta.visualizacoes : [];
  // userId vai junto (a tela ignora o campo): é ele que deixa a API do
  // painel normalizar a grafia do nome de quem viu na exibição — ex.:
  // o Augusto gravado "luis" nos registros antigos (30 dez 2026).
  r.visualizacoes = vistas.slice().reverse().map((v) => ({
    userId: v.userId || '', nome: v.nome || '', nomeFantasia: v.nomeFantasia || '', ts: v.ts || '',
  }));
  return r;
}

// --------------------------------------- documentos da contratação (item 18)
// ABA "📄 Contratos para Assinar" (leva de 22 dez 2026): pasta segura de
// documentos POR CONTRATAÇÃO do participante — contrato assinado,
// termos, tabelas de comissão, modelos etc. MESMA mecânica de guarda
// dos currículos (pedaços base64 no KV, detecção de tipo pelos bytes),
// coleção PRÓPRIA, que nunca se mistura com os currículos:
//   panel:docmeta:<codigo>:<docId>   metadados do documento (JSON)
//   panel:docfile:<codigo>:<docId>:<n> pedaço n do arquivo (base64)
//   panel:doc:index:<codigo>         SET de docIds da contratação dele
//   panel:docmodelos                 SET de "<codigo>:<docId>" dos
//                                    documentos da categoria "Modelo de
//                                    contrato" (biblioteca de modelos,
//                                    visível a todo recrutador logado)
// Limites: os MESMOS 5 MB por arquivo dos currículos; páginas têm teto
// próprio e maior (MAX_PAGINAS_DOCUMENTO = 30): contrato de verdade tem
// bem mais que as 4 páginas de um currículo — aplicar o teto do
// currículo aqui recusaria justamente o documento que a aba guarda.
// A CATEGORIA é lista fechada conferida no painel (api/panel.js).
const MAX_PAGINAS_DOCUMENTO = 30;
const COLECAO_DOCUMENTOS = {
  meta: (id) => `panel:docmeta:${id}`,
  file: (id, n) => `panel:docfile:${id}:${n}`,
  index: 'panel:doc:index-global',
  campoId: 'chaveDoc',
};
const chaveDocumento = (codigo, docId) => `${String(codigo)}:${String(docId)}`;
function validarDocumento(buf, nomeArquivo = '') {
  const tipo = detectarTipo(buf, nomeArquivo);
  if (!tipo) return { ok: false, erro: 'formato' };
  if (!buf || buf.length > MAX_BYTES) return { ok: false, erro: 'tamanho', tipo };
  let paginas = null;
  if (tipo === 'pdf') paginas = contarPaginasPdf(buf);
  if (tipo === 'docx') paginas = paginasDocx(buf);
  if (paginas && paginas > MAX_PAGINAS_DOCUMENTO) return { ok: false, erro: 'paginas', tipo, paginas };
  return { ok: true, tipo, paginas, tamanhoBytes: buf ? buf.length : 0 };
}
async function salvarDocumentoContratacao(codigo, docId, buf, meta) {
  const chave = chaveDocumento(codigo, docId);
  const completo = await salvarNaColecao(COLECAO_DOCUMENTOS, chave, buf, {
    ...meta, codigo: String(codigo), docId: String(docId),
  });
  await kvCmd(['SADD', `panel:doc:index:${String(codigo)}`, String(docId)]);
  if (meta && meta.categoria === 'Modelo de contrato') {
    await kvCmd(['SADD', 'panel:docmodelos', chave]);
  }
  return completo;
}
async function lerMetaDocumento(codigo, docId) {
  return lerMetaDaColecao(COLECAO_DOCUMENTOS, chaveDocumento(codigo, docId));
}
async function lerArquivoDocumento(codigo, docId) {
  return lerArquivoDaColecao(COLECAO_DOCUMENTOS, chaveDocumento(codigo, docId));
}
async function apagarDocumentoContratacao(codigo, docId) {
  const meta = await lerMetaDocumento(codigo, docId);
  if (!meta) return false;
  await kvCmd(['SREM', `panel:doc:index:${String(codigo)}`, String(docId)]);
  await kvCmd(['SREM', 'panel:docmodelos', chaveDocumento(codigo, docId)]);
  return apagarDaColecao(COLECAO_DOCUMENTOS, chaveDocumento(codigo, docId));
}
async function listarDocumentosDoParticipante(codigo) {
  const ids = await kvCmd(['SMEMBERS', `panel:doc:index:${String(codigo)}`]);
  const metas = [];
  for (const docId of ids) {
    const meta = await lerMetaDocumento(codigo, docId);
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => String(b.guardadoEm || '').localeCompare(String(a.guardadoEm || '')));
  return metas;
}
async function listarMetasModelos() {
  const chaves = await kvCmd(['SMEMBERS', 'panel:docmodelos']);
  const metas = [];
  for (const chave of chaves) {
    const meta = await lerMetaDaColecao(COLECAO_DOCUMENTOS, chave);
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => String(b.guardadoEm || '').localeCompare(String(a.guardadoEm || '')));
  return metas;
}
// Exclusão DEFINITIVA do participante apaga também TODOS os documentos
// da contratação dele (arquivo + meta + índices) — nada de documento
// órfão apontando para quem não existe mais na base.
async function apagarDocumentosDoParticipante(codigo) {
  const metas = await listarDocumentosDoParticipante(codigo);
  let apagados = 0;
  for (const meta of metas) {
    if (await apagarDocumentoContratacao(codigo, meta.docId)) apagados++;
  }
  await kvCmd(['DEL', `panel:doc:index:${String(codigo)}`]);
  return apagados;
}
// Resumo público de um documento da contratação: sem o conteúdo do
// arquivo — nome, categoria, quem anexou e quando.
function resumoDocumento(meta) {
  if (!meta) return null;
  return {
    codigo: meta.codigo || '',
    docId: meta.docId || '',
    nomeArquivo: meta.nomeArquivo || '',
    categoria: meta.categoria || '',
    tipo: meta.tipo || '',
    tamanhoBytes: meta.tamanhoBytes || 0,
    paginas: meta.paginas || null,
    anexadoEm: meta.guardadoEm || '',
    anexadoPor: meta.anexadoPor || null,
  };
}

module.exports = {
  MAX_BYTES, MAX_PAGINAS, MAX_PAGINAS_DOCUMENTO, MIME, ROTULOS_STATUS,
  detectarTipo, contarPaginasPdf, paginasDocx,
  extrairTextoPdf, extrairTextoDocx, extrairTextoDoc,
  analisarTexto, triarCurriculo, extrairDados, triarCurriculoCompleto,
  textoLegivelBasico, extrairNomeDoTexto,
  extrairValorNascimento,
  avaliarIdadeDoArquivo, avaliarIdadeDoTexto,
  celularValidoDeTexto, celularesValidosDeTexto,
  salvarCurriculo, lerMetaCurriculo, lerArquivoCurriculo, apagarCurriculo,
  listarMetasCurriculos, contadoresDeMetas, resumoPublico,
  atualizarDadosCurriculo, atualizarExtracaoImportado, atualizarExtracaoRecebido, registrarConferenciaCurriculo, textoCompletoCurriculo, textoCompletoCurriculoImportado,
  atualizarScoreImportado,
  salvarCurriculoImportado, lerMetaCurriculoImportado, lerArquivoCurriculoImportado,
  apagarCurriculoImportado, listarMetasImportados, listarIdsImportadosPorCelular,
  listarImportadosPagina, contagemImportadosCache, kvMGet, varrerImportadosRecentes,
  buscarImportadoPorCodigo,
  hashDoConteudo, buscarImportadoPorHash, garantirIndiceHashImportados,
  salvarQuarentena, lerMetaQuarentena, lerArquivoQuarentena,
  apagarQuarentena, listarMetasQuarentena, buscarQuarentenaPorHash,
  motivosExcessoPessoais, tiposExcessoCandidato,
  salvarCurriculoPendente, lerMetaCurriculoPendente, lerArquivoCurriculoPendente,
  apagarCurriculoPendente, listarMetasPendentes,
  contadoresDeImportados, resumoImportado,
  registrarVisualizacaoImportado, resumoImportadoComVistas,
  validarDocumento, salvarDocumentoContratacao, lerMetaDocumento,
  lerArquivoDocumento, apagarDocumentoContratacao,
  listarDocumentosDoParticipante, listarMetasModelos,
  apagarDocumentosDoParticipante, resumoDocumento,
};
