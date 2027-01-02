// Teste do NÃO-CACHE DOS HTML — FOLLOW-UP DA ETAPA 85 (29 dez 2026, 23:11).
// A Etapa 85 corrigiu o botão Instalar (candidato 1.9 / painel 85.0) e o
// HTML do ar conferiu byte a byte — mas o Augusto testou no iPhone DELE e
// disse "tá do mesmo jeito": o aparelho dele estava preso numa CÓPIA VELHA
// da página (anterior à autoatualização, com o handler velho), porque o
// vercel.json NÃO tinha NENHUMA regra de Cache-Control e valia o padrão da
// Vercel ("public, max-age=0, must-revalidate"), que o Safari do iPhone
// contorna ao restaurar aba/atalho guardado. Este teste trava o remédio:
// TODA página HTML do candidato e do painel tem regra explícita
// "Cache-Control: no-store, no-cache, must-revalidate" no vercel.json —
// nenhum celular fica preso em cópia velha de novo. Os JSON de versão e
// os assets NÃO ganham no-store (mantêm o comportamento atual).
// Rode: node test/teste-cache-html.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(aqui, '..');
let pass = 0, fail = 0;
const ok = (c, nome, extra = '') => { if (c) { pass++; console.log('PASS', nome); } else { fail++; console.log('FAIL', nome, extra); } };

const cfg = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
const regras = cfg.headers || [];
function cacheDe(source) {
  let valor = null;
  for (const r of regras) {
    if (r.source !== source) continue;
    for (const h of r.headers || []) if (String(h.key).toLowerCase() === 'cache-control') valor = h.value;
  }
  return valor;
}
const ehNoStore = (v) => !!v && /no-store/.test(v) && /no-cache/.test(v) && /must-revalidate/.test(v);

const PAGINAS = [
  '/',
  '/desafios/', '/desafios/index.html', '/desafios/profissoes.html',
  '/desafios/olho-vivo.html', '/desafios/mente-magica.html',
  '/participante/', '/participante/index.html', '/participante/bloco-desafio.html',
  '/painel/', '/painel/index.html', '/painel1', '/painel1/', '/painel1/index.html',
  '/tutorial/', '/tutorial/index.html',
  '/atualizacoes/', '/atualizacoes/index.html',
];
for (const p of PAGINAS) ok(ehNoStore(cacheDe(p)), 'no-store: ' + p, 'veio: ' + cacheDe(p));

// JSON de versão e assets fora do no-store (comportamento atual preservado)
for (const p of ['/versao-candidato.json', '/painel/versao.json', '/desafios/manifest.webmanifest', '/tutorial/tutorial.mp4']) {
  ok(!ehNoStore(cacheDe(p)), 'sem no-store (mantém atual): ' + p, 'veio: ' + cacheDe(p));
}

// A regra genérica de segurança continua existindo
ok(regras.some((r) => r.source === '/(.*)' && (r.headers || []).some((h) => h.key === 'X-Content-Type-Options')),
  'regra genérica /(.*) com nosniff preservada');
// Redirects e rewrites intactos
ok(!(cfg.redirects || []).some((r) => r.source === '/'), 'Etapa 110: raiz SEM redirect (a home nova mora na raiz)');
ok(!(cfg.redirects || []).some((r) => ['/desafios', '/desafios/', '/desafios/index.html'].includes(r.source)), 'Etapa 111: endereços antigos do candidato SEM redirect');
ok(['/desafios', '/desafios/', '/desafios/index.html'].every((s) => (cfg.rewrites || []).some((r) => r.source === s && r.destination === '/index.html')), 'Etapa 111: /desafios, /desafios/ e /desafios/index.html reescrevem pra home nova (/index.html)');
ok(ehNoStore(cacheDe('/sw.js')), 'Etapa 111: /sw.js com no-store (o worker novo chega na hora)', 'veio: ' + cacheDe('/sw.js'));
ok((cfg.redirects || []).some((r) => r.source === '/previa-nova-home/:path*' && r.destination === '/'), 'Etapa 110: prévia aposentada redireciona pra raiz');
ok((cfg.rewrites || []).filter((r) => r.source.startsWith('/painel1')).length === 3, 'rewrites do /painel1 intactos');

console.log(`\nTOTAL: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
