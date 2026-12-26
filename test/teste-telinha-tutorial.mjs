// Teste da TELINHA DO TUTORIAL — ETAPA 65 (26 dez 2026).
// Prévia aprovada pelo Augusto às 16:18 ("Aprovada — implanta a
// telinha no endereço oficial", Space previa-telinha-do-tutorial-video-enviar).
// A telinha é a página NOVA /tutorial/ : o link que vai na saudação do
// WhatsApp. A pessoa assiste ao tutorial interno (2min03) e já toca no
// botão gigante de enviar — sem sair do caminho. O teste trava:
//   1. Os arquivos existem: tutorial/index.html, tutorial/tutorial.mp4
//      (MP4 H.264 + AAC, ~2min03) e tutorial/poster.jpg.
//   2. A estrutura aprovada, na ordem: cabeçalho da marca, boas-vindas,
//      vídeo, aviso do WhatsApp, botão ENVIAR, botão ACOMPANHAR, voltar,
//      rodapé — com os textos exatos da prévia aprovada.
//   3. O <video> é o player certo: controls, playsinline,
//      preload="metadata", poster e source /tutorial/tutorial.mp4.
//   4. Os botões apontam pros destinos oficiais certos.
//   5. Linguagem: texto VISÍVEL sem os proibidos de sempre e sem
//      menção ao produto de treino (a telinha é só tutorial + enviar).
//   6. Servida por HTTP local (roteamento igual ao do ar): /tutorial/
//      responde 200 text/html, o vídeo responde 200 video/mp4 e
//      aceita Range (206), o poster responde 200 image/jpeg.
//   7. No navegador (320/360/390/1280/1440): sem rolagem horizontal,
//      vídeo e botão gigante visíveis, alvos de toque >= 44px.
//   8. Repasse de origem: abrindo com ?origem=X&vaga=Y, os três botões
//      carregam os parâmetros; sem parâmetro, os hrefs ficam padrão.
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

// ---------- 1) arquivos ----------
ok(fs.existsSync(ARQ), 'T1: tutorial/index.html existe');
const mp4 = path.join(DIR, 'tutorial.mp4');
ok(fs.existsSync(mp4), 'T2: tutorial/tutorial.mp4 existe');
ok(fs.existsSync(path.join(DIR, 'poster.jpg')), 'T3: tutorial/poster.jpg existe');
let probe = '', dur = 0;
try {
  probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-show_entries', 'stream=codec_name', '-of', 'json', mp4], { encoding: 'utf8' });
  dur = parseFloat(JSON.parse(probe).format.duration);
} catch (e) { /* falha abaixo */ }
ok(/h264/.test(probe) && /aac/.test(probe), 'T4: vídeo é H.264 + AAC', probe.replace(/\s+/g, ' ').slice(0, 120));
ok(dur > 115 && dur < 132, 'T5: duração ~2min03', String(dur));
ok(fs.statSync(mp4).size < 4 * 1024 * 1024, 'T6: vídeo leve pra web (< 4 MB)', String(fs.statSync(mp4).size));

// ---------- 2) estrutura aprovada, na ordem ----------
const marcadores = [
  'CHANCE NA VAGA', 'em parceria com a LA Brasil', 'Seja bem-vindo!',
  'id="videoTutorial"', 'NÃO envie seu currículo pelo WhatsApp',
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
ok(ordemOk, 'T7: os 12 marcadores da prévia aprovada, na ordem');
ok(conta(html, 'class="btn ') === 3, 'T8: exatamente 3 botões');

// ---------- 3) o player ----------
ok(/<video[^>]*controls/.test(html), 'T9: video com controls');
ok(/<video[^>]*playsinline/.test(html), 'T10: video com playsinline');
ok(/<video[^>]*preload="metadata"/.test(html), 'T11: preload metadata');
ok(/<video[^>]*poster="\/tutorial\/poster\.jpg"/.test(html), 'T12: poster da telinha');
ok(html.includes('<source src="/tutorial/tutorial.mp4" type="video/mp4"'), 'T13: source aponta pro tutorial.mp4');

// ---------- 4) destinos ----------
ok(html.includes('href="https://desafios.chancenavaga.com.br/desafios/profissoes.html">📄 ENVIAR'), 'T14: ENVIAR -> página de envio oficial');
ok(html.includes('href="https://desafios.chancenavaga.com.br/participante/">📍'), 'T15: ACOMPANHAR -> Área do Participante');
ok(conta(html, 'href="https://desafios.chancenavaga.com.br/desafios/profissoes.html"') === 2, 'T16: VOLTAR -> página principal da ferramenta');

// ---------- 5) linguagem (texto visível) ----------
const visivel = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
ok(!/jogos?|jogar|prioridade|fila/i.test(visivel), 'T17: sem proibidos no texto visível');
ok(!/desafio/i.test(visivel), 'T18: sem menção ao produto de treino no texto visível');
ok(!/garantimos|garantia de emprego|emprego garantido/i.test(visivel), 'T19: sem promessa de emprego');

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
  return { status: r.status, type: r.headers.get('content-type') || '', len: (await r.arrayBuffer()).byteLength };
};
const pg = await get(base + '/tutorial/');
ok(pg.status === 200 && pg.type.includes('text/html'), 'T20: /tutorial/ responde 200 text/html', `${pg.status} ${pg.type}`);
const vd = await get(base + '/tutorial/tutorial.mp4');
ok(vd.status === 200 && vd.type.includes('video/mp4') && vd.len === fs.statSync(mp4).size, 'T21: vídeo responde 200 video/mp4 inteiro', `${vd.status} ${vd.type} ${vd.len}`);
const rg = await fetch(base + '/tutorial/tutorial.mp4', { headers: { Range: 'bytes=0-1023' } });
ok(rg.status === 206 && (rg.headers.get('content-range') || '').startsWith('bytes 0-1023/'), 'T22: vídeo aceita Range (206)', `${rg.status} ${rg.headers.get('content-range')}`);
await rg.arrayBuffer();
const pt = await get(base + '/tutorial/poster.jpg');
ok(pt.status === 200 && pt.type.includes('image/jpeg'), 'T23: poster responde 200 image/jpeg', `${pt.status} ${pt.type}`);

// ---------- 7+8) navegador ----------
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
for (const largura of [320, 360, 390, 1280, 1440]) {
  const page = await browser.newPage();
  await page.setViewport({ width: largura, height: 844 });
  await page.goto(base + '/tutorial/', { waitUntil: 'networkidle0' });
  const m = await page.evaluate(() => {
    const v = document.getElementById('videoTutorial');
    const b = document.getElementById('btnEnviar');
    const vb = v.getBoundingClientRect(), bb = b.getBoundingClientRect();
    return {
      rolX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      videoVisivel: vb.width > 200 && vb.height > 200,
      btnAltura: bb.height,
      btnHref: b.getAttribute('href'),
      titulo: document.title,
    };
  });
  ok(m.rolX <= 0, `T24-${largura}: sem rolagem horizontal`, `excesso=${m.rolX}`);
  ok(m.videoVisivel, `T25-${largura}: player visível e grande`);
  ok(m.btnAltura >= 44, `T26-${largura}: botão ENVIAR com alvo >= 44px`, String(m.btnAltura));
  await page.close();
}
{
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(base + '/tutorial/?origem=whatsapp&vaga=abc123', { waitUntil: 'networkidle0' });
  const hrefs = await page.evaluate(() => ['btnEnviar', 'btnAcompanhar', 'btnVoltar'].map((id) => document.getElementById(id).href));
  ok(hrefs.every((h) => h.includes('origem=whatsapp') && h.includes('vaga=abc123')), 'T27: origem e vaga repassados pros 3 botões', hrefs.join(' | '));
  await page.goto(base + '/tutorial/', { waitUntil: 'networkidle0' });
  const limpos = await page.evaluate(() => ['btnEnviar', 'btnAcompanhar', 'btnVoltar'].map((id) => document.getElementById(id).getAttribute('href')));
  ok(limpos.every((h) => !h.includes('?')), 'T28: sem parâmetro, hrefs padrão intactos', limpos.join(' | '));
  const pronto = await page.evaluate(() => { const v = document.getElementById('videoTutorial'); return v.readyState >= 1 && v.videoWidth === 540; });
  ok(pronto, 'T29: o vídeo carrega de verdade no navegador (metadata 540px)');
  await page.close();
}
await browser.close();
server.close();

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
