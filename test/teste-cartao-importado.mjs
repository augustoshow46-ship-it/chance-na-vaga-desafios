// Teste LOCAL do defeito relatado pelo Augusto em 21 dez 2026, 23:03 —
// "VER CARTÃO COMPLETO" DO CURRÍCULO IMPORTADO. Ele pesquisou "0043"
// (busca só por dígitos, no ar), o importado IMP-0043 apareceu, mas não
// havia cartão completo abrindo: "eu clico pra ver o cartão completo,
// ele tá em cinza e não abre; nenhum abre".
// Causas provadas (API ao vivo + esta reprodução):
// 1) o item importado (impItemHtml, na consulta e na pasta) NÃO tinha
//    botão "Ver cartão completo" nem cartão completo de destino — o
//    participante sempre teve; o importado só tinha o resuminho com
//    arquivo/texto;
// 2) os botões "Ver cartão completo" que existem mostram o cartão na
//    área da consulta, no TOPO da página, e a página NÃO rolava até
//    ele — clicando das listas de baixo, nada mudava na frente da
//    pessoa: botão cinza com cara de morto.
// O que este teste prova:
// - consulta "0043" (só importado): o cartão do importado TEM o botão
//   "Ver cartão completo";
// - clicar no botão abre o CARTÃO COMPLETO do importado em #resultado:
//   dados extraídos, selo, detalhe da triagem (faltantes + dado
//   sensível), arquivo (nome/tipo/páginas), links ver/baixar com o id,
//   WhatsApp quando há celular, nota das pastas — e a página ROLA até
//   o cartão (scrollIntoView chamado sobre #resultado);
// - a pasta de importados (carregarImportados) mostra o mesmo botão e
//   o clique abre o mesmo cartão completo;
// - importado SEM celular: cartão completo SEM WhatsApp (não inventa
//   contato);
// - verCartaoImportado fora do registro resolve pela consulta
//   (lookupParticipant com os dígitos do código IMP);
// - participante: a consulta "7001" abre o cartão completo E rola até
//   ele; o botão do cartão-resumo da lista (consultarCodigo) idem —
//   fim do "botão morto" para os dois;
// - XSS: nome/dado do importado com payload aparece como TEXTO no
//   cartão completo, sem executar.
// Precisa do jsdom (neste ambiente: ~/workspace/tools/harness/node_modules).
// Rode: node test/teste-cartao-importado.mjs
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

const PAYLOAD = '<img src="x" onerror="window.__xssImp=1">';
const impComCelular = {
  id: 'imp-ficticio-0043', codigo: 'IMP-0043', origem: 'importado',
  nomeArquivo: 'curriculo-exemplo.docx', tipo: 'docx', tamanhoBytes: 491033, paginas: 2,
  importadoEm: '2026-12-21T22:34:45.000Z', importadoPor: { nome: 'Augusto', nomeFantasia: 'Chance na Vaga' },
  lote: 'lote-teste', status: 'orientar', rotulo: '🟠 Orientar o candidato',
  faltantes: ['cidade'], sensiveis: ['CPF'],
  dados: { nome: 'Candidato Exemplo', celular: '11987650043', email: 'ex@exemplo.com', cep: '01311-200', cidade: 'São Paulo', uf: 'SP' },
};
const impSemCelular = {
  id: 'imp-ficticio-0007', codigo: 'IMP-0007', origem: 'importado',
  nomeArquivo: 'outro.pdf', tipo: 'pdf', tamanhoBytes: 10240, paginas: 1,
  importadoEm: '2026-12-21T22:35:00.000Z', importadoPor: { nome: 'Augusto', nomeFantasia: 'Chance na Vaga' },
  lote: 'lote-teste', status: 'amarelo', rotulo: '🟡 Corrigir',
  faltantes: ['WhatsApp/celular', 'e-mail'], sensiveis: [],
  dados: { nome: 'Outra Pessoa', celular: '', email: '', cep: '', cidade: '', uf: '' },
};
const impPayload = {
  ...impSemCelular, id: 'imp-ficticio-0009', codigo: 'IMP-0009',
  dados: { nome: PAYLOAD, celular: '', email: '', cep: '', cidade: '', uf: '' },
};
const participante = {
  codigo: '7001', nome: 'Participante Exemplo', celular: '11999997001', area: 'Vendas', vaga: 'Vendedor',
  pontuacao: '70', data_hora: '21/12/2026 10:00:00', origem: 'whatsapp', completo: true,
  detalhe: '', nivel: '', questoes_respondidas: '7', total_questoes: '7', acertos: '5', soParticipou: false,
};
const contadoresImp = { importados: 2, varridos: 2, verdes: 0, amarelos: 1, orientar: 1, fotos: 0, naoLidos: 0 };

function montarPainel() {
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf-8');
  const dom = new JSDOM(html, {
    url: 'https://desafios.chancenavaga.com.br/painel/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.__rolagens = [];
      window.Element.prototype.scrollIntoView = function () { window.__rolagens.push(this.id || this.tagName); };
      window.fetch = async (url, opts) => {
        const body = JSON.parse(opts.body || '{}');
        let data = { ok: true };
        if (body.action === 'lookupParticipant') {
          const cod = String(body.codigo || '').replace(/^0+(?=\d)/, '');
          if (cod === '43') data = { ok: true, participant: null, curriculoImportado: impComCelular };
          else if (cod === '7') data = { ok: true, participant: null, curriculoImportado: impSemCelular };
          else if (cod === '9') data = { ok: true, participant: null, curriculoImportado: impPayload };
          else if (cod === '7001') {
            data = {
              ok: true, participant: participante, curriculo: null, curriculoImportado: null,
              myNote: '', myFolders: [], groupAlert: null, groupImportAlert: null, groupObservations: [], myGroup: null,
              cross: { consultedByOthers: [], invites: [], reservation: null, hiring: null, invitedByMe: false },
            };
          } else { return { ok: false, status: 404, json: async () => ({ error: 'Nenhum participante com esse código.' }) }; }
        }
        if (body.action === 'listParticipants') data = { ok: true, completos: [participante], outros: [], soParticiparam: [] };
        if (body.action === 'listCurriculosImportados') data = { ok: true, itens: [impComCelular, impSemCelular], contadores: contadoresImp };
        if (body.action === 'textoCurriculoImportado') data = { ok: true, texto: 'TEXTO DO CURRICULO EXEMPLO' };
        return { ok: true, status: 200, json: async () => data };
      };
    },
  });
  return dom;
}
const botaoCartao = (raiz) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ver cartão completo');

// ---------- 1) o gesto dele: consulta "0043" ----------
{
  const dom = montarPainel();
  const { window } = dom; const { document } = window;
  document.getElementById('codigo').value = '0043';
  await window.consultar();
  const res = document.getElementById('resultado');
  check('consulta 0043: cartão do importado aparece', res.textContent.includes('IMP-0043'));
  const btn = botaoCartao(res);
  check('consulta 0043: o importado TEM o botão "Ver cartão completo"', !!btn);
  check('consulta 0043: a abertura da consulta rola até o cartão', window.__rolagens.includes('resultado'), JSON.stringify(window.__rolagens));
  window.__rolagens.length = 0;
  btn.click();
  await new Promise((r) => setTimeout(r, 50));
  const htmlRes = res.innerHTML;
  check('clique: abre o CARTÃO COMPLETO do importado', res.textContent.includes('Cartão completo do currículo importado'));
  check('cartão completo: nome + código IMP', res.textContent.includes('Candidato Exemplo') && res.textContent.includes('IMP-0043'));
  check('cartão completo: selo da triagem', res.textContent.includes('Orientar o candidato'));
  check('cartão completo: detalhe do que falta', res.textContent.includes('Para ficar completo, falta:') && res.textContent.includes('cidade'));
  check('cartão completo: dado sensível sinalizado', res.textContent.includes('CPF'));
  check('cartão completo: arquivo (nome/tipo/páginas)', res.textContent.includes('curriculo-exemplo.docx') && res.textContent.includes('DOCX') && res.textContent.includes('2 página(s)'));
  check('cartão completo: links ver/baixar com o id do importado',
    htmlRes.includes('action=verCurriculoImportado') && htmlRes.includes('action=downloadCurriculoImportado') && htmlRes.includes('id=imp-ficticio-0043'));
  check('cartão completo: WhatsApp presente (há celular)', [...res.querySelectorAll('a')].some((a) => (a.getAttribute('href') || '').startsWith('https://wa.me/5511987650043')));
  check('cartão completo: pastas do importado (leva 22 dez — botões de pasta no cartão)', res.textContent.includes('Mandar pra uma pasta') && res.textContent.includes('o candidato importado não é avisado'));
  check('cartão completo: importado por/quando', res.textContent.includes('Importado por Augusto'));
  check('clique no botão: a página rola até o cartão completo', window.__rolagens.includes('resultado'), JSON.stringify(window.__rolagens));
  window.close();
}

// ---------- 2) pasta de importados: mesmo botão, mesmo cartão ----------
{
  const dom = montarPainel();
  const { window } = dom; const { document } = window;
  await window.carregarImportados();
  const lista = document.getElementById('imp-lista');
  const btns = [...lista.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Ver cartão completo');
  check('pasta: cada importado tem o botão "Ver cartão completo"', btns.length === 2, `achados=${btns.length}`);
  window.__rolagens.length = 0;
  btns[0].click();
  await new Promise((r) => setTimeout(r, 50));
  const res = document.getElementById('resultado');
  check('pasta: o clique abre o cartão completo do importado', res.textContent.includes('Cartão completo do currículo importado') && res.textContent.includes('IMP-0043'));
  check('pasta: o clique rola até o cartão', window.__rolagens.includes('resultado'));
  window.close();
}

// ---------- 3) importado sem celular: sem WhatsApp inventado ----------
{
  const dom = montarPainel();
  const { window } = dom; const { document } = window;
  await window.verCartaoImportado('imp-ficticio-0007', 'IMP-0007');
  const res = document.getElementById('resultado');
  check('sem celular: cartão completo abre pela reserva (consulta)', res.textContent.includes('IMP-0007') && res.textContent.includes('Outra Pessoa'));
  check('sem celular: NENHUM WhatsApp no cartão', ![...res.querySelectorAll('a')].some((a) => (a.getAttribute('href') || '').includes('wa.me')));
  check('sem celular: o que falta aparece (WhatsApp/celular)', res.textContent.includes('WhatsApp/celular'));
  window.close();
}

// ---------- 4) participante: fim do botão morto nas listas ----------
{
  const dom = montarPainel();
  const { window } = dom; const { document } = window;
  await window.carregarLista();
  const lista = document.getElementById('lista');
  const btn = botaoCartao(lista);
  check('lista de participantes: o resumo tem "Ver cartão completo"', !!btn);
  window.__rolagens.length = 0;
  btn.click();
  await new Promise((r) => setTimeout(r, 50));
  const res = document.getElementById('resultado');
  check('lista: o clique abre o cartão completo do participante', res.textContent.includes('Participante Exemplo') && res.textContent.includes('código 7001'));
  check('lista: o clique ROLA até o cartão (fim do botão morto)', window.__rolagens.includes('resultado'), JSON.stringify(window.__rolagens));
  window.close();
}

// ---------- 5) XSS no cartão completo do importado ----------
{
  const dom = montarPainel();
  const { window } = dom; const { document } = window;
  document.getElementById('codigo').value = '0009';
  await window.consultar();
  const res = document.getElementById('resultado');
  const btn = botaoCartao(res);
  btn.click();
  await new Promise((r) => setTimeout(r, 50));
  check('XSS: payload do nome NÃO vira <img> no cartão completo', res.querySelectorAll('img').length === 0, res.innerHTML.slice(0, 200));
  check('XSS: payload aparece como TEXTO', res.textContent.includes('<img'), res.textContent.slice(0, 120));
  check('XSS: nada executou', window.__xssImp === undefined);
  window.close();
}

console.log(`\nRESULTADO: ${pass} PASS · ${fail} FAIL`);
process.exit(fail ? 1 : 0);
