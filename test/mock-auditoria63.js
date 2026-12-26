
window.__chamadas = [];
window.__pastasDoCartao = [];
(function () {
  const P1 = { nome: 'Maria Exemplo da Silva', codigo: '12345678', celular: '11987654321', area: 'Recepcionista', vaga: 'Recepcionista', pontuacao: 900, data_hora: '26/12/2026 09:00', completo: true, soParticipou: false, celularValidado: true, questoes_respondidas: 10, total_questoes: 10, acertos: 8, origem: 'teste', detalhe: null, curriculoStatus: 'verde', curriculoRotulo: 'Currículo em ordem' };
  const P2 = { nome: 'João Participou Santos', codigo: '87654321', celular: '11987650000', area: 'Vendas', vaga: '', pontuacao: 450, data_hora: '26/12/2026 09:30', completo: false, soParticipou: true, celularValidado: false, questoes_respondidas: 10, total_questoes: 10, acertos: 5, origem: 'teste', detalhe: null };
  const IMP = { id: 'imp1', codigo: 'IMP-0001', status: 'verde', nomeArquivo: 'carlos.pdf', dados: { nome: 'Carlos Importado', celular: '11976543210', email: 'carlos@exemplo.com', cidade: 'São Paulo', uf: 'SP', cep: '01311-200' }, myFolders: [] };
  const CV1 = { codigo: '12345678', nome: 'Maria Exemplo da Silva', status: 'verde', caminhos: ['banco'], nomeArquivo: 'maria.pdf', celular: '11987654321', areaInteresse: 'Recepcionista', cidade: 'São Paulo', uf: 'SP', cep: '01311-200', criadoEm: '2026-12-26T09:00:00-03:00' };
  const CV2 = { codigo: '22345678', nome: 'José Corrigir Silva', status: 'amarelo', caminhos: ['vaga', 'banco'], nomeArquivo: 'jose.pdf', celular: '11987651111', areaInteresse: 'Motorista', cidade: 'Osasco', uf: 'SP', cep: '06000-000', criadoEm: '2026-12-26T09:10:00-03:00' };
  const IDENT = { nome: 'Augusto Teste', nomeFantasia: 'Empresa Teste', cnpj: '12345678000199', cargo: 'Diretor', centroCusto: 'CC-01' };
  const PED = { id: 'ped1', vaga: 'Recepcionista', modeloCodigo: 'MOD-01', nome: 'Augusto Teste', empresa: 'Empresa Teste', unidade: { nome: 'Empresa Teste', codigo: '01', centroCusto: 'CC-01' }, criadoEm: '2026-12-26T09:00:00-03:00', status: 'Recebido', dados: {} };
  window.fetch = async (url, opts) => {
    let body = {};
    try { body = JSON.parse((opts && opts.body) || '{}'); } catch (e) {}
    let a = body.action || '';
    if (!a && typeof url === 'string' && url.includes('action=')) { try { a = new URL(url, location.href).searchParams.get('action') || ''; } catch (e) {} }
    window.__chamadas.push(a);
    const R = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
    switch (a) {
      case 'login': return R({ ok: true, token: 'tok-teste', ident: IDENT, label: 'Admin', userId: 'augusto', role: 'admin' });
      case 'me': return R({ ok: true, ident: IDENT, label: 'Admin', userId: 'augusto', role: 'admin', temSenhaDiretoria: true, diretoriaDesbloqueada: true, canImportCurriculos: true, needsIdentification: false, needsRecuperacao: false });
      case 'resumoInicio': return R({ ok: true, contadores: { novos: 2, emAnalise: 1, entrevistas: 1, pendencias: 1 }, filaTotal: 2, fila: [
        { codigo: '12345678', nome: 'Maria Exemplo da Silva', recebidoRotulo: 'hoje às 09:00', area: 'Recepcionista', vaga: 'Recepcionista' },
        { codigo: '87654321', nome: 'João Participou Santos', recebidoRotulo: 'hoje às 09:30', area: 'Vendas', vaga: '' } ] });
      case 'listParticipants': return R({ ok: true, completos: [P1], outros: [], soParticiparam: [P2] });
      case 'lookupParticipant': return R({ ok: true, participant: P1, cross: { consultedByOthers: [], invites: [], invitedByMe: false, reservation: null, hiring: null, naoContratacao: null, consultations: [] }, myFolders: window.__pastasDoCartao.slice(), myNote: '', groupAlert: null, groupObservations: [], groupImportAlert: null, curriculo: null, conferenciaCelular: null, curriculoImportado: null, avisosCelular: false });
      case 'toggleFolder': {
        const f = body.folder; const i = window.__pastasDoCartao.indexOf(f);
        if (i >= 0) window.__pastasDoCartao.splice(i, 1); else window.__pastasDoCartao.push(f);
        return R({ ok: true, myFolders: window.__pastasDoCartao.slice() });
      }
      case 'buscarPorNome': case 'buscarPorCelular': case 'buscarPorCargo': return R({ ok: true, participantes: [P1, P2], importados: [] });
      case 'buscarPorCep': return R({ ok: true, cepVaga: '01311200', raioKm: 10, totalCandidatos: 1, foraDoRaio: 0, vagaCidade: 'São Paulo', vagaUf: 'SP', dentro: [Object.assign({}, P1, { distanciaKm: 1.2 })], mesmaCidade: [], mesmoEstado: [], semLocalizacao: [] });
      case 'listMyFolders': return R({ ok: true, labels: { consultados: 'Consultados', aprovados: 'Aprovados', reprovados: 'Reprovados', entrevista: 'Chamar para entrevista', entrevistados: 'Entrevistados', banco: 'Banco de Oportunidades' }, folders: { consultados: [P1], aprovados: [], reprovados: [], entrevista: [P1], entrevistados: [], banco: [P1] } });
      case 'listCurriculos': return R({ ok: true, contadores: { recebidos: 2, varridos: 2, verdes: 1, amarelos: 1, orientar: 0, fotos: 0, banco: 2 }, itens: [CV1, CV2] });
      case 'listCurriculosImportados': return R({ ok: true, contadores: { importados: 1, varridos: 1, verdes: 1, amarelos: 0, orientar: 0, fotos: 0, naoLidos: 0 }, itens: [IMP] });
      case 'listPendentes': return R({ ok: true, total: 1, itens: [{ codigo: '32345678', nome: 'Paula Pendente', celular: '11965432109', motivos: ['CPF no currículo'], nomeArquivo: 'paula.pdf', criadoEm: '2026-12-26T08:00:00-03:00', expiraEm: '2026-12-29T08:00:00-03:00', restanteHoras: 68, destinoBanco: true, destinoVaga: '', participanteExiste: false, tentativasCorrecao: 0 }] });
      case 'listGroupAlerts': return R({ ok: true, totalAlertas: 1, alertas: [{ codigo: '42345678', nome: 'Roberto Alerta', motivoLabel: 'Conduta grave', texto: 'teste', celular: '11964321098', registradoPor: { nome: 'Augusto', nomeFantasia: 'Empresa Teste', centroCusto: 'CC-01' }, ts: Date.now(), existeNaBase: true, tipo: 'participante', podeRemover: true }], listaImportada: [] });
      case 'listarQuarentena': return R({ ok: true, total: 1, itens: [{ id: 'q1', nome: 'Quarentena Teste', celular: '11963210987', origemQuarentena: 'envio', exclusao: { codigo: '52345678', ts: '2026-12-20T10:00:00-03:00' }, tentativas: 1, criadoEm: '2026-12-26T07:00:00-03:00', nomeArquivo: '' }] });
      case 'listMyActivity': return R({ ok: true, activity: [{ ts: Date.now(), text: 'Consultou o código 12345678' }] });
      case 'adminListUsers': return R({ ok: true, users: [{ id: 'augusto', label: 'Augusto (admin)', role: 'admin', ident: IDENT, blocked: false, temSenhaDiretoria: true }] });
      case 'anuncioContexto': return R({ ok: true, eu: { nome: 'Augusto Teste', empresa: 'Empresa Teste', cargo: 'Diretor', centroCusto: 'CC-01' }, unidades: [{ codigo: '01', nome: 'Empresa Teste', centroCusto: 'CC-01', endereco: 'Rua Exemplo, 100', whatsapp: '11999998888' }], regimes: ['CLT', 'PJ', 'Temporário', 'Intermitente', 'Estágio', 'Aprendiz', 'Autônomo', 'Diarista'], modelos: [{ id: 'm1', familiaRotulo: 'A', cargo: 'Recepcionista', codigo: 'MOD-01', salario: 'R$ 2.000', beneficios: 'VT e VR', horario: 'Seg a Sex', fundo: 'liso', cor: 'azul' }] });
      case 'meusPedidosAnuncio': return R({ ok: true, pedidos: [PED] });
      case 'adminListarPedidosAnuncio': return R({ ok: true, pedidos: [PED] });
      case 'empresasVagasResumo': return R({ ok: true, vagas: [{ vagaLinkId: 'v1', vagaTexto: 'Recepcionista', empresaNome: 'Empresa Teste', recebidos: 2, novos: 1, emAnalise: 1, selecionados: 0 }], semLink: { vagaLinkId: '', vagaTexto: 'Sem link (geral)', recebidos: 2, novos: 1, emAnalise: 1, selecionados: 0 } });
      case 'vagaParticipantes': return R({ ok: true, participantes: [{ codigo: '12345678', nome: 'Maria Exemplo da Silva', vaga: 'Recepcionista', area: 'Recepcionista', recebidoEm: '26/12/2026 09:00', situacaoRotulo: 'Novo', temCurriculo: true }], vaga: { modalidade: 'A' } });
      case 'indicadoresVaga': return R({ ok: true, candidatosUnicos: 2, cliquesWhats: 0, curriculosBaixados: 0, entregasSolicitadas: 0, entregasEntregues: 0 });
      case 'listarEntregas': return R({ ok: true, entregas: [] });
      case 'vagaLinkListar': return R({ ok: true, links: [] });
      default: return R({ ok: true });
    }
  };
})();
