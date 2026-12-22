// Teste LOCAL da MELHORIA DO MAPA da busca por CEP (pedido do Augusto
// em 21 dez 2026, 23:22, depois de testar e aprovar o mapa):
// 1) VISÃO DE SATÉLITE: camada gratuita Esri World Imagery (tiles
//    abertos da Esri, sem chave) + controle de camadas simples e
//    GRANDE — "🗺️ Mapa" × "🛰️ Satélite" — alternando sem perder
//    pinos nem o círculo do raio. NUNCA Google Maps (chave paga).
// 2) ZOOM SUAVE: ele reclamou que "eu toco no zoom, ele abre tudo de
//    uma vez, não dá nem tempo de fazer um zoom direito" — o mapa
//    nasce com zoomSnap 0,25, zoomDelta 0,5 (meio nível por vez) e
//    wheelPxPerZoomLevel 140 (roda do mouse bem mais lenta); e clicar
//    num pino NÃO chama fitBounds nem muda o zoom — só destaca o
//    cartão na lista.
// 3) PRIVACIDADE mantida nas duas visões: o popup do pino diz que o
//    ponto é a rua/região do CEP, nunca a casa de ninguém.
// O Leaflet é FALSO aqui (stub que registra as chamadas): o que se
// prova é a FIAÇÃO da página — opções do mapa, URLs das camadas,
// controle, troca de camada, clique no pino. A busca de verdade
// (API/dados) é o teste-busca-cep.mjs.
// Precisa do jsdom (neste ambiente: ~/workspace/tools/harness/node_modules).
// Rode: node test/teste-mapa-cep.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch {
  ({ JSDOM } = require('/home/hatch/workspace/tools/harness/node_modules/jsdom'));
}

let pass = 0, fail = 0;
function check(nome, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${nome}`); }
  else { fail++; console.log(`FAIL  ${nome} ${extra}`); }
}

function instalarLeafletFalso(window) {
  const reg = { mapas: [], fitBounds: 0, camadasCriadas: [] };
  window.__leaflet = reg;
  class TileLayerFalsa {
    constructor(url, opts) { this.url = url; this.opts = opts; reg.camadasCriadas.push(this); }
    addTo(m) { m.layers.add(this); return this; }
  }
  class CamadaFalsa {
    constructor(tipo, latlng, opts) { this.tipo = tipo; this.latlng = latlng; this.opts = opts; this.handlers = {}; }
    addTo(m) { m.layers.add(this); return this; }
    bindPopup(html) { this.popup = html; return this; }
    on(ev, cb) { this.handlers[ev] = cb; return this; }
  }
  window.L = {
    TileLayer: TileLayerFalsa,
    tileLayer: (url, opts) => new TileLayerFalsa(url, opts),
    circle: (latlng, opts) => new CamadaFalsa('circle', latlng, opts),
    marker: (latlng) => new CamadaFalsa('marker', latlng),
    latLngBounds: (pontos) => ({ pad() { return this; } }),
    map: (id, opts) => {
      const m = {
        id, opts, layers: new Set(), controles: [],
        removeLayer(l) { this.layers.delete(l); },
        hasLayer(l) { return this.layers.has(l); },
        eachLayer(cb) { [...this.layers].forEach(cb); },
        fitBounds() { reg.fitBounds++; },
        invalidateSize() {},
      };
      reg.mapas.push(m);
      return m;
    },
    control: () => ({
      onAdd: null,
      addTo(m) {
        const el = this.onAdd(m);
        window.document.getElementById('cep-mapa').appendChild(el);
        m.controles.push(el);
        return this;
      },
    }),
    DomUtil: {
      create: (tag, cls) => {
        const el = window.document.createElement(tag);
        if (cls) el.className = cls;
        return el;
      },
    },
    DomEvent: { disableClickPropagation() {}, disableScrollPropagation() {} },
  };
}

const resultado = {
  centro: { lat: -23.5614, lng: -46.6559 },
  raioKm: 10, cepVaga: '01311-200', vagaRua: 'Avenida Paulista', vagaBairro: 'Bela Vista',
  vagaCidade: 'São Paulo', vagaUf: 'SP', totalCandidatos: 2, foraDoRaio: 0,
  dentro: [
    { origem: 'importado', id: 'imp-ficticio-1', codigo: 'IMP-0001', nome: 'Candidata Um', celular: '11987650001', cidade: 'São Paulo', uf: 'SP', cep: '05422-000', status: 'verde', rotulo: '🟢 Em ordem', faltantes: [], sensiveis: [], distanciaKm: 3.3, lat: -23.55, lng: -46.66 },
    { origem: 'recepcionado', codigo: '7001', nome: 'Candidato Dois', celular: '11987650002', cidade: 'São Paulo', uf: 'SP', cep: '01311-200', status: 'amarelo', rotulo: '🟡 Corrigir', faltantes: [], sensiveis: [], distanciaKm: 0.4, lat: -23.561, lng: -46.656, myFolders: [] },
  ],
  mesmaCidade: [], mesmoEstado: [], semLocalizacao: [],
};

const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');

// ---------- estáticos: as peças existem na página servida ----------
check('estático: camada de satélite Esri World Imagery na página',
  html.includes('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'));
check('estático: botões do controle de camadas (Mapa × Satélite)',
  html.includes('cep-camada-btn') && html.includes('🛰️ Satélite') && html.includes('🗺️ Mapa'));
check('estático: zoom suave configurado (snap/delta/wheel)',
  html.includes('zoomSnap: 0.25') && html.includes('zoomDelta: 0.5') && html.includes('wheelPxPerZoomLevel: 140'));
check('estático: NENHUM tile do Google Maps (exige chave paga)',
  !html.includes('maps.googleapis') && !html.includes('mt0.google') && !html.includes('google.com/maps/vt'));

// ---------- comportamento: jsdom + Leaflet falso ----------
{
  const dom = new JSDOM(html, {
    url: 'https://desafios.chancenavaga.com.br/painel/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.Element.prototype.scrollIntoView = function () {};
      window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });
      instalarLeafletFalso(window);
    },
  });
  const { window } = dom; const { document } = window;
  const reg = window.__leaflet;

  window.renderBuscaCep(resultado);

  check('mapa: criado uma vez', reg.mapas.length === 1, `mapas=${reg.mapas.length}`);
  const mapa = reg.mapas[0];
  check('mapa: zoomSnap fracionado (0,25)', mapa.opts.zoomSnap === 0.25, JSON.stringify(mapa.opts));
  check('mapa: zoomDelta de meio nível (0,5)', mapa.opts.zoomDelta === 0.5);
  check('mapa: roda do mouse lenta (wheelPxPerZoomLevel 140)', mapa.opts.wheelPxPerZoomLevel === 140);
  check('mapa: wrap visível (mapa desenhou)', !document.getElementById('cep-mapa-wrap').classList.contains('escondido'));

  check('camadas: duas criadas (Mapa OSM + Satélite Esri)', reg.camadasCriadas.length === 2, `criadas=${reg.camadasCriadas.length}`);
  const [camadaMapa, camadaSatelite] = reg.camadasCriadas;
  check('camadas: a 1ª é o OpenStreetMap', camadaMapa.url.includes('tile.openstreetmap.org'), camadaMapa.url);
  check('camadas: a 2ª é o Esri World Imagery', camadaSatelite.url.includes('server.arcgisonline.com') && camadaSatelite.url.includes('World_Imagery'), camadaSatelite.url);
  check('camadas: nenhuma URL é do Google', reg.camadasCriadas.every((c) => !c.url.includes('google')));
  check('camadas: começa no Mapa (OSM no mapa, satélite fora)',
    mapa.hasLayer(camadaMapa) && !mapa.hasLayer(camadaSatelite));

  const botoes = [...document.querySelectorAll('#cep-mapa .cep-camada-btn')];
  check('controle: dois botões grandes no canto do mapa', botoes.length === 2, `botoes=${botoes.length}`);
  const btnMapa = botoes.find((b) => b.dataset.camada === 'mapa');
  const btnSatelite = botoes.find((b) => b.dataset.camada === 'satelite');
  check('controle: textos "🗺️ Mapa" e "🛰️ Satélite"',
    btnMapa && btnMapa.textContent.includes('Mapa') && btnSatelite && btnSatelite.textContent.includes('Satélite'));
  check('controle: "Mapa" começa ativo', btnMapa.classList.contains('ativa') && !btnSatelite.classList.contains('ativa'));

  const marcadores = () => [...mapa.layers].filter((l) => l.tipo === 'marker');
  const circulos = () => [...mapa.layers].filter((l) => l.tipo === 'circle');
  check('desenho: círculo do raio + 3 marcadores (vaga + 2 candidatos)',
    circulos().length === 1 && marcadores().length === 3, `circ=${circulos().length} mk=${marcadores().length}`);
  check('desenho: fitBounds só no enquadramento inicial da busca', reg.fitBounds === 1, `fitBounds=${reg.fitBounds}`);
  check('privacidade: popup do pino diz rua/região do CEP',
    (marcadores()[1].popup || '').includes('rua/região'), marcadores()[1].popup || '');

  // clique num pino: NADA de fitBounds/zoom — só destaca o cartão
  marcadores()[1].handlers.click();
  check('pino: clique NÃO chama fitBounds de novo', reg.fitBounds === 1, `fitBounds=${reg.fitBounds}`);
  const item = document.getElementById('cep-item-imp-imp-ficticio-1');
  check('pino: clique destaca o cartão do candidato na lista', !!item && item.classList.contains('destacado'));

  // troca pra Satélite: camada troca, pinos e círculo ficam
  btnSatelite.click();
  check('satélite: camada Esri entra e a OSM sai', mapa.hasLayer(camadaSatelite) && !mapa.hasLayer(camadaMapa));
  check('satélite: pinos e círculo continuam no mapa', marcadores().length === 3 && circulos().length === 1);
  check('satélite: botão ativo troca', btnSatelite.classList.contains('ativa') && !btnMapa.classList.contains('ativa'));

  // nova busca com o satélite escolhido: a escolha SOBREVIVE ao redesenho
  window.renderBuscaCep(resultado);
  check('nova busca: continua no satélite escolhido', mapa.hasLayer(camadaSatelite) && !mapa.hasLayer(camadaMapa));
  check('nova busca: pinos redesenhados (3 marcadores)', marcadores().length === 3, `mk=${marcadores().length}`);

  // volta pro Mapa
  btnMapa.click();
  check('mapa de volta: OSM retorna e o satélite sai', mapa.hasLayer(camadaMapa) && !mapa.hasLayer(camadaSatelite));

  window.close();
}

console.log(`\n${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
