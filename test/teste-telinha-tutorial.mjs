// Teste da TELINHA DO TUTORIAL — FORA DO AR (28 dez 2026).
// A Etapa 65 (26 dez 2026) pôs no ar a página /tutorial/ com o vídeo
// "como enviar currículo" (2min03). Em 28 dez 2026 o Augusto mandou
// TIRAR O TUTORIAL EM VÍDEO DO AR: o fluxo de validação vai mudar
// (projeto Acesso Fácil) e o tutorial atual ensina o caminho antigo.
// O teste trava o estado novo:
//   1. Os arquivos seguem GUARDADOS no projeto (index.html,
//      tutorial.mp4 H.264+AAC ~2min03 e poster.jpg) — nada apagado,
//      pra republicar quando o novo fluxo entrar.
//   2. A página NÃO tem mais player: sem <video>, sem source pro
//      tutorial.mp4, sem poster, sem o selo do vídeo.
//   3. No lugar do vídeo, o aviso curto e neutro dele:
//      "Tutorial em atualização — volta já."
//   4. O resto da telinha fica: cabeçalho da marca, aviso do
//      WhatsApp, botão ENVIAR, botão ACOMPANHAR, botão VOLTAR e
//      rodapé — na ordem e com os destinos oficiais de sempre.
//   5. Linguagem: texto visível sem os proibidos de sempre e sem
//      menção ao produto de treino.
//   6. Servida por HTTP local: /tutorial/ responde 200 text/html
//      (e o corpo não tem player); o arquivo do vídeo segue servido
//      (guardado, só não é mais exibido nem linkado na página).
//   7. No navegador (320/360/390/1280/1440): sem rolagem horizontal,
//      aviso visível, botões com alvos >= 44px, nenhum <video> no DOM.
//   8. Repasse de origem: abrindo com ?origem=X&vaga=Y, os três
//      botões carregam os parâmetros; sem parâmetro, hrefs padrão.
// Rode: node test/teste-telinha-tutorial.mjs
import puppeteer from '/home/hatch/workspace/tools/browser-shots/node_modules/puppeteer/lib/puppeteer/puppeteer.js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
const DIR = path.join(RAIZ, 'tutorial');
const ARQ = path.join(DIR, 'index.html');
const html = fs.readFileSync(ARQ, 'utf8');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };
const conta = (s, t) => s.split(t).length - 1;

// ---------- 1) arquivos guardados (nada apagado) ----------
ok(fs.existsSync(ARQ), 'T1: tutorial/index.html existe');
const mp4 = path.join(DIR, 'tutorial.mp4');
ok(fs.existsSync(mp4), 'T2: tutorial/tutorial.mp4 GUARDADO (fora do ar, não apagado)');
ok(fs.existsSync(path.join(DIR, 'poster.jpg')), 'T3: tutorial/poster.jpg GUARDADO');
let probe = '', dur = 0;
try {
  probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-show_entries', 'stream=codec_name', '-of', 'json', mp4], { encoding: 'utf8' });
  dur = parseFloat(JSON.parse(probe).format.duration);
} catch (e) { /* falha abaixo */ }
ok(/h264/.test(probe) && /aac/.test(probe), 'T4: vídeo guardado é o mesmo (H.264 + AAC)', probe.replace(/\s+/g, ' ').slice(0, 120));
ok(dur > 115 && dur < 132, 'T5: duração do guardado segue ~2min03', String(dur));

// ---------- 2) player FORA da página ----------
ok(!/<video[\s>]/i.test(html), 'T6: nenhum <video> na página');
ok(!html.includes('tutorial.mp4'), 'T7: nenhuma referência ao arquivo do vídeo');
ok(!html.includes('poster.jpg'), 'T8: nenhuma referência ao poster');
ok(!html.includes('id="videoTutorial"'), 'T9: id do player antigo sumiu');
ok(!html.includes('TUTORIAL · 2min03'), 'T10: selo do vídeo sumiu');
ok(!/Assista ao vídeo/i.test(html), 'T11: convite pra assistir sumiu');

// ---------- 3) o aviso neutro ----------
ok(html.includes('Tutorial em atualização — volta já.'), 'T12: aviso "Tutorial em atualização — volta já." presente');

// ---------- 4) o resto da telinha, na ordem ----------
const marcadores = [
  'CHANCE NA VAGA', 'em parceria com a LA Brasil',
  'Tutorial em atualização — volta já.',
  'NÃO envie seu currículo pelo WhatsApp',
  'id="btnEnviar"', 'ENVIAR MEU CURRÍCULO AGORA',
  'id="btnAcompanhar"', 'ACOMPANHAR MINHA CANDIDATURA',
  'id="btnVoltar"', 'Voltar ao painel principal',
  '100% gratuito · Chance na Vaga, em parceria com a LA Brasil',
];
let pos = -1, ordemOk = true;
for (const m of marcadores) {
  const i = html.indexOf(m);
  if (i < 0 || i < pos) { ordemOk = false; console.log('  fora de ordem/ausente:', m); }
  pos = Math.max(pos, i);
}
ok(ordemOk, 'T13: marcadores da telinha (sem o vídeo), na ordem');
ok(conta(html, 'class="btn ') === 3, 'T14: exatamente 3 botões');
ok(html.includes('href="https://desafios.chancenavaga.com.br/desafios/profissoes.html">📄 ENVIAR'), 'T15: ENVIAR -> página de envio oficial');
ok(html.includes('href="https://desafios.chancenavaga.com.br/participante/">📍'), 'T16: ACOMPANHAR -> Área do Participante');
ok(conta(html, 'href="https://desafios.chancenavaga.com.br/desafios/profissoes.html"') === 2, 'T17: VOLTAR -> página principal da ferramenta');

// ---------- 5) linguagem (texto visível) ----------
const visivel = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
ok(!/jogos?|jogar|prioridade|fila/i.test(visivel), 'T18: sem proibidos no texto visível');
ok(!/desafio/i.test(visivel), 'T19: sem menção ao produto de treino no texto visível');
ok(!/garantimos|garantia de emprego|emprego garantido/i.test(visivel), 'T20: sem promessa de emprego');

// ---------- 6) servida por HTTP local ----------
const MIME = { '.html': 'text/html', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const arq = path.join(RAIZ, p);
  if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); res.end(); return; }
  const total = fs.statSync(arq).size;
  const range = req.headers.range;
  if (range && MIME[path.extname(arq)] === 'video/mp4') {
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    const ini = parseInt(m[1], 10);
    const fim = m[2] ? parseInt(m[2], 10) : total - 1;
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${ini}-${fim}/${total}`, 'Accept-Ranges': 'bytes', 'Content-Length': fim - ini + 1 });
    fs.createReadStream(arq, { start: ini, end: fim }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream', 'Content-Length': total, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(arq).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const get = async (u, headers = {}) => {
  const r = await fetch(u, { headers });
  const buf = await r.arrayBuffer();
  return { status: r.status, type: r.headers.get('content-type') || '', len: buf.byteLength, texto: Buffer.from(buf).toString('utf8') };
};
const pg = await get(base + '/tutorial/');
ok(pg.status === 200 && pg.type.includes('text/html'), 'T21: /tutorial/ responde 200 text/html', `${pg.status} ${pg.type}`);
ok(!pg.texto.includes('<video') && !pg.texto.includes('tutorial.mp4'), 'T22: o corpo servido não tem player nem referência ao vídeo');
ok(pg.texto.includes('Tutorial em atualização — volta já.'), 'T23: o corpo servido tem o aviso neutro');
const vd = await get(base + '/tutorial/tutorial.mp4');
ok(vd.status === 200 && vd.type.includes('video/mp4') && vd.len === fs.statSync(mp4).size, 'T24: o ARQUIVO do vídeo segue guardado e íntegro no projeto', `${vd.status} ${vd.type} ${vd.len}`);

// ---------- 7+8) navegador ----------
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
for (const largura of [320, 360, 390, 1280, 1440]) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: 844 });
  await page.goto(base + '/tutorial/', { waitUntil: 'networkidle0' });
  const m = await page.evaluate(() => {
    const b = document.getElementById('btnEnviar');
    const bb = b.getBoundingClientRect();
    const corpo = document.body.innerText;
    return {
      rolX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      videos: document.querySelectorAll('video').length,
      avisoVisivel: corpo.includes('Tutorial em atualização — volta já.'),
      btnAltura: bb.height,
    };
  });
  ok(m.rolX <= 0, `T25-${largura}: sem rolagem horizontal`, `excesso=${m.rolX}`);
  ok(m.videos === 0, `T26-${largura}: nenhum <video> no DOM`);
  ok(m.avisoVisivel, `T27-${largura}: aviso de atualização visível`);
  ok(m.btnAltura >= 44, `T28-${largura}: botão ENVIAR com alvo >= 44px`, String(m.btnAltura));
  await page.close();
}
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(base + '/tutorial/?origem=whatsapp&vaga=abc123', { waitUntil: 'networkidle0' });
  const hrefs = await page.evaluate(() => ['btnEnviar', 'btnAcompanhar', 'btnVoltar'].map((id) => document.getElementById(id).href));
  ok(hrefs.every((h) => h.includes('origem=whatsapp') && h.includes('vaga=abc123')), 'T29: origem e vaga repassados pros 3 botões', hrefs.join(' | '));
  await page.goto(base + '/tutorial/', { waitUntil: 'networkidle0' });
  const limpos = await page.evaluate(() => ['btnEnviar', 'btnAcompanhar', 'btnVoltar'].map((id) => document.getElementById(id).getAttribute('href')));
  ok(limpos.every((h) => !h.includes('?')), 'T30: sem parâmetro, hrefs padrão intactos', limpos.join(' | '));
  await page.close();
}
await browser.close();
server.close();

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
