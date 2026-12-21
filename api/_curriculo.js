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
//   WhatsApp (DDD + 9 dígitos), nascimento (data completa OU só o ano —
//   os dois valem), CEP, cidade e UF.
// - 🟢 VERDE = 7/7. 🟡 AMARELO = faltam 1–2 (lista quais).
// - 🟠 ORIENTAR O CANDIDATO = faltam 3+ OU o texto traz dado sensível
//   (CPF, RG ou endereço completo): é fila de orientação, NUNCA recusa.
// - 📷 FOTO (JPG/PNG) = aceita, cai em "foto — conferir à mão".
// - ❔ ILEGÍVEL = "não consegui ler — conferir" (nunca vira "bagunçado").
// - VERMELHO não existe na triagem: vermelho é SÓ o alerta do grupo.
// - NADA é recusado na entrada: o que entra é guardado; os únicos bloqueios
//   são os da própria spec (formato fora da lista, >4 páginas, >5 MB),
//   que são travas do sistema no ato do envio, com explicação na tela.

const zlib = require('zlib');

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

// ---------------------------------------------------------------- utilidades
const now = () => new Date().toISOString();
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
    return zipLer(buf, 'word/document.xml') ? 'docx' : null;
  }
  // Última chance: extensão conhecida (arquivos gerados por apps exóticos)
  const ext = String(nomeArquivo || '').toLowerCase().split('.').pop();
  if (['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'].includes(ext)) return ext === 'jpeg' ? 'jpg' : ext;
  return null;
}

// ---------------------------------------------------------------- ZIP (docx)
function zipLer(buf, nomeAlvo) {
  let eocd = -1;
  const inicio = Math.max(0, buf.length - 22 - 65536);
  for (let i = buf.length - 22; i >= inicio; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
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
    const nomeArq = buf.toString('utf8', off + 46, off + 46 + nomeLen);
    if (nomeArq === nomeAlvo) {
      const lNomeLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const dataOff = localOff + 30 + lNomeLen + lExtraLen;
      const comp = buf.subarray(dataOff, dataOff + tamComp);
      try {
        if (metodo === 0) return Buffer.from(comp);
        if (metodo === 8) return zlib.inflateRawSync(comp);
      } catch { return null; }
      return null;
    }
    off += 46 + nomeLen + extraLen + comentLen;
  }
  return null;
}
function decodificarEntidadesXml(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function extrairTextoDocx(buf) {
  const xmlBuf = zipLer(buf, 'word/document.xml');
  if (!xmlBuf) return '';
  let xml = xmlBuf.toString('utf8');
  xml = xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab[^>]*\/>/g, '\t').replace(/<[^>]+>/g, ' ');
  return decodificarEntidadesXml(xml).replace(/[ \t]+/g, ' ');
}
function paginasDocx(buf) {
  const app = zipLer(buf, 'docProps/app.xml');
  if (!app) return null;
  const m = app.toString('utf8').match(/<Pages>(\d+)<\/Pages>/);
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
function extrairTextoPdf(buf) {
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
function celularValidoDeTexto(texto) {
  const candidatos = String(texto || '').match(/\(?\d{2}\)?[\s.\-]?\d{4,5}[\s.\-]?\d{4}/g) || [];
  for (const c of candidatos) {
    let n = c.replace(/\D/g, '');
    if (n.length === 10 && '6789'.includes(n[2])) n = `${n.slice(0, 2)}9${n.slice(2)}`;
    if (n.length === 11 && DDDS.has(n.slice(0, 2)) && n[2] === '9' && !/^(\d)\1+$/.test(n.slice(2))) return n;
  }
  return null;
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
const CAMPOS_ROTULOS = {
  nome: 'nome completo', email: 'e-mail', whatsapp: 'WhatsApp/celular',
  nascimento: 'data ou ano de nascimento', cep: 'CEP', cidade: 'cidade', uf: 'estado (UF)',
};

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

  // 4) Nascimento: data completa com ano plausível, ano rotulado, ou idade.
  const anoAtual = new Date().getFullYear();
  const anoPlausivel = (a) => a >= 1935 && a <= anoAtual - 14;
  const mData = original.match(/\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\/((?:19|20)\d{2})\b/);
  if (mData && anoPlausivel(Number(mData[3]))) campos.nascimento = true;
  if (!campos.nascimento) {
    const rotulado = norm.match(/(nascimento|nasc\.?|data de nascimento|idade)[:\s]*(\d{4})/);
    if (rotulado && anoPlausivel(Number(rotulado[2]))) campos.nascimento = true;
  }
  if (!campos.nascimento) {
    const mIdade = norm.match(/\b(\d{2})\s*anos\b/);
    if (mIdade && Number(mIdade[1]) >= 14 && Number(mIdade[1]) <= 80) campos.nascimento = true;
  }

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
  const endereco = /(endereço|endereco)[:\s]+[^\n]{8,}/i.test(original)
    || /\b(rua|avenida|av\.|travessa|alameda|estrada|rodovia)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^,\n]{2,50},?\s*(n[ºo.]?\s*)?\d+/i.test(original);
  if (endereco) sensiveis.push('endereço completo');

  const faltantes = Object.keys(campos).filter((k) => !campos[k]);
  return { campos, faltantes, sensiveis };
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
    return { ok: true, ...base, triagem: { status: 'foto', rotulo: ROTULOS_STATUS.foto, faltantes: [], sensiveis: [], campos: null } };
  }
  let texto = '';
  try {
    if (tipo === 'pdf') texto = extrairTextoPdf(buf);
    else if (tipo === 'docx') texto = extrairTextoDocx(buf);
    else if (tipo === 'doc') texto = extrairTextoDoc(buf);
  } catch { texto = ''; }
  if (!texto || texto.replace(/\s/g, '').length < 30) {
    return { ok: true, ...base, triagem: { status: 'nao-lido', rotulo: ROTULOS_STATUS['nao-lido'], faltantes: [], sensiveis: [], campos: null } };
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
    },
  };
}

// ---------------------------------------------------------------- guarda/ler
async function salvarCurriculo(codigo, buf, meta) {
  const anterior = await kvGetJson(`panel:cvmeta:${codigo}`, null);
  if (anterior && anterior.pedacos) {
    for (let i = 0; i < anterior.pedacos; i++) await kvCmd(['DEL', `panel:cvfile:${codigo}:${i}`]);
  }
  const pedacos = Math.max(1, Math.ceil(buf.length / PEDACO_BYTES));
  for (let i = 0; i < pedacos; i++) {
    const parte = buf.subarray(i * PEDACO_BYTES, (i + 1) * PEDACO_BYTES);
    await kvCmd(['SET', `panel:cvfile:${codigo}:${i}`, parte.toString('base64')]);
  }
  const completo = { ...meta, codigo: String(codigo), pedacos, guardadoEm: now() };
  await kvSetJson(`panel:cvmeta:${codigo}`, completo);
  await kvCmd(['SADD', 'panel:cv:index', String(codigo)]);
  return completo;
}
async function lerMetaCurriculo(codigo) {
  return kvGetJson(`panel:cvmeta:${codigo}`, null);
}
async function lerArquivoCurriculo(codigo) {
  const meta = await lerMetaCurriculo(codigo);
  if (!meta) return null;
  const partes = [];
  for (let i = 0; i < (meta.pedacos || 0); i++) {
    const b64 = await kvCmd(['GET', `panel:cvfile:${codigo}:${i}`]);
    if (b64 == null) return null; // arquivo incompleto: trata como ausente
    partes.push(Buffer.from(b64, 'base64'));
  }
  return { meta, buffer: Buffer.concat(partes) };
}
async function apagarCurriculo(codigo) {
  const meta = await lerMetaCurriculo(codigo);
  if (meta && meta.pedacos) {
    for (let i = 0; i < meta.pedacos; i++) await kvCmd(['DEL', `panel:cvfile:${codigo}:${i}`]);
  }
  await kvCmd(['DEL', `panel:cvmeta:${codigo}`]);
  await kvCmd(['SREM', 'panel:cv:index', String(codigo)]);
  return Boolean(meta);
}
async function listarMetasCurriculos() {
  const codigos = await kvCmd(['SMEMBERS', 'panel:cv:index']);
  const metas = [];
  for (const codigo of codigos) {
    const meta = await lerMetaCurriculo(codigo);
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => String(b.guardadoEm || '').localeCompare(String(a.guardadoEm || '')));
  return metas;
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
    vagaTexto: meta.vagaTexto || '',
    areaInteresse: meta.areaInteresse || '',
    status: meta.triagem ? meta.triagem.status : '',
    rotulo: meta.triagem ? meta.triagem.rotulo : '',
    faltantes: meta.triagem ? (meta.triagem.faltantes || []) : [],
    sensiveis: meta.triagem ? (meta.triagem.sensiveis || []) : [],
  };
}

module.exports = {
  MAX_BYTES, MAX_PAGINAS, MIME, ROTULOS_STATUS,
  detectarTipo, contarPaginasPdf, paginasDocx,
  extrairTextoPdf, extrairTextoDocx, extrairTextoDoc,
  analisarTexto, triarCurriculo,
  salvarCurriculo, lerMetaCurriculo, lerArquivoCurriculo, apagarCurriculo,
  listarMetasCurriculos, contadoresDeMetas, resumoPublico,
};
