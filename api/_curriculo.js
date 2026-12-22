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
// TODOS os celulares válidos do texto (Augusto, 22 dez 2026,
// 08:45): tem currículo com 2–3 números — a conferência compara o
// número da pessoa contra TODOS eles; batendo com QUALQUER um, está
// certo (ela escolhe um como número de acesso).
function celularesValidosDeTexto(texto) {
  const t = String(texto || '');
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

// Extração de texto por tipo de arquivo (usada pela triagem e, para os
// importados, também pela extração de dados para busca).
function extrairTextoDoArquivo(buf, tipo) {
  if (tipo === 'pdf') return extrairTextoPdf(buf);
  if (tipo === 'docx') return extrairTextoDocx(buf);
  if (tipo === 'doc') return extrairTextoDoc(buf);
  return '';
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
  try { texto = extrairTextoDoArquivo(buf, tipo); } catch { texto = ''; }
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

// ------------------------------------------------- extração de dados (busca)
// Para os IMPORTADOS não há registro de participante: nome/celular/e-mail/
// CEP/cidade/UF saem do PRÓPRIO texto do currículo (mesmos padrões da
// análise de presença acima), para a busca futura na pasta de importados.
// É extração de melhor esforço: o que não se acha fica '' — a triagem
// (presença/formato) continua sendo a fonte do semáforo.
function nomeDoNomeArquivo(nomeArquivo) {
  const base = String(nomeArquivo || '').replace(/\.[a-z0-9]+$/i, '');
  const limpo = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const palavras = limpo.split(' ').filter((p) => /^[A-Za-zÀ-ÿ'.]{2,}$/.test(p));
  return palavras.length >= 2 ? limpo : '';
}
function extrairDados(texto, nomeArquivo) {
  const original = String(texto || '');
  const dados = { nome: '', celular: '', celularSemDdd: '', celulares: [], celularesSemDdd: [], email: '', cep: '', cidade: '', uf: '' };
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
  const ufAlt = UFS.join('|');
  const mCidadeUf = original.match(new RegExp(`([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\wáéíóúâêôãõç'.]*(?:\\s+(?:de|da|do|das|dos)\\s+|\\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ]?[\\wáéíóúâêôãõç'.]*)\\s*[-–/|]\\s*(${ufAlt})\\b`));
  if (mCidadeUf) { dados.cidade = mCidadeUf[1].trim(); dados.uf = mCidadeUf[2].toUpperCase(); }
  if (!dados.uf) {
    const mUf = original.match(new RegExp(`\\b(estado|uf)[:\\s]+(${ufAlt})\\b`, 'i'));
    if (mUf) dados.uf = mUf[2].toUpperCase();
  }
  if (!dados.cidade) {
    const mRot = original.match(/\b(cidade|localidade)[:\s]+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'.]+){0,3})/i);
    if (mRot) dados.cidade = mRot[2].trim();
  }
  // Nome: a primeira sequência de palavras capitalizadas no começo do
  // texto (o nome costuma abrir o currículo), pulando um eventual título
  // "Currículo/Curriculum Vitae". Sem texto (foto), vale o nome do arquivo.
  const inicio = original.replace(/^\s+/, '').replace(/^(curr[ií]culo|curriculum\s+vitae)\b[:\s-]*/i, '');
  const mNome = inicio.slice(0, 300).match(/^([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+(?:de|da|do|das|dos)\s+|\s+)[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+){0,2})/);
  if (mNome) dados.nome = mNome[1].trim();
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
  const legivel = texto && texto.replace(/\s/g, '').length >= 30;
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
  const ids = await kvCmd(['SMEMBERS', col.index]);
  const metas = [];
  for (const id of ids) {
    const meta = await lerMetaDaColecao(col, id);
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => String(b.guardadoEm || '').localeCompare(String(a.guardadoEm || '')));
  return metas;
}

// --- coleção RECEBIDOS (currículo enviado pelo candidato na ferramenta)
async function salvarCurriculo(codigo, buf, meta) {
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
      cep: d.cep || '', cidade: d.cidade || '', uf: d.uf || '',
    },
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
  r.visualizacoes = vistas.slice().reverse().map((v) => ({
    nome: v.nome || '', nomeFantasia: v.nomeFantasia || '', ts: v.ts || '',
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
  celularValidoDeTexto, celularesValidosDeTexto,
  salvarCurriculo, lerMetaCurriculo, lerArquivoCurriculo, apagarCurriculo,
  listarMetasCurriculos, contadoresDeMetas, resumoPublico,
  atualizarDadosCurriculo, registrarConferenciaCurriculo, textoCompletoCurriculo, textoCompletoCurriculoImportado,
  salvarCurriculoImportado, lerMetaCurriculoImportado, lerArquivoCurriculoImportado,
  apagarCurriculoImportado, listarMetasImportados, listarIdsImportadosPorCelular,
  buscarImportadoPorCodigo,
  hashDoConteudo, buscarImportadoPorHash, garantirIndiceHashImportados,
  salvarQuarentena, lerMetaQuarentena, lerArquivoQuarentena,
  apagarQuarentena, listarMetasQuarentena, buscarQuarentenaPorHash,
  contadoresDeImportados, resumoImportado,
  registrarVisualizacaoImportado, resumoImportadoComVistas,
  validarDocumento, salvarDocumentoContratacao, lerMetaDocumento,
  lerArquivoDocumento, apagarDocumentoContratacao,
  listarDocumentosDoParticipante, listarMetasModelos,
  apagarDocumentosDoParticipante, resumoDocumento,
};
