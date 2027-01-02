/* Service worker da RAIZ — ETAPA 111 (02 jan 2027).
   Nasceu do caso real do Augusto: ele abriu a ferramenta pelo
   ícone/aba guardados no iPhone e viu a home ANTIGA — o aparelho
   restaura a página salva sem navegar, e nenhuma regra de cache
   do servidor alcança uma página que nunca volta à rede.
   O papel DESTE worker é simples e estreito:
   - install: skipWaiting (assume na hora, sem esperar aba fechar);
   - activate: APAGA TODOS os caches guardados neste domínio
     (qualquer cópia velha some) e assume as páginas abertas
     (clients.claim);
   - fetch: SÓ intercepta NAVEGAÇÕES (mode 'navigate') das
     páginas do CANDIDATO, em rede-primeiro: tenta a rede, guarda
     a cópia fresca e devolve; se a rede falhar, devolve a última
     cópia guardada daquela página. Qualquer outra requisição —
     PAINEL, API, arquivos, imagens — NÃO é tocada: passa direto
     pelo caminho normal do navegador, como se o worker não
     existisse. Nada de dado pessoal passa por aqui: só o HTML
     público das páginas do candidato. */
var CACHE_HTML = 'candidato-html-v1';
var PAGINAS_CANDIDATO = [
  '/', '/index.html', '/vagas.html', '/ajuda.html',
  '/desafios/', '/desafios/index.html',
  '/participante/', '/participante/index.html',
  '/tutorial/', '/tutorial/index.html',
  '/atualizacoes/', '/atualizacoes/index.html',
];

function ehPaginaCandidato(url) {
  if (PAGINAS_CANDIDATO.indexOf(url.pathname) >= 0) return true;
  // as telas dos desafios (profissoes/olho-vivo/mente-magica e futuras)
  return /^\/desafios\/[^/]+\.html$/.test(url.pathname);
}

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (evento) {
  evento.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(nomes.map(function (nome) { return caches.delete(nome); }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (evento) {
  var req = evento.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (!ehPaginaCandidato(url)) return; // painel/API/etc.: não toca
  evento.respondWith(
    fetch(req).then(function (resp) {
      if (resp && resp.ok) {
        var copia = resp.clone();
        caches.open(CACHE_HTML).then(function (cache) {
          // guarda pela URL LIMPA (sem ?atualizacao= etc.)
          var limpa = new Request(url.origin + url.pathname);
          cache.put(limpa, copia).catch(function () {});
        }).catch(function () {});
      }
      return resp;
    }).catch(function () {
      // sem rede: última cópia guardada da página (ou da raiz)
      return caches.match(req, { ignoreSearch: true }).then(function (m) {
        if (m) return m;
        return caches.match('/').then(function (raiz) {
          if (raiz) return raiz;
          return new Response('Sem conexão no momento. Tente de novo em instantes.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        });
      });
    })
  );
});
