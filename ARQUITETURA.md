# Painel do Recrutador no domínio — decisão de arquitetura (18 dez 2026)

## O que foi pedido
Levar o Painel do Recrutador (hoje no Space `painel-do-recrutador-2`, com servidor,
mas **sem link público compartilhável**) para o projeto separado
`Jhonatanariasgt/chance-na-vaga-desafios` (Vercel), com link normal para os
recrutadores e estado persistente entre aparelhos.

## Fatos verificados em 18 dez 2026
- O repo é público e hoje é **só estático**: `README.md`, ícones, `desafios/`, `vercel.json`
  (redirect da raiz + headers). Sem `/api`, sem `package.json`. Deploy automático a cada push.
- A escrita no repo funciona pelo conector `custom.github` (push do Augusto como colaborador).
- **Não temos acesso à conta Vercel do projeto** (é do Jonathan): o conector Vercel da
  Muse está `not_connected`, e mesmo conectado seria a conta de quem logar — o projeto
  não está nela. Sem isso, ninguém aqui cria Storage nem cadastra variável de ambiente.
- A planilha de respostas da base central **não é pública**: o endpoint gviz retorna 401.
  Logo, nem a leitura da base em tempo real dispensa credencial.
- A base central (Google Forms) tinha só 2 respostas em 18 dez (os testes 9999 e 5113):
  os participantes reais anteriores (ex.: 5056, Erica) estão na **planilha-mestre**.
  A sincronização do painel precisa juntar as duas fontes (Forms por cima, por código).

## Opções avaliadas
1. **Vercel KV (Upstash) + funções serverless `/api` no mesmo repo** — ESCOLHIDA.
   Estado (usuários, pastas, cruzamento, contratações, sessões) no KV via REST;
   senhas só como hash PBKDF2 dentro do KV; página estática sem nenhum segredo.
   Falta 1 passo externo: Jonathan criar o KV Store no projeto (as variáveis
   `KV_REST_API_URL/TOKEN` nascem sozinhas) e cadastrar `PANEL_API_KEY` (valor gerado
   pela Muse, guardado fora do repo). ~5 minutos, uma única vez.
2. **Google Sheets como banco via API** — exige credencial de serviço dentro de uma
   variável de ambiente da Vercel. Mesmo bloqueio da opção 1, com mais peças. Rejeitada.
3. **Planilha pública (gviz) + formulário como log de eventos** — leitura pública de
   planilha com nome e celular de candidatos é exposição de dado pessoal; e os hashes
   das senhas de 6 dígitos ficariam públicos/brute-forçáveis (o mesmo achado HIGH que
   barrou a republicação do painel estático). Rejeitada por segurança/privacidade.
4. **Banco gratuito sem conta (buckets públicos de KV)** — a URL do bucket viraria
   segredo dentro de um repo público: banco de candidatos aberto na prática. Rejeitada.
5. **GitHub como banco (API com token na função)** — token dentro de repo público.
   Rejeitada.
6. **Manter o Space com servidor** — funciona, mas não tem link público (limite da
   plataforma, já confirmado). Segue como reserva até a virada.

## Desenho escolhido (opção 1)
- `painel/index.html` — página única, sem segredos, mesma cara e regras do painel atual.
- `api/panel.js` — função serverless única (Node, zero dependências), ações equivalentes
  às 18 do Space: login com usuário + senha (conferida no servidor, PBKDF2),
  identificação obrigatória com CNPJ validado no servidor, consulta com cruzamento,
  6 pastas, observação privada por usuário, reserva, convite (pasta entrevista),
  contratação CLT/PJ com trava (só quem registrou, ou o admin, altera/desfaz —
  sobrescrever a de outro é recusado com 409), diálogo por usuário, admin
  bloqueia/desbloqueia. Código de participante aceito é SÓ NUMÉRICO em toda
  ação (400 para qualquer outra coisa) e na sincronização.
- Endpoints `seedUsers`, `syncParticipants` e `listTombstones` protegidos pelo
  cabeçalho `x-panel-key` (valor = `PANEL_API_KEY`). A Muse roda o seed uma vez e a
  sincronização da base (Forms + planilha-mestre) sempre que houver novidade —
  participante novo entra no painel pela sincronização, não em tempo real (limite
  assumido e declarado).
- Sessões: token aleatório no KV com validade de 12h. Senhas nunca no código, nunca
  na página, nunca no repo (varredura do pacote: 0 ocorrências).

## Revisão de segurança (19 dez 2026 — pós-revisão do Jonathan)

Os 7 pontos da revisão foram corrigidos NESTA branch, para a segunda revisão:

1. **Login do painel** — não é mais só a senha de 6 dígitos: agora é **usuário +
   senha forte** (senhas novas geradas por pessoa, guardadas fora do repo; no KV,
   só o hash PBKDF2) e **bloqueio temporário após 5 tentativas erradas** (trava de
   15 min por usuário+IP, contadores no KV; erro de login genérico, sem revelar se
   falhou o usuário ou a senha). O seed passou a ATUALIZAR o hash em re-seed
   (preservando identificação e bloqueio), para a troca de senhas valer na ativação.
   **Atualização (21 dez 2026, 22:10):** por ordem do Augusto, as senhas
   principais voltaram a ser de **6 dígitos numéricos** (únicas por pessoa) —
   ver Etapa 10. A trava de tentativas segue igual.
2. **Área do Participante** — digitar o celular **não mostra mais nada**. Antes de
   consultar, recuperar o código ou excluir, a pessoa **confirma a posse do número**:
   `solicitarConfirmacao` gera um código de 6 dígitos (só o HASH fica no KV,
   validade de 10 min, máx. 3 tentativas, 1 pedido/min por celular) e
   `confirmarCodigo` abre uma **sessão curta de 30 min** amarrada ao celular.
   A recuperação de código passa pela MESMA confirmação. O envio do código sai
   por um **provedor configurável**: webhook em `CONFIRM_WEBHOOK_URL` (com
   `CONFIRM_WEBHOOK_TOKEN` opcional) que recebe `{celular, codigo}` e dispara o
   SMS/WhatsApp. **Sem provedor configurado, o fluxo falha FECHADO** (HTTP 503 com
   a explicação na tela) — o caminho antigo foi removido, não escondido.
3. **XSS** — tudo que vem do Google Forms é tratado como **texto**: as duas páginas
   já escapavam sistematicamente (`esc()` em toda interpolação de dado do
   formulário) e agora há um teste dedicado (`test/teste-xss.mjs`, jsdom) que
   injeta payloads de `<script>`/`<img onerror>` em nome, vaga, área e detalhe e
   confere que nada executa e o conteúdo aparece como texto.
4. **Exclusão definitiva** — `excluirMeusDados` grava **lápides (tombstones)**
   `panel:tomb:<codigo>` e `panel:tombcel:<celular>` ANTES de apagar; a
   sincronização consulta as lápides e **pula** o registro (`skippedExcluidos`),
   e as leituras do painel também filtram. O **histórico (diálogo) do recrutador
   não guarda mais o nome** do participante (só o código), e a exclusão limpa
   qualquer menção ao código no histórico, nas pastas e nas notas de todos.
5. **Código único, não sequencial** — nova função `api/codigo.js`: sorteia de uma
   faixa ampla (padrão 100000–99999999, configurável) e garante a unicidade com
   **SET NX** em `panel:code:<codigo>` (a sincronização registra todo código que
   importa; o registro NUNCA é apagado, nem na exclusão — código de excluído não
   é reutilizado). Limite de 30 emissões/hora por IP. A página
   `desafios/profissoes.html` (incluída nesta branch para revisão) foi corrigida:
   tenta o endpoint, cai para o contador antigo e, **se tudo falhar, pede para
   tentar de novo — o sorteio local 5000–5999 foi REMOVIDO**. A mesma remoção foi
   aplicada no build banco2 em prévia (fora desta branch, na pasta de prévias).
6. **Concorrência** — o estado saiu dos blobs únicos (`panel:participants`,
   `panel:cross`, `panel:users`, `panel:prefs`) para **chaves por registro**
   (`panel:participant:<codigo>`, `panel:cross:<codigo>`, `panel:user:<id>`,
   `panel:pref:<codigo>`) com índices em SET (`panel:participants:index`,
   `panel:users:index`). Mutações no mesmo código passam por uma **trava curta**
   (SET NX com expiração); a exclusão sempre vence porque a lápide é checada na
   escrita (sync) e na leitura. Teste dedicado: `test/teste-concorrencia.mjs`.
7. **Testes no PR** — a pasta `test/` entrou nesta branch com TODAS as baterias
   (ver seção Testes). As baterias foram refeitas autossuficientes: usuários,
   senhas e participantes **fictícios** (as antigas liam a senha real e dados
   reais de fora do repo — não pertencem a um repositório público).

O que NÃO mudou: o passo da Vercel continua sendo do Jonathan (merge + criar o
KV + cadastrar `PANEL_API_KEY`), e a **Política de Privacidade** é atualizada por
ele (combinado na revisão). Novo item opcional do lado dele, quando quiser ligar
a confirmação por SMS/WhatsApp: cadastrar `CONFIRM_WEBHOOK_URL` (e, se o
provedor pedir, `CONFIRM_WEBHOOK_TOKEN`) apontando para o serviço de envio —
sem isso, a Área do Participante fica fechada por segurança (o painel não
depende dela).

## Etapa 5 — Currículo na ferramenta + triagem automática (21 dez 2026, PUBLICADO com a palavra dele)

Autorização do Augusto em 21 dez 2026 ("subir tudo"), no mesmo dia da virada
do domínio. Especificação: **CURRICULO-UPLOAD-TRIAGEM.md**. Resumo do que
entrou no ar:

- **Armazenamento**: a sonda de ambiente mostrou que o projeto NÃO tem
  Vercel Blob (`BLOB_READ_WRITE_TOKEN` ausente) e ninguém aqui cria store
  novo sem a conta dele. O arquivo fica no **próprio KV, em pedaços
  base64** (`panel:cvfile:<codigo>:<n>`, meta em `panel:cvmeta:<codigo>`,
  índice `panel:cv:index`) — mesmo cofre do painel. Limite prático: a
  requisição da função corta em ~4,5 MB, então pelo navegador o envio é
  de arquivos até ~3,2 MB (a página avisa antes e oferece o WhatsApp); o
  servidor valida o limite oficial da spec (4 páginas ou 5 MB) sobre o
  arquivo decodificado.
- **Envio** (`api/participante.js`, ações `enviarCurriculo`/`meuCurriculo`):
  só com a sessão da confirmação de posse + código de participação; um
  botão grande na Área com "Tirar foto" (câmera) ou "Anexar arquivo";
  foto cai em "foto — conferir à mão". Caminho `vaga` (com a vaga escrita)
  ou `banco` (Banco de Oportunidades) — **sem a área, o envio pro Banco
  não completa** (regra dele). Nada é recusado por conteúdo.
- **Triagem** (`api/_curriculo.js`, zero dependências): extração de texto
  própria para PDF (streams Flate + strings), DOCX (ZIP + document.xml) e
  DOC (varredura UTF-16LE/latin1); contagem de páginas de PDF e DOCX.
  Semáforo: 🟢 verde 7/7 · 🟡 amarelo faltam 1–2 · 🟠 **orientar o
  candidato** (faltam 3+ OU tem CPF/RG/endereço completo) · 📷 foto ·
  ❔ não-lido. **Vermelho não existe na triagem** (é só o alerta do grupo).
- **Painel**: aba **Currículos Recepcionados** (contadores recebidos ·
  varridos · verdes · amarelos · orientar · fotos · banco + filtros), o
  selo acompanha o candidato na consulta pelo código e nos cartões-resumo,
  e o **download** é um GET (`/api/panel?action=downloadCurriculo`) que
  exige a sessão do painel — arquivo nunca sai por link solto.
- **Exclusão definitiva** apaga arquivo + triagem junto (em
  `excluirDefinitivo`, via `apagarCurriculo`).
- **Página do desafio**: botão **"👉 Acompanhe seu andamento"** visível na
  tela inicial e na tela do código (resultado), levando a `/participante/`.
- Testes: `test/teste-curriculo.mjs` **31 PASS · 0 FAIL**; bateria
  completa do pacote **271 PASS · 0 FAIL**.

## Etapa 6 — Visão "Só participaram (sem currículo)" (21 dez 2026, noite)

Decisão do Augusto em 21 dez 2026 (~18:58): a pessoa pode SÓ fazer o
desafio, sem mandar nada pelo WhatsApp — mas quem só participou fica
**separado** de quem enviou currículo: é base de leads (celular) para uso
futuro, e os recrutadores não podem ver essa gente misturada no trabalho.

- **Regra (derivada dos dados, calculada a cada leitura — sem lista
  fixa)**: "só participou" = **sem** currículo recepcionado na ferramenta
  (`panel:cvmeta:<codigo>` ausente) **E sem** caminho registrado.
  Caminho registrado: o `caminho` do próprio currículo, ou o campo
  `vaga` do registro — "Banco de Oportunidades" = caminho Banco; qualquer
  outra vaga preenchida = caminho vaga; "Ainda não sei a vaga..." (a
  opção de só participar) ou vazio = nenhum caminho. Implementação:
  `caminhoDoParticipante`/`soParticipou` em `api/panel.js` (item 11 do
  cabeçalho).
- **Painel**: `listParticipants` devolve os leads separados
  (`soParticiparam` + `soParticiparamTotal`), fora de `completos`/
  `outros`; aba própria **"🧑 Só participaram"** com contador; a listagem
  de "Minhas pastas" também não os mostra (a guarda no estado do
  recrutador NÃO é apagada — se a pessoa enviar o currículo depois, o
  cartão reaparece na pasta sozinho). `listCurriculos` nunca os contém
  (não têm currículo). A **consulta pelo código** continua achando todo
  mundo, com o selo discreto "🧑 Só participou — sem currículo"
  (`participant.soParticipou`).
- **Página do desafio**: no caminho "Ainda não sei a vaga", a tela final
  mostra o código com **"guarde seu código"** e **não** apresenta o passo
  de avisar no WhatsApp (botão escondido + texto trocado, tanto no cartão
  do código quanto na caixa pós-confirmação). Vaga e Banco seguem com o
  fluxo normal. O registro da participação não muda.
- **Relatório das 22:35**: NÃO alterado — ele é gerado da base central
  (Google Forms) e dos contadores de visitas, não lê o KV do painel; o
  recorte "com currículo × só participaram" exigiria plugar outra fonte
  no relatório (fica como sugestão registrada, sem mexer no formato).
- Testes: `test/teste-so-participaram.mjs` **16 PASS · 0 FAIL** +
  teste funcional das funções da página (11 PASS); bateria completa do
  pacote **287 PASS · 0 FAIL**.

## Etapa 7 — Importação de currículos de outras bases (21 dez 2026, noite)

Pedido/aprovação do Augusto em 21 dez 2026 (~19:24–19:30, com ideias do
Fábio e da Letícia, e o complemento da série própria às ~19:40): as
empresas têm bases de currículos fora da ferramenta (e ele, a base
histórica da LA Brasil / Chance na Vaga — falou em 100–300 currículos
para abastecer já, de uma base que pode passar de 100 mil). Esses
currículos entram por importação, passam pela triagem e ficam
consultáveis — sem se misturar com quem entrou pela ferramenta.

- **Pasta separada "📥 Currículos Importados"** (aba própria no painel),
  com contadores próprios (importados · varridos · verdes · amarelos ·
  orientar · fotos · não lidos). O armazenamento é uma **coleção
  separada** no KV (`panel:cvimpmeta:<id>`, `panel:cvimpfile:<id>:<n>`,
  índice `panel:cvimp:index`) — o módulo `api/_curriculo.js` foi
  generalizado por coleção, então recepcionados e importados usam a
  MESMA mecânica de pedaços/triagem sem compartilhar índice nem chaves.
  A triagem é a mesma função (`triarCurriculoCompleto` = triagem +
  extração), sem duplicar lógica.
- **Permissão MASTER (regra central)**: importar é só de nível master —
  o admin (Augusto) ou usuário com a marca `master` no registro
  (`isMaster`). A **Aline** é a primeira master (decisão dele: nível
  acima dos demais recrutadores; marcada no seed em
  `seed/sincronizar-base.mjs`). Recrutador comum **não vê** a área de
  importação e a API **recusa com 403** mesmo com sessão válida. O
  re-seed só altera a marca quando o campo vem explícito (booleano) —
  seed antigo não derruba o nível de ninguém. A pasta é **visível a
  todos** os recrutadores (pesquisa, consulta e download com sessão,
  pelo GET `downloadCurriculoImportado`), e cada item mostra **quem
  importou e quando** (nome + empresa de quem importou, no registro).
- **Limites**: por arquivo, os mesmos do candidato (formato da lista
  PDF/DOC/DOCX/JPG/PNG, até 4 páginas OU 5 MB) — a trava é **por
  arquivo**: o recusado volta no relatório do envio com o motivo e não
  derruba o lote. Por **operação** (lote, na tela): até **50 arquivos**.
  Por **requisição** à API: até **10 arquivos** (`CV_IMPORT_POR_ENVIO_MAX`)
  — a requisição de uma função na Vercel corta em ~4,5 MB e cada arquivo
  vai em base64; a tela envia **um arquivo por vez, em sequência**, com
  progresso e resultado por arquivo (e barra o envio pelo navegador de
  arquivos acima de ~3,2 MB, o mesmo limite prático já documentado na
  Etapa 5). Escala: importar 100–300 currículos é operação de minutos
  neste desenho; uma base de ~170 mil currículos NÃO é trabalho para
  esta tela — é migração própria, com lote servidor-a-servidor (fica
  registrado como etapa futura, não foi forçado aqui).
- **Registro do importado**: origem `importado`, quem importou,
  data/hora, nome do arquivo, lote, selo da triagem e os **dados
  extraídos** do texto (nome, celular, e-mail, CEP, cidade, UF —
  extração de melhor esforço com os mesmos padrões da triagem; para
  foto, o nome vem do nome do arquivo). O texto extraído (normalizado,
  truncado em 12 mil caracteres) fica guardado como índice de busca.
- **Série IMP (complemento dele, ~19:40)**: o importado ganha um código
  próprio, de série distinta dos códigos de participação — **`IMP-0001`,
  `IMP-0002`, ...**, de um contador atômico no KV (`panel:cvimp:seq`,
  INCR) que só anda para a frente: código nunca é reutilizado e só
  arquivo efetivamente guardado consome número. A origem fica óbvia em
  qualquer consulta/relatório (código de participante é SÓ número; o do
  importado começa com IMP-). O código aparece no **relatório da
  importação**, no **cartão** da pasta e na **busca**, e resolve para o
  registro pelo índice `panel:cvimp:bycode:<codigo>`
  (`buscarImportadoPorCodigo`). A chave interna de
  armazenamento/download continua sendo o id aleatório (`imp-...`).
- **Busca nesta etapa**: texto livre (código IMP, nome, nome do arquivo,
  cidade e o texto do currículo — cobre cargo/profissão) + filtro por
  **UF**, na ação `listCurriculosImportados`. A busca por **RAIO DE
  CEP** fica para a etapa seguinte — NÃO foi implementada; o CEP já
  fica guardado nos dados extraídos para ela nascer pronta.
- **Cruzamento com participante**: importado **não tem** código de
  participação, **não aparece** na Área do Participante e **não** entra
  nas pastas de trabalho nem na consulta pelo código de participante.
  O celular extraído fica indexado (`panel:cvimp:bycel:<celular>`) —
  **limitação registrada**: se o mesmo celular participar do desafio um
  dia, os registros AINDA NÃO se encontram automaticamente na consulta;
  o índice está pronto para esse cruzamento ser ligado numa etapa
  futura, sem fusão forçada agora.
- **Correção de passagem no front**: o handler das abas do painel
  passou a selecionar só `button[data-aba]` — antes ele pegava todos os
  botões dentro de `.abas`, incluindo os de filtro das pastas de
  currículos, que disparavam a troca de aba por engano.
- Testes: `test/teste-importacao-curriculos.mjs` **42 PASS · 0 FAIL**
  (master importa, comum recebe 403, admin importa pelo papel, re-seed
  preserva o nível, travas por arquivo, série IMP sequencial e buscável,
  separação nos dois sentidos, download com/sem sessão); bateria
  completa do pacote **329 PASS · 0 FAIL**.

## Etapa 8 — Caminhos alternativos de envio do currículo (21 dez 2026, noite)

Decisão do Augusto em 21 dez 2026 (21:13, desenho delegado à Muse):
**caminhos alternativos — envio pela ferramenta dispensa o aviso no
WhatsApp**. Quem envia o currículo pela Área do Participante (após
confirmar o celular) fica **completo** automaticamente; quem prefere o
WhatsApp usa só ele. Um caminho só basta — ninguém precisa fazer os
dois, nem clicar duas vezes.

- **Tela final do desafio** (`desafios/profissoes.html`, caminhos vaga
  e Banco de Oportunidades): chamada **"Escolha UM caminho — um só
  basta:"** (`#chamadaUmCaminho`) acima da fileira de botões; a
  explicação do botão "📎 Enviar meu currículo por aqui" passou a dizer
  que enviando por ali a participação já fica **completa** — **não
  precisa avisar no WhatsApp** (a explicação da confirmação por código
  foi mantida). No caminho "só participou", a chamada some junto com os
  botões de envio (regra da Etapa 6 intacta).
- **Área do Participante** (`participante/index.html`): toda mensagem
  de sucesso do envio do currículo (foto, verde, faltantes e genérica)
  fecha com a frase: "Pronto! Seu currículo já está com a gente. Você
  NÃO precisa avisar no WhatsApp — sua participação já está completa e
  os recrutadores já veem seu currículo." (constante `CV_COMPLETO` em
  `enviarArquivoCv`).
- **Nada muda** no fluxo de confirmação por SMS, nas travas
  anti-bypass, nem no botão do WhatsApp (segue como alternativa).
- Testes: fiação headless da tela final **18 PASS** (+1 FAIL
  pré-existente de rede sob `file://`, idêntico no arquivo original —
  a página busca os contadores na API ao carregar); bateria completa
  do pacote **329 PASS · 0 FAIL**.
- **Regra de 21 dez 2026 — currículo só com o teste feito
  (amarração).** Decisão do Augusto (21:23): o envio do currículo
  pela ferramenta é só para quem **fez o Desafio** — o código de
  participação é a chave (a Área já exigia o código para consultar e
  enviar; a regra passou a estar **escrita** junto ao Passo 3 da
  Área, com o atalho "🚀 Fazer o Desafio agora" para quem ainda não
  fez). **Experimento de 10 dias (até 31 dez 2026):** medir o
  fluxo; se a adesão cair, volta o plano B guardado: recomendar
  forte o teste, aceitar o currículo sem ele e marcar **"sem
  teste"** para o recrutador.

## Etapa 9 — Nível Diretoria: segunda senha de 8 dígitos (21 dez 2026, noite — PUBLICADO)

Desenho do Augusto (21 dez 2026, ~19:40; estava agendado para 22 dez
10h e ele antecipou para a noite de 21 dez): por cima do login
usuário + senha principal, quem se identifica com **cargo de diretoria**
precisa de uma **segunda senha de 8 dígitos** ("senha complementar")
para liberar os poderes de diretoria. A lógica anti-fraude é a dele:
um recrutador mal-intencionado que se identifique como "diretoria"
com a própria senha de login **não entra** — a senha de diretoria tem
8 dígitos e é outra.

- **Cargos de diretoria** (lista dele): diretor, diretor geral,
  diretor de recursos humanos, gerente geral de recursos humanos,
  gerente geral, presidente, CEO. Comparação sem caixa e sem acento
  (`cargoEhDiretoria` em `api/panel.js`): igualdade ou prefixo com
  fronteira de palavra — "diretor" cobre "diretor comercial", "gerente
  geral" cobre "gerente geral de RH"; formas femininas (diretora,
  presidenta) incluídas. Cargo comum ("gerente de RH", "analista",
  "recrutador") **não** casa.
- **Onde a senha é pedida:** (1) na **identificação** — o formulário
  mostra o campo extra só quando o cargo digitado é de diretoria
  (caixa escondida ligada ao campo cargo; a trava de verdade é o
  servidor: cargo de diretoria + segunda senha cadastrada + sessão não
  desbloqueada = salvar exige a senha2 certa, senão nada é salvo);
  (2) na **caixa de desbloqueio** no topo do painel (ação
  `unlockDiretoria`), visível só para quem tem segunda senha
  cadastrada. O desbloqueio em si não exige identificação salva — ele
  só marca a sessão; toda ação que usa o poder continua atrás do
  portão da identificação. Quem tem cargo de diretoria mas **não** tem segunda
  senha cadastrada salva a identificação normalmente — e continua sem
  poder nenhum (sem `dirHash` não existe desbloqueio).
- **Poderes liberados com o desbloqueio (vale só para a sessão; login
  novo nasce travado):** importar currículos (`importCurriculos`),
  importar bases/listas do grupo (`importGroupList`), retirar lote
  importado (`removeGroupImportBatch`) e **excluir definitivamente**
  (`excluirParticipante`, `excluirCurriculo`,
  `excluirCurriculoImportado` — ações novas; a de participante espelha
  a exclusão da Área: lápides primeiro e limpeza completa, inclusive
  alertas/observações de grupo e entradas importadas do celular).
- **RE-GATE:** a marca `master` (item 12) **não autoriza mais**
  importar sozinha — nem o papel de admin. `master` fica no registro
  como histórico/exibição; quem autoriza é `session.diretoria` +
  `dirHash` presente. `canImportCurriculos` (login/`me`/lista de
  importados) passou a refletir o desbloqueio da sessão.
- **RH comum não muda:** consultar, pastas, reservar, registrar
  contratação, anotações e observações seguem iguais, sem campo extra
  e sem pedido de segunda senha. RH **não pode** excluir, importar,
  trocar o celular do candidato (nenhuma ação do painel altera o
  celular — a ficha é somente leitura nesse campo) nem alterar campos
  protegidos.
- **Segurança:** a segunda senha vive só como **hash PBKDF2**
  (`dirHash` no registro do usuário, mesmo padrão da senha principal),
  gravado pelo seed a partir da seção "SENHAS DE DIRETORIA" do arquivo
  oficial de senhas — o valor em texto puro só existe nesse arquivo.
  Erro na segunda senha conta na **mesma trava do login** (chaves
  `panel:loginfail/panel:loginlock` por usuário+IP: 5 erros → 15 min);
  a senha nunca aparece em log nem em resposta. Re-seed sem o campo
  `dirHash` **preserva** a segunda senha já cadastrada.
- **Quem tem:** Augusto, Aline e Sueli (valores somente no arquivo
  oficial de senhas, seção própria).
- Testes: `test/teste-diretoria.mjs` novo (**47 PASS**) cobrindo
  reconhecimento de cargo, vitrine do front-end, RH sem incômodo e sem
  poderes, exigência na identificação (400/401/200), trava de 5 erros
  (429 e destrava), re-gate do master, exclusões com lápide respeitada
  pela sincronização, desbloqueio por sessão e preservação no re-seed;
  `teste-importacao-curriculos` e `teste-importacao-grupo` ajustados ao
  re-gate (desbloqueio antes de importar). Suíte completa do pacote:
  **381 PASS · 0 FAIL** (14 arquivos).

## Etapa 10 — Senhas principais de 6 dígitos numéricos (21 dez 2026, 22:10 — PUBLICADO)

Ordem do Augusto (21 dez 2026, 22:10): as senhas principais longas da
revisão de 19 dez eram difíceis demais de decorar e digitar. TODAS as
senhas principais dos 6 usuários (augusto, danilo, fernanda, sueli,
aline, gustavo) foram trocadas por **senhas de 6 dígitos numéricos**,
únicas (nenhuma igual à outra) e sem sequências óbvias (nada de
corrida crescente/decrescente, repetição, padrão ou ano). A troca
valeu pelo mesmo caminho de sempre: valores novos no arquivo oficial
de senhas (fora do repo), hashes PBKDF2 gerados na hora pelo
`seed/sincronizar-base.mjs` (`seedUsers`) e seed rodado em produção —
as senhas antigas pararam de funcionar (verificado: login novo dos 6
= 200; senha antiga = 401). **Nada mais mudou:** a trava de login
(5 erros → 15 min por usuário+IP) segue igual, e a **segunda senha de
diretoria (8 dígitos, Etapa 9) ficou exatamente como estava**. Suíte
completa do pacote após a troca: **381 PASS · 0 FAIL** (14 arquivos).

## Etapa 11 — Busca do importado só pelos números (21 dez 2026, 22:40 — PUBLICADO)

Pedido do Augusto (21 dez 2026, 22:40, testando a importação dos 49
currículos): o recrutador **não deve precisar digitar o prefixo
"IMP-"** para achar um currículo importado — digita **só os números**
da sequência (49, 0049, 12345...) e o sistema encontra. Implementado
(item 14 do cabeçalho de `api/panel.js`):

- **Resolvedor único** `codigoImpDeEntrada(entrada)` (exportado):
  aceita o código completo ("IMP-0049", qualquer caixa) ou só os
  dígitos, normaliza zeros à esquerda e devolve o canônico
  `IMP-<seq com no mínimo 4 dígitos>`; lixo e sequência zero → null.
- **Consulta pelo código** (`lookupParticipant`): o portão de código
  aceita também a forma "IMP-…" (só nesta ação) e normaliza zeros à
  esquerda da sequência; a ação resolve participante E importado com
  os mesmos dígitos — achando os dois, devolve os dois (importado no
  campo `curriculoImportado`); achando só o importado, responde 200
  com `participant: null` em vez do 404; o 404 antigo só volta quando
  não existe nenhum dos dois. A tela mostra o cartão do importado
  (sozinho ou logo abaixo do cartão do participante, com o título
  "Currículo importado com o mesmo número").
- **Pesquisa da pasta de importados** (`listCurriculosImportados`):
  busca de dígitos (ou do código completo) casa a sequência EXATA,
  além da busca por texto de sempre.
- Nada mais mudou: código de participante segue resolvendo
  participante, "IMP-0049" completo segue funcionando nos dois
  lugares, e as demais ações seguem exigindo código só numérico.

Teste novo `test/teste-busca-imp-digitos.mjs`: **25 PASS · 0 FAIL**
(unidade do resolvedor; 49/0049/IMP-0049 equivalentes; participante
preservado; colisão participante '1' × IMP-0001 devolve os dois;
404s mantidos; pesquisa da pasta). Suíte completa do pacote:
**414 PASS · 0 FAIL** (15 arquivos).

## Etapa 12 — Trava de repetidos na importação (21 dez 2026, 22:46 — PUBLICADO)

Pedido do Augusto (21 dez 2026, 22:46): prestes a subir outra leva de
~49 currículos, ele desconfiou que os arquivos tinham se misturado com
os da primeira leva — o sistema tem que **recusar automaticamente o
arquivo exatamente repetido**. Implementado (item 15 do cabeçalho de
`api/panel.js`):

- **Hash do conteúdo**: cada importado guarda o SHA-256 dos bytes
  exatos no meta (`hashConteudo`) e o índice
  `panel:cvimp:byhash:<hash> -> id` (em `api/_curriculo.js`:
  `hashDoConteudo`, `buscarImportadoPorHash`; `salvarCurriculoImportado`
  mantém o índice; `apagarCurriculoImportado` o limpa — reimportar
  após exclusão definitiva é permitido).
- **Na importação** (`importCurriculos`): triagem → conferência do
  hash sob `withLock` por hash → se já existe, o arquivo volta no
  relatório do lote com `erro: 'repetido'`, `codigo` do IMP original e
  a mensagem "Repetido — este arquivo já foi importado como IMP-XXXX.
  Não foi guardado de novo." (a tela já exibe a mensagem por arquivo);
  a resposta ganha o contador `repetidos`. Repetido **não consome**
  número da série IMP. Vale para duplicado dentro do mesmo envio.
  Arquivo diferente da mesma pessoa **não** é repetido — a trava é do
  arquivo, não da pessoa.
- **Backfill obrigatório e idempotente**
  (`garantirIndiceHashImportados`): os 49 da primeira leva entraram
  antes do índice — a função relê cada arquivo guardado, calcula o
  hash e popula meta + índice. A importação o dispara uma única vez
  (flag `panel:cvimp:hashidx:v1`); a ação de administração
  `backfillHashImportados` (chave do painel) o força e devolve as
  contagens. **Gêmeos pré-trava** (o mesmo arquivo importado 2x antes
  da trava — a primeira leva real tinha: 49 registros, 20 conteúdos
  distintos) contam como conferidos pelo dono do índice, sem virar o
  ponteiro entre eles.
- **Verificação no ar (21 dez, ~23:0x)**: backfill real devolveu
  `total 49, indexados 49, semArquivo 0`; após o ajuste dos gêmeos,
  rodadas seguintes: `indexados 0, jaOk 49` (índice completo e
  estável). Sem a chave → 401.

Teste novo `test/teste-duplicados-importacao.mjs`: **22 PASS · 0
FAIL** (mesmos bytes 2x → repetido do IMP original; duplicado no
mesmo envio; arquivo diferente da mesma pessoa entra; backfill via
ação de administração pega o legado simulado; backfill preguiçoso
dentro da importação pega o legado seguinte; gêmeos pré-trava;
exclusão libera o hash). Ajuste incidental: o bloco RE-GATE de
`teste-importacao-curriculos.mjs` reimportava os bytes do IMP-0001 —
passou a usar um arquivo diferente da mesma pessoa. Suíte completa do
pacote: **476 PASS · 0 FAIL** (17 arquivos, já com a busca por CEP em
desenvolvimento no pacote).

## Etapa 13 — Busca por CEP com raio + ver currículo completo (21 dez 2026, 22:45–22:54 — PUBLICADO)

Pedido do Augusto (21 dez 2026, 22:45; ideia convergente do Fábio,
da Letícia e da Aline — caso concreto da Aline: escritório em
Pinheiros, candidatos a até 10 km), com quatro refinos na mesma
passada (22:48, 22:50, 22:51 e 22:54). Implementado (item 16 do
cabeçalho de `api/panel.js`):

- **Ação `buscarPorCep`** (sessão + identificação, como as demais
  leituras): **passo 1 = CEP da vaga** (onde o candidato vai
  TRABALHAR); **passo 2 = raio de moradia** (onde o candidato MORA) —
  chips de 5, 10, 15, 20, 25, 30, 40, 50 e 60 km OU qualquer valor
  digitado de **1 a 2.000 km** (vale achar quem mora em Porto Seguro,
  a mais de 1.000 km). O raio é sempre **ATÉ** X km (de zero até o
  valor); a tela abre com o total "Tem N candidatos até X km desta
  vaga". Cobre as **duas coleções** (recepcionados `panel:cv*` +
  importados `panel:cvimp*`), cada resultado com o selo da coleção.
- **Coordenadas**: cadeia de fontes gratuitas — **AwesomeAPI**
  (lat/lng em nível de rua), **ArcGIS World** (endpoint aberto da
  Esri, nível de rua) e **BrasilAPI CEP v2** como última reserva
  (as coordenadas dela são o **centro da cidade** — aproximação).
  Cache no KV em `panel:cepgeo3:<cep8>` (positivo OU negativo
  definitivo; falha de rede **não** é cacheada; resultado da
  reserva-centro vale 7 dias, negativo 30 dias — o de rua é
  definitivo). Distância: **haversine**. **Lições da verificação no
  ar (na mesma noite, em duas rodadas)**: (1) a rajada paralela de
  ~49 CEPs fez a fonte gratuita recusar parte das consultas
  (limite de ritmo) e vaga + candidatos caíram todos no centro da
  cidade da reserva — distâncias de **0 km** para candidatos a
  ~14 km; (2) mesmo sem rajada, a AwesomeAPI **não respondeu
  utilizável a partir da rede da Vercel** (do terminal ela
  responde; da função, não) — quem salvou foi o **ArcGIS**, que
  responde da Vercel com ponto de rua. Correções aplicadas:
  resoluções novas em **levas de 4**, **segunda tentativa** na
  primeira fonte após pausa curta, **ArcGIS como segunda fonte**,
  TTL curto para o resultado de centro de cidade e **prefixo de
  cache novo a cada contaminação** (v1 e v2 ficaram órfãos).
  **Reverificação real** (vaga na Av. Paulista, base real de 75
  currículos): centro da vaga = ponto ArcGIS da Paulista;
  IMP-0043 (CEP 05763-000) mediu **14,1 km** (fora do raio de 10,
  como devia); IMP-0038 (05677-000) mediu **10,3 km** pelo ponto
  do ArcGIS (a AwesomeAPI poria ~4,7 km — o ponto de um CEP varia
  um pouco entre fontes; é a natureza da busca por CEP, e a
  distância exibida é sempre a medida de verdade, nunca zero
  disfarçado). Raio 10 → 0 dentro (o mais perto está a 10,3 km);
  raio 30 → 5 dentro, ordenados; busca quente em ~0,8 s.
- **CEP do recepcionado**: envios novos guardam os dados extraídos
  na meta (`participante.js` passou a usar `triarCurriculoCompleto`,
  que agora repassa `nomeEsperado`); metas antigas sem dados são
  completadas **na busca** — lê o arquivo, extrai e grava de volta
  uma única vez (`atualizarDadosCurriculo` em `_curriculo.js`). O
  importado já nascia com dados.
- **Cruzamento cidade × estado (22:51)**: numa base de 10 mil, só
  ~2 mil têm CEP — quem não tem **não fica invisível**. Do CEP da
  vaga saem cidade + UF (a fonte devolve), e a resposta agrupa nesta
  ordem: **(1) `dentro`** — com CEP, dentro do raio, distância
  medida, no mapa; **(2) `mesmaCidade`** — não medido (sem CEP, ou
  CEP não localizado; o cartão mostra a situação real), da mesma
  cidade da vaga, selo "achado pela cidade — sem CEP: distância não
  medida"; **(3) `mesmoEstado`** — idem pelo estado. Quem teve a
  distância **medida e ficou fora do raio NÃO entra** nos grupos
  2/3. Sem CEP e sem cidade/UF que cruze: segue na seção
  `semLocalizacao`, visível, com o motivo. Fluxo-alvo: o recrutador
  chama o candidato do grupo 2/3 no **WhatsApp** (botão no cartão) e
  pergunta o CEP para confirmar bairro/região.
- **Mapa (22:50)**: Leaflet + OpenStreetMap (gratuito, sem chave)
  sobre a MESMA busca: vaga no centro, círculo do raio, um pino por
  candidato do grupo 1 (a resposta traz `lat`/`lng` de cada um e o
  `centro`); clicar no pino **destaca o candidato na lista**. Se o
  mapa falhar (CDN/tiles fora), a lista segue sozinha — o código do
  mapa é isolado em try/catch e a lista é renderizada antes.
- **Privacidade do mapa (22:53, observação do Fábio)**: o marcador
  da vaga é rotulado por **rua + bairro** do CEP (`vagaRua`/
  `vagaBairro` na resposta) — nunca o número/prédio exato da
  empresa; os pinos são o ponto do CEP do candidato (rua/região),
  nunca a casa de ninguém. Nota na tela: "Pesquisa interna da
  empresa — o candidato não vê esta busca." Tudo vive só no painel
  logado; a Área do Participante não lê nada disto.
- **Pastas no resultado (22:54)**: cada resultado **recepcionado**
  traz os botões das pastas do recrutador (a MESMA ação
  `toggleFolder` do cartão; estado em `myFolders` na resposta).
  **Importado** não tem código de participante e as pastas são por
  código: o cartão dele mostra a explicação curta em vez de botão
  morto (a fusão importado×participante segue etapa futura — ver
  Etapa 7).
- **Ver currículo completo (22:48)**: além do download existente,
  os GETs `verCurriculo`/`verCurriculoImportado` servem o mesmo
  arquivo com `Content-Disposition: inline` (PDF/imagem abrem em
  tela; mesma sessão do download) e as ações `textoCurriculo`/
  `textoCurriculoImportado` devolvem o **texto completo** extraído
  (`textoCompletoCurriculo*` em `_curriculo.js`, sem o truncamento
  do índice de busca). Botões nos cartões das duas pastas, no
  cartão do importado da consulta e em todos os resultados da
  busca. Foto não tem texto: a tela manda abrir o arquivo.
- **Erros claros**: CEP da vaga malformado ou não localizado → 400
  com mensagem direta; raio fora de 1–2.000 → 400; sem sessão → 401.

Teste novo `test/teste-busca-cep.mjs`: **35 PASS · 0 FAIL**
(unidades de distância/normalização; busca nas duas coleções com
cache de coordenadas semeado — determinístico, sem rede; write-back
da meta antiga; cruzamento cidade/estado completo, inclusive a
regra "medido fora do raio não cai no fallback"; raio livre de
2.000 km alcançando Salvador; erros 400/401; texto completo; GET
inline × attachment). Suíte completa do pacote: **471 PASS · 0
FAIL** (17 arquivos).

**Mapa — satélite + zoom suave (21 dez 2026, 23:22 — PUBLICADO):**
ele testou o mapa, aprovou e pediu dois ajustes, só em
`painel/index.html`. (1) **Visão de satélite**: segunda camada base
com os tiles abertos **Esri World Imagery** (gratuitos, sem chave —
Google Maps fora, exige chave paga) e um controle próprio, simples
e grande, no canto do mapa: **"🗺️ Mapa" × "🛰️ Satélite"**; a troca
só substitui a camada base (pinos e círculo do raio ficam) e a
escolha sobrevive ao redesenho de uma nova busca. A privacidade
vale nas duas visões: pino = rua/região do CEP, nunca a casa de
ninguém. (2) **Zoom suave**: o mapa nasce com `zoomSnap: 0,25`,
`zoomDelta: 0,5` (botões e duplo clique andam meio nível) e
`wheelPxPerZoomLevel: 140` (roda do mouse bem mais lenta); pinça
normal no celular; e clicar num pino **não** chama `fitBounds` nem
muda o zoom — só destaca o cartão na lista (o `fitBounds` restante
é só o enquadramento inicial de cada busca nova). Teste novo
`test/teste-mapa-cep.mjs` (jsdom + Leaflet falso registrando as
chamadas): **28 PASS · 0 FAIL**. Suíte completa: **525 PASS · 0
FAIL** (19 arquivos).

## Etapa 14 — Registro de contratação completo: regimes + não contratação com motivos e alerta (21 dez 2026, 23:37 — PUBLICADO)

Pedido do Augusto, com a constrição expressa dele na mesma noite:
melhoria **estritamente aditiva** — "Não pode atrapalhar nada.
Sistema, acessos, nada." Nada de login, senhas (principal e
diretoria), seed, sessões ou regras de acesso foi tocado (item 17
do cabeçalho do `api/panel.js`).

- **Regimes de contratação**: o seletor do registro tinha só CLT e
  PJ. A lista fechada `REGIMES_CONTRATACAO` (em `api/panel.js`,
  validada no `registerHiring` e nas opções do `<select>` da tela,
  que abre o formulário com o rótulo "Regime de contratação" em
  destaque) soma os modelos reais do mercado, cada um com base
  legal conferida em fonte oficial (planalto.gov.br): **Temporário**
  (Lei nº 6.019/1974), **Intermitente** (CLT, art. 443, § 3º, e
  art. 452-A — Lei nº 13.467/2017), **Estágio** (Lei nº
  11.788/2008), **Aprendiz** (Lei nº 10.097/2000; CLT, art. 428),
  **Autônomo** (CLT, art. 442-B — Lei nº 13.467/2017) e **Diarista**
  (trabalho eventual por diária; LC nº 150/2015, art. 1º). O regime
  gravado segue indo para `cross.hiring` e para o snapshot do grupo
  (CNPJ + centro de custo), como sempre.
- **Não contratou → motivos + alerta na hora**: ações novas
  `registerNaoContratacao`/`removeNaoContratacao` gravam o desfecho
  em `cross.naoContratacao` (motivos obrigatórios, máx. 1.000), com
  a MESMA trava de dono do registro de contratação (409 ao
  sobrescrever o de outro, 403 ao desfazer o de outro; admin pode).
  A consulta expõe o registro em `cross.naoContratacao` e o cartão
  mostra o selo "❌ NÃO CONTRATADO". No mesmo bloco da tela, o
  recrutador pode marcar "registrar também o ALERTA DO GRUPO" — o
  alerta nasce pela ação `setGroupAlert` de sempre (lista fechada
  de motivos do alerta + texto curto = os motivos), visível só
  dentro do grupo e nunca na Área do Participante.
- **Permissão (decisão dele, conferida)**: registrar alerta e
  motivos NÃO exige diretoria — `setGroupAlert` nunca teve essa
  trava e as ações novas também não têm; qualquer recrutador logado
  e identificado registra. Diretoria segue exigida só para importar
  (`importCurriculos`, `importGroupList`) e excluir
  (`excluirParticipante`, `excluirCurriculo`,
  `excluirCurriculoImportado`). Editar/remover o alerta: quem
  registrou ou o admin, como sempre.
- **Testes**: `test/teste-contratacao-regimes.mjs` novo — **36 PASS
  · 0 FAIL** (os 6 regimes novos gravando + regime inválido 400 +
  CLT/PJ intactos; motivos obrigatórios; trava 409/403 da não
  contratação; alerta do fluxo visível para a filial e invisível
  para fora do grupo e para a Área; recrutador sem diretoria
  registrando alerta/motivos e levando 403 em importar/excluir —
  inclusive o admin sem desbloqueio). Suíte completa do pacote:
  **561 PASS · 0 FAIL** (20 arquivos).

## Etapa 4 — Alerta do Grupo Empresarial + Observações do Grupo (21 dez 2026, PREPARADO, não publicado)

Pedido das empresas parceiras (via Augusto, 21 dez 2026): unidades do
mesmo grupo empresarial (ex.: escritórios em 16 capitais) precisam "se
conversar" — um alerta de **não contratar** registrado por uma unidade
(processou a empresa, roubou, crime) tem que aparecer para **todas as
unidades do grupo** na consulta pelo código, e só para elas.
Especificação completa: **ALERTA-GRUPO-EMPRESARIAL.md** (neste pacote).
Resumo do desenho implementado no pacote local:

- **Grupo = raiz do CNPJ** (8 primeiros dígitos) da identificação do
  usuário; matriz e filiais caem no mesmo grupo sozinhas. Cadastro do
  grupo (`panel:group:<raiz>`: CNPJs + unidades com nome fantasia,
  centro de custo e `regimePadrao`) alimentado a cada identificação
  salva.
- **Alerta vermelho** (`panel:galert:<raiz>:<codigo>`): um por
  (grupo, candidato), motivo de lista fechada + texto curto, aparece
  ANTES de qualquer ação no cartão (banner pulsante) e como selo nos
  cartões-resumo — só dentro do grupo; nunca na Área do Participante.
  Alterar/remover: só quem registrou ou o admin (409/403 nomeando o
  dono, mesmo padrão das outras travas); remoção suave com trilha.
  Admin pode endereçar o grupo pela raiz (válvula a pedido da empresa).
- **Observações do grupo** (`panel:gobs:<raiz>:<codigo>`): desempenho/
  experiência (com dias), visíveis ao grupo, separadas do alerta e da
  observação privada (que continua só de quem escreveu).
- **Contratação** ganha `cnpj`, `centroCusto` e a fotografia
  `regimePadraoUnidade` do cadastro do grupo.
- **Exclusão definitiva** apaga alerta/observações em todos os grupos
  (índice `panel:galert:bycode:<codigo>`).
- **Importação em massa da lista do grupo** (desdobramento pedido pela
  Aline, RH de grupo com 14 empresas, em 21 dez 2026 — especificação na
  seção 9 de ALERTA-GRUPO-EMPRESARIAL.md): a empresa manda um arquivo
  com **nome+celular (sem CPF)** de ex-funcionários que não podem ser
  contratados; o admin importa endereçando o grupo pela raiz. Cada
  número vira entrada **dormente** por (grupo, celular)
  (`panel:gimport:<raiz>:<celular>`, lotes em `panel:gimportbatch:*`) —
  não cria participante nem notifica ninguém. O casamento é na consulta
  pelo código: banner de **atenção** âmbar com o **nome da lista** (a
  lista pode ter número reciclado — o recrutador confere a identidade e
  pode descartar o aviso para aquele código, descarte registrado na
  entrada). Normalização de números antigos (máscara, 55, nono dígito;
  fixo/DDD inválido voltam no relatório para a empresa corrigir — só as
  linhas inválidas são ecoadas). Empresa pode pedir a retirada de um
  lote ou substituir a lista; a exclusão definitiva do participante
  apaga também a entrada importada do celular dele (índice
  `panel:gimport:bycel:<celular>`). Testes:
  `test/teste-importacao-grupo.mjs` **39 PASS · 0 FAIL**; bateria
  completa do pacote **240 PASS · 0 FAIL**.
- Testes: `test/teste-grupo-empresarial.mjs` **32 PASS · 0 FAIL**;
  bateria antiga completa sem regressão (**169 PASS · 0 FAIL**).
- **Estrutura real de um grupo (planilha da Aline, 21 dez 2026):** o
  primeiro cadastro concreto de grupo está em
  `seed/grupo-aline-estruturado.json` — 3 empresas contratantes
  (Nova Brasil = PJ; MX e MX7 = CLT), 5 escritórios e 24 centros de
  custo/equipes ativos; no desenho, unidade e centro de custo viram
  **seleção dessa lista** na identificação e no Registrar contratação
  (não texto livre), e o regime aponta a empresa contratante pela
  regra do grupo. Especificação: seção 10 de
  ALERTA-GRUPO-EMPRESARIAL.md (inclui as pendências de confirmação com
  a Aline: MX × MX7 por equipe e o escritório da Equipe Jurídico
  Comercial; e a observação de que as 3 empresas têm raízes de CNPJ
  diferentes — primeiro caso da fusão manual de grupos).
- **NÃO publicado**: publicar só com a palavra do Augusto, junto com a
  atualização da Política de Privacidade.

## Etapa 3 — Área do Participante (construída em 18 dez 2026, mesmo pacote)
- `api/participante.js` — função irmã, lê o MESMO KV do painel. Ações:
  `solicitarConfirmacao` e `confirmarCodigo` (confirmação de posse do celular,
  ver item 2 da revisão de segurança), `consultar` (só com a sessão da
  confirmação; código + celular da sessão batendo no mesmo registro; erro único
  e neutro), `recuperarCodigo` (só com a sessão da confirmação), `salvarAvisos`
  (só guarda a preferência `avisos_celular`; o envio de AVISOS está DESLIGADO —
  a função não envia aviso nenhum; o único envio possível é o código de
  confirmação, pelo provedor configurado) e `excluirMeusDados` (só com a sessão
  da confirmação; exclusão DEFINITIVA com lápides — ver item 4 da revisão).
- Status suave calculado das pastas de todos os recrutadores + contratação,
  prioridade Contratado > Entrevista > Banco de Oportunidades > Em espera > Em análise.
  A pasta negativa interna é ignorada de propósito: a palavra nunca aparece em
  nenhuma resposta da área. Visualizações mostram 1º nome do recrutador + nome
  fantasia + data/hora (adendo 6.1 da spec). SOMENTE LEITURA: nenhum canal de
  mensagem do candidato para a empresa (adendo 7.1).
- `participante/index.html` — página própria no mesmo visual do painel (clara,
  botões grandes): fluxo em 3 passos (celular → código de confirmação → código
  de participação), recuperação de código após a confirmação, andamento
  completo, opt-in de avisos com o texto honesto da spec e "Excluir meus dados"
  pequenininho com confirmação em duas etapas.
- `participante/bloco-desafio.html` — a linha discreta de entrada para a página
  do desafio (ao lado do campo do celular): "Já participou e tem seu código?
  👉 Acompanhe seu andamento", apontando para `/participante/`.
- Para o histórico de participações (spec 2.5), o `syncParticipants` do
  `panel.js` mantém a chave `panel:participations:<codigo>`
  (lista por código, sem duplicar em re-sincronizações).
- Para entrar no ar falta o MESMO passo externo do painel (KV + `PANEL_API_KEY`
  na Vercel, ver README-JONATHAN.md). Nada foi mergeado: tudo segue nesta branch.

## Testes (local, 19 dez 2026 — baterias completas nesta branch, pasta `test/`)
Todas sobem as funções de verdade (HTTP + KV em memória) com dados FICTÍCIOS:
- `test/teste-local.mjs` — painel: **43 PASS, 0 FAIL** (login usuário+senha,
  CNPJ, cruzamento, pastas por usuário, contratação, admin, trava da reserva).
- `test/teste-participante-local.mjs` — área: **36 PASS, 0 FAIL** (fluxo real de
  confirmação com provedor falso capturando o código; sem confirmação nada abre;
  erro neutro idêntico; prioridade completa de status; palavra proibida ausente;
  avisos sem envio; exclusão apagando tudo sem tocar no outro participante).
- `test/teste-seguranca.mjs` — **13 PASS, 0 FAIL** (login sem usuário recusado,
  erro genérico, trava após tentativas — nem a senha certa entra —, trava por
  usuário, destrava após o prazo; área sem provedor falha FECHADO).
- `test/teste-tombstone-codigo.mjs` — **11 PASS, 0 FAIL** (histórico sem nome;
  sync não ressuscita excluído; lápide listável; endpoint de código emite sem
  repetir, nunca devolve o código do excluído e recusa ao esgotar a faixa).
- `test/teste-concorrencia.mjs` — **6 PASS, 0 FAIL** (syncs simultâneas sem
  perda; reserva simultânea = um 200 e um 409; contratação+convite simultâneos
  gravados; exclusão simultânea à sync vence).
- `test/teste-xss.mjs` — **7 PASS, 0 FAIL** (jsdom: payloads de script/img
  vindos "do Forms" aparecem como texto e nunca executam, nas duas páginas).
- `test/teste-codigo-numerico.mjs` — **33 PASS, 0 FAIL** (2ª revisão do
  Jonathan: código do participante SÓ NUMÉRICO — sync ignora código falso,
  400 em toda ação do painel e da área, front-end nunca transforma código
  falso em botão/onclick; a TRAVA DA CONTRATAÇÃO — outro recrutador não
  sobrescreve (409 nomeando quem registrou) nem desfaz (403), o registrador
  e o admin podem alterar; e o rótulo da pasta de guarda conferido como
  "Banco de Oportunidades").
- **Total: 149 PASS, 0 FAIL.**
O que NÃO foi testado (depende do passo do Jonathan): o deploy real na Vercel, a
leitura/escrita no KV de produção e o envio real do código de confirmação por
um provedor de SMS/WhatsApp.

## Etapa 15 — FLUXO NOVO DE ENVIO: currículo primeiro, Desafio vira convite (22 dez 2026, 00:30 — PUBLICADO)

Autorização expressa do Augusto (22 dez 2026, 00:30: "pode subir, pode atualizar"),
a partir da prévia aprovada `previa-novo-envio-com-convite-teste` (v3). A
amarração da Etapa 8 (currículo só com o teste feito) está SUBSTITUÍDA por
este desenho. Restrição dele respeitada à risca: "Não pode atrapalhar nada" —
login, senhas (principal e diretoria), seed, sessões e regras de acesso
intocados; participantes e importados existentes intactos; painel igual.

### O desenho
- **Jogar é LIVRE**: a página do Desafio não pede mais nome/celular para
  jogar. Nada é registrado ao jogar — nem nome, nem celular, nem resultado.
  Os contadores anônimos de visita/rodada continuam (base do relatório de
  fluxo: visitas × rodadas × envios).
- **Tela final do jogo** mostra o resultado e DUAS escolhas:
  [📎 Enviar meu currículo com este resultado junto] e [🎯 Só brincar].
  "Só brincar" não registra nada. "Enviar" deposita o resultado no
  servidor (`registrarResultado`) e recebe um **token de uso único**
  (TTL 2h, chave `panel:resultado:<token>`), guardado no sessionStorage;
  a Área o apresenta na conclusão. Token apresentado é APAGADO na hora —
  anexado ou não, não serve para um segundo envio.
- **Área — fluxo de ENVIAR novo** (modo `?ir=enviar`; o modo acompanhar
  NÃO mudou):
  1. **Anexar o currículo primeiro** — upload ESTAGIADO
     (`estagiarCurriculo`): mesma validação de sempre (formato, 4
     páginas, 5 MB) e a pré-varredura roda na hora. O arquivo fica em
     `panel:cvstage:<token>` (metadados) + `panel:cvstagefile:<token>:<n>`
     (pedaços base64 de 300 KB), amarrado a um token aleatório de 256
     bits que só o navegador da pessoa guarda. **TTL do estágio: 24h**
     (EXPIRE em meta e pedaços). Índice `panel:cvstage:bycel:<celular>`
     liga os estágios ao celular quando ele já foi confirmado na visita.
     Ações irmãs: `estagiadoResumo` (só resumo, só com o token) e
     `descartarEstagiado`. Limite por IP: 20 anexos/h, 30 resultados/h.
  2. **Confirmar o celular** — o fluxo SMS de posse de sempre, intacto.
  3. **Destinos (≥1, pode os DOIS)**: vaga (nome da vaga + "Onde você
     viu essa vaga?", lista fechada `ORIGENS_VAGA`, gravada em
     `origemVaga`) e/ou Banco de Oportunidades (seletor único de área
     com busca, as 60 áreas do sistema; **sem área = 400**, como
     sempre). Nome: o digitado, senão o extraído da pré-varredura,
     senão 400 pedindo o nome. O currículo grava `caminhos: ['vaga',
     'banco']` (os que foram escolhidos) + `caminho` principal
     (compatibilidade com a lógica atual do painel); o painel mostra
     os DOIS selos (`destinoCvHtml` em `painel/index.html`).
  4. **O convite** — só benefícios na tela (a ressalva sobre pontuação
     mora no fim do colchete ALERTA da página do Desafio). Resultado
     carregado aparece como "vai junto" (com opção de não anexar);
     sem resultado, o convite oferece fazer o Desafio (o estágio
     espera no sessionStorage) ou enviar só o currículo.
- **TRAVA DE TENTATIVAS** (servidor, chave
  `panel:diateste:<celular>:<AAAA-MM-DD>` em America/Sao_Paulo, TTL
  36h): no máximo **2 resultados por envio/dia** — vale o escolhido;
  depois de um envio COM teste concluído no dia, novos envios do mesmo
  celular naquele dia **não anexam** resultado novo (avisos
  `limite-tentativas` / `ja-enviou-com-teste-hoje`). A trava NUNCA
  recusa o envio: o currículo vai de qualquer jeito.
- **Conclusão (`concluirEnvio`, exige sessão)**: cria/atualiza a
  participação do celular (índice novo `panel:bycel:<celular>` +
  varredura do índice geral, que pega quem nasceu no Forms/planilha);
  **mesmo celular = mesmo código único**, emitido pelo emissor oficial
  (`api/codigo.js`) quando é novo; o arquivo sai do estágio para a
  coleção oficial (`salvarCurriculo`) e o estágio é apagado; o
  histórico de participações só ganha entrada quando um resultado foi
  anexado de verdade. Celular com exclusão definitiva (lápide por
  celular) recebe **403** — o envio não ressuscita ninguém.
- **Exclusão definitiva** (Área e painel) apaga também os currículos
  ESTAGIADOS daquele celular, o índice `panel:bycel` e a trava do dia.
- A aba "🧑 Só participaram" não recebe mais ninguém pelo fluxo novo
  (quem só brinca não registra); os registros antigos ficam.
- Sync de 10 min, relatórios das 22:35 e o painel inteiro (buscas, CEP,
  importação, diretoria, regimes): INTOCADOS.

### Testes
- Novo `test/teste-fluxo-novo-envio.mjs`: **42 PASS · 0 FAIL** (estágio:
  formato/páginas/tamanho/resumo/descarte; conclusão criando
  participação e código; mesmo celular = mesmo código; destinos
  vaga/banco/ambos com banco sem área = 400; origem gravada; trava de
  2/dia e de 1 envio com teste/dia; envio sem teste aceito; resultado
  anexado quando aceito e token de uso único; acompanhar achando quem
  enviou; exclusão apagando estágio e tudo; lápide barrando o retorno).
  A expiração real do estágio (24h) é provada pela constante exportada
  `STAGE_TTL_S` + pelo comportamento idêntico do token
  descartado/vencido (404/400) — não dá para esperar 24h num teste.
- **Suíte completa do pacote: 603 PASS · 0 FAIL (21 arquivos)** — os
  561 da base, intactos, + os 42 novos.
- Páginas (hidden_files): jornada **89 PASS · 0 FAIL** (atualizado:
  caminhos saíram, ALERTA na ordem nova, TUDO É GRATUITO, outros
  caminhos com SERVIÇO PAGO); área **25 PASS · 0 FAIL** (reescreito
  para o fluxo novo + acompanhar intacto); tela-final **11 PASS ·
  0 FAIL** (reescreito: partida jogada de verdade contra a API real —
  só brincar não registra nada; enviar deposita e navega com o token).

## Etapa 16 — Consulta automática, pastas em todo lugar e aba "📄 Contratos para Assinar" (22 dez 2026)

Pedidos do Augusto em 22 dez 2026 (00:44–00:55), DEPOIS do fluxo novo de
envio (Etapa 15). Melhoria ESTRITAMENTE ADITIVA — a constrição
permanente dele ("Não pode atrapalhar nada. Sistema, acessos, nada.":
login, senhas principal e de diretoria, seed, sessões e regras de
acesso INTOCADOS) valeu de novo. Item 18 do cabeçalho de
`api/panel.js`.

### 1) Consulta automática ("abriu, contou")
- **Participante:** o registro de visualização já existia
  (`cross.consultations`), mas era UMA vez por recrutador (dedupe por
  `userId`). Agora TODA abertura do cartão completo
  (`lookupParticipant`) ACRESCENTA uma entrada `{userId, nome,
  nomeFantasia, ts}` — abriu de novo, registra de novo; guardadas as
  **50 mais recentes**. É o MESMO mecanismo que a Área do Participante
  já lê (`consultar` → `visualizacoes`: primeiro nome + empresa +
  data/hora), então as aberturas do painel alimentam a visão do
  participante sem mecanismo paralelo. A resposta da consulta ganha
  `cross.consultations` (mais recente primeiro) para a seção
  **"👁️ Quem viu"** do cartão; `consultedByOthers` segue UM por
  recrutador (o selo "já consultado por" de sempre). Ver o cartão NÃO
  reserva nem trava nada: quem só viu deixa o candidato livre — a
  vista fica registrada, só isso (caso real citado pelo Augusto: um
  recrutador disse que "não tinha currículo pra ver" tendo aberto 20).
- **Importado:** não tem `cross` — a abertura grava a vista na própria
  meta (`visualizacoes`, em `api/_curriculo.js`, mesmas 50 recentes),
  por dois caminhos: a consulta pelos dígitos do IMP
  (`lookupParticipant`, que já devolvia o importado) e a ação nova
  **`registrarConsultaImportado`** `{id}`, que a tela chama ao abrir o
  cartão completo a partir da pasta de importados ou de um resultado
  da busca por CEP. A resposta traz o resumo com `visualizacoes` e
  `myFoldersImp`. O importado NÃO é avisado de nada.
- **Recepcionado:** a abertura do cartão dele É o `lookupParticipant`
  (o botão "Ver cartão completo" da pasta de recepcionados chama a
  consulta) — registra igual, sem código novo.
- Sem sessão válida, nada registra nem vê: os portões de sempre
  respondem 401/403 antes de qualquer ação.

### 2) Pastas em todo lugar
- A pasta pessoal (`panel:state:<userId>`, `st.folders[<pasta>]`)
  guarda a CHAVE do registro: código numérico do participante OU o
  código da série IMP (`IMP-0049`) do importado — sem colisão possível
  (um é só dígitos, o outro tem o prefixo). Ação nova
  **`toggleFolderImportado`** `{id | codigoImp, folder}` (a
  `toggleFolder` de sempre não muda). `listMyFolders` resolve os dois
  tipos e devolve o importado no formato do resumo dele (a tela
  reconhece por `origem: 'importado'` e renderiza o cartão de
  importado nas pastas). A busca por CEP devolve **`myFoldersImp`** nos
  itens importados e os resultados ganham os mesmos botões de pasta.
- Pasta de importado NÃO gera convite de entrevista (convite mora no
  `cross` do participante) e não aparece na Área de ninguém. Excluir o
  importado (diretoria) limpa as menções ao código IMP nas pastas de
  todos os recrutadores.

### 3) Aba "📄 Contratos para Assinar"
- Nome do Augusto (22 dez, 00:55): o destino da aba é a ASSINATURA.
  NESTA etapa ela nasce como a **pasta segura dos documentos de cada
  contratação**; a aba mostra a explicação + a **biblioteca de
  modelos**. Os documentos de uma contratação vivem no cartão do
  contratado (seção própria sob o registro de contratação).
- **Coleção própria** em `api/_curriculo.js` (nunca se mistura com os
  currículos): `panel:docmeta:<codigo>:<docId>`,
  `panel:docfile:<codigo>:<docId>:<n>`, índice por participante
  `panel:doc:index:<codigo>` e biblioteca `panel:docmodelos`. Mesma
  mecânica de guarda dos currículos (pedaços base64 no KV, tipo
  detectado pelos bytes) via `validarDocumento`: mesmos 5 MB por
  arquivo, teto de páginas PRÓPRIO de **30** (contrato de verdade tem
  mais que as 4 páginas de um currículo).
- **Categoria de lista fechada** (`CATEGORIAS_DOCUMENTO`, conferida no
  servidor; fora da lista = 400): Contrato de trabalho · Contrato de
  prestação de serviço · Termos de comissão · Tabela de comissão ·
  Termo de desligamento · Desempenho/performance · Modelo de contrato
  · Outro.
- **Ações:** `anexarDocumentoContratacao` (exige contratação
  registrada — sem `cross.hiring` = 400; grava quem anexou e quando),
  `listarDocumentosContratacao`, `listarModelosContrato` (a biblioteca:
  todo documento da categoria "Modelo de contrato", visível a todos os
  recrutadores logados), `excluirDocumentoContratacao` (**só nível
  diretoria** desbloqueado — 403 sem) e os GETs `verDocumento` /
  `downloadDocumento` (sessão no token, 401 sem — documento nunca abre
  por link solto).
- A **exclusão definitiva** do participante apaga também os
  documentos da contratação dele, nos DOIS caminhos (painel e Área):
  `apagarDocumentosDoParticipante` no resumo da exclusão.
- A aba nasce **vazia** ("zerada"): nenhum documento é criado pela
  publicação.

### FASE FUTURA — assinatura digital dentro do painel (NÃO construída)
- Destino declarado pelo Augusto (22 dez 2026): a assinatura passa a
  acontecer POR DENTRO do painel — o RH envia o contrato daqui, o
  funcionário assina digitalmente no celular (com reconhecimento
  facial) e o contrato assinado volta para esta mesma pasta. Fase
  prevista para **fim de janeiro/fevereiro de 2027**. Hoje o fluxo
  dele é externo (plataforma de assinatura do Chance na Vaga: imprime
  o contrato, manda pelo WhatsApp do funcionário, ele assina no
  celular e o contrato volta ao sistema) — a aba já guarda o contrato
  assinado que volta desse fluxo. O nome da aba ("📄 Contratos para
  Assinar") já aponta para esse destino.

### Testes
- Novo `test/teste-consulta-pastas-contratos.mjs`: **64 PASS ·
  0 FAIL** — abertura registrando (participante ×3 com repetição,
  recepcionado, importado pela ação e pela consulta de dígitos, CEP
  com `myFoldersImp`); sem sessão = 401 sem registrar; "quem viu" no
  cartão e na Área; pasta de importado ao lado da de participante em
  `listMyFolders`; documento: sem contratação 400, categoria inválida
  400, formato 400, 31 páginas 400, anexar/listar/GET com sessão,
  401 sem sessão, modelo visível a outra empresa, excluir sem
  diretoria 403 e com diretoria 200, exclusão definitiva apagando os
  documentos; excluir o importado limpando as pastas.
- `test/teste-cartao-importado.mjs`: 1 check atualizado (a antiga
  "nota honesta das pastas" do cartão do importado virou os botões de
  pasta de verdade) — **26 PASS · 0 FAIL**.
- **Suíte completa do pacote: 670 PASS · 0 FAIL (23 arquivos)** — os
  603 da base (Etapa 15) intactos + 64 novos + 3 do
  `teste-palavras-banidas.mjs`.

## Etapa 17 — Contatos de recuperação de senha (22 dez 2026, 01:51 — PUBLICADO)

Ordem do Augusto em 22 dez 2026 (01:51: "pode atualizar isso agora"):
todo mundo que usa o painel — não só o nível diretoria — cadastra um
**e-mail e um celular de recuperação**, e quem ainda não cadastrou é
**cobrado no próximo acesso**. Item 19 do cabeçalho de `api/panel.js`.
Melhoria ESTRITAMENTE ADITIVA: login, senhas atuais (principal e
diretoria), seed existente, sessões e regras de acesso INTOCADOS.

- **Cadastro**: os contatos vivem no registro do usuário
  (`user.recuperacao = {email, celular, atualizadoEm}`, no KV) e são
  preenchidos na **etapa de identificação** (`saveIdentification`,
  campos `emailRecuperacao`/`celularRecuperacao`) — a mesma tela onde
  a pessoa salva empresa/escritório/equipe e onde volta pelo botão
  "Editar minha identificação" (o ponto de "meu perfil" do painel).
- **A exigência**: quem ainda não tem os dois contatos NÃO conclui a
  identificação sem eles — o servidor responde **400** com a marca
  `needsRecuperacao` e o aviso dele: *"Para concluir seu acesso,
  cadastre um e-mail e um celular seus — são eles que recuperam sua
  senha se você esquecer."* Validação no servidor: e-mail de forma
  válida; celular com DDD, 10–11 dígitos (normalização de sempre).
  A conferência roda ANTES da segunda senha de diretoria, para a
  cobrança não gastar tentativa da senha2. Quem já cadastrou **não é
  cobrado de novo** (salvar sem os campos = 200, contatos intactos) e
  pode **atualizar** na mesma tela — atualizar exige preencher os
  DOIS de novo (a tela nunca recebe os valores completos, então não
  existe "trocar um e manter o outro" a partir do formulário); os
  dois em branco = não mexe.
- **Privacidade**: os valores completos **nunca voltam** em resposta
  nenhuma. Login, `me` e o `saveIdentification` devolvem só
  `needsRecuperacao` + a visão mascarada (`publicRecuperacao`:
  e-mail com o miolo oculto — começo + domínio — e celular só com os
  4 últimos dígitos). A tela mostra os mascarados junto aos campos.
- **Seed**: o seed NUNCA cria nem apaga contatos — usuário novo nasce
  com `recuperacao: null` e o re-seed preserva o registro inteiro
  (como já preserva identificação e segunda senha). Quem cadastra é
  a própria pessoa, na identificação. **O Augusto é o primeiro
  cobrado**: o registro dele está sem os campos e NADA foi preenchido
  por ele nesta leva — no próximo acesso dele, a cobrança aparece.
- **FASE FUTURA — a recuperação em si (NÃO construída)**: o envio do
  código de recuperação para o e-mail/celular cadastrado (para a
  senha principal e para a segunda senha de diretoria) é a etapa
  seguinte natural deste cadastro e fica registrada aqui como
  destino, nos termos que o Augusto desenhou em 22 dez 2026
  (01:44–01:46): a recuperação só vai para o canal cadastrado
  DAQUELA pessoa — nunca pelo chat, nunca para endereço de outra
  pessoa; sem cadastro, sem recuperação. Nesta leva existe SÓ o
  cadastro e a exigência — nenhum envio, nenhum fluxo de "esqueci
  minha senha".
- **Testes**: novo `test/teste-recuperacao.mjs` — **33 PASS · 0
  FAIL** (unidade de validação/máscara; vitrine do front-end;
  cobrança 400 sem concluir; 200 com os dois válidos; inválidos 400;
  já cadastrado não é cobrado; atualização exige os dois e muda a
  máscara; nenhuma resposta contém os valores completos; re-seed
  preserva; diretoria barrada pela cobrança antes da senha2). Os
  fixtures das baterias antigas ganharam os contatos fictícios nas
  chamadas de identificação (a identificação sem contatos agora é
  400 por desenho — o ajuste é o mesmo tipo do re-gate da Etapa 9).
  **Suíte completa do pacote: 705 PASS · 0 FAIL (24 arquivos)** — os
  672 da base intactos + 33 novos.

## Etapa 18 — Consulta do painel pelo celular e pelo nome completo (22 dez 2026, 02:51)

Pedido do Augusto em 22 dez 2026 (02:51): a consulta do Painel do
Recrutador era só pelo código (participante ou IMP); acrescentar a
consulta pelo **número do celular com DDD** e pelo **nome completo**.
Item 20 do cabeçalho de `api/panel.js`. Melhoria ESTRITAMENTE
ADITIVA: login, senhas, seed, sessões e regras de acesso INTOCADOS.

- **Duas ações novas** (depois do portão de identificação, como toda
  ação de consulta): `buscarPorCelular` e `buscarPorNome`. As duas só
  **resolvem** quem é a pessoa — NÃO registram consulta nenhuma. Quem
  registra no "quem viu" é a **abertura do cartão**, pelos caminhos de
  sempre (`lookupParticipant` para o participante,
  `registrarConsultaImportado` para o importado), igual à busca por
  CEP da Etapa 16: achou, abriu, contou. Provado por teste: resolver
  duas vezes e abrir uma deixa UMA abertura no "quem viu".
- **Pelo celular**: o número é normalizado com `soDigitos` (máscara e
  o 55 inicial saem) e precisa ter 10 ou 11 dígitos (DDD + número),
  senão **400**. Participante: as duas fontes de sempre — o índice
  `panel:bycel` (gravado quando o envio pela ferramenta conclui)
  entra como candidato extra e a varredura do índice geral
  (`panel:participants:index`) cobre quem só veio pela sincronização
  do Forms/planilha. Importado: o índice `panel:cvimp:bycel`, via
  `listarIdsImportadosPorCelular`. O mesmo número pode estar nas duas
  coleções — a resposta traz os dois. Lápide de exclusão sempre vence.
- **Pelo nome**: busca sem acento e sem caixa (`textoChave` +
  `nomeCombina`): casa quando o nome registrado CONTÉM o texto
  buscado ou quando TODAS as palavras buscadas aparecem no nome (a
  ordem digitada nem sempre é a do cadastro). Mínimo de 3 letras,
  senão **400**. Cada lista volta com no máximo 30 nomes, em ordem
  alfabética, com a marca `truncado` quando passa disso.
- **Nada achado** (nenhuma das coleções) = **404** com frase simples.
  Sem sessão = 401; logado sem identificação salva = 403 — os portões
  de sempre, sem exceção.
- **Tela** (`painel/index.html`): o cartão de consulta virou
  "Consultar participante" e mostra os **três jeitos** com rótulo
  próprio — 🔢 Pelo código (o de sempre, intocado), 📱 Pelo celular
  (com DDD), 👤 Pelo nome completo — cada um com campo e botão, e
  Enter no campo também busca. Um resultado só **abre o cartão
  direto**; mais de um vira **lista de coincidências** ("Achei N
  pessoas — toque para abrir o cartão"), com nome, código e celular
  de cada um e o botão "Ver cartão completo" abrindo pelo caminho de
  sempre (é essa abertura que registra a consulta).
- **Testes**: novo `test/teste-consulta-celular-nome.mjs` — **29
  PASS · 0 FAIL** (unidade do casamento de nomes; celular puro, com
  máscara e com +55; número nas duas coleções devolve os dois;
  homônimas listadas; ordem trocada e sem acento acham; 400/404;
  resolver não registra e abrir registra; portões 401/403; vitrine da
  tela). **Suíte completa do pacote: 762 PASS · 0 FAIL (27
  arquivos)** — os 733 anteriores intactos.

## Etapa 19 — Portão de entrada dos contatos de recuperação (22 dez 2026, 02:51 — PUBLICADO E VERIFICADO NO AR)

- **A falha que o Augusto achou testando**: a Etapa 17 cobrava os
  contatos (e-mail + celular de recuperação) só no SALVAR a
  identificação. Ele — identificação antiga já salva, contatos
  vazios — entrou com login + segunda senha de diretoria e foi
  direto ao painel, sem cobrança nenhuma. Nas palavras dele:
  "cadastro tem que ter isso — e-mail de todo mundo, diretoria
  geral, todo mundo".
- **A correção (item 22 de api/panel.js)**: a cobrança virou PORTÃO
  DE ENTRADA. Enquanto o usuário logado estiver sem os contatos
  válidos (`temRecuperacao` = false), TODA ação do painel responde
  **403** com `needsRecuperacao` e o aviso dele — consultas, pastas,
  importações, exclusões, admin, o `unlockDiretoria` (a segunda
  senha nem é conferida, não gasta tentativa) e os
  downloads/visualizações por GET. **Exceções, só três:**
  `saveIdentification` (é por ele que a pessoa completa o
  cadastro), `me` (é ele que avisa a tela) e `logout`. O portão fica
  DEPOIS do portão da identificação: quem não tem nem identificação
  cai primeiro no 403 `needsIdentification` de sempre (a tela de
  identificação colhe identificação + contatos no mesmo salvar).
  Quem já cadastrou NÃO é cobrado de novo — o portão nem aparece.
  Senhas, sessões, seed e demais regras intocados.
- **Tela** (`painel/index.html`): `entrar` e `abrirPainel` desviam
  para a tela de completar o cadastro (`mostrarCompletarCadastro`)
  sempre que o login/`me` disser `needsRecuperacao` — a mesma tela
  da identificação, com os dados de quem já tem preenchidos, o
  título "Complete seu cadastro para continuar" e o aviso do portão
  em destaque. Sem acesso ao restante até concluir; concluir libera
  na hora (o salvar já chamava `abrirPainel`).
- **Testes**: novo `test/teste-recuperacao-portao.mjs` — **25
  PASS · 0 FAIL**. O estado legado é construído de verdade
  (identificação salva + contatos apagados direto no KV local):
  `me` responde com a cobrança; consulta, consulta por código,
  pastas, `unlockDiretoria` com a senha2 CERTA e download por GET
  respondem 403 `needsRecuperacao`; completar pelo
  `saveIdentification` libera tudo na hora; precedência do portão
  da identificação preservada; quem já cadastrou nunca é cobrado
  (GET passa direto pras validações normais, 400/404).
  **Suíte completa no estado final fundido: 813 PASS · 0 FAIL
  (29 arquivos).**
- **Publicação**: os arquivos entraram no fork
  augustoshow46-ship-it dentro dos commits da leva da consulta por
  celular/nome (05:56Z — o diretório de trabalho é compartilhado e
  os pushes da madrugada carregaram o estado fundido), o teste novo
  no commit `8ba7d1e` e a renumeração do item (20 → 22, porque o 20
  ficou com a consulta e o 21 com a importação em escala) nos
  commits `8b35a27`/`149106f`/`7c84068`. Fork conferido byte a byte
  igual ao pacote ao fim de cada passo.
- **Verificação NO AR** (a Vercel demorou ~50 min para promover
  a leva da madrugada — fila de implantações dos muitos pushes
  em paralelo; o `/painel/` virou para os bytes novos às
  ~03:47, sha256 idêntico ao arquivo testado): `/api/panel`
  health 200. **Logins de prova (só status; credenciais lidas
  dentro do script, do arquivo oficial; NADA foi cadastrado
  por ninguém)**: Augusto → login 200 (`needsIdentification=
  false`, **`needsRecuperacao=true`, `recuperacao=null`** —
  ele segue sem contatos, para se cobrar no próximo acesso);
  `me` → 200 com a cobrança; **`listParticipants` → 403 com
  `needsRecuperacao=true`** — o portão segurando o próprio
  Augusto, como ele mandou; logout 200. Danilo → login 200
  (`needsIdentification=true`); `listParticipants` → 403
  `needsIdentification` (a precedência de sempre: sem
  identificação, o portão antigo responde primeiro).

## Etapa 20 — Microfone: ditado por campo + "Conversar com a Maga" + pesquisa por voz (22 dez 2026, 03:03–03:08 — PUBLICADO E VERIFICADO NO AR)

Pedidos do Augusto na madrugada de 22 dez (03:03 ditado; 03:05 modo
conversa; 03:07 a guia é A MAGA; 03:08 pesquisa por voz), com teste
dele marcado para as 09:00 de 22 dez. Tudo OPCIONAL e ESTRITAMENTE
ADITIVO: nenhum login, senha, seed, sessão ou regra de acesso foi
tocado; quem não usa voz não percebe diferença nenhuma.

- **Ditado por campo** (`participante/index.html`): botões 🎤 ao lado
  de 8 campos-chave (env-nome, env-vaga, cv-vaga, env-celular, celular,
  env-codigo-conf, codigo-confirmacao, codigo), via Web Speech API
  (SpeechRecognition/webkitSpeechRecognition, pt-BR). Campos de
  número/código recebem SÓ os dígitos extraídos da fala — palavras de
  número por extenso viram dígitos ("um um nove..." → 11999990000;
  "cinco zero cinco meia" → 5056, com meia = 6; "quarenta e dois" →
  42). Nome entra como falado, capitalizado. Erro de reconhecimento
  mostra um aviso gentil no campo ("Não entendi — toque no 🎤 e fale
  de novo, ou digite, sem problema."). Aviso curto no cartão da Maga:
  "Sem poder digitar? Toque no 🎤 e fale." (texto dele, literal).
  NÃO há campo de CEP na página do candidato (o CEP só aparece num
  texto de dica) — nada a adicionar ali; o extrator de dígitos já
  cobre CEP se um dia houver campo.
- **Modo conversa "Conversar com a Maga 🎤"**: chavinha liga/desliga
  bem visível no topo das DUAS telas (envio e acompanhar). A guia é
  A MAGA (identidade/personagem dela; a voz falada é a voz de sistema
  pt-BR do aparelho — NÃO é a voz gravada dela e a tela não promete
  isso; ela não diz "eu sou a Maga" nas falas — o nome dela está nos
  rótulos). Ligada, a página FALA a pergunta (speechSynthesis pt-BR,
  frases curtas), escuta, preenche, CONFIRMA lendo de volta (celular
  lido número por número) e aceita correção por voz ("não" repete) ou
  pelos botões 👍/👎/🔁/⌨️/⏹️. Cobre o caminho essencial do ENVIO
  (anexo manual com espera guiada → nome → destino vaga/Banco →
  vaga/área → convite do Desafio → celular + caixinha de conferência
  → código de validação → "diga enviar") e do ACOMPANHAR (celular →
  código → código único → resultado). Máximo de 2 erros de
  reconhecimento por campo → cai pro teclado NAQUELE campo (painel
  mostra "Continuar ▶"), sem travar o fluxo. Desligar a chavinha (ou
  concluir) encerra na hora: escuta abortada, fala cancelada, painel
  some (ao concluir, fica visível com a mensagem final) e a página
  volta ao normal.
- **Pesquisa por voz** (pedido das 03:08): comandos "pesquisa...",
  "procura...", "quero saber de..." (e o botão 🔎 no painel do envio)
  executam as buscas que JÁ EXISTEM — nenhuma busca nova foi criada:
  (a) no envio, o seletor de áreas (#env-area-busca + #env-area, 398
  áreas): 1 resultado → seleciona e avisa; vários → lê até 4 e pede
  pra escolher; nenhum → avisa e devolve pra digitação;
  (b) no Desafio (`desafios/profissoes.html`), o EXPLORADOR de
  profissões: cartão "Conversar com a Maga 🎤" antes do botão da
  vitrine — falar uma profissão abre o grupo, clica no chip e a Maga
  LÊ o resumo (o que faz, salário médio, o que precisa — sem a fonte);
  falar uma ÁREA lista as profissões dela e espera a escolha; ao fim
  pergunta "Quer pesquisar outra profissão?" e fecha com "Boa sorte
  e sucesso!". Na mesma página, a busca de área que já existe
  (#areaBusca) ganhou o botão 🎤 de ditado.
- **Sem suporte = some**: onde o navegador não tem SpeechRecognition
  (ex.: Safari/Firefox sem a API), NENHUM botão nem cartão é criado e
  a página mantém exatamente o comportamento de antes; o modo
  conversa exige escuta E fala — sem um dos dois, a chavinha nem
  aparece.
- **Testes**: `test/teste-microfone-voz.mjs` NOVO — 55 PASS · 0 FAIL,
  com a API de voz SIMULADA (fila de falas roteirizadas injetada antes
  da página; a fila só é consumida na entrega do resultado, como no
  navegador — escuta abortada não come fala). Cobre: funções puras
  (dígitos/sim-não/gatilhos), presença dos 8 microfones e dos 2
  cartões, ditado (celular, código, nome, erro gentil), conversa
  COMPLETA do acompanhar e do envio até as telas finais (com a API do
  participante dublada no formato real do `mostrar()`), fallback de
  2 erros → teclado sem travar, desligar no meio, pesquisa de área
  por voz (várias → escolha), pesquisa de profissão e de área no
  explorador com leitura do resumo, e o cenário sem suporte nas duas
  páginas. Suíte completa do pacote no estado final: **868 PASS ·
  0 FAIL (30 arquivos; base 813 + 55 novos)**. Extras sobre os bytes
  publicados: teste da Área 46 PASS · 0 FAIL (2 repetições — a 1ª
  rodada teve 1 FAIL no flake conhecido do clique de descarte, que
  passa na repetição), jornada clicável do Desafio 97 PASS · 0 FAIL,
  descarte físico 13 PASS · 0 FAIL.
- **Publicação**: participante commit `592d11a` (blob `182006fc`,
  110.289 bytes, sha256 `5a836192…`), profissões commit `56aca219`
  (blob `458724af`, 535.501 bytes, sha256 `a4ba5234…`), teste commit
  `6c1ae7a9` (PUT sem sha — arquivo novo). Antes do push, os dois
  arquivos foram re-puxados do fork e a emenda reaplicada sobre os
  bytes mais novos (a deriva era só uma linha em branco de pushes
  vizinhos — nada foi desfeito). Pontos de retorno em
  `hidden_files/subida-microfone-voz-22dez/` (participante-ANTES.html
  = fork `8fb4eb63…`; profissoes-ANTES.html = fork `326bbaa7…`).
- **Verificação NO AR**: participante virou em ~1 min (sha256 ao vivo
  `5a836192…`, idêntico ao testado). A página do Desafio NÃO promoveu
  com os commits originais (a fila de implantações da madrugada —
  mesmo fenômeno documentado na Etapa 19): após ~57 min servindo os
  bytes antigos, um commit de REDEPLOY com os MESMOS bytes
  (`748b0b1c`, blob idêntico `458724af`) destravou a promoção — em
  ~2 min o endereço oficial passou a servir sha256 `a4ba5234…`,
  idêntico ao arquivo testado. `/api/ping` = `{"kv":true,
  "panelKey":true}`. Nenhum dado real criado/alterado.

## Etapa 21 — INVERSÃO DA ROTA: primeiro envio SEM SMS + conferência na volta + botão de notificações (22 dez 2026, 07:59–08:14 — PUBLICADO)

Desenho do Augusto (notas de 22 dez 2026, 07:59, 08:03, 08:04, 08:10
e 08:14). O problema real: o SMS está atrasando para muita gente
(códigos chegando todos de uma vez; espera de até 1h30; ~20 pessoas
relatadas pelo Gustavo) — e ele mesmo caiu numa armadilha ao testar:
enviou, recebeu o Código Único, e no acesso seguinte o sistema
recusou o celular dele cruzando com o número extraído do currículo.
PLANO B dele = INVERTER A ROTA. Estritamente aditivo fora a troca da
ordem: login, senhas, seed, sessões e regras de acesso INTOCADOS.

- **Primeiro envio SEM SMS** (`api/participante.js`): `concluirEnvio`
  virou a única exceção ao portão de sessão. Sem sessão, quem manda é
  o celular DIGITADO no corpo (10–11 dígitos, senão 400 — nunca 401:
  ninguém fica trancado pra fora), com ritmo limitado por IP
  (`concluir-sem-validacao`, 30/h). O Código Único nasce na resposta,
  na hora, e a tela final mostra o bloco destacado **"🔑 Para que
  serve o seu código"** (andamento do currículo, quem viu, convites
  para entrevista, avisos, novidades/profissões em destaque e a
  participação no Desafio — linguagem do candidato, sem juridiquês).
  A caixinha de conferência do celular continua como AVISO no Passo 4
  (a página cobra a marcação antes de concluir; o servidor não trava
  nada por divergência). A trava do dia dos 2 testes segue igual.
- **Selo "celular não validado"**: o cadastro nasce com
  `celularValidado=false` quando o envio foi sem sessão (quem já
  validou um dia nunca volta a `false`); o painel mostra o selo
  `📵 celular não validado` nos cartões e na lista de recepcionados
  (`cardResumo`/`listCurriculos` expõem `celularValidado`).
- **A validação vira ato do ACOMPANHAR**: a resolução da consulta
  (código único + celular validado por SMS) marca
  `celularValidado=true` — o selo cai. Só então roda a **conferência**
  do número de dentro do currículo contra o validado
  (`conferenciaCelular` em `api/participante.js` +
  `registrarConferenciaCurriculo` em `api/_curriculo.js`): estados
  `bate` · `divergente` · `divergente-simples` (só o DDD difere ou
  falta — comparados os 8 últimos dígitos; correção simples, nunca
  erro grave) · `incerto` · `sem-curriculo`. A nota interna fica em
  `meta.conferenciaCelular` (o candidato NUNCA vê; `resumoPublico`
  não expõe) e o painel a mostra no cartão completo e nos
  recepcionados (`conferenciaHtml`).
- **Trava de CERTEZA (regra dele)**: o alerta ao candidato
  (`alertaCelular`, só os 4 últimos dígitos do número lido + data/hora
  do envio) só existe com leitura completa e confiável — arquivo
  PDF/Word com a varredura feita (status verde/amarelo/orientar).
  Foto, leitura parcial ou incerta = NENHUM alerta, só a nota interna
  `incerto`. Divergindo com certeza, a tela do acompanhar mostra o
  cartão calmo **"⚠️ ATENÇÃO — confira o número do seu currículo"**
  com o botão **"📎 Enviar o currículo corrigido"**: o reenvio pelo
  cartão de currículo SUBSTITUI o guardado (a ação `enviarCurriculo`
  já substituía) e a conferência roda de novo — corrigiu, o alerta
  some. Divergência NUNCA bloqueia: a pessoa entra e usa a área
  normalmente em todos os casos.
- **Botão de notificações 🔔 (adendo das 08:14)**: botão bem visível
  na tela final do envio E na Área (`🔔 Ativar notificações` → verde
  `🔔 Notificações ativadas ✓`; toca de novo, desativa). A
  preferência é a de sempre (`panel:pref:<codigo>`, ação
  `salvarAvisos`, agora via o helper `gravarPrefAvisos`, que também
  grava a inscrição de Web Push quando presente). Como a tela final
  não tem sessão, a conclusão emite um **token de uso único**
  (`panel:notiftoken:<token>`, vale 2h) que autoriza SÓ gravar a
  preferência daquele código — `salvarAvisos` com `notifToken` é a
  segunda e última exceção ao portão de sessão. O painel VÊ quem
  ativou: `lookupParticipant` devolve `avisosCelular`/`avisosPush` e
  o cartão mostra a etiqueta 🔔. **Web Push**: chave VAPID gerada
  (pública na página; a PRIVADA fica FORA do repositório, em
  `hidden_files/CHAVE-VAPID-PRIVADA.txt`); `participante/sw.js`
  publicado; quando o aparelho suporta, a inscrição é registrada na
  preferência — sem prometer na tela frequência nem canal: o texto é
  só "avisos sobre o seu currículo" (ex.: convite para entrevista).
  O ENVIO de avisos continua sob a regra de sempre (só momentos
  grandes, canais existentes) — nenhuma função desta etapa envia
  nada.
- **Página do candidato** (`participante/index.html`): Passo 4 virou
  "Confira seu celular e conclua o envio" (a caixa de código SMS
  SAIU do envio; handlers removidos); guia de voz da Maga ajustado
  (passo 4 = conferir e concluir, sem código falado; campo
  `env-codigo-conf` saiu do ditado — 7 campos com microfone);
  **ajuste fino de celular** (adendo das 08:10): media query
  360–480px (cartões com respiro menor, botões sem largura mínima,
  nada estoura a largura — sem redesenho).
- **Testes**: novo `test/teste-envio-sem-sms-conferencia.mjs`
  (**24 PASS**): envio completo com ZERO SMS e código na resposta;
  selo no painel; notifToken errado → 401 e certo → 200 com o painel
  vendo o opt-in; acompanhar validando e derrubando o selo;
  divergência certa avisando (final 1111) e a correção substituindo
  e apagando o alerta; DDD faltando = simples; foto = silêncio
  (alerta nulo, nota `incerto`); sem sessão e sem/com celular
  inválido → 400. Atualizados: `teste-fluxo-novo-envio.mjs` §3
  (sem sessão e sem celular → 400) e `teste-microfone-voz.mjs`
  (A9 = 7 campos; conversa do envio sem o item do código; D5).
  **Suíte completa: 893 PASS · 0 FAIL (31 arquivos).**
- **Publicação/retorno**: arquivos `api/participante.js`,
  `api/panel.js`, `participante/index.html`, `painel/index.html`,
  `participante/sw.js` (novo) + os 3 testes + esta ARQUITETURA.
  Ponto de retorno (bytes de antes): `hidden_files/
  subida-envio-sem-sms-22dez/`. Verificação no ar: sha256 dos 5
  arquivos idênticos aos testados + `/api/ping` saudável.

## Etapa 22 — LEVA ENXUGAR: páginas do candidato compactas (22 dez 2026 — parte 1 PUBLICADA 08:45; parte 2 PUBLICADA na retomada, sobre a Etapa 23)

Ordem do Augusto (08:18): passar por todos os quadros das páginas do candidato e, onde houver "dois quilômetros de informação" aberta, deixar UM destaque curto + o resto em COLCHETE fechado que abre no toque. Nada repetido, nada pedido duas vezes, ação sempre visível fora de colchete, explicação longa dentro. Estritamente apresentação — nenhuma função some.

**Parte 1 (NO AR): `desafios/profissoes.html`** — commit `14a5543` (blob `4636cc52`), live sha256 `a80794f2…` byte-idêntico. Enxugados: aviso do topo (2 linhas); REMOVIDO o botão gigante duplicado "Acompanhe seu andamento" (a ação vive no atalho 2); cartão do desafio sem repetições do topo e sem o 2º botão de acompanhar; faixa do currículo curta e corrigida pro fluxo sem SMS ("Seu Código Único nasce na hora"); dicas dos dois envios curtas e sem o texto velho de confirmação por SMS; benefícios da tela de resultado dentro do colchete fechado "👉 O que você ganha participando" (abre/fecha no clique). Preservados: atalhos 1–4, ALERTA (ordem/conteúdo), frase oficial 1×, microfone/Maga, banco de perguntas. Teste novo: `test/teste-enxugar.mjs` (commit `24dbb9fa`; seção P 10/10 + fontes). Jornada 97/0 e tela-final 11/0 também sobre os bytes vivos. Celular 360/390: zero rolagem lateral. Ponto de retorno: `hidden_files/subida-enxugar-22dez/profissoes-ANTES.html`.

**Parte 2 (RETOMADA E PUBLICADA — `participante/index.html`):** pausada em 22 dez 08:37 (a correção da Etapa 23 entrou antes) e retomada sobre os bytes da Etapa 23 (sha256 `2ef1e84d…`, fork == ar == pacote, sem deriva). As 7 edições do rascunho (A1–A7) foram REAPLICADAS sobre esses bytes — o rascunho NUNCA foi republicado como estava; o diff final contra a base da Etapa 23 contém SÓ o enxugar: (A1) colchete "[ Quero ser avisado no celular ]" REMOVIDO com a fiação JS (a preferência vive só no botão 🔔; o `pintarNotificacoes` já tratava a ausência do checkbox); (A3/A7) benefícios do convite sem resultado dentro do colchete fechado "[ Por que vale a pena fazer o Desafio ]" (`abre-convite-beneficios`/`bloco-convite-beneficios`, ligado no `ligaColchete`), com a caixa-dica e a caixa dos 2 testes VISÍVEIS fora dele (A4/A5); (A6) bloco repetido "Quer enviar o seu currículo por aqui?" fora do Passo 3 da consulta (a ação vive no `#cartao-curriculo`); textos curtos: dica do nome no Passo 2 (o rótulo segue "igualzinho ao do currículo"), abertura da consulta em 1 linha, abertura do cartão de currículo curta. O item E6 do rascunho (encurtar o parágrafo sob o código na tela final) NÃO se aplica mais: a Etapa 23 substituiu aquele parágrafo pela tela do código gigante — nada dela foi tocado. INTOCADOS da Etapa 23 (conferidos por diff): código gigante + frase dele, conferência no envio com alerta piscando e `baixarEstagiado`, destino marcado na hora (os dois juntos), vários números no CV, bloco de WhatsApp 7806, sessão de 24h + rascunho no aparelho, botão Sair/Fechar acesso, botões 🔔, microfone/Maga. **Testes:** `test/teste-enxugar.mjs` COMPLETO 21 PASS · 0 FAIL (seção A1–A8 + F2/F3 verdes sobre os bytes novos); testes raiz atualizados pro fluxo invertido: `teste-area-ir-enviar.mjs` 43 PASS · 0 FAIL e `teste-descarte-fisico.mjs` 14 PASS · 0 FAIL (antes: 5 FAIL e trava no SMS — dirigiam o fluxo antigo); jornada 97/0 e tela-final 11/0. **Suíte completa do pacote: 966 PASS · 0 FAIL (33 arquivos).** Ponto de retorno: `hidden_files/subida-enxugar-22dez/participante-ANTES-etapa23-pre-enxugar-parte2.html` (sha256 `2ef1e84d…`). Com esta parte, a Etapa 22 está FECHADA.

## Etapa 23 — CORREÇÃO 08:36 + ADENDOS 08:45: código gigante, conferência TAMBÉM no envio, destino marcado, vários números, WhatsApp na Área e sessão de 24h (22 dez 2026 — PUBLICADO)

O Augusto testou a Etapa 21 como candidato (08:36) e achou 3 problemas reais; às 08:45 somou 4 adendos. Tudo nesta etapa, sem tocar login/senhas/seed/acessos.

**1) Código Único GIGANTE na tela final:** `#enviado-codigo` em `clamp(46px,15vw,78px)` dentro de caixa azul destacada, com a frase dele "✍️ Anote esse número, guarde esse número — esse número é seu." + a explicação curta da volta (código + celular → Código de Validação de Acesso por SMS). O handler de sucesso EXIGE `r.codigo` (sem código, a tela final não abre com "—") — vale pros dois caminhos (com e sem resultado vinculado).

**2) Conferência TAMBÉM no envio:** no `concluirEnvio`, depois de carregar o anexo estagiado e validar os destinos, ANTES de qualquer mutação (nenhum código nasce, nenhum token de resultado é consumido, nenhuma trava é tocada): divergência CERTA (leitura completa PDF/Word) → **409** `{divergenciaCelular, nomeArquivo, finalNumero, finais}` e o envio NÃO conclui. A página mostra o alerta VERMELHO PISCANDO "⚠️ ATENÇÃO" no Passo 4 (esse não é o mesmo número do seu currículo — verifique o número correto; envio ainda não concluído), com o nome do arquivo, o final do número lido e os botões "👀 Ver meu currículo anexado" (nova ação `baixarEstagiado`: devolve o arquivo da PRÓPRIA pessoa, só com o token de estágio de 256 bits, sem expor dado extraído/triagem) e "📎 Trocar o currículo". Divergência simples (só DDD) NÃO bloqueia no envio (o tratamento calmo segue na volta); leitura incerta/foto nunca bloqueia nem alerta. **Botão travado corrigido:** o clique de concluir desabilita o botão com "⏳ Enviando…" + linha de status, e TODA saída resolve o estado (sucesso → tela final; 409 → alerta + mensagem também na linha que a Maga lê em voz alta; erro → mensagem visível; botão sempre restaurado). A conferência da VOLTA (Etapa 21) segue intacta.

**3) Destino marcado na hora:** tocar em vaga/Banco pinta na hora (borda verde grossa + fundo verde + selo "✅ SUA ESCOLHA" dentro da opção) e a linha-resumo confirma ("✅ Sua escolha: …" / "✅ Suas escolhas: … os dois juntos!"). As DUAS podem ficar marcadas juntas (o servidor já aceitava).

**Adendo 1 — vários números no CV:** `_curriculo.js` extrai TODOS os celulares (`celulares[]` + `celularesSemDdd[]`; `celular`/`celularSemDdd` seguem sendo o primeiro, compatível). A conferência (envio e volta) bate se o número da pessoa for QUALQUER um deles; a nota interna do painel lista todos ("vale qualquer um deles").

**Adendo 2 — Área sem CNPJ:** garantido por construção e por teste: o `consultar` devolve quem viu SÓ com `{nome, nomeFantasia, quando}`; não existe `cnpj` em `api/participante.js` nem em `api/_curriculo.js`.

**Adendo 3 — WhatsApp na Área:** bloco verde visível na entrada da Área com botão pro oficial (11) 2450-7806 (`wa.me/551124507806` com mensagem pronta): caminho alternativo de enviar o currículo ("um caminho só basta — por aqui OU pelo WhatsApp vale igual") + falar com a equipe (dúvidas / avisar que deixou o currículo no Desafio), sem prometer atendimento imediato.

**Adendo 4 — sessão de 24 horas (ideia do Fábio, custo de SMS):** `SESSAO_TTL_S` 30 min → 24h; a página grava o token NO APARELHO (localStorage + espelho em sessionStorage) e, ao reabrir o link no mesmo aparelho/navegador dentro das 24h, entra DIRETO no Passo 3, sem novo SMS; sem limite de acessos. O botão virou "Sair / Fechar acesso": limpa o aparelho E encerra a sessão no servidor (nova ação `encerrarSessao`) — aí o próximo acesso pede código novo. Os limites anti-abuso de reenvio de código não mudaram. **Rascunho do envio persistido no aparelho:** os tokens do envio (currículo anexado, resultados) agora vivem em localStorage (com espelho em sessionStorage) — se a página cair/reabrir no meio do envio (comum vindo de WhatsApp/Instagram), ele retoma de onde parou, com o currículo anexado.

**Testes:** NOVO `test/teste-correcao-envio-0836.mjs` (**48 PASS · 0 FAIL**: 409 no envio com arquivo+final, anexo intacto após o 409, token de resultado não consumido pelo bloqueio, baixarEstagiado exato/404, simples conclui, foto conclui, destinos marcados sozinhos e juntos, alerta pisca de verdade — animationName conferido —, corrigir conclui com código gigante ≥46px + frase dele, CV com 2 números aceita qualquer um e barra um terceiro com os dois finais, CNPJ ausente de ponta a ponta, bloco de WhatsApp, sessão 24h de ponta a ponta com Sair matando o token no servidor, rascunho retomado em aba nova). Atualizados pro comportamento novo: `teste-fluxo-novo-envio.mjs` (CVs dos cenários com o número do próprio remetente; 45 PASS), `teste-envio-sem-sms-conferencia.mjs` (409 no envio provado; divergência da volta re-encenada via reenvio pela Área; 27 PASS), `teste-microfone-voz.mjs` (isolamento de storage por seção — a sessão de 24h vazava entre seções; 55 PASS). **Suíte do pacote: 961 PASS · 5 FAIL em 32 arquivos — os 5 FAIL são SÓ a seção da participante do `teste-enxugar.mjs` (A1/A3/A6/A7/F2), que mira o rascunho enxugado PAUSADO (Etapa 22, parte 2), não esta página; a seção da página do Desafio segue verde.** A retomada do enxugar reaplica o rascunho SOBRE estes bytes.

**Ponto de retorno:** `hidden_files/subida-correcao-0836-22dez/` (`api-participante-ANTES.js` sha256 `ba0337bc…`, `participante-ANTES.html` sha256 `4e24a42c…` = bytes da Etapa 21 no ar). Para `_curriculo.js`/`painel/index.html`, o estado anterior é o HEAD do fork da Etapa 21 (diff pré-publicação conferiu: fork == base local, só entraram as edições desta etapa).

## Etapa 24 — VARREDURA VISÍVEL NA VOLTA + SESSÃO QUE SEGURA + ATUALIZAÇÃO AUTOMÁTICA (22 dez 2026 — PUBLICADO)

Três pedidos do Augusto na manhã de 22 dez: (09:04) a conferência do número contra o currículo tinha que acontecer JÁ na volta, ANTES do Código de Validação de Acesso, com esperinha visível — ele desconfiou (com razão parcial) que a varredura do próprio teste não tinha enxergado o número dele; (09:16) a sessão de 24h não segurou quando ele saiu da tela SEM tocar em Sair e voltou (ele entrou por navegador de dentro de aplicativo, cuja gaveta é separada e volátil); (09:20) dentro das 24h, a Área tem que se atualizar sozinha a cada ~10 minutos e um F5 não pode derrubar o acesso. Sem tocar login/senhas/seed/acessos — tudo ESTRITAMENTE ADITIVO sobre a Etapa 23 + o enxugar da participante (Etapa 22, parte 2).

**0) O caso real que motivou (consulta ao sistema VIVO, código 5043):** a varredura TINHA rodado no currículo dele (`Curriculo_Luís Augusto .pdf.docx`, docx, 250.395 B, enviado 22 dez 08:53, destino vaga "Vendedor", origem Indeed; celular cadastrado 11952471612, já validado): triagem gravada (recebidos 1 · varridos 1 · orientar 1), selo 🟠 **"Orientar o candidato"**. MAS o extrator não enxergou NENHUM número (`celulares: []`) — o texto do currículo traz "WhatsApp: +5511952471612" e a regex antiga consumia o "55" como se fosse o DDD, perdendo o número; por consequência, a triagem marcou "WhatsApp/celular" como faltante (junto de nascimento, CEP, cidade e UF). A conferência da volta rodou às 09:00 e concluiu **"incerto"** sem comparar nada (não havia número extraído). O número validado por ele (11952471612) É o mesmo do currículo — escrito com o prefixo +55.

**1) O extrator aprende o formato internacional (`api/_curriculo.js`):** `celularesValidosDeTexto` ganhou uma PRIMEIRA passada pros candidatos com código do país (`+55` colado ou `55` + número, 12–13 dígitos no total): tira o 55 e aplica a validação de sempre (DDD válido + regra 10→11 dígitos). `(55) 99988-7766` (DDD 55 nacional) NÃO é confundido com país; telefone fixo segue fora; formatos nacionais colados/formatados e vários números no mesmo texto seguem como estavam. Efeito colateral bom: a triagem (`analisarTexto` usa a mesma função) para de marcar como faltante o WhatsApp de quem escreve o número no formato internacional.

**2) Varredura visível na volta (`api/participante.js` + `participante/index.html`):** nova ação **`conferirAntesDoCodigo`** (antes do portão de sessão, junto do `solicitarConfirmacao`): recebe `{codigo, celular}`; formato errado → 400; limite de 30/h por IP → 429; par código+celular que não casa ou código inexistente → 200 `{veredito:'nao-encontrado'}` (neutro, não revela nada); sem currículo → `{veredito:'incerto', motivo:'sem-curriculo'}`; senão devolve `bate` / `divergente` / `divergente-simples` / `incerto` a partir da MESMA `conferenciaCelular` da pós-validação. **A resposta NÃO carrega nenhum dígito do número do currículo** (nem os últimos 4 — esses seguem exclusivos do alerta pós-validação) e **NENHUM SMS sai daqui**; a nota interna do painel NÃO é gravada nesta etapa (quem grava é a conferência pós-validação, com o número VALIDADO). **Cura de metadados antigos:** `metaComExtracaoAtualizada(codigo, meta)` — currículo de texto (pdf/doc/docx) cuja extração guardada não tem número nenhum é relido do texto completo guardado e re-extraído com o extrator novo; achando número, o meta é corrigido no KV pelo mesmo `atualizarDadosCurriculo` do backfill da busca por CEP. Vale no `conferirAntesDoCodigo` e no `consultar` (a 2ª camada também se cura) — o currículo do código 5043 se cura sozinho na primeira conferência. **Na página:** o Passo 1 do acompanhar ganhou o campo **"Seu Código Único do Participante"** (opcional: em branco, o fluxo segue exatamente como antes — o botão pede o código de validação e o Código Único aparece depois de validar; a recuperação do Passo 3 está intacta) + o botão **"Conferir e continuar"**: mostra a esperinha do bonequinho coçando a cabeça (SVG + CSS, figura adulta de cabelo claro) com **"Consultando seu currículo…"** por NO MÍNIMO 3,5 segundos (a espera é de verdade: API e relógio em paralelo) e o veredito na tela: ✅ **"Número bateu! É o mesmo do seu currículo."** → libera o botão "Receber meu código de validação" · divergência simples (só o DDD) → aviso calmo amarelo e libera · incerto/foto → libera em silêncio (trava de certeza mantida) · divergência CERTA → ⚠️ **"Esse número não bate com o que está no currículo que você enviou"** + o caminho de correção, **SEM gastar SMS** — o botão principal do SMS fica escondido e a saída é **"Receber o código mesmo assim"** (ninguém fica trancado; a correção mora depois da validação, como já existia) · não-encontrado → erro neutro no Passo 1, sem SMS. Mexer no celular ou no código depois do veredito reseta a conferência (e o `sessaoExpirou` também). Depois de validar, o Passo 3 já abre com o Código Único pré-preenchido do campo da conferência. O guia de voz da Maga foi atualizado (pede o código único depois do celular, anuncia a conferência, espera o veredito, só diz "Número bateu!" quando ele está na tela; no Passo 3 não repete a pergunta se o código já veio preenchido) e o campo novo ganhou microfone (8 campos com 🎤 na Área).

**3) Sessão que segura (adendo 09:16):** **persistência DUPLA** da sessão do candidato — localStorage + cookie first-party `part_token` (`Path=/participante/`, `SameSite=Lax`, `Secure` em https, Max-Age casado com a validade de 24h; a validade vai DENTRO do valor, no formato `token.expira`, porque o JS não lê a validade que o navegador guarda pro cookie). Na volta, vale o que sobreviveu: cookie vivo restaura a sessão e regrava localStorage + sessionStorage. "Sair / Fechar acesso" apaga as DUAS gavetas (e o servidor, como já era). **Detecção de navegador de aplicativo** pelo user-agent (Instagram / Facebook — FBAN/FBAV/FB_IAB / WhatsApp / LinkedIn): caixa amarela no topo da Área nomeando o aplicativo — "ele pode fechar sozinho e pedir o código de novo. Pra ficar conectado por 24 horas, abra esta página no navegador do celular." + a orientação dos **três pontinhos** ("Abrir no Safari" / "Abrir no Chrome") + o botão **"Copiar o link"** (copia `https://desafios.chancenavaga.com.br/participante/`; o endereço exibido é SEM www). **Colchete novo "[ Como funciona a sua entrada ]"** na entrada do acompanhar, em linguagem simples, passo a passo: pelo link direto no navegador do celular ou no computador, validou uma vez → a entrada vale 24 horas, pode sair e voltar pra mesma tela sem código novo, até tocar em Sair; pelos navegadores de dentro dos aplicativos, o aplicativo pode fechar a página sozinho.

**4) Atualização automática (adendo 09:20):** com a sessão viva e a tela do resultado aberta, um relógio de 10 minutos (`window.__atualizacaoMs` = 600000) chama a MESMA `atualizarResultado()` do botão discreto **"🔄 Atualizar agora"** (no topo do resultado, com a nota "Esta tela se atualiza sozinha a cada 10 minutos enquanto você estiver conectado." e o carimbo "· Atualizado às HH:MM"): reconsulta em silêncio (sem rolar a tela, sem SMS, sem sair do lugar) e repinta quem viu/status/avisos. Sessão vencida no meio → cai no `sessaoExpirou` de sempre; erro passageiro de rede → não derruba a tela (tenta na próxima rodada ou no botão). Mostrar o resultado (re)arma o relógio; Sair/expirar desarma. E um **F5/recarregar NÃO derruba o acesso**: a sessão é restaurada do aparelho na abertura da página (provas R2 e U3 dos testes).

**Testes:** NOVO `test/teste-varredura-antes-do-codigo.mjs` (**74 PASS · 0 FAIL**): V0 do extrator (o caso real `+5511952471612` → `['11952471612']`; DDD 55 nacional preservado; fixo fora; colado/formatado/vários); V1–V9 na API (veredito `bate` com ZERO SMS e a ORDEM provada — o SMS só sai quando o `solicitarConfirmacao` é chamado DEPOIS do veredito; divergente certo sem SMS e com a resposta sem nenhum dígito do número do currículo; divergente-simples; foto → incerto; participante sem currículo → incerto/sem-curriculo; par errado e código inexistente com a MESMA resposta neutra; formatos → 400; número internacional no CV → bate); P1–P9 na página real (o botão do SMS nasce ESCONDIDO e o "Conferir" visível; a esperinha aparece e o veredito ✅ chega em 3.629 ms — ≥2.800 ms conferidos; o botão libera com o SMS ainda não enviado; clicar manda o SMS e abre o Passo 2; divergente com ⚠️, botão principal escondido, "mesmo assim" presente e funcional; foto libera em silêncio; não-encontrado neutro; zero erros de JS); R1–R3 do cookie (gravado junto do localStorage, validade ~24h dentro do valor; com o localStorage APAGADO, o cookie segura a sessão — recarrega direto no Passo 3 e regrava o localStorage; Sair apaga as duas gavetas; NENHUM SMS novo nas voltas — contador do provedor falso); D1–D4 da detecção e dos textos (Instagram e WhatsApp nomeados no aviso; navegador comum sem aviso; o colchete com as 24 horas, o "sem código novo até tocar em Sair" e o aviso dos aplicativos); U1–U3 da atualização (relógio armado em 600000; a recrutadora abre a ficha pelo painel de verdade → "Atualizar agora" traz a vista nova pra tela SEM SMS; F5 restaura a sessão do aparelho SEM SMS). **Atualizados:** `teste-correcao-envio-0836.mjs` (o M5 dirige a varredura no Passo 1; o #codigo do Passo 3 vem pré-preenchido — dirigir com `page.type` por cima ANEXAVA e dobrava o código, provado por dump do estado; a direção agora confere o valor preenchido; **48 PASS · 0 FAIL**) e `teste-microfone-voz.mjs` (A9 com 8 microfones incl. o campo do código; a fila falada da seção C reordenada — celular → código único → código SMS; **55 PASS · 0 FAIL**). **Suíte completa do pacote: 1040 PASS · 0 FAIL (34 arquivos)** — contra 966/0 da Etapa 22 fechada: +74 do teste novo, sem nenhuma regressão.

**Ponto de retorno:** `hidden_files/subida-varredura-volta-22dez/` — `api-curriculo-ANTES.js` (blob do fork `f3ffdaad`), `api-participante-ANTES.js` (blob `ef5e1e5e`), `participante-ANTES.html` (blob `efe87e58` = bytes enxugados da Etapa 22 parte 2) e os testes de ANTES da correção/microfone. Deriva conferida por `git hash-object` ANTES de publicar: os três arquivos-fonte locais eram EXATAMENTE o HEAD do fork (deriva zero — o trabalho foi feito sobre os bytes enxugados publicados pela outra leva, sem conflito; as APIs não tinham deriva nenhuma).

**Publicação e verificação NO AR (fechamento, 22 dez 2026):** os arquivos da etapa foram ao fork (participante/index.html blob `476f503b`, 147.000 B, sha256 `b81a60d1…`; api/participante.js blob `ae5d9c28`; api/_curriculo.js blob `92838f4d`; teste blob `161b03e4`). A API promoveu primeiro (a ação nova já respondia), mas a PÁGINA ficou presa na fila da Vercel servindo os bytes da Etapa 22 (`ece2fe4b…`) — mesmo padrão das Etapas 20/22. Um commit de redeploy de bytes idênticos (`5e585308`) + os pushes da correção de extração abaixo destravam: às **12:50** o endereço oficial passou a servir sha256 `b81a60d1…`, BYTE-IDÊNTICO ao testado; `/api/ping` = `{"kv":true,"panelKey":true}`. **Provas ao vivo:** `conferirAntesDoCodigo` do caso real (código 5043 + o celular dele) → `{"veredito":"bate"}` (a cura de metadados + o extrator novo lendo o "+55" colado do currículo dele — antes era "incerto" com lista vazia); par fictício inexistente → `{"veredito":"nao-encontrado"}` (neutro, nenhum SMS — a ação não envia SMS por construção). Suíte completa RECONFERIDA no fechamento: **1040 PASS · 0 FAIL (34 arquivos)** antes da correção de tronco; **1061 PASS · 0 FAIL** depois dela.

**Correção de extração — ZERO DE TRONCO (22 dez 2026, alerta do Fábio via Augusto, somada a esta etapa):** a normalização de celulares ganhou a passada estrutural de tronco em `celularesValidosDeTexto` (`api/_curriculo.js`): sequências que começam com 0 são lidas como 0+DDD ou 0+operadora(15/21/31/41/43/55…)+DDD, com o 9 separado ("011 9 5247-1612"), colado ("011952471612", "02111952471612") ou formatado — tudo normaliza pro mesmo DDD+número. Sonda antes da correção: 8 formatos falhavam (todos os de 9 separado e os colados de tronco). Bateria nova no `teste-varredura-antes-do-codigo.mjs` (V0t1–V0t16 + negativos 0800/fixo-com-0/CEP + V10 de ponta a ponta: CV com "011 9 6666-5555" → envio conclui e a conferência da volta dá "bate"): **95 PASS · 0 FAIL** no teste da etapa. Publicação: `api/_curriculo.js` commit `8a42d75a` (blob `77a4a868`) · teste commit `24ce3ad5` (blob `8b24d9be`). A rede de segurança do item 0 (`metaComExtracaoAtualizada`) usa o mesmo extrator — conferência com lista vazia reextrai do texto guardado antes de concluir "incerto", no envio e na volta. Número de 8 dígitos começando por 5 segue FORA (é a regra 10→11 de sempre: 5 era fixo; vale igual nas outras passadas).

## Etapa 25 — REGRA DAS NOTIFICAÇÕES: 🔔 só pro momento grande (22 dez 2026, 10:08 — texto publicado; disparo NÃO construído)

**A REGRA (ordem do Augusto, 22 dez 10:08):** a notificação ativada pelo candidato (o botão 🔔, opt-in gravado desde a Etapa 21) vale EXCLUSIVAMENTE pro momento grande: **perfil aprovado + convite para entrevista** — com o endereço da entrevista, ou o telefone, ou o link se for online. Esse aviso chega **por SMS** (custa ~R$ 0,16 por envio — é por isso que é só pra isso). **Todo o resto NÃO vai pro celular:** quem viu o currículo, mudanças de status e novidades a pessoa acompanha DENTRO da ferramenta (a Área se atualiza sozinha a cada 10 min, Etapa 24). Nenhuma mensagem de recrutador fora do convite vira notificação.

**Estado do disparo:** o envio de notificações segue **DESLIGADO** — o gatilho do momento grande (aprovação + convite registrados no painel) ainda não existe como evento de disparo, e NENHUM disparo novo foi construído nesta etapa. Quando o momento grande for implementado no painel, o SMS sai SOMENTE pros participantes com o 🔔 ativado (`panel:pref`), SOMENTE nesse evento.

**O que mudou nesta etapa (SÓ texto, em `participante/index.html`):** o parágrafo junto do botão 🔔 nos DOIS lugares (tela final do envio e Área) trocou a promessa ampla da leva das 10:00 ("avisos sobre o seu currículo… novidade na sua área") pelo texto da regra, nas palavras dele: "Ativando, você recebe no celular **só o aviso mais importante**: se o seu **perfil for aprovado** e chegar um **convite para entrevista**, com o endereço, telefone ou link da entrevista. O resto — quem viu seu currículo e as novidades — você acompanha **aqui dentro da ferramenta**. Pode desligar quando quiser, tocando no botão de novo." A frase "novidade na sua área" saiu da página (0 ocorrências); nenhuma função foi tocada (diff = só os 2 parágrafos).

**Testes:** suíte completa do pacote **1061 PASS · 0 FAIL (34 arquivos)** — mesmo total da Etapa 24, zero regressão (nenhum teste mirava os textos trocados; a guarda do bloco de WhatsApp segue verde).

**Publicação:** `participante/index.html` commit `c9978460` (blob `f9171758`, 148.145 B, sha256 `91bce1ce…`) + commit de redeploy de bytes idênticos `72df03ef` (a fila da Vercel segurou a página servindo os bytes anteriores, padrão das Etapas 20/22/24). **Ponto de retorno:** `hidden_files/subida-texto-notif-regra-22dez/participante-ANTES.html` (sha256 `47afe22d…` = bytes da leva das 10:00). Login/senhas/seed/acessos INTOCADOS; nenhum SMS enviado.

**Verificação NO AR (fechamento da Etapa 25):** o endereço oficial passou a servir sha256 `91bce1ce…`, BYTE-IDÊNTICO ao arquivo testado desta etapa (greps nos bytes vivos: texto novo do 🔔 2×, "novidade na sua área" 0×, "prioridade" 0×; `/api/ping` = `{"kv":true,"panelKey":true}`). Registro de coordenação: logo depois, uma leva paralela publicou no fork uma versão seguinte da mesma página (blob `909b6574`, 148.347 B — troca "Acompanhe seu andamento" por "Acompanhe sua candidatura" no título/H1/botão), construída SOBRE os bytes desta etapa e PRESERVANDO o texto da regra do 🔔 (2× nos bytes do fork); a promoção dela é daquela leva.

## Etapa 26 — ALERTA DO JORNALISTA: travas do envio, área livre, lista de 685 áreas e tentativas por envio (22 dez 2026, 10:37/10:40 — PUBLICADO no fork; promoção no ar acompanhada no fechamento)

**A ordem (Augusto, a partir do alerta do Fábio):** (1) o currículo NÃO sai sem nome completo e sem ÁREA escolhida nos DOIS destinos; (2) área digitada fora da lista SEGUE como área da pessoa e aparece pro recrutador; (3) lista de áreas enriquecida HOJE; (4) tentativas com regra nova — o direito nasce NO ENVIO; (5) o painel MOSTRA quantas das 6 tentativas a pessoa usou, por nível e no total (refino das 10:40).

**1) Travas obrigatórias no envio (`concluirEnvio`, `api/participante.js`):** destino VAGA sem área → 400 "Falta escolher a sua área — a área da vaga é obrigatória para concluir o envio."; destino BANCO sem área → 400 começando por "Falta escolher a sua área —…"; nome final (digitado ou extraído do currículo) sem nome+sobrenome (≥2 palavras com ≥2 letras) → 400 "Precisamos do seu nome completo, igual ao do currículo — com nome e sobrenome — para concluir o envio." A página bloqueia antes, com as mesmas mensagens. A conferência do celular contra o currículo segue como já era. A ação legada `enviarCurriculo` (caminho de correção na Área) NÃO foi endurecida: quem corrige já tem a área gravada do envio original identificado, e endurecer quebraria o caminho de correção — a trava mora no fluxo de envio com os dois destinos, que é o que a ordem nomeou.

**2) Área em texto livre:** os dois seletores (vaga e Banco) ganharam o botão de usar o texto digitado quando ele não bate com nenhum item da lista (≥3 letras, sem correspondência exata normalizada): o texto vira uma opção marcada (`data-livre`), é gravado como a área da pessoa (`areaInteresse`/`areaVaga` no meta do currículo; `p.area` do participante) e APARECE no cartão do painel — o destino vaga mostra "— área: X" (`destinoCvHtml`) e o campo de área do cartão mostra a área gravada. Nada trava por estar fora da lista.

**3) Lista enriquecida: 398 → 685 áreas/funções** (`AREAS_ENVIO` em `participante/index.html`): +287 itens cobrindo os setores do mercado brasileiro (administrativo, tecnologia, engenharia, atendimento, telemarketing, vendas, aeronáutica, gastronomia, saúde, logística, indústria, construção, beleza, educação, agro, serviços, etc.), SEM duplicar (chave normalizada), ordem alfabética pt-BR, "Geral / Outra área" por último, todos ≤80 caracteres, 0 palavras banidas. **Garantia de perguntas da área (item 5 da ordem):** o piso do `pickQuestions` (máx(2,30%) / teto máx(3,40%) de questões do grupo da área) segue intacto (`teste-banco-areas` 20/0) E a cobertura de grupos foi ampliada junto: `ANM_GRUPO_PALAVRAS` em `desafios/profissoes.html` foi de ~110 para **451 entradas** (frases específicas ANTES dos radicais genéricos) — **683 das 685 áreas resolvem pra um grupo de questões** (as 2 restantes: "Depiladora" cai na rodada diversificada e "Geral / Outra área", o curinga, por desenho).

**4) Tentativas — REGRA NOVA (substitui a trava de 2/dia):** o direito nasce NO ENVIO daquele currículo: até **2 tentativas em CADA nível (Fácil, Médio, Desafiador) = até 6 no total**; **vale a melhor pontuação**; o direito vale só naquele envio — concluiu o envio, acabou (tentativa não usada morre; nada de voltar outro dia pra refazer o teste daquele envio); novo envio de currículo = direito novo. Implementação no servidor, por ENVIO (a trava por dia `diateste` foi APAGADA do `concluirEnvio`): os resultados depositados daquele envio são agrupados pelo nível (`nivelTentativa` gravado no `registrarResultado` a partir do campo `dificuldade`: facil→facil, medio→medio, dificil→desafiador; depósito sem nível/Simulador→'outro', fora da conta das 6); qualquer nível com mais de 2 → o envio conclui SÓ com o currículo e a tela final avisa (`avisoTentativas='limite-tentativas'`); dentro do limite, anexa o resultado de MAIOR pontuação (empate → o token indicado pela página, se estiver entre os melhores). Texto pro candidato, nos convites e no cartão do Desafio: "Você tem direito a 6 participações neste envio: 2 no Fácil, 2 no Médio e 2 no Desafiador — vale a sua melhor pontuação." Sem palavras banidas, sem promessa além disso. A gaveta de resultados guardados no aparelho subiu de 2 pra 6 (`slice(-6)`).

**5) Uso das tentativas no painel (refino 10:40):** o uso por nível é gravado no registro (`p.tentativasUso = {facil, medio, desafiador, outro, total}`, também na entrada do histórico de participações e na resposta do envio) e o cartão do candidato no painel mostra, quando há uso: "🎯 Participações do Desafio neste envio: **usou X de 6** — Fácil a · Médio b · Desafiador c (· outras o) (usar todas = empenho; usar só a primeira = participou por participar)". `resumoPublico` (`api/_curriculo.js`) ganhou `areaVaga`.

**Testes:** NOVO `test/teste-alerta-jornalista.mjs` (30 PASS: guardas estáticas dos seletores/botões de área livre, mensagens de bloqueio, lista de 685 com áreas nomeadas, frase das 6 participações ×2, `dificuldade` no depósito, `tentativasUso` no servidor e no painel, `slice(-6)`, sem resíduo da regra antiga). Atualizados: `teste-lista-areas` (faixa 600–750; 8/0), `teste-fluxo-novo-envio` (seção 6 reescrita pra regra por envio: 3× fácil no mesmo envio → limite + envio passa; envio NOVO no mesmo dia anexa; 400+950 anexa a MELHOR 950 com uso {1,1,0,total 2}; 6 de uma vez (2/nível, 'dificil'→desafiador) → melhor 800, total 6; nome de uma palavra → 400; vaga sem área → 400; áreas livres da vaga e do Banco gravadas e visíveis; 52/0), `teste-correcao-envio-0836` (48/0), `teste-envio-sem-sms-conferencia` (27/0), `teste-varredura-antes-do-codigo` (95/0), `teste-enxugar` (32/0). Raiz: `teste-area-ir-enviar` 43/0 (expectativa da busca atualizada — 'vendas' agora pré-seleciona 'Assistente de Vendas', primeira da ordem alfabética na lista expandida; e a espera do descarte passou a aguardar o ESTADO final em vez do pedido — a versão antiga era uma corrida intermitente), `teste-jornada-clicavel` 99/0, `teste-descarte-fisico` 14/0, `teste-botao-curriculo-tela-final` 11/0. **Suíte completa do pacote: 1153 PASS · 0 FAIL (36 arquivos).**

**Publicação:** os 12 arquivos da leva (participante/index.html blob `34eabbb2`, desafios/profissoes.html blob `95f18e8a`, painel/index.html blob `2b320e7e`, api/participante.js blob `7cdfb817`, api/_curriculo.js blob `49ca8127` + 7 arquivos de teste) conferidos blob a blob: fork == pacote testado. Commits de redeploy de bytes idênticos pra destravar a fila da Vercel: `7274e2d5` (participante), `e8ba2146` (profissoes), `c343c68d` (painel). **Ponto de retorno:** `hidden_files/subida-alerta-jornalista-22dez/` (bytes de ANTES da leva, incl. testes). Login/senhas/seed/acessos INTOCADOS; nenhum SMS enviado; nenhum dado real criado ou alterado.

## Etapa 27 — TRAVA DE RETORNO DE EXCLUÍDOS: QUARENTENA DA DIRETORIA (22 dez 2026, 10:50 — item 23 de api/panel.js)

**Ordem do Augusto (10:50):** quem foi excluído não pode voltar sozinho — nem se alguém recarregar o arquivo dele, nem ele mesmo num envio novo. O retorno de um excluído é decisão da DIRETORIA, com a senha máster de 8 dígitos (Augusto, Aline, Sueli). Recrutador comum não readmite ninguém.

**1) Memória permanente dos excluídos (impressões duráveis):** sincronização e limpeza NUNCA apagam. (a) Importado excluído: `panel:excl:hash:<sha256>` + índice `panel:excl:index`, gravados na `excluirCurriculoImportado` ANTES de apagar (nome, celular, arquivo, código IMP, quem/quando excluiu; sem hash na meta, ele é calculado do arquivo). (b) Participante excluído: as LÁPIDES de sempre (`panel:tomb:<codigo>`, `panel:tombcel:<celular>`, `panel:tombstones:index`) SÃO a impressão (celular + código); a lápide ganhou o campo `nome` nas duas exclusões (painel e Área).

**2) Conferência na importação:** na `importCurriculos`, sob a trava do hash e DEPOIS da trava de repetidos: hash igual ao de importado excluído OU celular extraído do arquivo igual ao de participante excluído → o arquivo NÃO entra na base e NÃO é recusado em silêncio: é guardado na QUARENTENA (coleção própria em `api/_curriculo.js`: `panel:quarmeta:<qid>`, `panel:quarfile:<qid>:<n>`, `panel:quar:index`, `panel:quar:byhash:<hash>`) com nome/celular/origem e DE QUAL EXCLUSÃO VEIO; o relatório do lote o marca com erro `quarentena` e a resposta ganha o contador `emQuarentena`. Se o mesmo conteúdo já aguarda decisão, a importação aponta a MESMA quarentena (não duplica).

**3) A mesma conferência no envio do candidato:** o `concluirEnvio` de celular com lápide continua respondendo o 403 de sempre (nada muda para o candidato), mas a tentativa é registrada na quarentena (origem `envio`, com o currículo estagiado quando há); tentativa repetida soma no contador da mesma entrada e guarda o arquivo mais recente.

**4) Readmissão só com a diretoria:** aba "🚧 Quarentena" no painel, visível SÓ com o nível diretoria desbloqueado (a trava de verdade é o servidor: `listarQuarentena`, `readmitirQuarentena` e `manterExcluidoQuarentena` respondem 403 sem o desbloqueio — recrutador comum nem enxerga). "Autorizar retorno": item de importação entra como currículo importado NOVO (número IMP novo, importadoPor = quem readmitiu, meta com `readmitidoDaQuarentena`), a impressão daquele hash é apagada e, se a trava era lápide de participante, as lápides são levantadas; item de envio levanta as lápides e a pessoa envia de novo pelo fluxo normal (o código antigo NÃO é reemitido — `panel:code:` fica). "Manter excluído": o item sai da espera e a IMPRESSÃO FICA — tentar de novo cai na quarentena outra vez.

**5) Semeadura da limpeza:** as exclusões de importados da LIMPEZA de 22 dez (75 → 5) foram anteriores à trava e não gravaram impressão. A ação de administração `semearRegistroExcluidos` (chave do painel, SET NX, idempotente) as gravou a partir do `backup-limpeza-22dez.json`: 70 registros = **54 conteúdos distintos** (a primeira leva tinha duplicados exatos), `gravados 54 · jaExistiam 16` na 1ª chamada e `gravados 0 · jaExistiam 70` na conferência. As 55 lápides de participantes da limpeza já existiam (conferidas por `listTombstones`).

**Testes:** NOVO `test/teste-quarentena-excluidos.mjs` (**44 PASS · 0 FAIL**): front (aba escondida/diretoria), 403 para RH comum e para diretoria travada, quarentena por hash e por celular, não-duplicação, readmissão (IMP novo; lápides levantadas; envio novo com código novo), "manter" preservando a impressão, semeadura com/sem chave e idempotente. `teste-duplicados-importacao` atualizado para a regra nova (a parte "reimportar após excluir entra direto", do item 15, foi SUPERADA pelo item 23): 22 PASS · 0 FAIL. **Suíte completa: 1153 PASS · 0 FAIL (36 arquivos).**

**Publicação:** construída sobre os bytes locais mais novos (que já traziam a Etapa 26 da leva do alerta, ainda não promovida) e promovida junto com eles — fork == pacote testado, blob a blob: `api/_curriculo.js` `49ca8127`, `api/panel.js` `dc9b6986`, `api/participante.js` `7cdfb817`, `painel/index.html` `2b320e7e`, `participante/index.html` `34eabbb2`, `desafios/profissoes.html` `95f18e8a` + 10 arquivos de teste (7 atualizados, 3 novos). **LIMITE DE DEPLOY DA VERCEL:** a rajada de publicações do dia esbarrou no limite de deploys da conta — o status do commit HEAD (`60361437`) é "Vercel: failure — Deployment rate limited, retry in 24 hours" (14:12Z). O deploy que ficou no ar é um retrato intermediário da sequência: a **API nova ESTÁ no ar e provada** (a ação de semeadura respondeu, gravou as 54 impressões e a conferência de importação/quarentena vale no servidor), mas as **páginas ainda servem os bytes anteriores** (sem a aba da quarentena e sem as telas da Etapa 26). NÃO empurrar mais commits até o limite virar: quando virar, UM commit qualquer (esta própria ARQUITETURA com a Etapa 27) dispara o deploy do HEAD completo — aí conferir as três páginas byte a byte. **Ponto de retorno:** `hidden_files/subida-quarentena-excluidos-22dez/` (bytes de ANTES desta etapa + a carga da semeadura). Login/senhas/seed/acessos INTOCADOS; nenhum SMS enviado.

**Verificação NO AR (fechamento da Etapa 26, 22 dez 2026 ~12:01):** a fila da Vercel segurou a promoção por ~1h (padrão das Etapas 20/22/24, hoje mais lento); destravou após o 2º commit de redeploy de bytes idênticos (`a142f520`). O endereço oficial serve BYTE-IDÊNTICO aos arquivos testados: `participante/` sha256 `8f53b4ef…`, `desafios/profissoes.html` sha256 `ca7d86c7…`, `painel/` sha256 `b00765ec…`; greps nos bytes vivos: frase das 6 participações 2× na Área, "Participações do Desafio neste envio" presente no painel, "prioridade" 0× na Área e no painel; `/api/ping` = `{"kv":true,"panelKey":true}`.

## Etapa 28 — TELA ÚNICA / MODO PREGUIÇOSO: na cara só o caminho, o resto em colchetes (22 dez 2026, 12:24/12:28)

**Origem:** o Augusto testou como usuário (12:24) e achou a página com "um milhão de coisa — dá preguiça; o povo faz o teste mas não manda o currículo". Às 12:28 confirmou a visão: **"uma única telinha"** — o caminho principal (enviar + acompanhar) mora nela; cada bloco secundário é um colchete com **setinha visível** (ele sugeriu piscando; entrou animação discreta) que a pessoa toca pra abrir. Estritamente apresentação: nenhuma função, trava ou texto saiu — só mudou o que fica ABERTO na cara.

**`desafios/profissoes.html`:** (1) o topo ficou só com selo + título + a faixa verde de envio (a "sem custo", 1 bloco); a motivação das empresas parceiras, a linha institucional e o aviso "só quer treinar" saíram da cara e moram FECHADOS no colchete novo **"[ 👉 Como funciona — e por que enviar por aqui ]"** (`btnFoldComoFunciona`/`foldComoFunciona`), posicionado DEPOIS da faixa de envio. (2) Os colchetes **Profissões do futuro** e **ALERTA** desceram de cima do cartão pra depois da faixa de envio, junto dos demais colchetes (atalho 4 segue rolando e abrindo o ALERTA pelo `#alertaBox`). (3) A dica das 6 participações dentro do cartão do desafio virou o colchete fechado `foldPartic` — no cartão, na cara: destaque de 1 linha, frases, escolhas e o botão Começar. (4) **Outros caminhos e serviços** virou o colchete fechado `foldOutros` (selo SERVIÇO PAGO preservado dentro) e o rodapé institucional virou o colchete `foldSobre`, ambos no fim da página. (5) **Setinha:** `.fold-arrow` (e `#vitrineArrow`) ganharam peso/cor maiores + `@keyframes setaDesce` (sobe-desce discreto, 1,6s; para quando o colchete abre e com `prefers-reduced-motion`).

**`participante/index.html` (a mesma régua, onde coube):** a nota "[ Dicas do currículo certo… ]" do Passo 1 — que era texto aberto com cara de colchete — virou colchete FECHADO de verdade (`abre-dicas-curriculo`/`bloco-dicas-curriculo`); o parágrafo longo das participações no convite COM resultado virou o colchete fechado `bloco-partic-convite`. Todos os botões de colchete da página ganharam a setinha ▾ animada via CSS (`button.colchete-btn::after`, reusando o `setaDesce` que a página já tinha; vira ▴ sem animação quando aberto). **Mantidos visíveis de propósito:** no convite SEM resultado, a caixa-dica e a caixa das 6 participações (destaques que o próprio Augusto mandou deixar visíveis na Etapa 22 — o Passo 3 É o convite; a lista de benefícios dele já vive no colchete). Travas, conferências, código gigante, sessão de 24h, microfone e os textos das Etapas 24–27 INTOCADOS.

**Testes:** `teste-enxugar` 43 PASS · 0 FAIL (novos P12/P15–P19, A15–A17, F5–F7; P12 e as checagens da jornada reapontados pro colchete novo); `teste-jornada-clicavel` 99/0 (motivação/institucional agora lidos dentro do `#foldComoFunciona`, fechado e depois da faixa); raiz: área-ir-enviar 43/0, tela-final 11/0, descarte 14/0. **Suíte completa do pacote: 1.164 PASS · 0 FAIL (36 arquivos)** — 1.153 da Etapa 27 + 11 guardas novas. Prévias visuais em 390px (telinha inteira + colchetes abertos) em `hidden_files/subida-tela-unica-22dez/previa-*.png`, mostradas ao Augusto antes da publicação. **Ponto de retorno:** `hidden_files/subida-tela-unica-22dez/` (profissoes-ANTES sha256 `ca7d86c7…`, participante-ANTES `8f53b4ef…`). Login/senhas/seed/acessos INTOCADOS; nenhum SMS enviado.

## Etapa 30 — BOTÃO "📣 ANUNCIAR VAGA": PEDIDOS DE ANÚNCIO PARA A CENTRAL (23 dez 2026 — PUBLICADO E VERIFICADO NO AR; item 24 de api/panel.js)

**Origem:** ideia do diretor de RH parceiro na manhã de 23 dez 2026, desenhada com o Augusto ao longo do dia (prévia aprovada em `hidden_files/previa-botao-anunciar-vaga-23dez/`, criativos-teste do diretor aprovados às 10:44) e **autorizada para inclusão no painel real por ele às 12:23**. É a porte da prévia aprovada para o painel de verdade, com dados reais — melhoria ESTRITAMENTE ADITIVA (login, senhas, seed, sessões, SMS e todas as ações existentes intocados).

**Como funciona:**
- **Abas novas:** "📣 Anunciar Vaga" (botão laranja em destaque no menu), "📁 Meus pedidos de anúncio" e "📣 Pedidos de anúncio" (a central — só aparece para o admin; contador de pedidos novos no botão).
- **Identidade pelo login:** nome, empresa e centro de custo saem da identificação salva do usuário. A **unidade** sai do cadastro do grupo (unidades das identificações do grupo, código de 2 dígitos pela ordem estável do cadastro); endereço/WhatsApp da unidade são puxados do **pedido mais recente daquela unidade** — o cadastro de unidades não guarda endereço, então sem histórico os campos abrem vazios (nada é inventado).
- **Busca primeiro:** "Que vaga você quer anunciar?" filtra a galeria pelas áreas de cada modelo; sem modelo para o cargo, entra o **layout-base livre**. Galeria inicial (constante `ANUNCIO_MODELOS` no servidor): Negociador **CDV0201** (azul/amarelo), Agente de Negociações **CDV0205** (azul/amarelo), Recepcionista **VG0203** (verde-petróleo/laranja, com a cena desenhada da recepção), Auxiliar Administrativo **CDV0202** (preto/verde-limão), Parceiro Comercial Home Office **CDV0204** (azul/dourado).
- **Editor ao vivo:** salário, benefícios, horário/jornada, descrição, WhatsApp (**entra no criativo exatamente como digitado**), endereço, quantidade; **regime** na lista das 8 opções do painel; **fundo** liso/escritório/call center/recepção + cor (do modelo, branco e azul, preto e branco); formato feed/vertical — tudo redesenha o criativo na hora (o mesmo desenhador monta galeria, editor, detalhe dos pedidos e a remontagem da central). O campo **"✏️ Sugerir um ajuste no texto"** viaja com o pedido (é também o canal para pedir um fundo novo).
- **Histórico e repetição REAIS:** o contexto devolve os usos recentes no escopo do **grupo**; cada modelo mostra a última publicação (quem, quando, unidade, centro de custo); mesmo modelo + mesma vaga + mesma **região** (Cidade/UF extraída do endereço, chave com a MESMA régua do servidor — `anTextoChaveServidor` na tela espelha o `textoChave` da API) dispara o alerta da prévia, sem travar ("Usar outro modelo" / "Continuar mesmo assim" — a escolha fica gravada no pedido); região diferente = selo verde. O servidor **reconfere** a repetição no envio e grava o retrato (`alertaRepeticao`) no pedido. Atalho: "⭐ Modelo que você já usou nesta unidade".
- **Enviar ≠ publicar:** o pedido nasce **Recebido** em `panel:anuncio:<id>` (índices `panel:anuncio:index` e `panel:anuncio:byuser:<userId>`), com o **PNG do criativo anexo** em pedaços base64 (`panel:anuncio:img:<id>:<n>`; renderizado no navegador por SVG/foreignObject — se o navegador não renderizar, o pedido segue sem imagem e a central remonta o criativo dos dados). O PNG sai pelo GET `verCriativoAnuncio` (sessão do painel; só o dono ou o admin). O fluxo **Recebido → Em pré-análise → Aprovado → Publicado** anda **um passo por vez e só pelo admin** (`adminListarPedidosAnuncio`/`adminAvancarStatusAnuncio`, com `statusHistorico` datado e assinado) — **o recrutador não tem nenhuma ação de publicar**. Custo: o pedido guarda o centro de custo da unidade e o rótulo **"Custo por publicação: a definir"** (valor nenhum inventado).
- **Excluir pedido** (`excluirPedidoAnuncio`): o dono exclui o próprio enquanto "Recebido"; o admin exclui qualquer um — apaga pedido, imagem e índices (casa-limpa da central e caminho de limpeza dos testes no ar).

**Ações novas (POST, depois dos portões de identificação e recuperação):** `anuncioContexto`, `criarPedidoAnuncio`, `meusPedidosAnuncio`, `excluirPedidoAnuncio`, `adminListarPedidosAnuncio`, `adminAvancarStatusAnuncio`. **GET novo:** `verCriativoAnuncio`.

**Testes e publicação:** `test/teste-anunciar-vaga.mjs` 60 PASS · 0 FAIL; guardas do Modelo A atualizadas para as abas/ids novos; QA visual local com navegador real (galeria, editor com alerta, PNG no navegador, central) em `hidden_files/subida-anunciar-vaga-23dez/qa-*.png`; **suíte completa 45 arquivos, 0 FAIL**. Commits no fork: `api/panel.js` `bcdf002b` (sha256 `51473b33…`), `painel/index.html` `8e158cd0` (sha256 `c5e67b32…`, byte-idêntico ao servido no ar). Verificação no ar com pedido fictício + limpeza: 10 PASS · 0 FAIL (roteiro e resíduos no log da Etapa 30 em `troca-banco2-20dez-log.md`). **Ponto de retorno:** `hidden_files/subida-anunciar-vaga-23dez/` (bytes ANTES dos dois arquivos).

## Etapa 31 — EXCLUSÃO PELO CANDIDATO: botão forte + mensagem de eliminado (23 dez 2026, 12:44 — PUBLICADO E PROVADO NO AR)

Pedido do Augusto via Fábio: quem quiser excluir, exclui MESMO — e vê a mensagem de que os dados foram eliminados. A auditoria mostrou que o motor (`excluirMeusDados`/`excluirDefinitivo`, item 4 da revisão de segurança) já apagava tudo com lápides; o que faltava era a superfície na Área (`participante/index.html`, ÚNICO arquivo alterado): (1) a opção saiu do colchete discreto `[ Excluir meus dados ]` e virou texto calmo de enquadramento ("Manter seu currículo aqui é a opção normal… excluir é um direito seu") + botão sólido **"🗑️ Excluir meus dados"** na zona de perigo (mesmos ids/handlers; a confirmação em dois tempos e o aviso de definitividade seguem); (2) a tela final agora diz **"✅ Pronto: seus dados foram eliminados do nosso sistema"** + "Seu currículo, seu cadastro e suas participações foram apagados." — sem prometer o que a lápide interna (mínima, só bastidor) desmente. Manter segue o padrão silencioso: nada no fluxo normal ameaça nem empurra a exclusão. **Testes:** novo `test/teste-exclusao-candidato.mjs` (33 PASS · 0 FAIL — ciclo criar→excluir→não achar por código/celular/nome→reentrada neutra→controle intacto); suíte do pacote 40/40 arquivos 0 FAIL; raiz 167/0. **No ar:** bytes `2e9ae9e6…` promovidos no commit `06e25eb340` (subida paralela de formatos carregou o arquivo compartilhado já corrigido; conferidos idênticos ao pacote). **Prova ao vivo:** fictício 70790238 criado pelo fluxo público sem SMS, portões da Área 401 sem posse, exclusão pelo espelho da diretoria (mesma função) e sumiço total conferido — 20 PASS · 0 FAIL; a limitação (sessão da Área só nasce de SMS real) e o roteiro estão em `hidden_files/subida-exclusao-candidato-23dez/prova-ao-vivo-resultado.json`. Detalhe completo no log (Etapa 31).

## Etapa 40 — VARREDURA QUE NÃO RECEPCIONA: currículo com dado pessoal em excesso vira PENDENTE (23 dez 2026, 20:07 — PUBLICADO E PROVADO NO AR)

Desenho ditado pelo Augusto (23 dez 18:12–18:38) e autorizado às 20:07 ("Implanta o teste desse jeito"); nome da pasta dado por ele às 20:39 e visual às 20:41. **Gatilho** no `concluirEnvio` (vaga e/ou Banco): a varredura barra SOMENTE dado pessoal em excesso — (a) endereço completo da casa (logradouro+número, régua das Etapas 38/39); (b) número de documento pessoal (CPF, RG, nº da CNH, nº do PIS, cartão/conta — detectores atuais de `api/_curriculo.js`); (c) NOVO detector `filiacao` (nome do pai/mãe com rótulo Filiação/Pai/Mãe — campo separado de `sensiveis`, então a triagem de cores dos recepcionados NÃO mudou; "sou mãe de dois filhos"/"pai de família" não disparam). **Barrado:** o currículo NÃO é recepcionado — nasce o registro PENDENTE (`panel:pendente:<codigo>` + arquivo em `panel:cvpend*`), com os motivos em linguagem simples ("endereço completo da sua casa", "número de documento pessoal", "nome do pai/mãe"), prazo de **48h** (constante `PENDENTE_PRAZO_H`, configurável, teto 72h) e o **Código Único gerado e exibido gigante**, com o aviso "⚠️ Seu currículo NÃO foi recepcionado — ficou pendente de correção", a orientação escrita de conferir o celular do currículo e as duas opções **"Concordo — manter pendente pra eu corrigir"** / **"Não concordo, desisto"** (autorizadas pelo `tokenDecisao` de 256 bits com validade = prazo; **sem clique em nenhuma, vale pendente até o prazo** — escolha de implementação registrada). **TELEFONE NÃO BARRA MAIS NO ENVIO** (ordem dele: celular só se confere no 2º acesso): o bloqueio 409 da Etapa 23 saiu do `concluirEnvio`; a divergência de celular é tratada só no retorno (`conferirAntesDoCodigo` — que roda também sobre o arquivo PENDENTE — + conferência pós-validação). **Retorno:** na Área (sessão validada), o pendente vê a pastinha vermelha com o texto dele ("Currículo pendente — clique aqui para enviar seu currículo novamente, que será substituído pelo pendente… Sim, enviar agora"); reenvio limpo → RECEPCIONADO (arquivo pendente substituído/apagado, triagem normal, **direitos do Desafio nascem na recepção** — os tokens de resultado ficam guardados no registro pendente e são consumidos aqui); reenvio ainda com excesso → continua pendente, motivos atualizados e prazo renovado. Participante já recepcionado que reenvia com excesso mantém cadastro e currículo oficial intactos — só o reenvio fica pendente. **Painel:** pasta **"⏳ Aguardando o candidato"** (ação `listPendentes`, visível a TODO recrutador logado — não é diretoria), com nome/celular/código/motivos/prazo restante e abertura do arquivo pendente (GET `verCurriculoPendente`/`downloadCurriculoPendente`); o pendente NÃO aparece nas listas de recepcionados nem como participante ativo. **Visual da pasta** (pedido dele 20:41): ÂMBAR (`#F4A72A`, da paleta) — vermelho segue só da pasta grave; ampulheta ⏳ no botão; **contador em selo (pill)** com o total, âmbar forte quando >0, alimentado já na abertura do painel; cada linha mostra "faltam ~Xh". **Desistência** (tela do envio ou Área): exclusão total imediata via `excluirDefinitivo` + lápides mínimas (código nunca reemitido), com a declaração "não ficamos com nada seu". **Expiração:** vencidas as 48h sem correção, apaga sozinho — mecanismo = **varredura preguiçosa** (`varrerPendentesExpirados`) nos acessos do candidato e na listagem/estatísticas do painel. **Relatório 22:35:** ação de chave de API **`estatisticasPendentes`** (aceita `dia` AAAA-MM-DD; padrão = hoje SP) devolve os contadores do dia — recebidos OK · barrados/pendentes · corrigidos e recebidos · desistências · expirados — gravados em `panel:pendstats:<diaSP>`, mais `pendentesAgora`. **Testes:** novo `test/teste-pendente-validacao.mjs` (**96 PASS · 0 FAIL** — detectores em 15 variações, barra por CPF/endereço/filiação, DOCX barra e FOTO não barra, telefone não barra, código no pendente, invisível nas listas normais, pasta com motivos e contador batendo, correção que renova e depois recepciona com a nota do Desafio aparecendo só na recepção, desistência pela tela e pela Área, expiração forçada, estatísticas pela chave); adaptados com comentário de mudança: `teste-correcao-envio-0836.mjs` (46·0) e `teste-envio-sem-sms-conferencia.mjs` (27·0) — divergência de celular não dá mais 409 no envio, prova-se no retorno; guardas do Modelo A atualizados (ordem das abas com `pendentes` e ids novos permitidos: estrutura 28·0, gpt 67·0); `teste-manutencao.mjs` 19·0; **suíte completa do pacote: 0 FAIL** (49 arquivos ok; só os 3 roteiros de uso que pedem um HTML como argumento ficam de fora, como na base). **Publicação:** commits `5d308bf8` (`api/_curriculo.js`, sha256 `19559eed…`), `c20ff878` (`api/participante.js`, `30cf404d…`), `9057325a` (`api/panel.js`, `b175b755…`), `04922edd` (`painel/index.html`, `2968de33…`), `59edebae` (`participante/index.html`, `b3e7ae6f…`). **Prova ao vivo:** 20 PASS · 0 FAIL — bytes servidos idênticos ao pacote testado, fictício "TESTE ETAPA40 MUSE" com CPF fictício virou pendente com motivo certo, apareceu na pasta, não virou participante, arquivo abriu pelo painel, desistência apagou tudo; **trava de manutenção de pé no fim** (Danilo 403 com a mensagem / Augusto 200). Resíduos das provas: os celulares fictícios 11999990001/2/3 usados nas rodadas ficaram com a lápide mínima de exclusão (quarentena) — efeito do desenho, readmissão é da diretoria se um dia precisar. **Ponto de retorno:** bytes pré-Etapa-40 no histórico do fork (commits imediatamente anteriores aos cinco acima). Detalhe completo no log (Etapa 40).

## Etapa 42 — SEÇÃO "🔥 OPORTUNIDADES DE HOJE" NO TOPO DO DESAFIO (24 dez 2026, ~11:50–12:10 — PUBLICADO E VERIFICADO NO AR)

Ideia e desenho do Augusto (24 dez de manhã): um chamariz dentro da página do Desafio das Profissões — as oportunidades do dia do Alerta de Oportunidades, com os links oficiais, em destaque no topo da página, pra pessoa entrar pela vaga e conhecer a ferramenta. Prévia (Space `previa-oportunidades-em-destaque`) aprovada por ele em 24 dez com condições expressas: (1) muito bonito e muito claro; (2) o clique vai DIRETO pro site original da vaga, sem intermediário; (3) NUNCA confundir o candidato — aviso bem visível DENTRO da seção de que as vagas NÃO são do Chance na Vaga. **Mudança ESTRITAMENTE ADITIVA, ÚNICO arquivo: `desafios/profissoes.html`** — um bloco `<style id="oportunidades-destaque-css">` antes do `</head>` (classes próprias com prefixo `od-`, sem colisão com o CSS da página) e a `<section id="oportunidadesHoje">` inserida logo depois do hero, ANTES do caminho principal (jornada/faixa/cardInicio), como na prévia, fechando com a faixa de transição "Viu uma vaga e quer se candidatar? Envie seu currículo por aqui 👇". A prova de aditividade é mecânica: removendo os dois blocos inseridos, os bytes voltam EXATAMENTE aos da Etapa 29-CORREÇÃO (script `aplicar-etapa42.py` confere isso antes de gravar). **Conteúdo (o de hoje, 24 dez, idêntico ao da prévia aprovada):** título "🔥 OPORTUNIDADES DE HOJE" + "Atualizado hoje de manhã — confira e se candidate direto com a empresa" + **caixa de aviso em destaque (borda vermelha, dentro da seção, antes dos cartões)** com o texto ditado por ele: "⚠️ Estas vagas NÃO são do Chance na Vaga. São vagas do mercado, divulgadas como apoio: ao tocar no botão, você vai direto pro site oficial da empresa. A responsabilidade pela vaga é da empresa anunciante." + 3 cartões com selo colorido, resumo, cidade/prazo e botão grande laranja "👉 Ver a vaga e se candidatar" (`target="_blank" rel="noopener"`) pros links oficiais conferidos de manhã: Cate/Prefeitura SP (+500 Auxiliar de Logística, R$ 2.317 + benefícios, seleção 28–29/12 no CEU Perus; +1.000 no total) → `www.prefeitura.sp.gov.br/w/cate-oferece-mais-de-1.000-vagas-de-emprego-na-capital-durante-a-semana-do-natal` · Guarda Municipal de Campinas (100 vagas, R$ 3.796,61 + cartão alimentação R$ 2.150,12, até 08/01/2027) → `www.vunesp.com.br/PCAM2602` · Suzano Mais Emprego (411 vagas) → `www.suzanomaisemprego.com.br` + rodapé da prévia ("Oportunidades do mercado divulgadas como apoio. A responsabilidade pelas vagas é das empresas anunciantes."). **Palavras proibidas:** família de "jogo" 0→0 na página; "prioridade" 6→6 e "fila" 13→13 (todas pré-existentes DENTRO do banco de questões — a seção nova adicionou ZERO ocorrência). **Testes:** guarda `teste-modelo-a-gpt.mjs` atualizada (mudança intencional, enumerada — precedente das Etapas 30/37/40): os ids novos permitidos da profissoes passam a ser `oportunidades-destaque-css` e `oportunidadesHoje`; **suíte completa final: 898 PASS · 0 FAIL, 49 arquivos ok** (de fora só os 3 roteiros de uso da raiz que pedem um HTML como argumento, como na base da Etapa 40). **Publicação:** commit `256de0b2` no fork (`desafios/profissoes.html`, sha256 `9bfa4039…`, 557.706 B; antes `36791796…`, 551.794 B — +5.912 B só de inserções). **Verificação NO AR:** bytes servidos em `https://desafios.chancenavaga.com.br/desafios/profissoes.html` byte-idênticos ao pacote testado; os 3 hrefs oficiais byte a byte (1 ocorrência exata de cada); o aviso do Augusto presente nos bytes servidos e VISÍVEL no DOM renderizado (conferência via navegador + capturas 390px da página real e da seção em `hidden_files/subida-oportunidades-destaque-24dez/captura-no-ar-390.png` e `captura-secao-no-ar-390.png`); posição conferida: hero < seção < jornada. Nada de login/API/senhas/seed/sessões/SMS tocado; nenhuma outra página alterada; nenhum SMS gasto. **Ponto de retorno:** `hidden_files/subida-oportunidades-destaque-24dez/profissoes-ANTES.html` (sha256 `36791796…`) — republicar restaura a página anterior; `profissoes-NOVO.html` na mesma pasta = bytes publicados; `profissoes-NO-AR-CONFERIDO.html` = bytes servidos conferidos. Detalhe completo no log (Etapa 42). NOTA OPERACIONAL: o conteúdo da seção é o do dia (24 dez) — a troca diária das oportunidades nesta seção é trabalho editorial futuro, ainda não automatizado.

## Etapa 43 — CORREÇÃO DO LINK DA SUZANO NA SEÇÃO "OPORTUNIDADES DE HOJE" (24 dez 2026, ~12:20–12:35 — PUBLICADO E VERIFICADO NO AR)

O Augusto testou a seção e o link da vaga da Suzano NÃO abria. Diagnóstico confirmado em navegador real e reconfirmado nesta etapa por fetch: o endereço COM "www" (`https://www.suzanomaisemprego.com.br`) dá erro de DNS e não carrega (curl: 000); SEM "www" (`https://suzanomaisemprego.com.br`) carrega perfeito (HTTP 200, página "Suzano Mais Emprego", 411 vagas). **Correção MÍNIMA, ÚNICO arquivo `desafios/profissoes.html`:** troca SÓ do `href` do cartão da Suzano, de `https://www.suzanomaisemprego.com.br` para `https://suzanomaisemprego.com.br` (−4 bytes; script `subida-corrige-suzano-24dez/aplicar-etapa43.py` confere a ocorrência única e prova a reversibilidade antes de gravar). sha256 `9bfa4039…` (557.706 B) → **`ae491f96…`** (557.702 B). Nada mais da página foi tocado (login, APIs, senhas, seed, sessões, SMS e demais páginas intactos; trava de manutenção do painel não se aplica — nenhum arquivo do painel publicado). **Suíte completa final sobre os bytes publicados: 898 PASS · 0 FAIL, 49 arquivos ok** (idêntica à base da Etapa 42; de fora só os mesmos 3 roteiros de uso que pedem um HTML como argumento). Log: `subida-corrige-suzano-24dez/suite-etapa43.log`. **Publicação:** commit **`fd07d57c`** no fork `augustoshow46-ship-it/chance-na-vaga-desafios`. **Verificação NO AR:** bytes servidos em `https://desafios.chancenavaga.com.br/desafios/profissoes.html` **byte-idênticos ao pacote testado** (`ae491f96…`); href novo presente 1×, href velho 0× (e nenhuma ocorrência de `www.suzanomaisemprego` na página); os outros dois hrefs da seção presentes 1× cada e testados abrindo: Prefeitura/Cate HTTP 200; Vunesp `PCAM2602` abre a página do concurso (100 vagas, inscrições 25/11–08/01 — o 403 via curl é bloqueio anti-robô, a leitura via navegador confirmou). **Correção irmã, no mesmo lote:** as legendas dos posts do Alerta de Oportunidades de 24 dez nos dois perfis (@chancenavaga media 17905307202655133; @augustonamidia media 17878006041661485) citavam o endereço COM www — editadas SOMENTE nesse trecho para `suzanomaisemprego.com.br`, todo o resto preservado, e verificadas na listagem (1.607→1.603 e 1.753→1.749 caracteres). **Ponto de retorno:** `hidden_files/subida-corrige-suzano-24dez/profissoes-ANTES.html` (sha256 `9bfa4039…`) — republicar restaura a página da Etapa 42; na mesma pasta: `profissoes-NOVO.html` (bytes publicados), `profissoes-NO-AR-CONFERIDO.html` (bytes servidos), `aplicar-etapa43.py`, `roda-suite.sh` + `suite-etapa43.log`. Detalhe completo no log (Etapa 43).

## Etapa 44 — SEÇÃO "OPORTUNIDADES DE HOJE" REDESENHADA (PRÉVIA V2) (24 dez 2026, ~13:05–13:30 — PUBLICADO E VERIFICADO NO AR)

Redesenho pedido pelo Augusto ao ver a Etapa 42 no ar ("ficou muito para baixo... destacaria as duas... clique aqui para ver as outras oportunidades... manchetezinha piscando"), construído como Prévia v2 (Space `previa-v2-oportunidades-em-destaque`) e **APROVADO por ele em 24 dez** ("Aprovado, aprovado. Pode subir, checa direitinho, como você fez, todos os links, tudo"). **ÚNICO arquivo alterado: `desafios/profissoes.html`** — a seção das Etapas 42+43 foi substituída no mesmo lugar (topo, logo depois do hero, antes da jornada; faixa de transição mantida): título + "Atualizado hoje de manhã" + **aviso de borda vermelha INTOCADO** (o texto ditado por ele) + **2 destaques** (Cate SP; Guarda de Campinas — cartões idênticos aos que já estavam no ar) + **linha PISCANDO** azul "👇 VEJA AS OUTRAS OPORTUNIDADES POR TODO O BRASIL" abrindo o colchete com **Suzano** (`https://suzanomaisemprego.com.br`, SEM www), **COREN-SP** (`quadrix.org.br/informacoes/3075/`), **Prefeitura de Osasco** (`www.vunesp.com.br/PMOS2605`), **Polícia Penal PE** (`www.cebraspe.org.br/concursos/SEAP_PE_26`), **Defensoria do Amazonas** e **Defensoria da Paraíba** (as duas → `www.concursosfcc.com.br`, raiz da banca, como na prévia) + **cartão azul do Chance na Vaga** ("🔎 Pesquise vagas grátis no Chance na Vaga" → `https://www.chancenavaga.com.br`) + rodapé de responsabilidade INTOCADO. **Implementação:** colchete em `<details>`/`<summary>` nativo — **nenhum id novo, nenhum handler on*=, nenhum JS novo** (a guarda do Modelo A passou sem atualização); CSS novo só dentro do `<style id="oportunidades-destaque-css">` da própria seção (`od-mais*`, `od-pisca`, `od-vaga-chance`, `od-btn-claro`; piscar desligado em `prefers-reduced-motion`). Script `subida-oportunidades-v2-24dez/aplicar-etapa44.py` prova âncoras únicas, hrefs nas contagens exatas (FCC 2×, demais 1×), aviso/rodapé idênticos, palavras proibidas = 0 no bloco novo e reversibilidade total pros bytes pós-Etapa 43. sha256 `ae491f96…` (557.702 B) → **`cf824e04…`** (563.414 B; +5.712 B). **Links retestados abrindo de verdade antes de publicar:** Prefeitura/Cate, Suzano sem www, Cebraspe, FCC e Chance na Vaga = HTTP 200; Vunesp PCAM2602/PMOS2605 e Quadrix 3075 = 403 via curl (anti-robô), confirmados por leitura da página oficial com o conteúdo batendo com os cartões (Campinas 100 vagas até 08/01; Osasco 107 vagas até 18/01; COREN-SP 280 vagas até 11/01/2027). **Suíte completa final: 898 PASS · 0 FAIL, 49 arquivos ok** (idêntica à base das Etapas 42/43; log `subida-oportunidades-v2-24dez/suite-etapa44.log`). **Publicação:** commit **`669e479a`** no fork `augustoshow46-ship-it/chance-na-vaga-desafios`. **Verificação NO AR:** bytes servidos **byte-idênticos ao pacote testado** (`cf824e04…`); os 9 hrefs caractere por caractere nos bytes servidos e no DOM; aviso visível; posição hero < seção < jornada; navegador real 390px: colchete nasce fechado e abre no toque (7 cartões: 6 vagas + CNV), capturas `captura-secao-fechada-no-ar-390.png` e `captura-secao-aberta-no-ar-390.png` em `hidden_files/subida-oportunidades-v2-24dez/`. Login/APIs/senhas/seed/sessões/SMS e demais páginas intactos; trava de manutenção do painel não se aplica. **Ponto de retorno:** `hidden_files/subida-oportunidades-v2-24dez/profissoes-ANTES.html` (sha256 `ae491f96…`) — republicar restaura a seção das Etapas 42+43; na mesma pasta: `profissoes-NOVO.html`, `profissoes-NO-AR-CONFERIDO.html`, `aplicar-etapa44.py`, `capturar-no-ar.mjs`. Detalhe completo no log (Etapa 44). NOTA OPERACIONAL: conteúdo da seção é o de 24 dez; a troca diária das oportunidades segue trabalho editorial futuro, não automatizado.

## Etapa 45 — CENTRAL DIGITAL — FASE 1: RECEBE TUDO, TELA FINAL COMBINADA E LINK EXCLUSIVO (25 dez 2026, ~19:22–19:50 — PUBLICADO E PROVADO NO AR)

Primeira fase da Central Digital de Currículos (desenho combinado em `hidden_files/proposta-combinada-central-digital-25dez.md`: proposta do GPT + desenho da casa + adendo das 19:14; prévia aprovada pelo Augusto e implantação autorizada por ele às 19:19, com autorização expressa de processamento às 19:21 — "Pode ir — implanta a Central Digital" — e reforços: visual bonito/intuitivo/funcional na identidade da prévia e "teste TUDO"). **Gate 0 (antes de tudo):** backup total conferido em `hidden_files/backup-pre-central-digital-25dez/` (cópia do pacote, `backup-kv.json` de 103,4 MB com os 378 importados e os participantes, manifesto do repo com os SHAs vivos) e suíte-base sobre os bytes de então: 884 PASS · 0 FAIL.

**(a) RECEBE TUDO, ALERTA DEPOIS — revê a Etapa 40.** O bloco de barramento do `concluirEnvio` (`api/participante.js`) SAIU: envio com dado pessoal em excesso (endereço completo, número de documento, nome do pai/mãe — os mesmos detectores de `api/_curriculo.js`) agora é **RECEPCIONADO** como qualquer outro: o Código Único nasce, os tokens de resultado são consumidos na recepção (direitos do Desafio nascem nela) e NENHUM pendente novo é criado — a pasta "⏳ Aguardando o candidato" deixa de receber barrados (estava e segue com **0 pendentes**) e o contador de "barrados" não anda mais. O excesso vira o registro interno `p.excessoDados` (a triagem do painel já marcava o selo orientar) e o **ALERTA AMIGÁVEL do segundo acesso**: `consultar` devolve `alertaExcesso` e a Área mostra o **cartão ÂMBAR calmo** ("🟡 Um lembrete sobre o seu currículo" — foi recepcionado e está valendo; pode não ajudar) com **📎 Trocar meu currículo** (leva ao cartão de envio; a troca recalcula: limpo apaga o alerta, com excesso atualiza/rearma) e **Deixar como está** (nova ação `dispensarAlertaExcesso` — dispensa só ESTE alerta). A máquina de PENDENTES da Etapa 40 fica como **LEGADO intacto** (concordar/desistir/status pela tela, correção/desistência/expiração pela Área, pasta e estatísticas): nenhum pendente novo nasce, mas um antigo seguiria o caminho de sempre — coberto por testes semeando um pendente legado direto no KV. O texto do Passo 4 foi reescrito pra verdade nova ("ele vai ser recepcionado do jeito que estiver…").

**(b) TELA FINAL COMBINADA.** A resposta do `concluirEnvio` passa a trazer `nomeCompleto`, `vagaTexto`, `empresaNome` e `whats` (montado no servidor por `montarWhatsFinal`): a tela final mostra o **vínculo** (👤 nome + 💼 vaga — empresa), o Código Único gigante de sempre com a frase dele, e os botões **🟢 Avisar pelo WhatsApp** (link `wa.me` com a mensagem JÁ PREENCHIDA: saudação + **primeiro nome** + Código Único + vaga; no Banco: destino + "Área de interesse"; vaga+Banco: os dois blocos — **pontuação, documento e código de validação NUNCA entram na mensagem**), **🔵 Acompanhar** (o de sempre) e **📋 Copiar meu código**. **Modalidade A: `whats` é null e o botão some** (o telefone da empresa não é divulgado); Modalidade B: número da empresa; Modalidade C e envios sem link: número oficial (11) 2450-7806. Sem WhatsApp, o rodapé volta ao texto de sempre ("Você NÃO precisa avisar no WhatsApp…"); com botão, o rodapé explica que é só tocar e enviar.

**(c) LINK EXCLUSIVO POR VAGA/EMPRESA.** Registro em `panel:vagalink:<id>` (+ índice), criado/editado/excluído SÓ pelo admin pelas novas ações de `api/panel.js` (`vagaLinkSalvar`/`vagaLinkListar`/`vagaLinkExcluir` — a tela de configuração das modalidades é a Fase 3). A URL é `desafios/profissoes.html?vaga=<id>`: a página do Desafio guarda o id na sessão e o anexa a todos os caminhos `/participante/`; a tela de envio resolve pela nova ação pública `resolverVagaLink` (devolve vaga/empresa/modalidade/`temWhats` — **NUNCA o número da empresa**), mostra o chip da vaga no Passo 2 já com o destino marcado e manda o `vagaLinkId` no envio; o servidor usa o **texto da vaga do link** (não o digitado) e grava `vagaLinkId`/`empresaNome`/`modalidade` no registro do participante e na meta do currículo. **Nenhum código novo pro candidato**: o vínculo é do link (decisão registrada no desenho combinado). Link desativado/excluído não resolve (404) e o envio segue normal, sem vínculo.

**Aditividade:** login, senhas, seed, sessões, SMS e o alerta do grupo por raiz de CNPJ intactos; a trava de manutenção (Etapa 36) foi reverificada nos bytes finais (`teste-manutencao.mjs` 19·0) e no ar. **Testes:** novo `test/teste-central-fase1.mjs` (**60 PASS · 0 FAIL** — recebe tudo, alerta/dispensa/rearme, resultado na recepção, CRUD do link só-admin, resolver sem vazar número, vínculo e mensagens por modalidade, link desativado, textos das telas); `test/teste-pendente-validacao.mjs` **reescrito pro contrato novo (75 PASS · 0 FAIL** — detectores, novo contrato e o ciclo legado inteiro semeado); guarda `teste-modelo-a-gpt.mjs` atualizada com os 11 ids novos enumerados (67·0); **suíte completa final: 884 PASS · 0 FAIL, 49 arquivos ok**. **Publicação:** commits `441a1708` (`api/participante.js`), `ddae3b9a` (`api/panel.js`), `774e458e` (`participante/index.html`), `d3c89a19` (`desafios/profissoes.html`) no fork `augustoshow46-ship-it/chance-na-vaga-desafios`. **Prova ao vivo (probe-fase1): 10 PASS · 0 FAIL** — páginas servidas byte-idênticas ao pacote, health ok, **trava de pé (recrutador 403 manutenção / Augusto 200)**, ciclo do link ao vivo (criar → resolver sem vazar número → excluir → 404 → lista vazia, sem resíduo). **Pontos de retorno:** pacote anterior completo em `hidden_files/backup-pre-central-digital-25dez/pacote/`; bytes publicados em `hidden_files/subida-central-digital-25dez/fase1-publicado/`. Fases 2 (painel por empresa/vaga + separação no servidor) e 3 (modalidades no Anunciar Vaga + entrega organizada + indicadores + texto da saudação) seguem no mesmo desenho. Detalhe completo no log (Etapa 45).

## Etapa 46 — CENTRAL DIGITAL — FASE 2: VISÃO POR EMPRESA/VAGA E SEPARAÇÃO POR EMPRESA NO SERVIDOR (25 dez 2026, ~19:52–20:05 — PUBLICADO E PROVADO NO AR)

Segunda fase da Central Digital (desenho combinado aprovado pelo Augusto às 19:19; implantação autorizada às 19:21). **Visão por EMPRESA/VAGA** — nova aba **"🏢 Empresas e Vagas"** no painel (a última da lateral, sem mexer na ordem das demais), alimentada por ações novas de `api/panel.js`: `empresasVagasResumo` (uma linha por link exclusivo + a linha dos envios sem link, com os contadores **recebidos / novos / em análise / selecionados para entrevista**), `vagaParticipantes` (a lista completa da vaga com filtros por **código, período e situação**), `exportarListaVaga` (CSV com nome, Código Único e situação — **sem telefone e sem documento**) e `solicitarEntrega`/`listarEntregas` (o pedido da entrega organizada; a execução por link seguro é a Fase 3). A **situação é derivada do que já existe**, sem campo novo: novo = ninguém abriu o cartão; em análise = o cartão já foi aberto (consultations do cruzamento); selecionado = convite pra entrevista (pasta entrevista), reserva ou contratação. **LOTE ORGANIZADO:** novo GET `baixarLote` devolve **UM arquivo ZIP** (montador próprio com zlib + CRC32, sem dependência nova) com `LEIA-ME.txt`, `indice.csv` (nome + Código Único + situação) e os currículos em `curriculos/<código>-<nome>.<ext>` — um pacote só, nunca arquivos soltos. **SEPARAÇÃO POR EMPRESA (camada adicional, validada no servidor):** o registro do link ganhou o campo `recrutadores` (ids autorizados, gravado pelo `vagaLinkSalvar`); a régua `podeVerParticipante` diz que participante de link **com lista** só é visto por quem está nela (e pelo admin) — e a régua vale em **todas** as superfícies: `lookupParticipant` (mesmo 404 de quem não existe, **sem registrar vista**), `buscarPorCelular`, `buscarPorNome`, `listParticipants`, `listCurriculos`, GET `verCurriculo`/`downloadCurriculo` e o `baixarLote` (código de outra empresa é **pulado em silêncio** e contado no LEIA-ME). Link **sem** lista e participante sem link seguem as regras de sempre; o **alerta do grupo por raiz de CNPJ fica intacto** — a separação é uma camada a mais, não um substituto. **Aditividade:** login, senhas, seed, sessões, SMS e Área intocados; trava de manutenção reverificada nos bytes finais (19·0) e no ar. **Testes:** novo `test/teste-central-fase2.mjs` (**43 PASS · 0 FAIL** — contadores e a dança das situações, filtros, o teste de fogo da separação nas 7 superfícies, ZIP lido e conferido por dentro, exportação sem telefone, entrega solicitada com código alheio filtrado); guardas atualizadas com a mudança enumerada (`teste-modelo-a-gpt.mjs` ids novos da aba; `teste-modelo-a-estrutura.mjs` ordem das abas com `empresas` no fim); **suíte completa final: 884 PASS · 0 FAIL, 50 arquivos ok**. **Publicação:** commits `0ef09632` (`api/panel.js`) e `09418143` (`painel/index.html`) no fork. **Prova ao vivo (probe-fase2): 8 PASS · 0 FAIL** — página do painel byte-idêntica, trava de pé (recrutador 403 / Augusto 200), resumo e lista respondendo com a base real. **Achado da prova (não é defeito):** a base tem hoje **3** participantes sem link — Nicoly (19658554) e Gabriel (76170462), os reais, mais **"luis augusto" (58496558), envio de teste do próprio Augusto de 25/12** — nada foi apagado (excluir é ato dele/diretoria). **Pontos de retorno:** bytes da Fase 1 em `hidden_files/subida-central-digital-25dez/fase1-publicado/`; bytes desta fase em `fase2-publicado/`. Detalhe completo no log (Etapa 46).

## Etapa 47 — CENTRAL DIGITAL — FASE 3: MODALIDADES COMPLETAS, ENTREGA ORGANIZADA POR LINK SEGURO E INDICADORES (25 dez 2026, ~20:06–20:20 — PUBLICADO E PROVADO NO AR)

Terceira fase da Central Digital (mesmo desenho e autorização das Etapas 45/46). **Configuração A/B/C completa:** o cadastro do link exclusivo — que mora no bloco **"🔗 Links exclusivos das vagas (só a central)"** da aba Empresas e Vagas, visível só pro admin — ganhou **CNPJ da empresa** e **período de acesso** (de/até), somando-se ao que já existia: vaga, empresa, modalidade (A = central LA Brasil no número oficial, sem expor telefone da empresa; B = WhatsApp da empresa no anúncio; C = entrega em pacote), WhatsApp da empresa, **e-mail autorizado pra entrega**, **recrutadores autorizados** (a lista que liga a separação da Fase 2) e ativo/inativo. A lista de links mostra o endereço pronto pra copiar (`desafios.chancenavaga.com.br/desafios/profissoes.html?vaga=<id>`) — é ele que vai no anúncio. **ENTREGA ORGANIZADA executada:** sobre a solicitação da Fase 2, a nova ação `executarEntrega` (só admin — entregar currículo é ato da central) gera o **LINK SEGURO** da entrega: token aleatório de 192 bits com **validade de 7 dias**, gravado em `panel:entregaacesso:<token>`; o GET público `baixarEntrega` (o token é a credencial — a empresa não tem login) baixa o mesmo ZIP do lote (currículos + índice + LEIA-ME com o cuidado LGPD) e **registra a entrega**: status vira Entregue, com data e contador de downloads; token inventado → 404, vencido → 410, reexecutar entrega já entregue → 400. O e-mail autorizado da empresa (do cadastro da vaga) fica registrado no pedido; o envio do link à empresa é da central, pelo canal autorizado. **INDICADORES** (ação `indicadoresVaga` + bloco 📊 na aba): recebidos × **candidatos únicos** (celular repetido NÃO conta de novo), consultados, em análise, selecionados, **cliques no botão 🟢 de WhatsApp** (nova ação pública `registrarCliqueWhats` na API do participante, contada por vaga do link, com limite por IP; a tela final dispara em fire-and-forget) — com a régua honesta do desenho escrita na tela e no dado: **clique NÃO é mensagem entregue**, e `mensagensConfirmadas` é **null** (só existiria com a integração de WhatsApp confirmando); currículos baixados em lote (contador alimentado pelo `baixarLote`) e as entregas (solicitadas/prontas/entregues). **Saudação:** o texto final da saudação do WhatsApp saiu em arquivo próprio (`files/saudacao-whatsapp-central-digital.txt` do goal) pra equipe colar no WhatsApp Business — currículo só pela ferramenta; depois do envio, primeiro nome + Código Único + opção. **Aditividade e trava:** login/senhas/seed/sessões/SMS intocados; trava de manutenção reverificada nos bytes finais (19·0) e no ar. **Testes:** novo `test/teste-central-fase3.mjs` (**23 PASS · 0 FAIL** — configuração completa, cliques e únicos, entrega executada de ponta a ponta com o ZIP lido por dentro, token falso, recrutador barrado de executar); guarda do Modelo A com os ids novos enumerados; **suíte completa final: 884 PASS · 0 FAIL, 51 arquivos ok**. **Publicação:** commits `cb725608` (`api/panel.js`), `6f862a76` (`api/participante.js`), `a4c57030` (`painel/index.html`), `4657daf8` (`participante/index.html`) no fork. **Prova ao vivo (probe-fase3): 8 PASS · 0 FAIL** — páginas byte-idênticas, trava de pé (recrutador 403 / Augusto 200), link ao vivo com a configuração completa criado/conferido/excluído sem resíduo e indicadores respondendo. **Pontos de retorno:** bytes da Fase 2 em `hidden_files/subida-central-digital-25dez/fase2-publicado/`; desta fase em `fase3-publicado/`. A homologação completa das três fases e a verificação ponta a ponta final estão na Etapa 48. Detalhe completo no log (Etapa 47).

## Etapa 48 — CENTRAL DIGITAL — HOMOLOGAÇÃO COMPLETA E VERIFICAÇÃO PONTA A PONTA FINAL (25 dez 2026, ~20:20–20:28 — TUDO NO AR E FUNCIONANDO)

Fechamento da implantação da Central Digital (Etapas 45–47), no critério do Augusto: "Teste TUDO, tudo" (19:23) e "Deixe tudo 100% funcionando" (19:39). **HOMOLOGAÇÃO** — novo `test/teste-homologacao-central.mjs` (**30 PASS · 0 FAIL**), rodando na suíte local (KV em memória — a base de produção nunca é tocada por homologação), com **duas empresas fictícias** (Alfa Transportes e Beta Varejo) e vagas nas **três modalidades**: envio pelo link exclusivo de cada uma → tela final certa por modalidade (A sem botão de WhatsApp; B pro número da empresa com primeiro nome + código + vaga; C pro número oficial) → **50 candidatos** numa vaga → lote ZIP com os 50 currículos + índice sem telefone → exportação (51 nomes) → **entrega organizada** solicitada, executada e baixada pelo link seguro (ZIP com os 50, entrega registrada) → indicadores batendo (51 recebidos, 51 únicos, 1 entrega entregue) → **proteção cruzada nas 7 superfícies** (Alfa não abre candidato de Beta nem sabendo o código — e vice-versa) → reenvio do mesmo celular volta com o **mesmo código** (nada duplica) e destino duplo (vaga + Banco) gera **um** candidato com os dois blocos na mensagem → **segundo acesso do candidato**: currículo com excesso foi RECEBIDO, o alerta amigável aparece na Área e o "Deixar como está" dispensa sem travar nada → **limpeza completa** no fim (links fictícios excluídos, um candidato se autoexclui e some de verdade, painel íntegro com os 54 restantes do cenário). **SUÍTE COMPLETA FINAL: 884 PASS · 0 FAIL, 52 arquivos ok** (inclui a homologação e os testes das três fases: 60 + 75 + 43 + 23 + 30 verificações novas/reescritas, fora as guardas). **VERIFICAÇÃO PONTA A PONTA NO AR** (as três probes, no estado final publicado): **26 PASS · 0 FAIL** — envio do candidato (health + resolver de link + ciclo do link), acompanhar (página byte-idêntica), painel (página byte-idêntica, resumo/lista/indicadores respondendo com a base real), **trava de manutenção de pé** (recrutador 403 com a mensagem / Augusto 200 — libera sozinha em 28/12 às 10h) e **sincronização** intocada (o código de seed/sincronização não foi alterado em nenhuma fase; a rotina de 10 min segue a de sempre). **Estado final da base real:** 3 participantes sem link (Nicoly e Gabriel, reais, + o teste do próprio Augusto de 25/12), **zero links criados** (as vagas de amanhã nascem pelo bloco do admin), **zero entregas pendentes**, pasta "Aguardando o candidato" em 0 (e sem receber barrados novos desde a Fase 1). **Pontos de retorno de tudo:** `hidden_files/backup-pre-central-digital-25dez/` (pacote + KV de antes da implantação) e os bytes de cada fase em `hidden_files/subida-central-digital-25dez/fase{1,2,3}-publicado/`. A Central Digital está **100% no ar**: o candidato envia pelo link da vaga, comunica nome + código no WhatsApp certo, a empresa é atendida pela visão por vaga/lote/entrega — e ninguém abre o currículo de outra empresa.

## Etapa 49 — NOVA TELA INICIAL DO DESAFIO (25 dez 2026, ~20:19–20:31 — PUBLICADO E VERIFICADO NO AR)

Reorganização da tela inicial da página do Desafio das Profissões a partir da proposta de melhoria (GPT) analisada pelo Augusto com a Muse: a queixa era as oportunidades ocuparem espaço demais antes de o candidato chegar às funções principais. Virou a prévia `previa-nova-tela-inicial-do-chance-na-vaga`, **APROVADA por ele às 20:19** ("Ótimo, gostei. Teste tudo, viu — antes de colocar lá"). **ÚNICO arquivo alterado: `desafios/profissoes.html`** — só APRESENTAÇÃO do topo/organização; TODAS as funcionalidades e o fluxo da Central Digital (Etapas 45–48) preservados. **O que mudou:** (1) **topo novo** no início da tela inicial — identidade **CHANCE NA VAGA** + "Sua próxima oportunidade começa aqui!"; (2) **bloco verde com o botão gigante "📄 Envie seu currículo gratuitamente"** pro MESMO destino do Passo 1 (`/participante/?ir=enviar`), com a linha "Participe das oportunidades de emprego." e a nota de que **o envio é grátis e NÃO depende do Desafio** (participar é opcional); (3) **cartões compactos 2 por linha** — Acompanhar minha candidatura (`/participante/?ir=acompanhar`), Consultar vagas de emprego (âncora pra seção de oportunidades — sem prometer busca interna nova), Desafio das Profissões (`#cardInicio`), Simulação de entrevista (abre o colchete do simulador que já existe) — e o botão **⚠️ Alerta: dicas importantes** (`#alertaBox`); (4) a seção **#oportunidadesHoje SUBIU** pra logo depois dos cartões e cada vaga virou **cartão RESUMIDO** (chips com vagas/cidade/salário/prazo tirados do conteúdo que já estava no ar) + **"Ver detalhes"** que expande o **anúncio completo ORIGINAL** (resumo, detalhes e botão oficial byte a byte) — conteúdo = o conjunto que estava no ar (Cate, Guarda de Campinas, Suzano, COREN-SP, Osasco, Polícia Penal PE, Defensorias AM/PB + cartão do Chance na Vaga), com o aviso de que as vagas não são do Chance na Vaga, o colchete "VEJA AS OUTRAS OPORTUNIDADES" e os **9 links oficiais intactos** (contagens idênticas, FCC 2×); (5) **botão "💬 Pergunte para a Maga"** com o painelzinho informativo da prévia — a Fase 1 da Maga em si NÃO entrou: o painel avisa que o atendimento **está chegando** e aponta os atalhos, sem prometer atendimento que não existe (e sem "eu sou a Maga", regra da casa). Hero, jornada (Passos 1–4), faixa de envio, cartão do desafio e colchetes seguem no lugar, intactos. **Implementação:** camada `<style id="nova-tela-inicial-css">` (classes `ni-*` + `od-chips`/`od-btn-detalhes`/`od-detalhe`, cores da prévia #142D52/#087C43/#0642AD/#D96C00/#B3261E sobre as variáveis da página) e `<script id="nova-tela-inicial-js">` só com addEventListener (**nenhum handler on*= novo**); ids novos enumerados na guarda do Modelo A (13: a camada, o script, niCartaoSim, niBtnMaga, niPainelMaga e os 8 `od-det-*`). O repasse do **link exclusivo `?vaga=`** pros caminhos `/participante/` cobre os botões novos automaticamente (provado em teste). sha256 `aaf69be3…` (564.331 B) → **`9c5af4a3…`** (577.164 B). Script de edição com asserções: `subida-nova-tela-inicial-25dez/editar-nova-tela-inicial.py`. **TESTES (antes de publicar, ordem dele):** novo `test/teste-nova-tela-inicial.mjs` (**47 PASS · 0 FAIL** — estrutura, ordem, links oficiais, navegador a 390px: detalhes abrem/fecham, colchete abre, Maga abre, Simulação abre o simulador, âncora de vagas, repasse `?vaga=`, zero erros, sem rolagem lateral); **suíte completa final: 931 PASS · 0 FAIL, 53 arquivos ok** (884 da Central Digital + 47 novos); **conferência VISUAL em navegador real a 390px** (servidor local): 6 capturas em `subida-nova-tela-inicial-25dez/capturas/` — topo novo, oportunidades resumidas, detalhe expandido, painel da Maga, cartão do desafio e a **tela de envio aberta pelo botão gigante** (caminho do candidato ponta a ponta). **Publicação:** commit **`dabc57ae`** no fork `augustoshow46-ship-it/chance-na-vaga-desafios`. **Verificação NO AR (`probe-etapa49.mjs`): 9 PASS · 0 FAIL** — página servida **byte-idêntica** aos bytes publicados, sinais da nova tela presentes, `/participante/` e `/painel/` respondendo e **TRAVA DE MANUTENÇÃO DO PAINEL DE PÉ** (recrutador 403 / Augusto 200; a trava é do painel e não se aplica a esta página — conferida de pé ao final). Login/APIs/senhas/seed/sessões/SMS e demais páginas intactos. **Ponto de retorno:** `hidden_files/subida-nova-tela-inicial-25dez/profissoes-ANTES.html` (bytes no ar antes, sha256 `aaf69be3…`, idênticos ao pacote) — republicar restaura a página da Etapa 48; na mesma pasta: `profissoes-NOVO.html` (publicados), `profissoes-NO-AR-CONFERIDO.html` (servidos), `capturar-nova-tela.mjs`, `probe-etapa49.mjs`, `roda-suite.sh` + `suite-etapa49.log`. Detalhe completo no log (Etapa 49).
## Etapa 50 — TELA INICIAL V2: PAINEL DE 8 CARTÕES EM ACORDEÃO (25 dez 2026, ~20:56–21:20 — PUBLICADO E VERIFICADO NO AR)

Reorganização V2 da tela inicial a partir da proposta do GPT encaminhada pelo Augusto + a filosofia dele do "cofre" (tudo guardado em cartões fechados; tocar abre; ir pra outro fecha o anterior automaticamente; poluição visual quase zero) + os reforços dele de 25 dez: 20:57 "Certifico de 1000%. Faça TODOS os testes para nós não passarmos vergonha" e 21:00 o requisito do COMPUTADOR (escritórios usam desktop; ele já disse a eles que a página "adapta automático em qualquer computador"); às 21:10 ele mandou subir pra testar pessoalmente. **ÚNICO arquivo alterado: `desafios/profissoes.html`** — só apresentação/organização do topo; fluxo de envio, link exclusivo `?vaga=`, recebe-tudo, colchetes, mãos livres da Maga e contadores preservados. **O que mudou:** (1) botão de envio em duas linhas ("🟩 ENVIE SEU CURRÍCULO — 100% GRATUITO" / "👆 Clique aqui para enviar") com **pulsação suave limitada** (5 ciclos de 1,6 s; desligada com `prefers-reduced-motion`), destino intacto `/participante/?ir=enviar`; (2) **painel `#v2Painel` de 8 cartões em ACORDEÃO** — um aberto por vez, abrir outro fecha o anterior, tocar no aberto recolhe, cada conteúdo termina com "↑ Recolher e voltar ao painel" (fecha tudo e rola suave ao painel): Minhas candidaturas (botão pro Acompanhar) · Vagas de emprego (troca pro Radar) · Desafio das Profissões (fecha e vai à seção do Desafio) · Simular entrevista (abre o simulador existente) · Profissões e salários (3 médias publicadas — Desenvolvedor R$ 7.061, Motorista de Entrega R$ 2.342, Enfermagem R$ 2.528 a R$ 4.461, sempre "média de pesquisa" — + a VITRINE movida pra dentro, com o "Conversar com a Maga" dela) · Radar de Oportunidades (a seção `#oportunidadesHoje` movida pra dentro; anúncios, detalhes e os 9 links oficiais intactos) · Pergunte para a Maga (o painel informativo da Etapa 49; a Fase 1 em si NÃO entrou) · Como funciona (passos curtos honestos + botão pro colchete completo); os cartões soltos da Etapa 49 saíram e o **⚠️ Alerta segue como faixa fina** (mesmo botão/colchete); (3) **DESKTOP ≥1024px**: painel e expansão ocupam até 1024px centralizados (a página segue com o corredor de 600px no restante), grade de **4 colunas**, textos legíveis, acordeão por clique do mouse; (4) métricas enxutas ≤400px pros rótulos caberem **sem quebrar palavra no meio** (defeito achado na 1ª rodada de capturas — "candidatur/as", "Oportunid/ades" — corrigido e travado em teste). O acordeão só mostra/esconde (`hidden`), nunca limpa dados: vitrine, seleções do simulador, busca de área e detalhe de vaga aberto sobrevivem a abrir/fechar (provado). **MEDIÇÃO**: bloco inicial (topo → seção do Desafio) a 390px: **1.909px → 737px = 61,4% menor** (meta >50% ✓); altura total 4.635 → 3.192px (−31,1%); a 1280px: 1.614 → 565px (−65%); **sem rolagem lateral em 360/390/768/1280/1920**. **TESTES**: `test/teste-nova-tela-inicial.mjs` reescrito pra V2 = **110 PASS · 0 FAIL** (acordeão completo incl. troca/recolher/preservação, `?vaga=`, larguras, desktop, rótulos sem estouro); guarda do Modelo A atualizada (ids V2); **suíte completa: 994 PASS · 0 FAIL, 53 arquivos ok**; **8 capturas visuais conferidas uma a uma** (`subida-tela-inicial-v2-25dez/capturas/`: painel fechado/aberto/radar/detalhe/profissões a 390, painel a 360, desktop fechado/radar a 1280); **probe ao vivo (`probe-etapa50.mjs`): 10 PASS · 0 FAIL** — bytes no ar idênticos aos publicados, sinais V2 presentes, `/participante/` e `/painel/` 200 e **TRAVA DE MANUTENÇÃO DO PAINEL DE PÉ** (recrutador 403 / Augusto 200). **Publicação:** commit **`f21b9c4f`**, sha do arquivo `8a6161e4…` (591.768 B). **Ponto de retorno:** `hidden_files/subida-tela-inicial-v2-25dez/profissoes-ANTES.html` (bytes da Etapa 49, sha `9c5af4a3…`); na mesma pasta: `profissoes-NOVO.html`, `profissoes-NO-AR-CONFERIDO.html`, `editar-tela-inicial-v2.py`, `medir-alturas.mjs` + `medicao/alturas.json`, `capturar-tela-v2.mjs` + `capturas/`, `probe-etapa50.mjs`, `roda-suite.sh` + `suite-etapa50.log`. Detalhe completo no log (Etapa 50).

## Etapa 51 — CORREÇÃO V3: O PAINEL SUBSTITUI A ESTRUTURA ANTIGA (25 dez 2026, ~21:37–22:05 — PUBLICADO E VERIFICADO NO AR)

Correção pedida pelo Augusto depois de testar a V2 no computador (21:23: "tem muita poluição visual, cada botão mostra um monte de coisa que não tem porquê estar aqui — para tudo") com a auditoria V3 do GPT que ele encaminhou e aprovou (21:37 "Siga isso aqui e vamos fazer" + "Olha tudo com muita atenção"; ordem final de publicação às 22:02: "Suba."). Diagnóstico: o painel de 8 cartões da Etapa 50 ficou ACIMA da estrutura antiga, que continuou embaixo com conteúdo e botões DUPLICADOS. A correção: **o painel SUBSTITUI a antiga estrutura de navegação** — tudo redistribuído para dentro das 8 opções, sem perder nenhuma funcionalidade. **ÚNICO arquivo alterado: `desafios/profissoes.html`** (`api/panel.js` e `painel/index.html` intocados; trava de manutenção conferida de pé no fim). **Eliminados do fluxo** (redistribuídos, nunca apagados): `nav.jornada` (faixa de atalhos repetidos), `.faixa-curriculo` (botão de envio duplicado), `.od-transicao`, `h3.secao-organizada`, comentários de arrumação e o **botão flutuante `#btnStickyStart`** ("Começar o desafio — toque aqui" — some de vez; o JS dele é protegido por guarda e some sem quebrar). Resíduo inerte: regras CSS antigas da `.faixa-curriculo` restam dentro do `<style>`, sem nenhum elemento usando a classe (invisíveis, sem efeito). **Conteúdo real dentro de cada cartão** (área exclusiva logo abaixo do painel, um aberto por vez, recolher volta ao painel, dados/progresso preservados): **Desafio das Profissões** — hero + cartão da área (`foldArea`) + `#cardInicio` inteiro (participações, nível, quantidade, Começar) + temas (`foldTemas`) DENTRO do cartão, na ordem área → nível/quantidade/iniciar → temas; aviso de opcional mantido; **duração dinâmica** `#v3Duracao` conforme a quantidade (7 ≈ 1 min e meio · 10 ≈ 2 minutos · 15 ≈ 3 minutos — saiu o "menos de 1 minuto"; régua da casa respeitada: nunca 15 minutos). **Simular entrevista** — miolo do `foldSim` dentro do cartão, acesso direto ao simulador, sem desvio pro fim da página, visualmente distinto do Desafio. **Profissões e salários** — busca `#v3BuscaProf` filtrando a vitrine (detalhe único pelo painel existente; "Conversar com a Maga" preservado) + `foldFuturo` redistribuído pra dentro. **Vagas de emprego** — blocos separados "📌 Na plataforma" × "🌐 Oportunidades externas — Radar" + formulário `#v3BuscaVagas` (cargo/cidade/modalidade) que abre o Radar já filtrado; **nenhuma base interna inventada**. **Radar** — filtro próprio (`#v3RadarFiltro` + Limpar), 2 destaques + restante na listagem recolhível (`#v3RadarMais`), **detalhes um por vez**, aviso de responsabilidade e os **9 links oficiais intactos**. **Maga** — atalhos funcionais (Enviar · Consultar · Desafios · Simulação · Profissões, via `data-v3-ir`) + FAQ `#v3FaqMaga` com as verdades existentes; **chat NÃO construído** (fase futura); sem "eu sou a Maga". **Como funciona** — 3 passos (Envie grátis → Receba e guarde seu código → Acompanhe) + `foldComoFunciona` dentro do cartão. **Visual**: camada `tela-inicial-v3-css` com a paleta nova no topo/painel (azul-marinho #102D50, azul principal #174B83, verde envio #16803D, fundo #F5F7FA, bordas #CCD8E4, vermelho só para alertas); toques ≥44px de verdade; breakpoint ≤360px corrigido (a 320px "Radar de Oportunidades" estourava 5px). **MEDIÇÃO** (`medicao/alturas.json`): ocupação inicial a 390px **1.909 → 737px (−61,4% vs pré-V2; igual à Etapa 50 — o bloco inicial não mudou, o corte foi no resto)**; **altura total recolhida a 390px: 4.635 (pré-V2) → 3.192 (Etapa 50) → 994px (−78,6% vs pré-V2 · −68,9% vs Etapa 50)**; desktop 1280: total 3.749 → 844px (−77,5% vs pré-V2 · −65,9% vs Etapa 50), ocupação 1.614 → 565px (−65% vs pré-V2); **sem rolagem lateral em 320/360/375/390/430/768/1280/1920**. **TESTES**: `teste-nova-tela-inicial.mjs` reescrito pra V3 = **156 PASS · 0 FAIL** (acordeão, preservação de dados com o Desafio DENTRO do cartão, duração dinâmica, filtro do Radar, busca de vagas, busca da vitrine, FAQ/atalhos da Maga, `?vaga=` repassado, larguras, zero erros de JS); guardas atualizadas com o aval dele (`teste-modelo-a-gpt`: ids removidos/novos da V3 enumerados e o texto travado do envio passa a ser o do botão verde do topo, pois a faixa "Envie seu currículo por aqui" saiu por ordem dele; `teste-enxugar` e `teste-modelo-a-estrutura` reescritos pro contrato V3); **suíte completa final: 1.040 PASS · 0 FAIL · 53 arquivos**; **14 capturas conferidas uma a uma** (`subida-tela-inicial-v3-25dez/capturas/`: painel fechado 320/375/390/430, Desafio aberto + config, Vagas, Radar, Radar filtrado, Profissões+vitrine, Maga+FAQ, Simular, desktop 1280 fechado e Desafio aberto). **Publicação:** commit **`fbbf4286`**, sha256 do arquivo **`b4c1edbc…`** (603.021 B); **probe ao vivo (`probe-etapa51.mjs`): 11 PASS · 0 FAIL** — bytes no ar idênticos aos publicados, sinais V3 presentes, botão flutuante e elementos duplicados fora do ar, `/participante/` e `/painel/` 200 e **TRAVA DE MANUTENÇÃO DE PÉ** (recrutador 403 / Augusto 200). Os arquivos de teste ficam no pacote local (o repositório não carrega a pasta `test/` — mesmo padrão das etapas anteriores). **Ponto de retorno:** `hidden_files/subida-tela-inicial-v3-25dez/profissoes-ANTES.html` (bytes da Etapa 50, sha `8d5abacb…`); na mesma pasta: `profissoes-NOVO.html`, `profissoes-NO-AR-CONFERIDO.html`, `editar-tela-inicial-v3.py`, `medir-alturas.mjs` + `medicao/alturas.json`, `capturar-tela-v3.mjs` + `capturas/`, `probe-etapa51.mjs`, `roda-suite.sh` + `suite-etapa51.log`. Detalhe completo no log (Etapa 51).

## Etapa 52 — CORREÇÃO V4: JANELA ABERTA MOSTRA SÓ O CONTEÚDO DELA (25 dez 2026, ~22:28–22:50 — PUBLICADO E VERIFICADO NO AR)

Auditoria encaminhada pelo Augusto às 22:28: com qualquer uma das 8 janelas aberta, os informes gerais (alerta vermelho de dicas, "Sobre este conteúdo", "Outros caminhos e serviços", institucionais, propaganda de serviços) continuavam aparecendo embaixo. Reforço dele às 22:44: umas dez pessoas reais reclamaram da confusão de textos misturados e nem entraram; limpar sem prejudicar nenhuma funcionalidade, principalmente a área do recrutador. **ÚNICO arquivo alterado: `desafios/profissoes.html`** (`api/panel.js` e `painel/index.html` intocados). **O que saiu da exibição automática:** a faixa `.ni-btn-alerta` (removida) e os três blocos gerais soltos. **Para onde foi cada bloco:** `#alertaBox` (alerta de dicas/golpe/dados), o rodapé "Sobre este conteúdo" (`#foldSobre`) e `#cardOutrosCaminhos` (site de vagas + serviço PAGO de currículo do zero, com o selo) foram realocados, com ids e colchetes intactos, para dentro de **`#v4Ajuda`**, acessível só pelo acesso discreto **"🛡️ Ajuda e segurança"** (`#v4BtnAjuda`, pílula pequena logo abaixo do painel, toque ≥44px, centralizada a 1024px no desktop). **A regra nova** (`tela-inicial-v4-js`, MutationObserver no `#v2Expansao`): com qualquer janela aberta, `#v4Gerais` some inteiro (e a Ajuda fecha junto) — **a janela mostra só o conteúdo dela**; ao recolher tudo, volta o painel limpo + o acesso discreto com a Ajuda fechada. Avisos essenciais junto da ação permanecem (ressalvas do Desafio/envio; responsabilidade do Radar). O texto do cartão da Maga agora aponta pra "Ajuda e segurança". **MEDIÇÃO** (mesma régua da Etapa 51): 390px ocupação 737 → 687px (−6,8% vs Etapa 51 · −64% vs pré-V2), **altura total recolhida 994 → 844px (−15,1% vs Etapa 51 · −81,8% vs pré-V2 — cabe numa tela)**; 1280px ocupação 565 → 515px, total 844 → 844px; sem rolagem lateral 320–1920. **TESTES**: `teste-nova-tela-inicial` pro contrato V4 = **185 PASS · 0 FAIL** (inclui as **8 janelas testadas UMA A UMA**: aberta sem nenhum informe geral visível, recolhida com o painel limpo; Ajuda sob demanda A11–A14); guarda `teste-modelo-a-gpt` com os 5 ids novos da V4 (67·0); **suíte completa 1.069 PASS · 0 FAIL · 53 arquivos**; **13 capturas inspecionadas** (painel fechado, Ajuda aberta, as 8 janelas, fim da janela do Desafio, desktop). **Publicação:** commit **`d7ca114f`**, sha256 **`320712bb…`** (606.045 B); **probe ao vivo 11 PASS · 0 FAIL** (bytes idênticos, `/participante/` e `/painel/` 200, **trava de pé**: recrutador 403 / Augusto 200). **Verificação extra (reforço das 22:44):** `/painel/` e `/participante/` servidos **byte a byte iguais ao pacote (intactos)**; a renderização da URL ao vivo em navegador scriptado falhou por `ERR_TUNNEL_CONNECTION_FAILED` do ambiente — as 8 janelas foram provadas em navegador real sobre o arquivo byte-idêntico ao publicado. **Ponto de retorno:** `hidden_files/subida-tela-inicial-v4-25dez/profissoes-ANTES.html` (bytes da Etapa 51); artefatos da etapa na mesma pasta (`editar-tela-inicial-v4.py`, `capturar-tela-v4.mjs`, `medir-alturas.mjs`, `probe-etapa52.mjs`, `verificacao-ao-vivo-v4.mjs`, `suite-etapa52.log`). Detalhe completo no log (Etapa 52).

## Etapa 53 — CORREÇÃO DO "9 A MAIS" NO TELEFONE (25 dez 2026, 23:02–23:5x — PUBLICADO E VERIFICADO NO AR)

Caso real do Augusto: o cadastro de teste dele **18687215** nasceu com o celular **11924507370** (o fixo (11) 2450-7370 com um 9 na frente); na volta pelo Acompanhar, digitando o número certo (1124507370), a ferramenta respondia "não encontrei" — e o SMS de validação nunca chegaria, porque o número com o 9 não existe. Autorização 23:02 (cartão) + endurecimento 23:03 ("se não é pra ter o 9, a pessoa NÃO PODE digitar o 9"): sai o aviso mole, entra PREVENÇÃO. **Arquivos alterados: `api/participante.js` e `participante/index.html`** (`api/panel.js` e `painel/index.html` intocados; registro 18687215 NÃO editado). **Parte 1 — prevenção:** padrão inválido (11 dígitos, 9 após o DDD, número começando com **2, 3 ou 4**) → `concluirEnvio` sem sessão e `solicitarConfirmacao` respondem **400 `{noveAMais:true, celularSugerido}`** antes de qualquer SMS/cadastro; na página, a caixa `#env-nove-box` (alerta grande no Passo 4) aparece ao digitar, com o número corrigido em um toque ("✔ Usar 11 2450-7370"), trava local no `concluirEnvioNovo`, tratamento da resposta do servidor e botão de correção também no Passo 1 da Área (`btn-usar-sugerido`); com sessão (posse já provada por SMS) o envio não muda. **Decisão de faixa registrada:** prevenção **2–4, não 2–5** — o 5 é ambíguo (fixo começa com 5, mas celular 95xxx é comum; o TIM do próprio Augusto é 11 95247-1612); 92/93/94 não são prefixos de celular em uso. Incluir o 5 é uma linha, decisão dele com o custo avisado. **Parte 2 — volta tolerante:** `conferirAntesDoCodigo`, `recuperarCodigo` e o portão da sessão casam também pela **variante** do número (faixa 2–5 nos dois sentidos — tolerância nunca bloqueia, só resgata), via `celularBateTolerante`/`formaQueCasa`; o SMS continua enviado e exigido igual; a lápide de exclusão vale nas duas formas (`isTombstonedFormas`); no reenvio com a forma certa, o cadastro se corrige sozinho (o registro passa a guardar a forma digitada). **TESTES:** novo `teste-nove-a-mais` **35 PASS · 0 FAIL** (prevenção no cadastro e no SMS, zero fricção pros formatos legítimos incl. 95xxx/91xxx, volta nas duas formas, SMS obrigatório, sessão tolerante, reenvio-corretor, caixa da página em puppeteer); 3 fixturas de números fictícios ajustadas pros formatos que a regra nova barra + guarda de ids do Modelo A com os 5 ids novos; **suíte completa 2.031 PASS · 0 FAIL · 55 arquivos**. **Publicação:** commits **`cb9e90f6`** (api/participante.js, 117.046 B) e **`858f8956`** (participante/index.html, 188.977 B). **Probe ao vivo (`probe-etapa53.mjs`): 19 PASS · 0 FAIL** — página byte-idêntica; **o 18687215 é encontrado pelas duas formas** e número errado segue `nao-encontrado`; prevenção ao vivo no SMS (400, custo zero) e no cadastro (400, nada nasce); ciclo fictício completo com volta pela variante e **limpeza por exclusão de diretoria conferida**; **trava de manutenção DE PÉ** (danilo 403 / Augusto 200). Achado lateral: o login do Augusto responde `needsRecuperacao:false` — os contatos de recuperação dele já estão cadastrados. **Ponto de retorno:** `hidden_files/subida-nove-a-mais-25dez/participante-api-ANTES.js` + `participante-index-ANTES.html`. Detalhe completo no log (Etapa 53).


## Etapa 53 — PAINEL: BUSCA POR CARGO OU PROFISSÃO + CEP NA MESMA ÁREA DE PESQUISA + VERDINHO DO WHATSAPP (25 dez 2026, ~23:05–23:35 — PUBLICADO E VERIFICADO NO AR)

Pedido do Augusto às 23:05 ("coloca também pelo cargo ou função... e pelo CEP também, pesquisa. Dá uma espremida lá e inclui mais esse campo"), correção de termo às 23:06 (**"Cargo ou profissão"** — cobre o CARGO/vaga pretendida e a PROFISSÃO/área/função; o rótulo na tela é exatamente esse) e detalhe às 23:07 (o **verdinho do WhatsApp** ao lado do telefone). **Dois arquivos alterados: `api/panel.js` e `painel/index.html`** — estritamente aditivo; logins, senhas, seed, sessões e a trava de manutenção intocados (marcadores ×6 conferidos no diff; `teste-manutencao` 19·0). **(1) BUSCA POR CARGO OU PROFISSÃO (nova):** ação `buscarPorCargo` no servidor — termo normalizado (sem acento/caixa, mín. 3 letras → 400; nenhum casamento → 404); PARTICIPANTES casam por área + vaga (`cargoCombina`: parcial, todas as palavras) **com o filtro `podeVerParticipante`** — a separação por empresa da Central Digital vale aqui igual (candidato invisível continua invisível, provado em teste); IMPORTADOS casam pelo `textoBusca` guardado na importação (o importado não tem área/vaga estruturados); resposta no mesmo formato da busca por nome (participantes com código/nome/celular/**área/vaga**, importados em resumo, máx. 30 de cada, flag `truncado`); abrir o cartão registra a vista como sempre. Na tela: 4º campo **"💼 Cargo ou profissão"** (`#busca-cargo`) espremido na mesma linha do cartão "Pesquisar candidato", botão legado oculto `btn-consultar-cargo` (padrão da casa), Enter funciona, e o botão **Pesquisar** despacha na ordem código > celular > nome > cargo. **(2) CEP — o que já existia × o que mudou:** a busca por CEP com raio (`buscarPorCep`, raios 5–60 km + livre, cruzamento cidade/UF, mapa) JÁ existia e funcionava — mas morava na aba de Currículos, longe da pesquisa. **O cartão inteiro "📍 Pesquisar por proximidade" foi MOVIDO, sem tocar no motor nem nos ids, para logo abaixo do cartão "Pesquisar candidato" na aba Consulta** — agora nome, celular, código, cargo/profissão e CEP moram na mesma área de pesquisa. **(3) VERDINHO DO WHATSAPP (restaurado no formato que ele descreveu):** investigação honesta — o que existia era o botão grande "Convidar pelo WhatsApp" no cartão aberto e um link "💬 WhatsApp" nos itens do CEP; **ícone verdinho ao lado do número não existia** nas listas nem na linha do telefone (backups antigos conferidos: sempre foi botão, nunca ícone). Agora: CSS `.wa-icone` + SVG oficial do WhatsApp em verde **#25D366**; ajudantes `digitosCel` (tira o 55 de número nacional com 12/13 dígitos), `numeroEhCelular` (11 dígitos com 9 na 2ª posição) e `waIconeHtml` (link `https://wa.me/55<digitos>`, abre em nova aba). **Régua dele aplicada:** CELULAR (DDD + 9 dígitos começando com 9) ganha o verdinho clicável; FIXO (8 dígitos começando com 2–5) NÃO ganha — e os botões grandes de WhatsApp, que antes apareciam até pra fixo, agora só aparecem pra celular. Ícone aplicado onde o número aparece: cartão da lista de participantes, cartão completo do participante, resultados das buscas (participante e importado), itens de Currículos Recepcionados, itens do CEP e itens/cartão de importados. **TESTES:** novo `teste-busca-cargo-cep.mjs` = **39 PASS · 0 FAIL** (unidade dos ajudantes; backend: vendedor acha o participante certo e NÃO acha o invisível pro recrutador sem acesso; a empresa autorizada acha os dois; "auxiliar administrativo" casa pela vaga; caixa alta sem acento; importado achado pelo texto do currículo; abrir o cartão = 1 consulta registrada; 401/400/404; tela: campo, rótulo, CEP na consulta uma vez só; navegador: verdinho presente com celular e ausente com fixo, link wa.me certo, inclusive num importado real com fixo). Guardas vizinhas verdes: modelo-a-estrutura 29·0 (P3/P5/P14 atualizados + P14b novo: CEP mora na consulta), modelo-a-gpt com os 2 ids novos enumerados, consulta-celular-nome 29·0, busca-cep 35·0, mapa-cep 28·0, central-fase2 43·0, enxugar 43·0, manutencao 19·0. **Suíte completa (2ª rodada): 1.143 PASS · 1 FAIL · 54 arquivos ok** — o único FAIL é a guarda de ids da página do PARTICIPANTE (`env-nove-*`), que pertence à etapa paralela "nove a mais" em andamento no mesmo pacote (página que esta etapa NÃO tocou; a enumeração é daquela etapa). Na 1ª rodada, 3 testes de navegador do fluxo de envio travaram por carga do ambiente e passaram isolados (46·0, 52·0, 95·0). **Publicação:** commits **`1d6074df`** (`api/panel.js`, sha256 `cd03c4be…`) e **`3ced0d8f`** (`painel/index.html`, sha256 `2bb7b314…`); **probe ao vivo (`probe-etapa53.mjs`) 9 PASS · 0 FAIL** — página ao vivo byte a byte igual ao pacote, sinais da etapa presentes, **trava de pé** (recrutador 403 manutenção / Augusto 200) e a busca nova respondendo no ar: "assistente administrativo" achou o participante real Gabriel (76170462), "astronauta" → 404, termo curto → 400. **Ponto de retorno:** `hidden_files/subida-busca-cargo-cep-25dez/` (`painel-ANTES.html`, `panel-ANTES.js`, `painel-NO-AR-antes.html`, `editar-busca-cargo-cep.py`, `teste` na pasta do pacote, `probe-etapa53.mjs`, `suite-etapa53.log`, bytes publicados). Detalhe completo no log (Etapa 53).

## Etapa 54 — BANNER DAS PLATAFORMAS NO TOPO (25 dez 2026, 23:25–23:5x — PUBLICADO E VERIFICADO NO AR)

Ideia do Augusto (23:12–23:19): um banner rolando sem parar no início da página com os nomes das plataformas onde o candidato pode já ter o currículo — cada nome de uma cor, "passando de um a um, direto" — com os limites ditados por ele: **não é link, não é anúncio, ninguém está pagando; é só divulgação**, sem promessa, com o **100% gratuito** bem claro. Prévia aprovada (Space `previa-banner-das-plataformas`) e autorização às 23:25 ("pode fazer, pode subir, pode subir"). **ÚNICO arquivo alterado: `desafios/profissoes.html`** (estritamente aditivo sobre os bytes da Etapa 52, +7.242 B → 613.287 B, sha256 `0771b0d9…`; `api/panel.js`/`painel/index.html` intocados): faixa fina `.bp-faixa` (40px) logo abaixo da frase "Sua próxima oportunidade começa aqui!" e **fora das janelas do acordeão**, com trilha em animação CSS contínua (`bpRolar 80s linear infinite`, lista duplicada em 2 grupos idênticos, emenda exata em −50%, **pausa em `prefers-reduced-motion`**). Os **30 nomes são SÓ TEXTO** (sem `<a>`, sem `<img>` — travado em teste), cada um de uma cor (29 cores inline distintas), na ordem dele: LinkedIn, Indeed, Gupy, **Chance na Vaga em destaque no chip azul da casa (#174B83)**, Catho, InfoJobs e os demais da lista. Grudadas na faixa: a mensagem "Seu currículo pode estar em qualquer plataforma: aqui você faz a simulação de entrevista, participa do Desafio das Profissões e envia seu currículo — **tudo 100% gratuito**." e a linha discreta "O Chance na Vaga não tem vínculo com as plataformas citadas." **Medição** (régua da Etapa 52): 390px ocupação inicial 687 → 853px (+166 = faixa + mensagem), total 844 → 937px, botão de envio com o topo a 265px (inteiro na primeira tela); 1280px ocupação 515 → 660px, total sem crescimento; sem rolagem lateral. **Testes:** novo `teste-banner-plataformas.mjs` **25·0** (inclui provar em navegador que a rolagem anda e que para com reduced-motion); guarda de ids atualizada; **suíte completa 1.169 PASS · 0 FAIL · 56 arquivos**; 3 capturas inspecionadas (390 no início e 2,5s depois — a faixa em outros nomes — e desktop 1280). **Publicação:** commit **`cbe2d144`**; **probe ao vivo 11 PASS · 0 FAIL** — bytes idênticos, 30 nomes na ordem no ar, `/painel/` e `/participante/` byte a byte intactos, **trava de manutenção de pé**. **Ponto de retorno:** `hidden_files/subida-banner-plataformas-25dez/profissoes-ANTES.html`. Detalhe completo no log (Etapa 54).

## Etapa 56 — TROCA TEMPORÁRIA DO WHATSAPP PADRÃO: (11) 2450-7370 (25 dez 2026, 23:54 — PUBLICADO E VERIFICADO NO AR) — ⚠️ REVERTER PARA 2450-7806 A PEDIDO DO AUGUSTO

Ordem urgente dele (23:54): vai subir um anúncio agora e, **por umas semanas**, o WhatsApp de destino do candidato é o número direto dele, **(11) 2450-7370**; depois volta ao oficial **(11) 2450-7806** (ele conferiu qual estava no ar: era o 7806; nenhum "3805" existe). **Mudança mínima e reversível, só no destino PADRÃO:** em `api/participante.js`, nova constante `WHATS_CAMPANHA_DIGITOS = '551124507370'` (a oficial `WHATS_OFICIAL_DIGITOS = '551124507806'` continua definida) e `montarWhatsFinal` usa a da campanha no padrão (sem link/Modalidade C) e na reserva da Modalidade B sem número — pontos marcados com `[CAMPANHA-7370]`; **reversão = trocar a constante nessas duas linhas**. Em `participante/index.html`, o bloco de WhatsApp da Área (botão "Falar no WhatsApp") aponta pro `wa.me/551124507370` com exibição **(11) 2450-7370**. **NÃO mudou:** Modalidade A (sem botão), Modalidade B com número da empresa (segue no número dela — provado ao vivo), links/modalidades, painel, SMS, saudação; a mensagem pré-preenchida é a mesma. **Testes:** novo `teste-troca-whats-7370.mjs` **15·0**; asserções do destino atualizadas (fase1 G2/G3/I5, homologação 1c, correção-envio M4a); **suíte completa 1.184 PASS · 0 FAIL · 57 arquivos**. **Publicação:** commits **`73f67945`** (api) e **`817fc170`** (participante — arquivo combinado com os botões de voltar da etapa paralela, que já estavam no pacote; combinado verificado por testes direcionados e pelo probe). **Probe ao vivo 19 PASS · 0 FAIL** — trava de pé, Área no 7370, painel byte a byte intacto, fictício sem link caiu no 7370, fictício Modalidade B caiu no número da empresa, limpeza pela diretoria conferida. **A troca vale até ele pedir a volta ao 7806.** Detalhe completo no log (Etapa 56); artefatos em `hidden_files/subida-troca-whats-7370-25dez/`.

## Etapa 55 — BOTÃO DE VOLTAR EM TODAS AS TELAS DO CANDIDATO (25 dez 2026, 23:53 — PUBLICADO E VERIFICADO NO AR)

Ordem do Augusto às 23:53: toda tela/etapa da ferramenta precisa de um botão de VOLTAR bem visível e destacado ("uma coisinha ali piscando, indicando: voltar ao painel, página anterior ou principal") — algumas tinham, outras não, e a pessoa com pressa ficava perdida (ex.: janela 6 querendo voltar ao painel; envio no meio e "não quero enviar agora"). **Arquivos alterados: `desafios/profissoes.html` e `participante/index.html`** (`api/panel.js`/`painel/index.html` intocados), estritamente aditivo. **Auditoria:** nas 8 janelas só havia o recolher discreto no FIM; faltava no TOPO das 8, no fim da Ajuda e segurança, e nas telas de Desafio/Simulação EM ANDAMENTO; na Área/envio faltava tudo (envio sem saída, Passos 2/3 sem voltar, consulta/resultado sem caminho pro painel). **Padrão criado:** pílula cheia no azul da casa com pulsação suave temporária (5 ciclos, desligada em `prefers-reduced-motion`) e rótulos únicos — **"⬆ Voltar ao painel principal"** e **"⬅ Voltar"** (passo anterior). **profissoes:** os 16 botões das janelas (topo+fim) restilizados e renomeados (o botão do topo usa o mesmo `data-v2-recolher` da fiação do acordeão); fim da Ajuda com `#v4BtnVoltarAjuda` (fecha a Ajuda e rola pro painel); `#btnQuizSair`/`#btnSimSair` nas telas em andamento (param os timers e voltam à tela inicial SEM apagar as escolhas). **participante:** `.btn-voltar` — envio com voltar no topo (sob o cabeçalho) e no fim; "⬅ Voltar" nos Passos 2 e 3 (volta ao Passo 1 sem apagar o digitado nem a sessão); consulta e resultado com o link pro painel (no resultado, sem encerrar a sessão de 24h). **Publicação combinada com a Etapa 56** (mesmo arquivo do participante, 191.718 B — ver a nota de transparência nas duas etapas). **Testes:** novo `teste-botao-voltar` **47·0** (presença + comportamento em navegador, incl. sair no meio da partida/simulador e voltar dos passos sem perder dados); guardas V13 (16 botões) e de ids atualizadas; **suíte completa 1.231 PASS · 0 FAIL · 58 arquivos**; 6 capturas inspecionadas (390px e desktop). **Publicação:** commits **`d18acc78`** (profissoes, 616.874 B, sha256 `9d0591d8…`) e **`a994ba54`** (participante, arquivo combinado); **probe ao vivo 13 PASS · 0 FAIL** — bytes no ar == pacote, `/painel/` intacto, **trava de manutenção de pé**. **Ponto de retorno:** `hidden_files/subida-botao-voltar-25dez/` (ANTES das duas páginas; no participante, a reversão integral desfaz também a Etapa 56 — preferir a cirúrgica). Detalhe completo no log (Etapa 55).

## Etapa 57 — RADAR DE OPORTUNIDADES DIÁRIO: CONJUNTO DE 26 DEZ 2026 (26 dez 2026, ~08:20–08:35 — PUBLICADO E VERIFICADO NO AR)

Troca diária do conteúdo do cartão **Radar de Oportunidades** (a que estava atrasada — a página ainda mostrava o conjunto de 24 dez; o Augusto cobrou às 08:18). **ÚNICO arquivo alterado: `desafios/profissoes.html`, só dentro da seção `#oportunidadesHoje`** (script com asserções garante prefixo/sufixo fora da seção byte a byte iguais; `api/panel.js`/painel intocados, trava de manutenção de pé). **Destaques de hoje:** Prefeitura de **Jandira** (1.380 vagas nos 4 concursos do pacote, R$ 1.621,00 a R$ 12.213,03, até 04/01/2027, Vunesp `PJAN2601`) e Câmara de **Taboão da Serra** (21 vagas + CR, R$ 1.892,32 a R$ 10.882,14, até 11/01/2027, Avança SP — link da página da banca, como manda o edital). **Guarulhos** (10 vagas de Analista de TI, R$ 5.128,10, até 20/01/2027, IBAM `informacoes/219`) abre a lista. **Todos os links (novos e antigos) foram ABERTOS de verdade na manhã de 26/12** antes de entrar/fica: os destaques antigos **CATE** (seleção presencial 28–29/12 ainda por vir) e **Guarda de Campinas** (até 08/01) desceram para a lista byte a byte; Suzano (portal contínuo no ar, sem www) ficou **sem a contagem "411 vagas"**, não reconfirmada hoje; COREN-SP, Osasco, Polícia Penal PE e Defensorias AM/PB reabertos e dentro do prazo — **nenhum item saiu**. Radar: 9 → **12 cartões** (2 destaques + 9 na lista + cartão da casa), formato 51/52 intacto (filtro, detalhe um por vez, aviso de responsabilidade). Guardas de teste atualizadas com a etapa (ids `od-det-jandira/taboao/guarulhos`; contagens 8 → 11). **Suíte completa: 1.237 PASS · 0 FAIL · 58 arquivos.** Publicação: commit **`cc70b820`** (620.966 B, sha256 `3925bd01…`); **probe ao vivo 26 PASS · 0 FAIL** (bytes no ar == publicados, `/painel/` e `/participante/` intactos, **trava de manutenção de pé**: recrutador 403 / Augusto 200). Capturas 390/1280 do Radar aberto em `hidden_files/subida-radar-26dez/capturas/` (do arquivo do pacote, byte-idêntico ao ar — o Chromium do ambiente não alcança a URL ao vivo, `ERR_TUNNEL_CONNECTION_FAILED`, mesma limitação da Etapa 52). **Ponto de retorno:** `hidden_files/subida-radar-26dez/profissoes-ANTES.html`. Detalhe completo no log (Etapa 57).

## Etapa 58 — ÍCONE INSTALÁVEL (TIPO APLICATIVO): MANIFESTO, BOTÃO PISCANDO E DICA NA AJUDA (26 dez 2026, ~08:40–09:05 — PUBLICADO E VERIFICADO NO AR)

**Origem:** o jornalista Fábio sugeriu transformar o link da ferramenta num ícone na tela inicial do celular do candidato (abre direto, em tela cheia, como aplicativo). O Augusto autorizou às 08:40 com o **ícone da Maga** (look novo) e depois definiu o botão (08:41/08:51): VISÍVEL logo de cara, abaixo do botão verde de envio, **com pulso/bolinha piscando** e o texto dele. **Estritamente aditivo** (a prova automática do script de edição garante: removidos os acréscimos, a página volta byte a byte à Etapa 57).

**O que entrou:** (1) ícones derivados em `desafios/icones/` — `icone-192.png`, `icone-512.png` (manifesto), `icone-maskable-512.png` (arte a 80% sobre o azul da casa) e `apple-touch-icon-180.png` (achatado sobre #102D50, RGB — o da raiz, antigo, ficou intacto); (2) `desafios/manifest.webmanifest` (name "Chance na Vaga — Desafio das Profissões", short_name "Chance na Vaga", start_url `/desafios/profissoes.html`, display standalone, cores #102D50); (3) no `<head>`, SÓ: link do manifesto, theme-color, apple-touch-icon novo, metas mobile/apple-web-app-capable e apple-mobile-web-app-title + o CSS do botão; (4) **botão `#btnInstalarApp`** abaixo do `.ni-envio`: pílula azul-marinho de borda dourada, pulso suave contínuo + bolinha dourada piscando (desliga em `prefers-reduced-motion`), visível na primeira tela de 390px sem rolar; o script dispara o prompt nativo com `beforeinstallprompt`, sem prompt abre a Ajuda no bloquinho, e em modo standalone o botão some; (5) **bloquinho `#cardInstalarApp`** dentro de `#v4Ajuda` com o passo a passo de Android e iPhone, sem promessa de notificação. **Testes:** novo `teste-icone-app.mjs` (45 PASS) + guarda de ids do `teste-modelo-a-gpt` com os 4 ids da etapa; **suíte completa final: 1.282 PASS · 0 FAIL · 59 arquivos**. **Publicação:** commits `fd5312c2`…`94d5a374` (ícones), `38ad4d7f` (manifesto), **`d456e2ee`** (página, 625.318 B, sha256 `95bfd7fe…`), `6ac4193f` (teste). **Probe ao vivo: 33 PASS · 0 FAIL** (bytes == publicados; aditividade provada no ar; manifesto/ícones 200 com tipo/tamanho certos; painel e Área intactos; **trava de manutenção de pé**: recrutador 403 / Augusto 200). Capturas 390px da primeira tela, do botão e da Ajuda aberta em `hidden_files/subida-icone-app-26dez/capturas/`. **Ponto de retorno:** `hidden_files/subida-icone-app-26dez/profissoes-ANTES.html`. Detalhe completo no log (Etapa 58).

## Etapa 59 — ÍCONE INSTALÁVEL (TIPO APLICATIVO) TAMBÉM NO PAINEL DO RECRUTADOR (26 dez 2026, ~09:37–09:55 — PUBLICADO E VERIFICADO NO AR)

**Origem:** pedido do Augusto às 09:37: criar o acesso/ícone do PAINEL no celular dele sem digitar nada — "só eu né": o botão fica DEPOIS do login, visível só para quem entra no painel. Espelho da Etapa 58 na página do painel, **estritamente aditivo** (prova automática no script de edição: removidos os 3 acréscimos, `painel/index.html` volta byte a byte ao original; `api/panel.js`, login, senhas, seed, sessões e portão de recuperação INTOCADOS).

**O que entrou:** (1) **ícone próprio do painel** em `painel/icones/` — desenho novo (sem a Maga: o painel é ferramenta de trabalho): quadrado #102D50 de cantos arredondados, maleta branca com faixa dourada #F2B705 e letras "CNV"; `icone-192.png`, `icone-512.png`, `icone-maskable-512.png` (miolo a 80% sobre o azul cheio) e `apple-touch-icon-180.png` (achatado sobre #102D50, RGB); (2) **manifesto próprio** `painel/manifest.webmanifest` (name "Painel do Recrutador — Chance na Vaga", short_name "Painel CNV", start_url `/painel/`, scope `/painel/`, display standalone, cores #102D50); (3) no `<head>`, SÓ: link do manifesto, theme-color, apple-touch-icon do painel, metas mobile/apple-web-app-capable e apple-mobile-web-app-title "Painel CNV" + o CSS do botão; (4) **botão `#btnInstalarPainel`** ("📲 Instalar o Painel na tela do celular") no cartão `#instalar-painel-box` DENTRO de `#tela-painel`, logo abaixo do cartão do usuário — a seção nasce escondida, portanto **quem não tem acesso nem vê o botão**; o script (`icone-painel-js`) dispara o prompt nativo com `beforeinstallprompt`, sem prompt mostra a instrução curta `#cardInstalarPainel` na própria página (Android ⋮ → Instalar aplicativo; iPhone Compartilhar → Adicionar à Tela de Início → Adicionar; sem promessa de notificação), e em modo standalone/`appinstalled` o bloco some. **Testes:** novo `teste-icone-painel.mjs` (**46 PASS · 0 FAIL** — inclui diff estrutural contra o backup e, no navegador, login-não-vê/logado-vê/standalone-some) + guarda de ids do `teste-modelo-a-gpt` com os 5 ids da etapa; **suíte completa: 1.233 PASS · 0 FAIL** na rodada (1 arquivo falhou sob carga e passou isolado 95/0 — suíte efetiva 1.328 PASS · 0 FAIL, 60 arquivos). **Publicação:** commits `00f09fd5`…`b9ce077a` (ícones), `75837403` (manifesto), **`bc05d3f1`** (página, 255.408 B, sha256 `c7d9b7a4…`), `e685168f` (teste). **Probe ao vivo: 32 PASS · 0 FAIL** (bytes == publicados; aditividade provada no ar; manifesto/ícones 200 com tipo/tamanho certos; botão fora da tela de login; candidato e Área intactos; **trava de manutenção de pé**: recrutador 403 / Augusto 200). Capturas 390px da área logada com o botão, da instrução aberta e mockup da tela inicial com o ícone "Painel CNV" em `hidden_files/subida-icone-painel-26dez/capturas/`. **Ponto de retorno:** `hidden_files/subida-icone-painel-26dez/painel-ANTES.html` + apagar `painel/manifest.webmanifest` e `painel/icones/`. Detalhe completo no log (Etapa 59).

## Etapa 60 — BLITZ DE FORMATOS DO DDD (26 dez 2026, ~10:20–10:45 — PUBLICADO E VERIFICADO NO AR)

**Origem:** URGÊNCIA do Augusto às 10:20 (reforço às 10:23): candidatos travados ouvindo que "o DDD tá errado" com o número certo na mão — um deles travado naquele momento, ao digitar o código. Ordem: "dá uma blitz lá e valide todos os tipos de DDD que a pessoa digitar — se digitar 11, se digitar 011, se digitar 55 11, não importa, vai entrar"; e a lista dele de formatos: tracinho separando os blocos ("11 9 8765-4321", "1198765-4321"), 55 antes (colado ou separado, de qualquer estado), tudo junto, com espaços, com parênteses.

**Auditoria (o que já existia × o que faltava):** a normalização `soDigitos` (de 23 dez) já resolvia quase todos os formatos no servidor, e a página tinha a gêmea dela — por isso a blitz NÃO reescreveu a normalização: ela virou a ÚNICA (servidor + página + ponte do SMS, o mesmo código) e ganhou o que faltava: (a) **sanidade de DDD** — NÃO havia conferência de DDD em nenhum ponto do candidato: quem digitava um DDD inexistente (10/20/30) pedia o SMS, o "envio" seguia pra um número impossível e a pessoa ficava travada no confirmar, achando que era o formato; (b) **mensagens secas** — 'Digite o celular com DDD…' era o que o povo lia como "DDD errado"; (c) **a ponte do SMS (`api/enviar-codigo.js`) tinha normalização PRÓPRIA e fraca** (só aceitava o número já limpo): mina terrestre se a Área um dia mandasse o número como digitado; (d) a página só checava o comprimento MÍNIMO no Passo 1 (número com dígito a mais passava da página e morria no servidor com a mensagem seca). `desafios/profissoes.html` NÃO tem validação de telefone (participar é livre; `anmCelularDigitos` devolve '') — intocada. `api/panel.js` e `painel/index.html` INTOCADOS.

**O que entrou (aditivo no aceite; segurança intacta — SMS continua obrigatório onde já era):**
1. `api/participante.js`: conjunto `DDDS_VALIDOS` (os 67 DDDs reais — a mesma lista do extrator de currículos e do painel) + `dddExiste()` + duas mensagens que ENSINAM: `ERRO_FORMATO_CELULAR` (comprimento impossível: explica a conta DDD 2 + número 9/8 e lista os formatos aceitos) e `erroDddInexistente()` (nomeia o DDD digitado, diz que não existe no Brasil e dá exemplos). Aplicadas em `solicitarConfirmacao`, `confirmarCodigo`, `conferirAntesDoCodigo` e `concluirEnvio` (sem sessão) — sempre DEPOIS da normalização e ANTES de qualquer SMS (DDD impossível = nenhum SMS sai). A correção do "9 a mais" (Etapa 53-A) segue rodando depois da normalização: as variantes embrulhadas (011…, 55…, +55…) caem na MESMA correção com o número sugerido — provado em teste e ao vivo. Caminhos de volta (`conferirAntesDoCodigo`, `recuperarCodigo`, portão de sessão) seguem comparando pela forma canônica + variante tolerante, como já era. Exports de teste adicionados (soDigitos, dddExiste, DDDS_VALIDOS, mensagens, celularBateTolerante, correcaoNoveAMais).
2. `api/enviar-codigo.js`: `normalizarCelular` reescrita como a MESMA normalização única (00/55/0-tronco/operadora/regra 10→11 + DDD válido) devolvendo 55+canônico — defesa em profundidade; o comportamento pros números que a Área manda (canônicos) não muda.
3. `participante/index.html`: `DDDS_VALIDOS_PAGINA` + `problemaDoCelularDigitado()` (devolve '' ou a mensagem calma) fiados nos dois pontos de checagem da página — Passo 1 do Acompanhar (antes só via o mínimo) e Passo 4 do envio — com as mesmas mensagens do servidor.

**Testes:** NOVO `test/teste-ddd-formatos.mjs` (**110 PASS · 0 FAIL**): bateria estendida de 20 formatos (traços em várias posições, 55 colado/separado, 0+operadora, 00) na normalização do servidor, na ponte e na página; conferir→'bate' com a bateria inteira; SMS cruzado com traço (pede "21 9 7654-3210", confirma "55-21-97654-3210" → sessão abre, SMS pro canônico); 9 a mais em 5 variantes → a mesma correção no SMS e no envio; DDD 10/20/30 → 400 `dddInexistente` nos 4 pontos e nenhum SMS; comprimento impossível → a mensagem nova; recuperarCodigo pela sessão exótica; fixo em 7 variantes. **SUÍTE COMPLETA: 1.438 PASS · 0 FAIL · 61 arquivos** (log `subida-ddd-blitz-26dez/suite-etapa60.log`). **Publicação:** commits `f73c7090` (`api/participante.js`, 122.412 B), `e712fb23` (`api/enviar-codigo.js`, 7.655 B), `7a8ea237` (`participante/index.html`, 193.558 B), `3f883193` (teste novo). **Probe ao vivo (`subida-ddd-blitz-26dez/probe-etapa60.mjs`): 22 PASS · 0 FAIL** — as 3 páginas no ar byte a byte iguais ao pacote (profissoes e painel intactos), sinais da etapa na página, API ao vivo: DDD 10 → 400 sem SMS; 9 a mais com 011 → correção; formatos exóticos aceitos na conferência (200, veredito neutro p/ código fictício); **TRAVA DE MANUTENÇÃO DE PÉ** (danilo 403 / Augusto 200). **Ponto de retorno:** republicar os ANTES de `hidden_files/subida-ddd-blitz-26dez/` (`participante-api-ANTES.js`, `enviar-codigo-ANTES.js`, `participante-pagina-ANTES.html`). Login/senhas do painel INTOCADOS; nenhum SMS real enviado (os barramentos novos acontecem antes do envio; o probe só usou números fictícios e caminhos que retornam antes do SMS).

## Operação — ZERAR O HISTÓRICO DE UM PARTICIPANTE: ação `limparHistoricoParticipante` (26 dez 2026, ~10:53–11:10 — PUBLICADO, EXECUTADO E VERIFICADO NO AR)

**Ordem do Augusto (10:53):** zerar TODO o histórico do participante **29300819 (Raif Monteiro Gonçalves Gomes)** — "o histórico novo vai começar a partir do próximo acesso meu". Escopo: histórico (visualizações + observações/anotações), NÃO o cadastro.

**Desenho (aditivo, em `api/panel.js`):** ação nova `limparHistoricoParticipante`, no portão de código numérico (`ACOES_COM_CODIGO`) e com a MESMA trava da exclusão definitiva (nível diretoria desbloqueado; sem → 403; inexistente/lápide → 404). Ela esvazia `cross.consultations` sob a trava do código (reserva, contratação, não-contratação e convites do cross INTOCADOS), varre o `panel:state` de todos os usuários apagando `notes[<codigo>]` e as linhas de `activity` que mencionam o código (pastas intactas) e apaga `panel:gobs:<raiz>:<codigo>` de todas as raízes do índice `galert:bycode` (o ALERTA do grupo não é tocado). Nenhuma lápide é gravada: o participante segue nas buscas e a sincronização não é afetada. A resposta devolve o conteúdo apagado, para o backup auditável da operação. A ação grava no diário do operador a própria linha de auditoria ("Zerou o histórico do código…"), como a exclusão faz.

**Execução (o caso Raif):** existiam **19 visualizações — todas do próprio Augusto** (26/12, 10:13–10:55 BRT), nenhuma nota, nenhuma observação de grupo, sem reserva/contratação/convites. Zeragem 1 apagou as 19 (+19 linhas de atividade); a conferência por lookup mostrou o cadastro íntegro e o histórico vazio (só a vista da própria conferência); zeragens 2 e 3 fecharam a prova: **0 visualizações · 0 notas · 0 observações**. Backup do que foi apagado em `hidden_files/subida-zerar-historico-raif-26dez/backup-historico-raif-antes.json`. **Testes:** novo `teste-zerar-historico.mjs` **30 PASS · 0 FAIL**; `teste-manutencao` **19 PASS · 0 FAIL**; suíte completa **1.467 PASS · 1 FAIL** (único FAIL = P35 do `teste-icone-painel`, arquivo `painel/index.html` em edição concorrente pela Etapa 61 durante a rodada — alheio a esta operação). **Publicação:** commit **`6d9af594`** (`api/panel.js` 293.343 B) + `5d266843` (teste). **Trava de manutenção de pé** (danilo 403 / Augusto 200, probe da mesma rodada). **Ponto de retorno:** `hidden_files/subida-zerar-historico-raif-26dez/panel-ANTES.js` (o histórico apagado não volta — era o objetivo). Detalhe completo no log (Operação Zerar Histórico do Raif).

## Etapa 61 — PAINEL NO CELULAR: CARTÃO QUE ABRE DE QUALQUER ABA, BOTÃO ANOTAR E VOZ FASE 1 (26 dez 2026, ~10:50–11:35 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (10:50, urgência):** recrutadores de celular pequeno não conseguiam abrir o cartão do candidato ("tem que abrir cartão, não abre" — nem ele); botão fácil de anotação no cartão; microfone pra ditar consultas/anotações. **Reforço 11:02:** o cartão também não abria no iPhone dele (Safari iOS).

**Diagnóstico do Problema 1 (causa confirmada com reprodução em navegador real, 320/360px):** o cartão é montado em `#resultado`, dentro de `#aba-consulta`. Vindo de outra aba (Só participaram, Importados, Currículos, Pastas, Empresas), a aba da consulta está `escondido` (display:none): o cartão **montava invisível** (altura 0) e o `scrollIntoView` não age em display:none. Na aba Consultar funcionava. Causa estrutural do DOM — independente de navegador/tela; **provada também no motor WebKit com emulação de iPhone 13** (ANTES: montado e invisível; DEPOIS: aberto, 2.533px, com barra de fechar — 3 PASS · 0 FAIL).

**O que mudou (só `painel/index.html`, 255.408 → 266.009 B; `api/panel.js` intocado — a ação `limparHistoricoParticipante` da operação paralela, commit `6d9af594`, intacta):** (1) `garantirAbaConsulta()` — se a aba da consulta está escondida, clica no botão dela (mesmo remédio dos cartões de alerta) — chamada nas três portas do cartão (`consultarCodigo`, `consultar`, `verCartaoImportado`); (2) barra fixa (sticky) "🧾 Cartão do candidato · ✖ Fechar cartão" no topo dos 3 montadores + botão de fechar no fim do cartão do participante; (3) botão grande verde **"✏️ Anotar sobre o candidato"** (≥56px) que rola e foca o campo de observação privada de sempre (`#nota`/`saveNote` — nenhum campo novo; a nota salva reaparece no cartão); o cartão do importado, que não tem campo de anotação, ganhou a barra de fechar; (4) **Voz Fase 1**: microfones 🎤 Web Speech API (pt-BR, sem servidor) ao lado de código/celular (modo dígitos — palavras viram dígitos, "meia"=6), nome/cargo (texto) e `#nota`/`#gobs-texto` (acrescenta); **a voz só preenche o campo — nunca pesquisa, salva ou executa**; sem suporte no navegador, nenhum botão aparece. Assistente conversacional = Fase 2, não construído.

**Testes:** novo `teste-painel-voz-cartao.mjs` **36 PASS · 0 FAIL**; guardas `teste-modelo-a-gpt` e `teste-icone-painel` (P35 estendido) atualizadas, **46 PASS · 0 FAIL**; WebKit/iPhone **3 PASS · 0 FAIL**; **SUÍTE COMPLETA: 1.504 PASS · 0 FAIL · 63 arquivos**. **Publicação:** commit **`c55cb77f`** (`painel/index.html`) + testes/registro. **Probe ao vivo: 14 PASS · 0 FAIL** — bytes no ar == publicados, reversibilidade byte a byte sobre os bytes do ar, profissoes/participante intactos, **trava de manutenção de pé** (danilo 403 / Augusto 200). **Ponto de retorno:** `hidden_files/subida-painel-voz-26dez/painel-ANTES.html` (255.408 B). Login/senhas/seed/sessões intocados; nenhum SMS enviado. Detalhe completo no log (Etapa 61).

## Etapa 62 — TELA INICIAL DO PAINEL: BUSCA UNIFICADA, CONTADORES, FILA DE TRABALHO E GRADE (26 dez 2026, ~12:23–13:05 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Fase 1 da proposta consolidada do GPT (V2) analisada pela Muse e APROVADA pelo Augusto — a prévia visual (Space `previa-painel-reorganizado-com-fila-de-trabalho`) foi aprovada por ele às 12:22 ("Aprovada — implanta a Fase 1"). **REFORÇO dele às 12:27:** a tela inicial — e a ferramenta inteira — tem que ser fácil no CELULAR e em QUALQUER computador (MacBook, telas médias e grandes); o portão responsivo entrou nesta etapa e virou critério permanente (abaixo).

**O que entrou (estritamente aditivo; login/senhas/seed/sessões/recuperação/SMS INTOCADOS):**
1. **Aba "🏠 Início"** — nova PRIMEIRA aba do painel e nova tela inicial da área logada (`#aba-inicio` + camada `<style id="inicio-painel-css">` + `<script id="inicio-painel-js">`, tudo em `painel/index.html`, 266.009 → 285.271 B). A consulta nasce escondida e o Início nasce visível; nenhuma aba/conteúdo foi removido ou duplicado — a grade de módulos NAVEGA pras abas que já existem.
2. **Busca unificada** (`#busca-inicio`): despacha pras buscas DE SEMPRE pelo formato do termo — 8 dígitos → `consultarCodigo`; 10/11 dígitos → celular (`consultarCelular`); texto (3+) → nome (`consultarNome`) e, sem resultado, cargo (`consultarCargo`, Etapa 53-B); outro comprimento só-dígitos → mensagem explicativa na hora. Microfone próprio 🎤 criado só quando há suporte (mesma Voz Fase 1 da Etapa 61; ditar CÓDIGO pelo botão da Maga usa o `falaParaDigitos` da Etapa 61). A consulta por CEP fica no link "+ Consulta avançada por CEP", que abre a consulta e foca o campo `#cep-vaga` da busca que já existe — nenhuma busca nova foi criada.
3. **Botão "🎙️ Falar com a Maga" HONESTO (Fase 1):** com suporte de voz, foca a busca e dita (a voz só PREENCHE o campo — nunca pesquisa); sem suporte, mostra o aviso inline "A conversa com a Maga chega na Fase 2 — por enquanto, toque no 🎤 da busca…". Nenhuma tela de conversa falsa. A conversa é a Fase 2 (desenho próprio, aprovado à parte).
4. **Ação nova `resumoInicio`** (`api/panel.js`, 293.343 → 299.516 B; helpers `recebidoTsDe`/`rotuloRecebido`): devolve `{contadores:{novos, emAnalise, entrevistas, pendencias}, filaTotal, fila:[{codigo, nome, area, vaga, recebidoRotulo, ts}]}` (fila com teto de 300 na resposta). A ação NÃO escreve em nenhum `cross` (não registra consulta) e respeita a separação por empresa (`podeVerParticipante`, a mesma régua das outras superfícies) e a trava de manutenção (fica dentro do switch autenticado).

**DEFINIÇÕES DOS CONTADORES (a régua oficial, derivada dos dados reais):** universo = participantes DE TRABALHO (quem tem vaga/caminho — o "só participou" fica fora de tudo), sem lápide, visíveis pro usuário logado.
- **🟦 Novos** = situação `novo` na régua de `situacaoParticipante` (sem consulta, sem convite, sem reserva, sem contratação no `cross`) **E** código fora de TODAS as pastas de TODOS os usuários (lê o `panel:state` de cada usuário). Por construção, **Novos === filaTotal**: o contador É o tamanho da fila.
- **🟨 Em análise** = situação `em-analise` na mesma régua (já foi aberto/consultado ou tem movimento, sem desfecho) — a mesma conta de `contadoresDaVaga`. Estar numa pasta pessoal NÃO muda a situação (a pasta é organização de quem guardou; a situação é o andamento do candidato).
- **🟩 Entrevistas** = 1 ou mais convites no `cross` (`cross.invites.length >= 1`).
- **🟧 Pendências** = itens VIVOS da pasta "⏳ Aguardando o candidato" (`panel:pend:index` legíveis por `lerPendentePainel`, depois da varredura de expirados — a mesma conta de `listPendentes`). É a ÚNICA conta global (a pasta de pendentes é global por desenho, não é por usuário).
Os quatro contadores são contagens independentes do mesmo universo (um candidato pode contar em mais de um — ex.: pasta de entrevista conta em Entrevistas pela régua do convite).

**CRITÉRIO DA FILA DE TRABALHO:** entram os 🟦 Novos (definição acima). Ordem = **CHEGADA**: carimbo real de recepção por `recebidoTsDe` — a meta do currículo (`panel:cvmeta:<codigo>.guardadoEm`, ISO) quando existe; senão o `data_hora` do registro ('DD/MM/AAAA HH:MM:SS' lido como horário de São Paulo, UTC−3); senão 0. Mais antigo primeiro; desempate pelo código numérico. O rótulo exibido é 'DD/MM · HH:MM' em São Paulo. Na página: 10 linhas por vez com "Ver mais" (+10), alternância "Mais antigos/Mais recentes primeiro" (inverte no cliente), e "Abrir ficha" chama `consultarCodigo` — o caminho da Etapa 61 (garante a aba da consulta e a barra de fechar).

**CRITÉRIO DE REGISTRO (item 6 do brief — VERIFICADO no código e em teste):** buscar NÃO registra; abrir a ficha registra. Só `lookupParticipant` acrescenta em `cross.consultations`; `buscarPorCelular`/`buscarPorNome`/`buscarPorCargo`/`buscarPorCep`/`listParticipants`/`resumoInicio` NÃO registram — já era assim; ficou documentado e travado em teste (A14–A16 do teste novo: as consultas do 8001 ficam em 0 após todas as buscas e vão a 1 só no lookup, com o efeito visível no resumo: sai da fila, Em análise +1). Nenhum ajuste foi necessário.

**PADRÃO RESPONSIVO PERMANENTE (reforço do Augusto, 26 dez 12:27 — critério das próximas etapas, candidato E recrutador):** toda tela nova ou alterada é verificada e capturada em **320, 360 e 390px** (celular) **e 1280 e 1440px** (desktop): sem rolagem horizontal em nenhuma largura, sem conteúdo cortado, alvos de toque ≥44px no celular, grades/contadores em 2 colunas no celular e 4 no desktop (≥720px), e o layout de tela grande aproveita o espaço sem esticar demais (a coluna de conteúdo segue o `.wrap` de sempre). A prova entra no teste da etapa (aqui: N320–N1440 do `teste-painel-inicio-fila`). **Achado do portão nesta etapa:** o cabeçalho do painel (nome + botões Editar/Sair) estourava a tela de 320px (346px) e a página rolava de lado; correção mínima e SÓ até 340px na camada da etapa (`@media (max-width:340px)`: quebra de linha do `.topo-user`) — de 360px pra cima o cabeçalho fica exatamente como sempre foi (provado no WebKit: 128px, igual ao de antes).

**Testes:** NOVO `test/teste-painel-inicio-fila.mjs` (**70 PASS · 0 FAIL**): estático (aditividade, default, despachos da busca, grade, voz sem pesquisar); API local (matemática dos 4 contadores com massa fictícia, meta vencendo o `data_hora` na ordem, separação por empresa — o 8008 do link restrito some do resumo do Danilo e aparece no da Sueli —, sem sessão recusado, critério de registro A14–A16); navegador (5 larguras: default, sem rolagem X, contadores do resumo, paginação 10→12, inversão da ordem, Abrir ficha abrindo o cartão, grade navegando, Maga sem voz = aviso da Fase 2, Maga com voz simulada = preenche 12345678 SEM pesquisar). Guardas atualizadas: `teste-modelo-a-gpt` (29 ids novos enumerados), `teste-icone-painel` P35 estendido (desfaz 59+61+62 → byte a byte), `teste-modelo-a-estrutura` (ordem das abas com 'inicio' primeiro; estrutura da consulta conferida com a aba aberta), `teste-painel-voz-cartao` (abre a consulta após o login — novo default). `teste-manutencao` **19 PASS · 0 FAIL** (a trava e o `limparHistoricoParticipante` intactos no `api/panel.js`). **WebKit/iPhone 3 PASS · 0 FAIL** (script da Etapa 61 adaptado: o toque físico do Playwright não alcança o botão fora da viewport EMULADA — a rolagem da janela é inerte no emulador nas duas páginas, com o botão na mesma posição de documento, 847px; com o clique despachado, o cartão abre visível com 2.533px e a barra de fechar — capturas em `subida-painel-fila-26dez/capturas/`). **SUÍTE COMPLETA: 2.461 PASS · 0 FAIL · 70 arquivos** (log `subida-painel-fila-26dez/suite-etapa62.log`, rodada duas vezes: antes e depois do ajuste do cabeçalho).

**Publicação:** commits `39311e38` (`api/panel.js`, 299.516 B), `ea694d00` (`painel/index.html`, 285.271 B), `becb4b31` (teste novo), `53c84e4b` (icone), `62f22573` (modelo-a-gpt), `a49e9b7d` (modelo-a-estrutura), `ee428fc3` (voz-cartao). **Probe ao vivo (`subida-painel-fila-26dez/probe-etapa62.mjs`): 18 PASS · 0 FAIL** — bytes no ar == publicados; reversibilidade da Etapa 62 provada sobre os bytes do ar; profissoes/participante intactos; **TRAVA DE MANUTENÇÃO DE PÉ** (danilo 403 / Augusto 200); `resumoInicio` ao vivo com os invariantes (filaTotal === Novos; fila em ts crescente). **Leitura real na entrega (login do Augusto): Novos 5 · Em análise 5 · Entrevistas 0 · Pendências 0** — a fila abre com os candidatos de hoje (26/12, 11:00 em diante) em ordem de chegada. **Ponto de retorno:** `hidden_files/subida-painel-fila-26dez/` (`painel-ANTES.html` sha256 `db1fdbdb…`, 266.009 B; `panel-ANTES.js` sha256 `758610d4…`, 293.343 B). Login/senhas/seed/sessões/recuperação INTOCADOS; nenhum SMS enviado.

## Etapa 63 — AUDITORIA A–Z DO PAINEL: ADMIN DESTRAVADO, BANCO EM CURRÍCULOS E VERDINHO OFICIAL (26 dez 2026, ~13:14–14:20 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (13:13, iPhone): pastas não abrem (Banco de Oportunidades "travada") + estética "estranha"; vídeo das 13:29 (MacBook) mostrou o desktop abrindo tudo. Auditoria item a item em Chromium (390/360/320/desktop), WebKit/iPhone (toques reais) e servidor real semeado, antes e depois.

**Defeito 1 — Administração quebrada por id duplicado (CORRIGIDO):** botão e seção da aba Admin dividiam `id="aba-admin"`; o `getElementById` devolvia o botão → a seção NUNCA abria e o botão SUMIA ao navegar. O botão virou **`aba-admin-btn`** (padrão dos irmãos); a seção manteve `aba-admin`; as referências ao BOTÃO (toggle por papel no login; visibilidade do módulo Administração na grade da Início) apontam pro novo id. **Regra permanente: id de botão de aba = `aba-<nome>-btn`; id de seção = `aba-<nome>` — nunca o mesmo.**

**Defeito 2 — Banco inalcançável em Currículos (CORRIGIDO, aditivo):** o contador "Banco de Oportunidades: N" era texto morto e não havia filtro de Banco. Agora: chip **"🗂️ Banco de Oportunidades"** em `#cv-filtros` (`renderCvLista` filtra `(m.caminhos||[]).includes('banco')`) e o **contador é tocável** (leva ao filtro).

**Verdinho do WhatsApp (CORRIGIDO):** a regra estava certa (`numeroEhCelular`: DDD + 9 dígitos começando com 9 — **independe de validação**; fixo não ganha) e o ícone existia em todas as superfícies (lista, cartão, buscas, Currículos, CEP, importados) via `waIconeHtml` — mas o desenho era um **fone genérico de 20px**, irreconhecível ("coisinha verdinha sumida", Augusto 13:43). Agora: **glifo oficial do WhatsApp (balão) em 28px**, na função única — todas as superfícies de uma vez. O `AN_SVG_WA` do criativo de anúncio é outra superfície e não mudou.

**Pastas:** Minhas Pastas e a pasta Banco provadas abrindo com dados reais (participante e importado; Augusto e Danilo) — a trava relatada não se reproduziu; os defeitos reais eram os dois acima. **Estética (registrada, NÃO executada):** os cartões de Currículos seguem no desenho antigo e denso; o enxugamento pro padrão leve da Início aguarda a palavra dele. Nota de harness: o toque por coordenadas do puppeteer a 320px cai ~30–50px abaixo do ponto após rolagem programática (artefato do emulador, provado por log de touchstart; WebKit com toque real passa).

**Testes/publicação:** novo `teste-auditoria-pastas` **152·0** (incl. WebKit); guardas estrutura/gpt/icone atualizadas; manutenção **19·0**; **SUÍTE 2.613 PASS · 0 FAIL · 72 arquivos**; commit `34c435ac` (só `painel/index.html`, 286.810 B; `api/panel.js` intocado); **probe ao vivo 16·0** (bytes == publicados, reversibilidade byte a byte, trava de pé danilo 403/Augusto 200, `resumoInicio`/`limparHistoricoParticipante` preservados). Ponto de retorno: `hidden_files/subida-auditoria-pastas-26dez/`.

## Etapa 64 — CARTÃO DO CANDIDATO LEVE EM BLOCOS + RECADO AO CANDIDATO (26 dez 2026, ~14:23–18:10 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (14:23): o cartão abre "um quilômetro de texto" — quer leve, primordial na frente, organizado, "resolve geral"; e "uma linha de diálogo" no cartão: mensagem para o candidato (com celular validado ou não). O recado é a Fase 2C do desenho `desenho-maga-painel-fase2-26dez.md` (seção 8), antecipada por ordem direta dele.

**Cartão em blocos (só apresentação — nada removido):** `consultar()` monta por **`montarCartaoLeve(ctx)`**. Topo fixo: barra de fechar (61), nome/código, celular mascarado + verdinho 28px, área/vaga, ⭐ pontos/respondidas/acertos/data/origem, destino (`destinoCvHtml`), chips das minhas pastas, tentativas, banners, tags, botão Anotar (abre o bloco 📝 e foca `#nota`), convite WhatsApp. **Blocos recolhidos, um aberto por vez** (`blocoCartao`/`alternarBlocoCartao`, CSS `#cartao-leve-css`): 📄 Currículo e arquivos · ☎️ Contato e conferência · 🕘 Histórico · 📝 Minha observação · 👥 Observações do grupo · ✉️ Recado ao candidato · 🎯 Ações (pastas/reserva/contratação/documentos/alerta — o formulário de contratação segue inline, fiel). Diretoria e Fechar grande fora dos blocos. **Conferência:** o shape real é `meta.conferenciaCelular` = `{estado: 'sem-curriculo'|'incerto'|'bate'|'divergente-simples'|'divergente', certeza, noCurriculo, todos[], validado, em}`; no bloco ☎️ ela vira **resumo de 1–2 linhas** (`conferenciaResumoHtml`) + botão "Ver detalhes da conferência" que expande o `conferenciaHtml` completo em `#conf-completa`; a linha longa saiu de dentro do cvHtml. **Medido: cartão fechado 1.009px × 3.058px de antes (−67%).** Importado: `montarCartaoImportadoLeve` (topo fiel + blocos 📄 Arquivo · 🔴 Alerta · 🗂️ Pastas · 🕘 Histórico). **Lista de Currículos:** `cvItemHtml` delega a `cvItemLeveHtml` — resumo visível fiel (incl. destino, exigência da auditoria 63) + `.cv-detalhes` recolhida (conferência completa + texto do CV) via `alternarDetalheCv`; selos/filtros/botões intactos. Diff incremental provado: ids novos = só os da etapa; ids/handlers/funções removidos = NENHUM.

**Recado ao candidato (Fase 2C):** chave **`panel:recados:<codigo>`** (mais recente primeiro, teto 200; registro com texto, autor, empresa, ts, `editadoEm`, `historico[]`). Ações aditivas: **`addCandidateNote`** (obrigatório, ≤1.000 chars), **`editCandidateNote`** (autor ou admin), **`removeCandidateNote`** (autor, admin ou diretoria desbloqueada) — mesmo portão de visibilidade das demais ações (404 p/ tombstone/inexistente/invisível por separação de empresa), com `logActivity`. `lookupParticipant` devolve `candidateNotes` (shape do painel: `{id, texto, registradoPor:{nome, nomeFantasia}, ts, editadoEm, meu, podeApagar}`). **Área:** `api/participante.js` `consultar` devolve `recados` públicos `{texto, nome, nomeFantasia, quando}` — caminho alcançado só APÓS a validação do celular (só validado lê; escrever não exige validação). Bloco **"✉️ Recados da equipe"** na Área, abaixo de "Quem viu seu currículo", com a nota de que a conversa segue pelo **WhatsApp oficial** (sem resposta na ferramenta). **Anti-promessa:** guia fixa + `confirm()` quando o texto casa com padrões de promessa de vaga/prazo/aprovação — avisa, não bloqueia. **Exclusão apaga junto:** `excluirParticipanteDefinitivo` (painel) e `excluirDefinitivo` (Área) removem a chave e somam `recadosApagados` no resumo. Campo do recado tem microfone (padrão da Etapa 61, modo nota).

**Testes/publicação:** novo `teste-cartao-leve-recado` **50·0** (API completa + separação por empresa + Área no fluxo real + navegador: blocos, anti-promessa, Anotar, lista, importado); guardas gpt/icone atualizadas; manutenção **19·0**; **SUÍTE COMPLETA: 66 arquivos, 0 FAIL** (log na pasta da etapa; rodada única interrompida por reinício do serviço, concluída em lotes com cobertura conferida). Commits: `api/panel.js` **`d0f30fb7`**, `api/participante.js` **`f66cd285`**, `painel/index.html` **`060402e5`**, `participante/index.html` **`6c33252d`**, testes `f650efbd`/`fe4f5ac8`/`c68ab70e`. **Probe ao vivo 14·0** (bytes == publicados; trava de pé danilo 403/Augusto 200; `resumoInicio` e `limparHistoricoParticipante` preservados; `addCandidateNote` roteada). Capturas 390px ANTES/DEPOIS + bloco de recados na Área em `hidden_files/subida-cartao-leve-26dez/capturas/`. Ponto de retorno: `hidden_files/subida-cartao-leve-26dez/` (ANTES byte a byte dos 4 arquivos). Login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado.

## Etapa 65 — TELINHA DO TUTORIAL (26 dez 2026, ~16:18–16:40 — PUBLICADO E VERIFICADO NO AR)

**Origem:** ~200 currículos chegando direto no WhatsApp (o candidato não lê a saudação). Prévia aprovada pelo Augusto às 16:18 (Space `previa-telinha-do-tutorial-video-enviar`); reforço das 16:26: prova ponta a ponta antes de entregar.

**URL oficial: `/tutorial/`** (pasta nova `tutorial/` na raiz do projeto; antes era 404). Página estática leve, mobile-first, nas cores da casa: cabeçalho da marca → boas-vindas → **vídeo do tutorial interno** (encode web da leve: 540×960 H.264+AAC, 2min03, faststart, `tutorial/tutorial.mp4` + `poster.jpg`; `<video controls playsinline preload="metadata">`) → aviso anti-WhatsApp ("é lá que nasce o seu Código Único") → **botão gigante de enviar** → acompanhar → voltar → rodapé. Destinos: enviar/voltar = `/desafios/profissoes.html`; acompanhar = `/participante/`. **Repasse de origem:** `?origem=`/`?vaga=` da URL da telinha são repassados pros 3 botões por um script pequeno (sem parâmetro, hrefs padrão). É o destino do link que vai na saudação do WhatsApp (a saudação em si é frente separada).

**Regras da telinha:** etapa 100% aditiva (nenhum arquivo existente tocado; painel/APIs/login/seed/SMS intocados); texto visível sem proibidos e sem menção ao produto de treino. **Testes:** novo `teste-telinha-tutorial` **41·0**; **SUÍTE 74 arquivos, 0 FAIL**. Commits `8c41c720` (index), `ba228d04` (vídeo), `36f0d83d` (poster), `1aa90d53` (teste). **Probe ao vivo ponta a ponta 22·0**: bytes == publicados; vídeo TOCA de verdade (tempo avança, frames mudam, áudio com energia RMS); cliques reais pros 3 destinos carregados; trava de pé (danilo 403/Augusto 200). Notas de método: o Chromium da VM não sai direto (proxy de saída só fala fetch/curl) — o navegador provou o conteúdo vivo via interceptação que busca cada recurso ao vivo no endereço oficial; WebKit não sobe nesta VM (bibliotecas de sistema ausentes, sem sudo). Ponto de retorno: `hidden_files/subida-telinha-tutorial-26dez/` (apagar a pasta `tutorial/` do repo desfaz tudo).

## Etapa 66 — TUTORIAL DENTRO DA FERRAMENTA DO CANDIDATO (26 dez 2026, ~16:55–17:2x — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto aprovou a prévia às 16:55 (Space `previa-tutorial-dentro-da-ferramenta`); reforço das 16:56: "Certifique-se que vai funcionar certinho" — prova ao vivo item a item antes de declarar no ar.

**O que entrou — só `desafios/profissoes.html` (625.318 → 630.702 B), 4 inserções estritamente aditivas (reversibilidade provada byte a byte):** (1) **botão ASSISTA** `#btnAssistaTutorial` (camada `tutorial-dentro-css`) logo **acima do bloco verde de envio** — "📺 ASSISTA: COMO ENVIAR SEU CURRÍCULO (2 MINUTINHOS)"; (2) **player do topo** `#tutorialTopo`/`#videoTutorialTopo`/`#btnFecharTutorialTopo`: recolhido por padrão, abre NO LUGAR e já toca, "✖ Fechar o vídeo" recolhe e pausa — `<video controls playsinline preload="none" poster="/tutorial/poster.jpg">` apontando pro **mesmo `/tutorial/tutorial.mp4` da Etapa 65 (arquivo reusado, nenhuma cópia; preload="none" = o vídeo só baixa ao tocar)**; (3) **o mesmo vídeo no topo do cartão "Como funciona"** (`#tutorialSlotCartao` em `#v2-c-como-funciona`): a camada `tutorial-dentro-js` monta o `<video>` **só quando o cartão abre pela 1ª vez** (MutationObserver no hidden; a página não pesa pra quem nunca abre) e **pausa ao recolher/trocar de cartão**; (4) abrir/fechar é só mostrar/esconder + pausar — **nenhum campo, escolha ou sessão é tocado** (provado com marcador de não-recarregamento). Regra da Etapa 52 preservada (o player do topo mora fora do painel; o do cartão só existe com ele aberto); voltar (55), banner (54), Radar (57) e instalar (58) provados intactos. Painel e APIs intocados; linguagem sem proibidos e sem promessa.

**Testes:** novo `teste-tutorial-dentro` **67·0** (inclui: 0 pedidos ao vídeo antes do toque; dados/escolhas sobrevivem aos dois players; os dois vídeos tocam; responsivo 320–1440); guarda `teste-modelo-a-gpt` soma os ids novos. **SUÍTE COMPLETA: 75 arquivos, 0 FAIL** (manutenção 19·0 incluída). Commits: página `dec3a7c0`, teste `dd645ebc`, guarda `c7784dd1`. **Probe ao vivo ponta a ponta 42·0** — os 6 itens do reforço provados na página oficial: ASSISTA toca (tempo/frames/som RMS), fechar recolhe, vídeo do cartão toca, nada se apaga sem recarregar, desktop+360+320, vizinhas funcionando, **trava de pé (danilo 403/Augusto 200)**. Notas honestas: nesta página os campos do candidato são as buscas e as escolhas do Desafio (nome/celular moram no envio da Área, intocado); no harness HTTP local o clique do instalar segue o caminho do prompt nativo da Etapa 58 (idêntico antes/depois — o caminho da Ajuda segue provado no file:// e no ar); WebKit não sobe nesta VM (bibliotecas ausentes, sem sudo) — só HTML5/CSS padrão. Ponto de retorno: `hidden_files/subida-tutorial-dentro-26dez/` (`profissoes-ANTES.html` md5 `32c17ea0…`; republicar desfaz a etapa).

## Etapa 67 — CARTÃO RENOMEADO: "ACOMPANHAR MINHAS CANDIDATURAS" (26 dez 2026, ~18:38–23:1x — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (18:33–18:38): os vídeos dizem "é só acompanhar", mas na tela da frente o cartão chamava só "Minhas candidaturas" — o candidato procurava a palavra "acompanhar" e não achava ("tá cheio de gente perguntando: vou acompanhar onde?"). Ele primeiro pediu a correção nos vídeos; ao ver a alternativa, aprovou o caminho inverso e bem mais simples: **renomear o CARTÃO** ("Pode renomear o cartão pra 'Acompanhar minhas candidaturas'" + "desta forma não é necessário mexer em vídeo nenhum"). **Nenhum vídeo foi tocado.**

**O que mudou — só `desafios/profissoes.html` (630.702 → 631.244 B, +542 B), 3 edições cirúrgicas (diff contra o backup = só elas):** (1) classe CSS nova **`.v2-destaque-acompanhar`** junto das classes v2: **pílula dourada da casa (#F5CE6B) com texto azul-marinho (#102D50), peso 900** — legível no cartão claro (#EBF1F9) e no modo escuro (#1B3050) com UMA regra só, sem variante por tema; (2) rótulo do botão: `<strong class="v2-destaque-acompanhar">Acompanhar</strong> minhas candidaturas`; (3) o mesmo destaque no `<h3>` interno do cartão. **Nada mais muda:** acordeão, conteúdo interno, botão "Acompanhar minha candidatura", links e os outros 7 cartões intactos (provado no teste e no probe). Painel, APIs, participante e tutorial INTOCADOS; login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado.

**Testes:** novo `teste-acompanhar-candidaturas` **30·0** (rótulo novo nas 2 posições; destaque nas 2; CSS 1 vez com as cores certas; título antigo = 0 ocorrências; 8 cartões e vizinhos intactos; navegador com servidor local: texto visível do botão, destaque dourado computado rgb(245,206,107)/rgb(16,45,80), abre/fecha igual, sem rolagem em 320/390/1280, zero erros de JS). Guarda atualizada: `teste-nova-tela-inicial` V14 confere o rótulo novo (**191·0** na rodada). Nota de harness: por file:// os hits do contador Abacus viram pageerror "Failed to fetch" — artefato ambiental idêntico nos bytes de ANTES (provado); o teste responde o contador localmente, padrão do harness da Etapa 66. **SUÍTE COMPLETA: 73 arquivos (69 do pacote + 4 da raiz), 0 com falha** (log `subida-acompanhar-candidaturas-26dez/suite-etapa67.log`; manutenção **19·0** incluída; rodada com o relógio de teste `PANEL_TESTE_AGORA_ISO=2026-12-29`, padrão das etapas 60–66).

**Publicação:** página commit **`2dee114f`** (631.244 B, md5 `94a3b401…`); teste novo commit **`d99d9b0e`**; guarda commit **`eeed4615`**. **Probe ao vivo 21·0**: bytes no ar == publicados; rótulo novo nas 2 posições nos bytes do ar; título antigo fora; no navegador vivo (interceptação, método 65/66) o cartão mostra o nome novo com o destaque dourado computado, abre com o h3 novo destacado, sem rolagem em 390/320/1280, sem erros; vizinhos intactos (banner 54, ASSISTA 66, instalar 58, Radar); página do painel 200 e **trava de manutenção de pé (danilo 403 / Augusto 200)** — a etapa não toca o painel, só conferiu. Capturas 390px ANTES (backup) e DEPOIS (ao vivo, cartão fechado e aberto) em `hidden_files/subida-acompanhar-candidaturas-26dez/capturas/`. **Ponto de retorno:** `hidden_files/subida-acompanhar-candidaturas-26dez/` (`profissoes-ANTES.html`, md5 `75a4e282…` == bytes no ar de antes da etapa; republicar desfaz a etapa).

## Etapa 68 — BUSCA COMBINADA "PERTO DA VAGA": CEP + DISTÂNCIA + CARGO (27 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** MISSÃO 1 do Augusto (27 dez ~10:37): pesquisa combinada no Painel — CEP da vaga + distância máxima + cargo/profissão numa busca só, valendo pra recepcionados E importados, fácil e visível logo no início.

**Servidor:** ação nova e aditiva **`buscarCepCargo`** em `api/panel.js` (308.422 → 318.522 B, commit `ba889d90`). Reusa `coordenadasDoCep`/`distanciaKm` (53-B) e `cargoCombina`/`cargoCombinaTexto` (busca por cargo). Retorna `dentro` (cargo + CEP medido dentro do raio), `mesmaCidade`, `mesmoEstado`, `semLocalizacao` (cargo sem localização cruzável — ninguém some), `foraDoRaio`, `totalCargo`. **Regras:** cargo obrigatório (≥3 letras, 400 claro em pt-BR); CEP vazio → busca só por cargo (`semCep`); distância vazia → sem limite (`semLimite`); CEP inválido/não localizado → 400 claro. **Separação por empresa** via `podeVerParticipante`; **buscar não registra** (só `lookupParticipant` registra). Ações antigas intocadas.

**Tela:** `painel/index.html` (298.779 → 310.048 B, commit `6d84faf4`): cartão **"📍🔎 Perto da vaga"** (`#inicio-perto-box`) na aba Início, depois da busca unificada — `perto-cargo`, `perto-cep`, `perto-raio` + chips 5/10/20/30/50/"Qualquer distância" + `#btn-perto-buscar` (56px); microfones da Etapa 61 nos campos novos. Na Consulta, o cartão de proximidade ganhou **Passo 2 (opcional) — Cargo** (`#cep-cargo`) e o raio virou Passo 3; `buscarPorCep()` despacha pra combinada com cargo preenchido. Renderização única `renderBuscaCepCargo` (script `perto-vaga-js`) reusando `cepItemHtml`; mapa só desenha círculo com raio. CSS em `perto-vaga-css`. Nada duplicado.

**Testes:** novo `teste-busca-combinada` **41·0**; guardas `teste-modelo-a-gpt` **67·0** e `teste-icone-painel` P35 estendido **46·0**; manutenção **19·0**; **SUÍTE COMPLETA: 70 arquivos, 0 com falha** (log `hidden_files/subida-busca-combinada-27dez/suite-etapa68.log`). **Probe ao vivo 8·0**: bytes no ar == local; **trava de pé (danilo 403/Augusto 200)**; busca real "recepcionista": sem CEP = 61 no cargo; Paulista+50km = 53 dentro + 2 mesma cidade; Paulista+20km = 35 dentro/19 fora. **Importados: 378 na base, 374 com CEP de 8 dígitos (98,9%); 4 sem CEP utilizável** seguem acháveis por cidade/estado e pelas outras buscas. Commits de teste: `f4ae8ce7`, `f8ba6a4c`, `3eee2b6c`. **Ponto de retorno:** `hidden_files/subida-busca-combinada-27dez/` (`panel-ANTES.js` md5 `83b2707f…`, `painel-ANTES.html` md5 `0fbf9991…` — republicar desfaz a etapa). Login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado.

## Etapa 69 — SCORE DO CANDIDATO: BOLINHA 0–100 NO CARTÃO E NAS LISTAS (27 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** MISSÃO 2 do Augusto (aprovada ~10:52 com acréscimo dele): a bolinha do score aparece no cartão (ao lado da área, com explicação) E nas listas antes de abrir. Desenho/calibração: `hidden_files/score-prototipo-27dez/RELATORIO.md`.

**Motor:** `api/_score.js` NOVO (27.485 B, commit `76f09d79`, versão `score-v1`) — determinístico, sem IA generativa: 19 famílias de cargos, janelas com período (contexto de 3 linhas), união de intervalos, blocos A45+B10+C25+D10+E10. "Agora" dinâmico em America/Sao_Paulo. Sem leitura (foto/ilegível) = score `null` (bolinha cinza "—"), nunca zero disfarçado.

**Servidor:** `api/panel.js` (318.522 → 329.342 B, commit `f793d234`): participante calcula na 1ª abertura e CACHEIA em `panel:score:<codigo>` (marca = hash do arquivo + versão do motor; CV trocado recalcula); importado grava na META via `atualizarScoreImportado` (`api/_curriculo.js`, commit `30afcdfc`) e o `resumoImportado` expõe `scoreCandidato`. Superfícies: `lookupParticipant`, `registrarConsultaImportado`, `listParticipants`, `listMyFolders`, `resumoInicio`, `listCurriculos`, buscas (celular/nome/cargo calculam; CEP/combinada só cache), `cartaoVaga`. Lote administrativo `recalcularScores` (chave de API, fatias, `forcar`). Exclusão definitiva pelo painel apaga o cache junto. **Separação por empresa intacta; `api/participante.js` INTOCADO — a Área nunca recebe score (regressão dedicada no teste).**

**Tela:** `painel/index.html` (310.048 → 313.595 B, commit `35953bea`): CSS `score-candidato-css` (30px; mini 26px nas listas; 0–39 rosa · 40–69 dourado · 70–100 verde · sem leitura cinza). No cartão a bolinha é botão que abre a explicação + salvaguarda ("o score é só um apoio e não é corte"); fechada por padrão, sem crescer o cartão. Listas: participantes, buscas, currículos, pastas, fila, CEP/combinada e Empresas e Vagas.

**Testes:** novo `teste-score-candidato` **46·0**; guardas `teste-modelo-a-gpt` **67·0** (id + handler novos) e `teste-icone-painel` P35 estendido **46·0**; manutenção **19·0**; **SUÍTE COMPLETA: 81 arquivos · 2.010 PASS · 0 FAIL** (log `hidden_files/subida-score-27dez/suite-etapa69.log`). **Probe ao vivo 10·0**: bytes == local; Área idêntica e sem score; **trava de pé**; **Raiana (41418065) = 71 · Raif (29300819) = 52** conferidos na lista (sem registrar consulta). **Backfill ao vivo: 393 itens — 378 calculados, 8 sem leitura, 15 já aquecidos** (importados: 370 com número + 8 cinza). **Limitação registrada:** a autoexclusão pela Área não apaga a chave órfã `panel:score:<codigo>` (inalcançável — toda superfície filtra excluídos antes; código nunca reemitido); faxina completa = 1 linha no `excluirDefinitivo` da Área, decisão do Augusto. **Ponto de retorno:** `hidden_files/subida-score-27dez/` (`panel-ANTES.js` md5 `a554d131…`, `painel-ANTES.html` md5 `e30eeb41…`, `curriculo-ANTES.js` md5 `d4b6601e…` — republicar desfaz a etapa; `api/_score.js` sai do repo). Login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado.

## Etapa 70 — DESFECHO DA ENTREVISTA NO CRUZAMENTO DO CANDIDATO (27 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (27 dez ~11:15): o convite (`cross.invites`) só dizia QUEM convidou e QUANDO — faltava registrar o que ACONTECEU: o candidato **COMPARECEU, NÃO COMPARECEU ou REMARCOU**, com motivo/observação curto opcional (ex.: "não viu a mensagem" — os dois motivos comuns do não comparecimento lembrados por ele: não viu a mensagem ou ela nem chegou). O histórico cruza entre candidaturas porque a chave é o Código Único permanente (`panel:cross:<codigo>`): quem se candidata de novo meses depois carrega o mesmo cross.

**Servidor:** `api/panel.js` (329.342 → 335.311 B, commit `be1f5b2e`): ações aditivas `registrarDesfechoEntrevista`/`removerDesfechoEntrevista` (entraram em `ACOES_COM_CODIGO`); `getCross` ganha o campo `entrevistaDesfechos: []` (lista, teto 50) e o `lookupParticipant` o expõe invertido (mais recente primeiro). Registro: `{desfecho, obs≤300, userId, nome, nomeFantasia, ts}`. **Regras:** desfecho fora da lista fechada → 400 antes de qualquer escrita; sem convite e sem desfecho prévio → 400 ("ainda não foi convidado"); quem registra = quem convidou, quem já registrou desfecho no candidato (continuidade do histórico) ou o admin; desfazer = autor ou admin. NÃO mexe no convite nem nas pastas. Separação por empresa de sempre (`podeVerParticipante` — invisível = 404, sem vazar existência). O diário de atividade registra a ação e o tipo do desfecho, nunca o conteúdo da observação. `api/participante.js` INTOCADO — o desfecho é registro interno e NUNCA aparece na Área do Participante (guarda estática no teste).

**Tela:** `painel/index.html` (313.595 → 317.556 B, commit `72c2962a`): no cartão, tags dos desfechos no topo (✅ Compareceu / ❌ Não compareceu / 🔁 Remarcou, com quem registrou e quando, + obs quando houver) e o bloco **"🎤 Desfecho da entrevista"** com o formulário (seletor + campo de motivo + botão) visível para quem convidou, quem já deu desfecho ou o admin; desfazer inline para autor/admin.

**Testes:** novo `teste-desfecho-entrevista` **31·0** (commit `acf289d8`); manutenção **19·0**; **SUÍTE COMPLETA: 72 arquivos, 0 com falha** (log `hidden_files/subida-desfecho-entrevista-27dez/suite-etapa70.log`). **Probe ao vivo:** página byte a byte == pacote; login Augusto 200 e **trava de pé (danilo 403)**; ação roteada ao vivo sem gravar (desfecho inválido → 400 de validação; código inexistente → 404). **Ponto de retorno:** `hidden_files/subida-desfecho-entrevista-27dez/` (`panel-ANTES.js` md5 `32cc7c04…`, `painel-ANTES.html` md5 `f6a35353…` — republicar desfaz a etapa). Login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado; nenhum dado real alterado.

## Etapa 71 — CONVITE EM LOTE PELO WHATSAPP, PRONTO MAS TRAVADO (27 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (27 dez ~11:56): montar e deixar pronto no painel o disparo de convites em lote pelo WhatsApp (seleção por área/cargo, distância da vaga e faixa etária; lotes de 10, 20, 30, 50, 100 e 200), com o DISPARO DESABILITADO — só ele autoriza/habilita (em janeiro ele apresenta às empresas, com o custo da API). A construção nasceu numa cópia isolada; a retomada parou numa verificação de segurança do ambiente e ele autorizou expressamente às 13:03 ("Pode ir — testa a cópia e sobe o convite em lote").

**Servidor:** `api/panel.js` (335.311 → 358.507 B, commit `03a7707a`): config `panel:config:disparo` no servidor, DESLIGADA por padrão (`habilitado=false`, `custoUnitario=0.035`, `loteMax=200`); `definirDisparoConfig` é SÓ do admin (recrutador → 403); `obterDisparoConfig` expõe o estado a qualquer logado (com `souAdmin`). Ação `buscarParaLote`: junta cargo (match da `buscarCepCargo`), CEP da vaga + raio (distância da Etapa 68) e FAIXA ETÁRIA — a idade vem de `extrairValorNascimento` (`api/_curriculo.js`, 95.366 → 99.462 B, commit `1819f875`; acréscimo aditivo com a MESMA régua do `detectarNascimento`: data > ano > idade declarada; sem dado → null, **a idade nunca é chutada** — quem fica fora é contado em `semIdade`/`foraDaFaixaEtaria`/`semDistanciaMedida`/`foraDoRaio`). Rascunhos de lote (`salvarRascunhoLote`/`listarRascunhosLote`/`carregarRascunhoLote`/`excluirRascunhoLote`): registram quem montou, quando, critérios, candidatos, mensagem e custo estimado no diário; dono ou admin (admin vê todos); separação por empresa valendo na seleção e no salvar (invisível = 404; salvar só com invisível → 400); teto de 200 por lote. **`dispararLote` é um stub travado**: chave desligada → 403 `NAO_HABILITADO` com o aviso do cadeado e a tentativa registrada no rascunho (status segue "rascunho"); chave ligada mas sem a API configurada → 503 `API_NAO_CONFIGURADA`. **Não existe nenhuma função de envio de WhatsApp no código** — nenhum envio é possível nesta etapa. Buscar/selecionar NÃO registra consulta no cross (só abrir a ficha registra). `api/participante.js` INTOCADO (a Área nunca vê nada disto).

**Tela:** `painel/index.html` (317.556 → 346.841 B, commit `0b39019e`): aba "📣 Convite em lote" no FIM da lateral (ordem das abas existentes intacta) + cartão de destaque no Início (depois do "Perto da vaga", antes dos contadores), ambos com o selo **NOVIDADE DE JANEIRO**; aviso com o texto exato "Disparo liberado somente com autorização do Augusto"; seleção com cargo (obrigatório), CEP da vaga, chips de raio (5/10/20/30/50 km + qualquer distância), faixa etária mín/máx, itens com caixinhas (marcar/desmarcar), tamanhos rápidos (10/20/30/50/100/200), avisos honestos das contagens, mensagem editável com modelo pronto (convite para entrevista — o teste trava que o modelo NÃO promete emprego) e prévia com {primeironome}/{empresa}/{vaga}, custo estimado ao vivo (nº × R$ 0,035 + aviso "custo estimado da API oficial do WhatsApp; valor final conforme a operadora"), salvar rascunho e a lista dos rascunhos do usuário. O cartão da chave (liga/desliga com a explicação) mora DENTRO da aba Administração.

**Testes:** novo `teste-convite-lote` **70·0** (commit `69dc5bbd`); guardas atualizadas no padrão das etapas (`teste-modelo-a-gpt` `0bcbfbb6`; `teste-icone-painel` P35 `3b25fe01`; `teste-modelo-a-estrutura` P6 soma `lote` no fim da ordem, `52901118`); manutenção **19·0**; **SUÍTE COMPLETA: 0 arquivos com falha** (log `hidden_files/subida-convite-lote-27dez/suite-etapa71.log`). Correções só de harness nesta rodada: o teste novo aprendeu o fluxo real do menu lateral (abrir o "☰ Menu do painel" antes de clicar na aba). **Probe ao vivo 13·0** (`subida-convite-lote-27dez/probe-etapa71.mjs`): bytes no ar == pacote; trava de pé (danilo 403 / Augusto 200); config desligada; seleção real (recepcionista + Av. Paulista + 50 km + 18–65): 61 no cargo → 52 selecionáveis, 1 sem idade contado; rascunho de teste salvo, disparo 403 `NAO_HABILITADO`, chave ligada pelo admin → 503 `API_NAO_CONFIGURADA`, chave desligada de volta e rascunho excluído (base limpa). **Ponto de retorno:** `hidden_files/subida-convite-lote-27dez/` (`panel-ANTES.js` md5 `bad40d1e…`, `painel-ANTES.html` md5 `7047fedb…`, `curriculo-ANTES.js` md5 `7034f0c2…` — republicar os três desfaz a etapa). Login/senhas/seed/sessões/SMS intocados; nenhum SMS; nenhum envio. **Estado final: chave de disparo DESLIGADA — a liberação é do Augusto.**

## Etapa 75 — ATUALIZAÇÃO AUTOMÁTICA DO PAINEL / ANTI-CACHE (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (28 dez, depois das Etapas 73/74): os bytes novos estavam no ar (sha256 idêntico ao pacote, `Cache-Control: public, max-age=0, must-revalidate`, sem service worker), mas o iPhone dele, pelo ÍCONE INSTALADO (standalone), seguia mostrando a cópia antiga da página — ele precisou fechar o app pela multitarefa. Ordem dele: "Limpa aí, agilize aí" — ele não quer lutar com cache a cada atualização. Solução estrutural: o painel passa a se atualizar SOZINHO.

**CONVENÇÃO DE VERSIONAMENTO (vale para TODAS as publicações futuras do painel):** a versão corrente é um número único guardado em DOIS lugares que sobem JUNTOS, no mesmo deploy: a constante `VERSAO_PAINEL` em `painel/index.html` e o campo `versao` em `painel/versao.json`. Quem publicar o painel sem subir os dois quebra a convenção — e o `teste-autoupdate-painel` trava os dois iguais. Versão inicial da convenção: **74.1** (a página pós-Etapa 74).

**O que entrou:** (1) arquivo NOVO `painel/versao.json` = `{"versao": "74.1"}`; (2) em `painel/index.html` (382.704 → 386.786 B), UM script novo no fim do corpo (`<script id="autoupdate-js">`): a página confere `fetch('versao.json', {cache:'no-store'})` com timeout de 8s **ao carregar, a cada 5 minutos e quando a aba volta a ficar visível** (`visibilitychange`). Versão do servidor DIFERENTE da página → aviso discreto e não-bloqueante por ~2s ("Atualizando o painel para a versão nova…", pílula azul-marinho no topo, `pointer-events:none`) e `location.reload()`. **Trava anti-loop:** a tentativa é carimbada em `sessionStorage` (`painel-autoupdate-tentativa`) — no máximo 1 reload a cada 5 min; se o CDN ainda entregar a versão velha depois do reload, a página espera o próximo ciclo. **Adiamento seguro (regra):** com campo de texto focado (a pessoa digitando) OU com a segunda senha da diretoria digitada em `#dir-senha2`, o reload é adiado para o próximo ciclo — nunca no meio de uma digitação. Falha de rede na conferência = silêncio, tenta no próximo ciclo. `api/panel.js` INTOCADO; nenhuma função, texto ou layout muda (a guarda P35 do `teste-icone-painel` prova: removido o script, a página volta byte a byte à pós-Etapa 74 — `desfazer75` roda primeiro na cadeia).

**Testes:** novo `teste-autoupdate-painel` **19·0** (estático: versao.json válido e igual à constante, `no-store`, `visibilitychange`, anti-loop, adiamento; navegador com servidor local de versão controlada: versão igual → nada; versão diferente → aviso + EXATAMENTE 1 reload e nenhum outro com o servidor ainda diferente; digitando/#dir-senha2 preenchido → adia, limpou → recarrega). Guardas atualizadas no padrão da casa: `teste-icone-painel` ganha o `desfazer75` (**46·0**) e `teste-modelo-a-gpt` soma o id `autoupdate-js` (**67·0**) — o mesmo teste revelou uma lacuna PRÉ-EXISTENTE da Etapa 73 (`consulta-colchetes-css` fora da lista de ids), registrada no guarda nesta etapa, só no teste. **Suíte estrita** (runner novo `subida-autoupdate-28dez/roda-suite-estrita.sh`, que guarda a saída completa e o exit code de cada arquivo — o runner histórico só lê o tail -3 e NÃO enxerga quebras silenciosas): **75 arquivos OK · 2.918 PASS · 0 FAIL atribuível à etapa**. Três arquivos já quebram IGUAL no pacote canônico pré-75 (provado rodando os três lá: mesma linha, mesmo erro — resíduo da virada dos colchetes da Etapa 73, invisível nas suítes 73/74): `teste-auditoria-pastas` (clique em `#btn-buscar-cep` dentro do colchete recolhido, linha 192), `teste-painel-voz-cartao` (linha 167) e `teste-modelo-a-estrutura` (P2/P4 + linha 244). Três utilitários da raiz do goal (`teste-area-ir-enviar`, `teste-botao-curriculo-tela-final`, `teste-jornada-clicavel`) exigem `<arquivo.html>` como argumento (exit 2 com a linha de uso) — não fazem parte da suíte automática. Corrigir os três testes quebrados é faxina das Etapas 61/63/73, fora do escopo desta etapa — fica registrado aqui e no relatório da subida.

**Publicação:** `painel/index.html`, `painel/versao.json` (novo), `test/teste-autoupdate-painel.mjs`, `test/teste-icone-painel.mjs`, `test/teste-modelo-a-gpt.mjs` — commits no RELATORIO da subida. **Probe ao vivo:** `/painel/` e `/painel/versao.json` idênticos aos bytes testados; login do Augusto + `resumoInicio` ok. **Ponto de retorno:** `hidden_files/subida-autoupdate-28dez/` (`painel-ANTES.html` + `painel-NO-AR-ANTES.html`, sha256 `ce2f0344…`, e `panel-ANTES.js` — republicar a página e apagar o versao.json desfaz a etapa). Login/senhas/seed/sessões/SMS intocados; nenhum SMS enviado.

## Etapa 76 — INÍCIO CURTO E GRÁFICO NO TOPO / CARA DE ACESSO (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (28 dez, vendo os próprios prints): "Currículo muito grande, 2 quilômetros de temas e textos", "o gráfico tá lá em baixo" e o reforço "Isso tem que vir logo na cara de acesso — arrume a ordem aí" + a ênfase "COM VIDA — ao vivo e atualizado na hora".

**O que mudou (só a aba Início de `painel/index.html`, 386.786 → 388.191 B, commit `9a97f9fa`):** nova ordem obrigatória — (1) herói (Falar com a Maga + busca unificada), (2) CONTADORES, (3) MOVIMENTO DE CANDIDATOS imediatamente depois (nada entre contadores e gráfico), (4) Fila de trabalho, (5) Perto da Vaga, (6) Convite em Lote, (7) Módulos. Perto da Vaga e Convite em Lote viraram colchetes74 INTEIROS (ids `inicio-perto`/`inicio-lote` reaproveitados): a manchete é o nome do cartão ("📍🔎 Perto da vaga" / "📣 Convite em lote — WhatsApp · NOVIDADE DE JANEIRO"), os h2 saíram, explicação + campos + botão dentro, byte a byte; **erro/resultado do Perto FORA do colchete** (padrão da Etapa 73). Textos longos do herói, da fila e dos módulos ganharam colchetes74 próprios (`inicio-busca`, `inicio-fila`, `inicio-modulos`, manchete "❓ Como funciona", parágrafo original intacto dentro): 20 → 23 colchetes74, 19 manchetes "Como funciona". Nenhum id novo (multiconjunto de `id="..."` idêntico), nenhuma função/API tocada, `api/panel.js` INTOCADO (sha256 `4d2b3b75…` antes = depois). O bloco do gráfico, o CSS do Início e o `inicio-painel-js` são BYTE-IDÊNTICOS aos de antes — o comportamento vivo da Etapa 72 (oscilação ±~8% `graf-oscila`, selo AO VIVO, reconsulta de 60s, "✓ Atualizado às HH:mm", reduced-motion) não foi tocado, só mudou de lugar junto com o cartão.

**Versionamento:** `VERSAO_PAINEL` e `painel/versao.json` = **76.1** no mesmo deploy (commit do versao.json `615da264`) — a correção chega sozinha ao celular dele em até ~5 min pelo mecanismo da Etapa 75.

**Medição (390px, mesmo mock das Etapas 72/74):** aba Início **2.585 → 1.948 px (−637 px, −25%)**; TODAS as outras abas com altura idêntica à de antes. Posição do gráfico no documento: **2.030 → 1.102 px** (dentro da aba: 1.476 → 548 px); ANTES perto/lote estavam ACIMA dos contadores (882/1.575 < 1.825), DEPOIS contadores (897) < gráfico (1.102) < perto (1.772) < lote (1.900).

**Testes:** afetados atualizados e verdes — `teste-alinhamento-painel` 52→**58·0**, `teste-formato-vivo` 35→**36·0** (S2b: ordem completa), `teste-busca-combinada` **41·0** (navegador abre o colchete antes de usar os campos), `teste-convite-lote` **70·0**, `teste-painel-inicio-fila` **70·0**, `teste-autoupdate-painel` **19·0** (trava 76.1 = 76.1), `teste-icone-painel` **46·0** (P35 segue byte a byte SEM desfazer76: tudo mora na região da Etapa 62 e no script da 75). **Suíte estrita completa × baseline pré-76 rodada no mesmo dia: 49 OK · 32 RUINS nos dois lados, status por arquivo IDÊNTICO, PASS 2.000 → 2.007 (+7 dos checks novos)** — os únicos exit≠0 são as 3 quebras PRÉ-EXISTENTES documentadas na Etapa 75 (`teste-auditoria-pastas`, `teste-painel-voz-cartao`, `teste-modelo-a-estrutura`, falha idêntica linha a linha) e os 3 utilitários de raiz que exigem argumento. **Verificação comportamental do gráfico vivo** (`verificar-grafico-vivo.mjs`, série simulada A→B): **11·0** — AO VIVO visível, barra oscila de verdade, reconsulta de 60s trocou Seg 3/1 → 5/2 SEM recarregar a página, reduced-motion desliga a oscilação. **Probe ao vivo 6·0**: bytes idênticos aos testados, versao.json 76.1, login + resumoInicio (7 dias) ok. **Ponto de retorno:** `hidden_files/subida-inicio-curto-28dez/` (backup `index.html.pre76.bak` + `versao.json.pre76.bak` — republicar os dois desfaz a etapa).

## Etapa 77 — CORREÇÃO DEFINITIVA DA TELA DE ABERTURA DO PAINEL (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto (28 dez, com referência visual dele): "precisamos corrigir definitivamente a tela de abertura do Painel do Recrutador" — topo enxuto "Olá, Augusto!" + empresa, contadores 2×2 pequenos com número colorido e ícone, gráfico de LINHAS suaves com selo "● Ao vivo", busca única arredondada, Fila com pílula de novos, "Empresas e centros" com seta. Publicação direta autorizada COM a condição de testar tudo antes (320/375/390/393/430px + desktop). Substitui o desenho das Etapas 72/76 na aba Início.

**O que mudou (só `painel/index.html`, 388.191 → 405.787 B, commit `e86b1fd7`; `api/panel.js` INTOCADO):** ordem obrigatória da abertura — (1) cabeçalho azul compacto (padding 10px, h1 21px; slogan "O braço direito…" e o selo institucional SAÍRAM da página); (2) saudação `#inicio-ola` ("Olá, <1º nome>!" + empresa, dos mesmos dados da identificação, populada no `abrirPainel`); (3) 4 indicadores pequenos em grade 2×2 (número colorido — Novos azul, Em análise dourado, Entrevistas verde, Pendências vermelho — e ícone no canto 👥/📋/📅/🕐; desktop volta a 4 colunas); (4) **GRÁFICO NOVO de linhas suaves** (`#grafico-linhas` + `#grafico-eixo`, SVG 600×220, Catmull-Rom→Bézier): azul Recebidos com preenchimento azul claro, verde Avançaram, pontos com `<title>`, eixo com o dia de hoje rotulado "Hoje", legenda com bolinhas, selo AO VIVO em pílula verde-clara `#E5F6EC` que pulsa (`graf-pulso`) SÓ quando a reconsulta de 60s muda algum número, "✓ Atualizado às HH:mm" e reconsulta de 60s mantidos — dados SEMPRE os reais da `serieSemana` (a animação é só a transição do desenho; a oscilação inventada `graf-oscila` e as barras MORRERAM); media query de tela baixa (≤620px de altura) encolhe o gráfico pra ele caber INTEIRO na abertura até no 320×568; (5) busca unificada compacta em pílula ("Buscar nome, código ou cargo", lupa, microfone e link do CEP mantidos); (6) Fila com pílula `#fila-pilula` ("N novos", some com a fila vazia) e **score em destaque**: coluna própria com bolinha CHEIA de 30px (sem score na API = sem coluna); (7) bloco `#inicio-empresas-box` "🏢 Empresas e centros" → aba Empresas e Vagas (SEM números: o `resumoInicio` não traz contadores de empresas/vagas e número nenhum foi inventado); (8) `#inicio-maga-box` Falar com a Maga em bloco próprio (saiu de dentro da busca). **Conta no menu MAIS:** identificação (`#quem`), instalar (`#mais-instalar`) e diretoria (`#diretoria-box`) moram agora em `#mais-conta`, dentro da folha `#nav-mais-folha` (título "☰ Mais"), ANTES da lista de abas ("🧭 Demais áreas"); botão `#aba-mais-btn` "☰ Mais" na barra de abas do desktop abre a mesma folha (≥721px ela vira caixa centrada); diretoria só aparece para quem tem a 2ª senha (a trava de sempre, `temSenhaDiretoria`), instalar some se já instalado (`casca77.hidden`); Editar identificação/Sair fecham a folha. **Ajudas "?":** os 4 colchetes74 de texto do Início (inicio-busca/grafico/fila/modulos) viraram botões `.ajuda77-btn` com painéis `#ajuda-*` (mesmos textos; o do gráfico guarda o `#grafico-semana`): 23 → 17 colchetes74 no painel. **Decisões registradas:** Perto da Vaga, Convite em Lote e Módulos PERMANECEM na aba Início DEPOIS dos 8 blocos, recolhidos como na Etapa 76 (a ordem dele define a ABERTURA; removê-los contrariaria as Etapas 68/71/76 sem ganho); bloco Empresas sem números (acima). Menu inferior sem cobrir conteúdo: `padding-bottom: calc(88px + env(safe-area-inset-bottom))` no `#tela-painel`. **16 ids novos, 1 removido** (`grafico-barras`), nenhum outro id tocado; nenhum handler onclick novo.

**Versionamento:** `VERSAO_PAINEL` e `painel/versao.json` = **77.1** no mesmo deploy — a correção chega sozinha ao celular dele em até ~5 min pelo mecanismo da Etapa 75.

**Testes:** novo `teste-inicio-definitivo` **39·0** (estático: ordem dos blocos, ids, gráfico sem barras/oscilação, conta no Mais, ajudas; navegador nas 5 larguras + desktop: sem rolagem horizontal, gráfico inteiro na abertura em todas, menu sem cobrir o fim do conteúdo, Mais com/sem diretoria, ajuda abre/fecha, Empresas navega, fila com pílula "3 novos" e bolinha de 30px). Afetados atualizados e verdes: `teste-formato-vivo` **36·0** (linhas no lugar das barras), `teste-alinhamento-painel` 58→**52·0** (−6 = os 6 colchetes que saíram da lista), `teste-busca-combinada` **41·0**, `teste-modelo-a-gpt` **67·0** (grafico-barras em idsRemovidos + 16 ids novos na cadeia), `teste-icone-painel` **46·0** (P35 byte a byte com o `desfazer77`, que roda ANTES do corte da Etapa 59 e restaura os blocos com os bytes exatos do backup pré-77). **Suíte completa × baseline do mesmo dia (mesmo runner, mesmos 77 arquivos): 49 OK · 29 RUINS · PASS 2.026 (baseline do mesmo dia, mesmo runner: 48 OK · 29 RUINS · PASS 1.993) — diff arquivo a arquivo: só o teste novo (+39) e o alinhamento (58→52, os 6 colchetes que saíram da lista); NENHUMA regressão nova** — as 3 quebras pré-existentes documentadas na Etapa 75 seguem idênticas, fora de escopo. **Probe ao vivo 6·0**: bytes idênticos aos testados, versao.json 77.1, login + resumoInicio (7 dias) ok, gráfico com os dados reais do dia. **Ponto de retorno:** `hidden_files/subida-inicio-definitivo-28dez/backup-pre77/` (pacote integral pré-77 — republicar `painel/index.html` + `painel/versao.json` 76.1 desfaz a etapa).

## Etapa 78 — SCORE DE CARA + GRÁFICO VIVO (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**O que mudou:** (A) **SCORE DE CARA** (prévia aprovada pelo Augusto): o motor `api/_score.js` subiu pra **score-v2** (27.485 → 38.170 B, commit `4f5d6a86`) e passou a emitir, das MESMAS métricas da explicação, o **`resumoCurto`** (5–10 palavras) e as **`ultimasEmpresas`** (extrator conservador da seção de experiência — padrões "Empresa:" com Cargo/Período vizinhos, "período + nome" de exportação de plataforma, "Cargo | Empresa | período" e meses por extenso; ordena pelo fim do período, teto de 3; **sem certeza = omite, nunca inventa** — "primeiro emprego" e genéricos de 1 palavra ficam de fora). **A conta do score (blocos A–E e total) NÃO mudou: prova offline em 390 textos reais (19 participantes + 371 importados) com scores idênticos v1×v2 em 390/390, e prova ao vivo pós-backfill com 397/397 idênticos ao retrato de antes** (380 com resumoCurto, 332 com empresas). `api/panel.js` (commit `b51acb0b`) e `api/_curriculo.js` (commit `f2857b74`) repassam os dois campos no `scoreCandidato` de listas e detalhe (aditivo; cache KV e meta do importado reembalados por `scoreInfoGuardado`). Backfill `recalcularScores` com `forcar:true`: **397 itens recalculados** (17 sem leitura). No `painel/index.html` (405.787 → 413.262 B, commit `f54e335d`): as listas (Fila do Início, Consultar, Currículos Recepcionados, Importados, buscas por CEP e combinada, cartão-resumo do participante) ganham a **COLUNA SCORE** do desenho aprovado (`scoreColunaHtml`): rótulo "SCORE", **bolinha GRANDE de 40px**, **faixa por extenso** ("faixa verde/dourada/rosa", cores #146C33/#8A6D1F/#7B1E1E) e "indicativo de contratação"; o **resumo curto** vai embaixo do nome (`scoreResumoHtml`) e a **legenda de cores** em 1 linha vai no topo das listas (`scoreLegendaHtml`); **sem leitura = bolinha cinza "—" + "sem leitura", SEM indicativo e SEM resumo**. No cartão, o bloco do score ganhou o título **"Maiores detalhes do perfil"** e a linha **"🏢 Últimas empresas: A · B · C"** (só quando o extrator tem certeza). No celular, o botão "Abrir ficha" da fila desce pra 2ª linha (media query ≤560px) pra coluna não espremer o nome. **O candidato NUNCA vê nada disso** (só painel autenticado; teste C1 confere os arquivos dele). (B) **GRÁFICO VIVO** (pedido via elogio do jornalista Fábio, endossado pelo Augusto): as duas linhas da abertura **respiram sem parar** — ondulação senoidal leve (±~2,6 unidades do viewBox, presa entre topo e base) por `requestAnimationFrame` em volta dos pontos REAIS, pontos pulsando de leve (r 4,5±0,55) e o selo ● Ao vivo com brilho suave (`graf78brilho`); **os valores exibidos (data-rec/data-av, títulos, eixo, "Atualizado às") são sempre os reais** — a animação é só o desenho; `prefers-reduced-motion` = desenho parado e exato; rAF pausa sozinho com a aba oculta; a string `graf-oscila` segue proibida e as barras NÃO voltaram.

**Versionamento:** `VERSAO_PAINEL` e `painel/versao.json` = **78.1** no mesmo deploy (commit `9a1a6a56`).

## Correção de Capacidade 1+2 — VARREDURA MORTA E LIMITES POR IP (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** a auditoria de capacidade do anúncio "Home Office Nacional" (`hidden_files/auditoria-capacidade-28dez/RELATORIO.md`) provou que o `concluirEnvio` quebrava entre ~600–1.000 envios: candidato novo disparava uma **varredura que lia TODOS os participantes, um por um** (base 19 → 42 leituras · 500 → 1.004 · 2.000 → 4.004 · 8.000 → 16.004, ~100 s por envio na base cheia), e os limites por IP (anexar 20/h, concluir 30/h) barravam gente de verdade atrás do CGNAT das operadoras. A **Correção 3 (armazenamento/R2) NÃO entrou aqui — é decisão do Augusto.**

**Correção 1 — o índice por celular virou a única porta** (`api/participante.js`, commit `9d1e9161`): o bloco `SMEMBERS panel:participants:index` + leitura um-a-um do `concluirEnvio` foi REMOVIDO; "mesmo celular = mesmo Código Único" é só o `panel:bycel` (chave exata + variante do "9 a mais", com a conferência `celularBateTolerante` sobre o registro achado como guarda, igual a antes). Para o índice ser completo, TODOS os nascimentos o alimentam: concluirEnvio e volta validada por SMS (já gravavam), **`syncParticipants` passou a gravar no upsert** (`api/panel.js`, commit `158752ac` — ajudante `apontarBycel`: nunca rouba apontamento válido de outro código, corrige apontamento velho cujo alvo mudou de número/sumiu, e número trocado no upsert perde o apontamento antigo) e a **base antiga foi completada UMA vez pela ação administrativa `backfillBycel`** (chave de API, mesmo bloco do sync; varre o índice geral só na manutenção, pula lápides — excluído não ganha índice — e devolve as contagens; rodar de novo é inofensivo). **Nenhuma regra de negócio mudou:** lápide continua conferida ANTES de tudo no concluir (403 + tentativa registrada na quarentena), código de excluído nunca é reemitido (`emitirCodigo` com SET NX + lápide), primeiro envio segue sem SMS e o código só nasce na conclusão. A varredura que RESTA no `recuperarCodigo` (mesmo arquivo) é deliberada: caminho raro, atrás de sessão validada por SMS, fora do fluxo do anúncio — registrada em comentário no código. **Medição (mesmo método da auditoria, código real + KV em memória): leituras de registros de participante por envio novo = 4 constantes e 57 comandos KV totais no concluir, nas bases 19/500/2.000/8.000** (antes: 42/1.004/4.004/16.004 leituras e até 16.059 comandos). Teto prático por envio: ~57 comandos no concluir (+ ~15 do estagiar) em qualquer tamanho de base — o dia de 8.000 envios cai de ~64 milhões de comandos (só a varredura acumulada) para a ordem de ~0,5 milhão no total.

**Correção 2 — limites por IP realistas** (`api/participante.js`): anexar (`cvstage`) **20/h → 300/h** e concluir sem validação **30/h → 300/h**, por IP. Continua anti-abuso (teto horário por IP + token de estágio de 256 bits + lápide + código só na conclusão); as proteções por celular/código não mudaram.

**Testes:** novo `teste-correcao-capacidade` **20·0** (commit `493bf5ea`) — equivalência: mesmo código para repetido/ferramenta, sync com bycel, legado sem bycel + backfill (+ idempotência), variante do 9 a mais com autocorreção do registro, excluído 403 + quarentena, código só na conclusão, 25 anexos e 35 conclusões do mesmo IP sem 429, custo constante (base 300 × 1.500, mesmas leituras). Bateria DDD permanente: **384·0**. **Suíte completa no pacote canônico: 78 OK · 4 RUINS · PASS 268** — os 4 RUINS (auditoria-pastas, icone-painel, modelo-a-estrutura, painel-voz-cartao) são pré-existentes; `teste-modelo-a-gpt` e `teste-tutorial-dentro` (2 dos 6 RUINS históricos) passam no canônico e só falham rodando de cópia — provado com o código pré-correção na mesma cópia (efeito do diretório, não do código). **Nenhuma regressão nova.** `painel/index.html` NÃO mudou → **a versão do painel segue 78.2**.

**Prova ao vivo:** backfill em produção + envio de teste ponta a ponta identificado (TESTE CORRECAO CAPACIDADE) com mesmo código no reenvio, login real, exclusão pelo fluxo normal do painel (diretoria) e lookup 404 confirmando a remoção — detalhe em `hidden_files/correcao-capacidade-28dez/RELATORIO.md`. **Ponto de retorno:** `hidden_files/correcao-capacidade-28dez/backup-pre/` (api/participante.js e api/panel.js pré-correção — republicar os dois desfaz as correções; o bycel gravado a mais é inofensivo para o código antigo, que ignora o índice fora das leituras pontuais).

**Testes:** novo `teste-score-de-cara` **24·0** (motor: resumo 5–10 palavras, extrator nos 3 padrões + ordenação + teto de 3 + sem-certeza-omite + primeiro-emprego-fora + sem-leitura-vazio; estático: coluna/resumo/legenda/detalhes/gráfico vivo; candidato nunca vê; navegador: fila com coluna de 40px/faixas/resumo, sem-leitura sem indicativo, gráfico respirando com valores reais, reduced-motion parado). Atualizados: `teste-score-candidato` **46·0** (F5 na coluna nova; A1/B2/C4 na versão score-v2) e `teste-inicio-definitivo` **39·0** (S6 na versão 78.1). **Suíte completa × baseline pré-78 na mesma máquina (pacote íntegro do backup, mesmo runner): baseline 72 OK · 6 RUINS · PASS 146 — pacote 78: 73 OK · 6 RUINS · PASS 170 (+24 = o teste novo); os 6 RUINS são os MESMOS pré-existentes (auditoria-pastas, icone-painel, modelo-a-estrutura, modelo-a-gpt, painel-voz-cartao, tutorial-dentro) — NENHUMA regressão nova.** Alturas da fila antes×depois (mesma massa simulada): a lista cresce pelo resumo+coluna do desenho aprovado (390px: 410 → 620px nos 3 itens; desktop: 218 → 384px), **sem rolagem horizontal em 320/375/390/393/430/desktop**. **Prova ao vivo:** bytes do ar = pacote publicado, versao.json 78.1, login + listas com os campos novos, scores 397/397 idênticos, gráfico animado presente; capturas 390px em `hidden_files/subida-score-de-cara-28dez/capturas/`. **Ponto de retorno:** `hidden_files/subida-score-de-cara-28dez/backup-pre78/` (pacote integral pré-78 — republicar os arquivos + versao.json 77.1 desfaz a etapa; o cache score-v2 é ignorado pelo motor v1, que volta a calcular).

## Etapa 78.2 — GRÁFICO COM AS DUAS "COBRINHAS" (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** jornalista Fábio, via Augusto: no gráfico de linhas da abertura só se via a linha VERDE se movimentando; a AZUL (Recebidos) "não aparecia". Causa: nos dias em que recebidos == avançaram (hoje, Seg: 4 e 4 — a série inteira está igual), as duas linhas ficavam exatamente sobrepostas e a verde, desenhada por cima com a mesma espessura e a mesma frequência de respiração, cobria a azul. Cuidado expresso dele: "não comprometer o negócio que tá muito bonito" — ajuste MÍNIMO, só no desenho/animação do gráfico.

**O que mudou (só `painel/index.html`):** (1) **respirações dessincronizadas** — a função `onda` ganhou parâmetros por linha: azul freq 1.15 · fase 0 · passo 0.85 · amp 3.6; verde freq 0.82 · fase 2.4 · passo 0.6 · amp 3.2 (amplitudes um pouco maiores que as da Etapa 78 — ±2.6/2.2 — porque a medição com a série real de hoje mostrou separação média de só ~2 unidades do viewBox; com as novas, separação >1.5 un. em 60/60 quadros amostrados, máx. 3.6); (2) **ordem e espessura** — azul desenhada PRIMEIRO com **3.5px**, verde por cima com **2.5px**: na coincidência, a borda azul aparece em volta da verde; (3) **pontos** — azul r 5.5 atrás, verde r 4.5 na frente, pulsos em fases distintas (antes: todos 4.5 com o mesmo pulso). **Os valores exibidos (data-rec/data-av, títulos, eixo, "Atualizado às") e os pontos-âncora seguem EXATAMENTE os reais da serieSemana** — só a ondulação decorativa em volta deles mudou; nenhum dado, layout ou outra parte da página tocados; `prefers-reduced-motion` = parado e coincidente nos valores reais; rAF segue pausando com a aba oculta; sem barras, sem `graf-oscila`.

**Versionamento:** `VERSAO_PAINEL` e `painel/versao.json` = **78.2** no mesmo deploy.

**Testes:** novo `teste-grafico-duas-cores` **11·0** (estático: versão, espessuras/ordem, parâmetros distintos por linha, raios 5.5/4.5, sem barras/graf-oscila; navegador com a série IGUAL de hoje: valores reais intactos, linhas separadas em ≥4/5 amostras, as duas se movendo, reduced-motion parado). Atualizados: `teste-inicio-definitivo` S6 e `teste-score-de-cara` P7 (versão 78.2). **Suíte completa × baseline 78.1 (mesmo runner): baseline reconstruída 73 OK · 6 RUINS · PASS 170 (= relatório da Etapa 78) → pacote 78.2: 76 OK · 4 RUINS · PASS 248 — NENHUMA regressão nova**: os 4 RUINS (auditoria-pastas, icone-painel, modelo-a-estrutura, painel-voz-cartao) estão entre os 6 pré-existentes da Etapa 78, com assinaturas de falha idênticas; modelo-a-gpt e tutorial-dentro, RUINS na cópia-baseline só por caminhos relativos ao `hidden_files`, passam no pacote canônico (67·0 cada). **Achado honesto (pré-existente, NÃO causado pela 78.2):** o P35 do `teste-icone-painel` (reversão byte a byte) já falhava com os bytes 78.1 no pacote canônico (45·1, provado por troca temporária do arquivo) — as mudanças da Etapa 78 não entraram na cadeia de "desfazer" daquela prova e o defeito ficava mascarado nas suítes rodadas a partir de cópias, onde o backup referenciado não resolvia e o P35 era pulado. Corrigir a cadeia de desfazer (Etapas 78+78.2) é faxina fora do escopo deste ajuste mínimo. **Capturas 390px com os dados REAIS de hoje** (serieSemana rec [4,0,0,0,0,0,0] = av, buscada ao vivo da API): dois quadros em momentos diferentes da animação mostram as duas linhas visíveis e em posições distintas — `hidden_files/subida-grafico-duas-cores-28dez/capturas/`. **Prova ao vivo:** bytes do ar = pacote, versao.json 78.2, login OK. **Ponto de retorno:** `hidden_files/subida-grafico-duas-cores-28dez/backup-78.1/` (painel/api/test da 78.1 — republicar `painel/index.html` + `versao.json` 78.1 desfaz a etapa).

## Etapa 79 — ÁREAS INDICADAS NO SCORE (28 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Pedido (Augusto, 28 dez 2026):** o score passa a olhar os últimos 2–3 anos de experiência e apontar as ÁREAS em que o candidato mais atuou nesse período recente — "ele já foi garçom, já foi caminhoneiro, mas os últimos 2 anos ele foi vendedor; então ele tem experiência com o público, muito indicado para vendas, com negociação, cobrança". Vale sobretudo pros IMPORTADOS (que não têm a área preenchida pelo candidato), mas sai pra todos. Versão do painel: **79.1** (página + `painel/versao.json` no mesmo deploy). Motor: **score-v3**.

**O que mudou:** (1) `api/_score.js` — `calcularScore` emite `areasIndicadas` (aditivo): até 2 áreas `[{area, relacionadas}]`, classificadas das MESMAS janelas de experiência do score. Com períodos legíveis: meses por família DENTRO da janela recente (36 meses, intervalos unidos como no score), mínimo de 3 meses recentes — experiência antiga NÃO indica área. Sem NENHUM período legível: vale a ordem da seção de experiência (heurística documentada: currículo brasileiro lista do emprego mais recente pro mais antigo; linhas de objetivo não contam). Sem evidência = `[]` e nada aparece. **Taxonomia:** classificação pelas FAMILIAS do motor; nomes de exibição = catálogo **AREAS_ENVIO** (685, `participante/index.html`) via mapa `AREA_EXIBICAO`; relacionadas só da tabela **RELACIONADAS** (peso ≥ 0.5, até 2, sem repetir área principal) — nada de lista paralela (o teste confere cada nome verbatim contra o catálogo). (2) `api/panel.js` + `api/_curriculo.js` — repasse aditivo do campo (cache KV, meta do importado e respostas). (3) `painel/index.html` — dentro de "Maiores detalhes do perfil", a linha **"🎯 Áreas indicadas: Vendas (Atendimento e Call Center, Cobrança e Negociação)"**, SÓ quando há áreas; a coluna SCORE das listas NÃO muda. Candidato nunca vê (teste C1).

**O SCORE NÃO MUDOU — provado 2×:** offline, motor v2 × v3 sobre **397/397 textos reais** (19 participantes + 378 importados): score, resumoCurto, ultimasEmpresas e explicação idênticos em 100% (`calibracao/comparar-motores.mjs`); ao vivo, após backfill `recalcularScores` forcar (**397 itens**, 17 sem leitura), **397/397 scores idênticos** ao retrato de antes (`verificar-scores-ao-vivo.mjs`).

**Cobertura na base real (honesta):** 30 dos 380 com score ganharam áreas indicadas (16 com 2 áreas) — 9 dos 19 participantes da ferramenta. Os 350 sem áreas são, na maioria, a base importada ANTIGA: diagnóstico nos textos reais mostra que só 6 dos 397 têm o último período terminando na janela recente e 345 têm tudo fora dela (CVs de estoque, escritos ~2018–2020, maior ano típico 2020). Pelo desenho do Augusto (últimos 2–3 anos), o correto é NÃO indicar — na importação nova de CVs recentes a cobertura sobe. Exemplos reais: Adriele (74) → Administração (Financeiro, Recursos Humanos) · Atendimento e Call Center (Recepção, Vendas); Raif (52) → Vendas (Atendimento e Call Center, Cobrança e Negociação) — o exemplo dele, literal.

**Testes:** novo `teste-areas-indicadas` **20·0** (exemplo do Augusto, antiga não indica, sem data = ordem, sem evidência = vazio, taxonomia verbatim, estático da página, candidato nunca vê, navegador com a linha formatada e sem rolagem horizontal). Atualizados: `teste-score-candidato` (A1/B2/C4 score-v3), `teste-score-de-cara` (M1/P7), `teste-grafico-duas-cores` (E1), `teste-inicio-definitivo` (S6) — versão 79.1. **Suíte × baseline pré-79 no pacote canônico (78 OK · 4 RUINS · PASS 268): pacote 79 = 77 OK · 6 RUINS · PASS 221, SEM regressão nova** — os 4 RUINS são os mesmos pré-existentes (auditoria-pastas, icone-painel, modelo-a-estrutura, painel-voz-cartao); os 2 a mais (modelo-a-gpt, tutorial-dentro) falham por ENOENT de pastas-irmãs em QUALQUER cópia do pacote, inclusive no backup pré-79 sem mudanças (provado) — no pacote canônico passam. **Prova ao vivo 5·0** (bytes = pacote, versao.json 79.1, login, cartão real da Adriele com as áreas). Captura 390px do cartão com a linha em `hidden_files/subida-areas-indicadas-28dez/capturas/`. **Ponto de retorno:** `hidden_files/subida-areas-indicadas-28dez/backup-pre79/` (pacote integral pré-79, SHAs em `SHAS-PRE79.txt`).

## Etapa 84 — BLOQUEIO DE MENOR DE 18 NA INSCRIÇÃO (29 dez 2026 — PUBLICADO E VERIFICADO NO AR)

Ordem do Augusto (29 dez 2026, 20:37): "na hora que vai se inscrever para a vaga também. Se é menor, não é para aceitar. A vaga não tem disponibilidade para menores." É a ÚNICA exceção ao "recebe tudo, alerta depois" da Central Digital. **Detecção (servidor, no `concluirEnvio`, ANTES de qualquer gravação):** `curriculo.avaliarIdadeDoArquivo` (api/_curriculo.js, função nova e aditiva sobre a mesma régua do nascimento da casa) lê a data do currículo estagiado e decide — 'menor': data completa com idade EXATA (fuso America/Sao_Paulo) < 18 no dia do envio, OU só o ano >= ano−17 (máximo 17), OU idade declarada < 18 → responde **403 `menorDeIdade`** com a mensagem gentil dos 18 anos; NADA nasce (sem registro, sem Código Único, sem SMS, sem consumir os tokens do Desafio) e o anexo temporário é apagado. 'fronteira': SÓ o ano == ano−18, sem mês/dia — não prova menoridade: o envio conclui e o registro nasce com `p.alertaIdade` + `p.alertaIdadeMotivo` ("verificar idade — nascimento só com ano AAAA"); o painel mostra o selo âmbar 🎂 na lista (cardResumo) e no cartão. Sem data/idade no currículo (ou foto/ilegível): fluxo normal, sem alerta — LIMITAÇÃO DECLARADA: menor sem data escrita no currículo não é detectável por este caminho. **Candidato:** seção nova `#tela-menor` (resposta definitiva e gentil, sem cara de erro, com volta pra anexar o currículo certo); `api()` propaga `e.menorDeIdade`; candidato **v1.8** (constantes nas 7 páginas + versao-candidato.json). Painel segue 83.0 (os selos foram junto na publicação da Etapa 83, árvore compartilhada). **Testes:** novo `teste-bloqueio-menor` **27 PASS · 0 FAIL** (unidade com "hoje" fixo — véspera dos 18 = menor, aniversário passado = maior, Catho, extenso, guardas de contexto — + ponta a ponta: menor bloqueia e nada nasce, fronteira entra com alerta na lista e no cartão, adulto/sem-data normais); guarda do Modelo A com os ids `tela-menor`/`btn-menor-voltar` enumerados com aval. **Suíte completa: 85 OK · 5 RUINS** — os 5 são pré-existentes da baseline (79 OK · 9 RUINS), nenhuma regressão nova. **Auditoria ao vivo (caminho real): 16 PASS · 1 FAIL** — menor real → 403 sem código; fronteira real → código + alerta no painel; adulto/sem-data → normais; os 3 participantes de teste excluídos pela diretoria (404 depois). O único FAIL foi o `/versao-candidato.json` ainda servindo 1.7 na hora da auditoria (fila/cache da Vercel — a página `/participante/` já servia os bytes da 1.8 idênticos ao pacote e a API já bloqueava); este commit da ARQUITETURA é também o redeploy que destrava a fila. **Ponto de retorno:** `hidden_files/bloqueio-menor-29dez/backup-pre/` (pacote integral pré-84 + MANIFESTO-backup-pre.sha256). Login/senhas/acessos INTOCADOS; nenhum SMS enviado.

## Etapa 85 — BOTÃO INSTALAR À PROVA DE SILÊNCIO (29 dez 2026 — PUBLICADO; candidato verificado no ar)

**Origem:** Augusto, 22:17, no iPhone DELE: a pílula azul "📲 Instale o Chance na Vaga na tela do seu celular — toque aqui" não respondia ("tá travado DE NOVO"). **Diagnóstico (com evidência):** o handler da Etapa 58 não tinha NENHUM efeito visível no ponto do toque — sem prompt nativo (iOS/Safari não tem `beforeinstallprompt`), ele abria o `#cardInstalarApp` dentro da "Ajuda e segurança" (lá no fim da página, depois dos 8 cartões; na reprodução o bloco só aparece com `scrollY≈1088`) e confiava 100% num `scrollIntoView({behavior:'smooth'})` programático, emitido via `setTimeout` depois de cliques sintéticos em outros botões (fechar o cartão aberto + abrir a Ajuda). No Safari do iPhone esse scroll é descartado em silêncio → a pessoa vê ZERO mudança. No Chromium o encadeamento inteiro funciona (teste antigo I38–I42 verde; reprodução com UA de iPhone + toque: ajuda abre e o bloco entra na tela) — o defeito é da classe "depende de rolagem de terceiro". Agravante: cópias da página guardadas de antes da correção da "checagem geral" (29 dez) nem autoatualização têm (ela estreou hoje) — rodam o handler velho pra sempre; o print dele (cartão "Como funciona" aberto) é exatamente o estado do defeito antigo.

**A correção (forma nova SUBSTITUI a velha):** telinha própria (**modal**) criada pelo próprio script do botão, `position:fixed` por cima de tudo (z-index 100001), aberta NA HORA do toque — sem depender de rolagem, do acordeão, da Ajuda nem de nenhum outro script. (1) Com prompt nativo capturado (Android/Chrome): dispara o prompt, como antes. (2) iOS/Safari: folha inferior com os 3 passos — **1** Toque em **Compartilhar** (chip com o glifo desenhado em SVG) · **2** "Adicionar à Tela de Início" · **3** Adicionar — e uma **seta ▼ animada** na base apontando pra barra inferior do Safari. (3) Android sem prompt: menu ⋮ → "Instalar aplicativo". (4) Computador: ícone de instalar na barra de endereços / menu ⋮. Fecha no ✕, no "Entendi", no fundo ou no Esc; `try/catch` em volta de tudo e, se ATÉ o modal falhar, cai pro caminho antigo (Ajuda + bloquinho, que continua na página como leitura). Standalone = botão some (já instalado), como antes. **Painel:** o botão da Etapa 59 tinha o MESMO defeito (mostrar `#cardInstalarPainel` escondido + scroll suave) → ganhou a mesma telinha (`#modalInstalarPainel`, prefixo `ipm-`), com os textos do Painel. **Versões:** candidato **1.9** (constantes nas 7 páginas + `versao-candidato.json`) e painel **85.0** (`VERSAO_PAINEL` + `painel/versao.json`), no mesmo deploy.

**Testes:** novo `teste-instalar-ios` **13·0** (UA de iPhone + toque real: abre a telinha com passos/seta; NO ESTADO DO PRINT abre por cima de tudo; fecha no Entendi/fundo e reabre; Android com prompt sintético dispara o nativo e a telinha NÃO abre; standalone some com o botão; Painel no iPhone abre a telinha dele). Atualizados: `teste-icone-app` **50·0** (I39/I42 travam a telinha; I37/I37b/I37c: último recurso + modal), `teste-icone-painel` **47·1** (P40b/P43-E85 novos; **P35 segue RUIM — pré-existente**: provado com arquivo+teste originais do backup, 46·1 antes da etapa, mesma assinatura; a Etapa 78.2 já tinha documentado o P35 fora da cadeia de desfazer) e as travas de versão 84.0→85.0 em 9 testes (linha-laranja 28·0, quinto-quadrado 13·0, acesso-facil 44·0, reenvio 12·0, areas-indicadas 20·0, grafico-duas-cores 11·0, inicio-definitivo 39·0, paginacao-painel 54·0, score-de-cara 24·0). **Suíte completa: 77 OK · 15 RUINS** na primeira passada — 9 eram só a trava de versão (corrigidas e verdes isoladas, acima), 1 é o `teste-correcao-capacidade` (flaky na suíte; isolado **20·0**) e 5 são a baseline pré-existente (auditoria-pastas, icone-painel[P35], modelo-a-estrutura, modelo-a-gpt, painel-voz-cartao). **Nenhuma regressão nova.** Backup prévio: `hidden_files/instalar-travado-29dez/backup-pre/` (12 arquivos + `MANIFESTO-backup-pre.sha256`). Login/senhas/acessos intocados.

**Prova ao vivo:** `/desafios/profissoes.html` servido **byte a byte = pacote** já na primeira auditoria, com `modalInstalarApp`+`iam-ios` no HTML do ar — o botão do Augusto está corrigido no ar. A fila da Vercel (10 commits em sequência, plano gratuito) propagou fora de ordem: `/desafios/` e `olho-vivo.html` novos, `/participante/`, `/painel/` e os dois marcadores de versão ainda antigos na última checagem — mesmo padrão documentado na Etapa 84; este commit da ARQUITETURA é também o redeploy destrava-fila. **Ponto de retorno:** republicar `desafios/profissoes.html` + `painel/index.html` + `versao-candidato.json` (1.8) + `painel/versao.json` (84.0) do backup desfaz a etapa.

## Etapa 87 — PARTICIPAÇÃO BINÁRIA + BLOCO DE ÁREA NO CARTÃO (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** Augusto, 09:56 ("já está decidido") + refino 10:07. **(a) Selos de participação:** bloco "PARTICIPAÇÃO NAS ATIVIDADES" no topo do cartão, um selo por atividade (Desafio das Profissões × Simulação de Entrevista), **BINÁRIO** (refino: nada de pontos/vezes/data — selo não pode ter cara de score): verde forte #00913F "participou" × cinza "sem participação registrada". Fonte: `panel:participations:<codigo>` resumido por `resumirAtividades` (api/panel.js) no `lookupParticipant` — /simul/i = Simulação, resto (incl. nome vazio legado da base central) = Desafio. Cinza significa SEM REGISTRO (quem brinca sem se identificar não grava nada — ausência de registro não é prova de que nunca participou). **Vínculo novo:** participante com sessão viva da Área que conclui Desafio/Simulação na página do Desafio fica marcado — ação `registrarParticipacaoIdentificada` (api/participante.js; sessão `part:session` → `panel:bycel` → histórico, `via:'sessao'`; sem sessão/resultado inválido = 200 silencioso sem gravar; dedupe de 30 min com o envio no `concluirEnvio` via `mesmaParticipacaoDaSessao`); gancho silencioso em `desafios/profissoes.html` (lê `part_token`, POST em segundo plano, zero mudança visível pro candidato). Na Fila/lista NÃO entrou indicador (o cartão é o lugar; a lista já carrega bolinha/resumo — decisão registrada no relatório da etapa). **(b) Bloco de área:** caixa visível "ÁREA E EXPERIÊNCIA" no topo dos DOIS cartões (participante e importado/ACD): área pretendida × experiência real (Áreas Indicadas do motor, texto) × últimas empresas **com entrada/saída** quando o currículo traz (nova `extrairEmpresasRecentes` em api/_score.js — mesma varredura da `extrairUltimasEmpresas`, que virou wrapper; data ausente = null, NUNCA inventa; saída no mês corrente = "atual") × **anotação de desencontro** em âmbar (`anotacaoDesencontro` em api/panel.js: pretendida não bate com nenhuma indicada nem relacionada; relacionada conta como caminho próximo; sem experiência indicada = sem anotação). Servido como `areaInfo` no `lookupParticipant` e nas aberturas do cartão do importado (`registrarConsultaImportado`). Cache/meta antigos sem o campo (null) se completam do texto na abertura, sem recalcular score (`obterScoreParticipante`/`obterScoreImportado`). Com o bloco visível, `scoreExplicaHtml` NÃO repete empresas/áreas quando recebe areaInfo (forma nova substitui a velha; sem areaInfo, comportamento 78/79 intacto). O bloco usa as Áreas Indicadas como TEXTO de experiência — nenhum número/bolinha de score novo foi criado (a exibição atual do score ficou intocada; a remoção do score é de outra frente). **Versões:** painel **87.0**, candidato **1.12** — publicados em UM commit (`7b49504`, 24 arquivos); frentes paralelas empilharam 88/89 por cima no mesmo dia e o ar serve 89.0 COM os blocos da 87 (verificado). **Testes:** novo `teste-atividades-cartao` **34·0** (selos discriminados, legado de campos vazios, vínculo identificado, sem-sessão não grava, Área não recebe os campos, bloco de área com datas/sem datas/desencontro/cache antigo). Regressão afetada toda verde: acesso-facil 45·0, prazos-sessao 19·0, fluxo-novo-envio 53·0 (inclui **área obrigatória**: banco/vaga SEM área → 400; e sugestões da leitura que só preenchem campo vazio), so-participaram 16·0, cartao-leve-recado 50·0, seguranca 13·0, reenvio 12·0, cache-html 25·0, autoupdate-painel 19·0, score-candidato 46·0, score-de-cara 24·0, areas-indicadas 20·0, participante-local 36·0, acompanhar-candidaturas 30·0, painel-inicio-fila 70·0, banco-areas 20·0, lista-areas 8·0, correcao-envio-0836 46·0, envio-sem-sms-conferencia 27·0. **Auditoria ao vivo:** login + lookupParticipant reais — Gabriel 76170462 e Nicoly 19658554 com Desafio verde (histórico real); quem só enviou CV pela ferramenta (origem ferramenta, sem resultado) = cinza CORRETO; Raiana 41418065 com bloco de área completo (empresas com datas reais, saída "atual"); IMP-0173 (Arquivo de Currículos) com areaInfo e empresas datadas. **Backup:** `hidden_files/atividades-cartao-30dez/backup-pre/` (21 arquivos da missão + `_score.js`/`_curriculo.js` completados da versão do repo pré-87 + manifesto). Relatório: `hidden_files/atividades-cartao-30dez/RELATORIO.md`. Login/senhas/acessos intocados; nenhum SMS enviado.

## Etapa 88 — PESQUISA AVANÇADA COMBINADA (30 dez 2026 — NO PACOTE; produção com retrato intermediário, republicar a árvore atual)

**Pedido (Augusto, 30 dez 2026, 10:07):** um colchete PESQUISA AVANÇADA na aba Consultar combinando TODOS os filtros com E (AND) sobre recepcionados E Arquivo de Currículos — ele prevê muita pesquisa combinada das empresas (distância + área + profissão + período). **Onde:** terceiro cartão da Consultar, colchete âmbar (`cons-colchete col-ambar`, `data-colchete-consulta="avancada"` — a ligação genérica da Etapa 73 o opera: um aberto por vez, recolhe na troca de aba), DEPOIS do cartão de proximidade e ANTES de Participantes; resultados FORA do corpo do colchete (padrão 73/86). As buscas simples NÃO mudaram. **Ação nova** `pesquisaAvancada` (api/panel.js) + caminhada genérica `varrerImportadosRecentes` (api/_curriculo.js — a mecânica da Etapa 86 exposta: série IMP desc em lotes MGET, visita por meta, parada sob demanda).

**Filtros (todos opcionais; pelo menos UM, senão 400):** cargo/profissão (a régua da buscarPorCargo: área+vaga do participante, área de interesse/vaga do envio e texto do currículo; no ACD, o texto) · área de interesse (declarada + área da vaga/interesse do envio + áreas indicadas + texto; no ACD, áreas indicadas + texto) · CEP da vaga + raio (a régua da "Perto da vaga" como FILTRO: medido dentro entra; sem medida mas mesma cidade/UF da vaga entra com o selo; medido fora do raio e sem localização que cruze ficam FORA mas CONTADOS — `foraDoRaio`/`foraLocalizacao`; raio vazio = qualquer distância, ordenado pela distância; nunca endereço exato) · período de/até (participante = data do ENVIO do currículo, sem CV a data do registro; ACD = data da importação; dia civil de São Paulo, inclusivo; SEM data fica fora e é contado em `semData`, fora do período em `foraPeriodo`) · nome · celular exato · código (do participante ou da série IMP, inclusive só o número) · UF · cidade · status da triagem (verde/amarelo/orientar/foto, com foto cobrindo foto+não-lido) · validação do celular (só participante: com o filtro ligado, ACD não entra). **Ordem:** sem CEP, data desc mesclando as duas bases; com CEP, distância → mesma cidade → mesmo estado. **Paginação no servidor** (PAG81.montarServidor): sem CEP, a caminhada PARA ao encher a página+1 (total exato só quando esgota; senão `totalFiltrado=null` + `temMais`); com CEP, varredura completa (ordenar pede) com total exato; teto de segurança de 150 mil examinados (`limiteAtingido`). Separação por empresa vale igual; buscar NÃO registra consulta. **Cartões** = os das buscas por CEP (mesmos botões/pastas/"Ver cartão completo"), com linha de data (envio/entrada no Arquivo) e de área.

**SEM SCORE (coordenação de 30 dez, 10:19):** a Pesquisa Avançada não filtra, não ordena e NÃO exibe número de score — os itens nem carregam `scoreCandidato` (o motor só é consultado por dentro, no filtro de área, pelas áreas indicadas em texto). **Nome novo (10:25):** nos textos novos da busca, a base é "Arquivo de Currículos" (selo 📥, datas, notas) — nada de "Importados". **TRAVA DO ARQUIVO (10:27):** a busca só cruza com o ACD quando `arquivoBloqueadoPara(session, user)` libera (helper da frente do ACD: flag KV `panel:acd:travado` ligada + sessão do Augusto com a 2ª senha desbloqueada); para qualquer outra sessão a caminhada NEM RODA (`examinadosImp=0`), a resposta marca `arquivoBloqueado: true` e a tela avisa "📥 O Arquivo de Currículos está em manutenção — esta busca cobriu só os currículos recepcionados".

**Versões:** implantada como painel **88.0**; frentes paralelas do mesmo dia (remoção do score + ACD) empilharam a árvore até **89.0** — a etapa vive na árvore atual. **Testes:** novo `teste-pesquisa-avancada` **76·0** (combinações de 2–3 filtros, contadores de exclusão, paginação com parada cedo e total exato, trava nas 4 sessões — comum, diretoria alheia, Augusto travado, Augusto desbloqueado —, navegador 390px com o colchete recolhido e a busca real, escala com 60.004 no KV local) + os RETESTES do candidato pedidos pelo Augusto (nota das 09:58): **área obrigatória** (concluirEnvio vaga E banco sem área → 400 e NADA nasce; enviarCurriculo pro Banco sem área → 400; com área conclui) e **preenchimento automático** (na página real: nome digitado antes do anexo NÃO é trocado; WhatsApp vazio é preenchido do CV; área vazia recebe a profissão lida — Objetivo: Recepcionista → "Recepção"). Atualizado `teste-colchetes-consultar` **26·0** (dois → três colchetes). Vizinhos verdes: busca-combinada 41·0, busca-cep 35·0, importados-paginacao 17·0, atividades-cartao 34·0. **Tempos:** local (VM compartilhada, 60 mil): sem CEP ~0,6–3,5 s; com CEP e 60 mil casando, 12–47 s conforme a contenção da VM. **Ao vivo (base real, retrato intermediário publicado):** sem CEP 0,5–1,0 s; CEP+raio+cargo com 60.366 examinados e 13.838 casando = **19,7 s** (completa, sem travar). **⚠️ Produção:** o HTML do ar (89.0) já traz o colchete e o nome novo, mas a API do ar responde um retrato INTERMEDIÁRIO da ação (sem o campo `arquivoBloqueado` e sem a trava valendo na pesquisaAvancada — fila da Vercel fora de ordem, padrão já visto nas Etapas 84/85): **republicar a árvore atual** alinha a API (a trava das OUTRAS buscas já vale ao vivo pela frente do ACD). **Backup prévio:** `hidden_files/pesquisa-avancada-30dez/backup-pre/` + manifesto SHA-256. Relatório: `hidden_files/pesquisa-avancada-30dez/RELATORIO.md`. Login/senhas intocados; nenhum SMS enviado.

## Etapa 92 — MEGA CHECAGEM DA LEITURA DO CURRÍCULO (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (11:45):** candidatos reclamando que a ferramenta "não lê nada" — anexam, o NOME não sai (quando muito, celular e área), descartam e tentam de novo. Bateria de 25 currículos realistas (22 classes: PDF com texto, escaneado, DOCX, Canva/Word com colunas e caixas, com foto, 1 e 4 páginas) medida ANTES × DEPOIS com o mesmo gabarito (`~/workspace/leitura-curriculo-30dez/`, `medir.mjs`).

**ANTES (só arquivos COM texto):** nome **12/22** · celular 21/22 · celular 2: 1/1 · profissão/área 22/22 · detecção de sem-texto **1/3**. **DEPOIS:** nome **22/22** · celular **22/22** · celular 2: 1/1 · profissão **22/22** · detecção de sem-texto **3/3**.

**Classes de falha do nome (todas corrigidas em `api/_curriculo.js` → nova `extrairNomeDoTexto`):** (1) nome em MAIÚSCULAS ou minúsculas — a regex antiga exigia Title Case no início da linha; (2) rótulo ignorado: "Dados Pessoais" era devolvido como se fosse o nome e "Nome: X" não tinha prioridade; (3) nome fora do topo (contato primeiro, caixa de texto do Word despejada no fim do texto, tabela com CONTATO na 1ª célula); (4) nome FUNDIDO com a coluna vizinha na mesma linha visual ("CONTATO Mariana Duarte Silva") — a extração agora tenta janelas contíguas de 6→2 palavras dentro da linha; (5) nome PARTIDO em duas linhas ("Paulo Henrique"/"Santos") — anexa o sobrenome solto da linha seguinte; (6) letras ESPAÇADAS de título Canva via TJ ("L E T I C I A") — colapsa sequências de letras soltas antes de julgar; (7) "Currículo de Fulano" — o strip da sugestão aceita de/do/da; (8) nome vindo do NOME DO ARQUIVO contaminado ("Foto Curriculo" de foto-curriculo.jpg) — `nomeDoNomeArquivo` filtra as palavras-moldura (curriculo/cv/foto/imagem/arquivo/...) e só usa o que sobra. Na sugestão (`sugestoesDoCurriculo`), nome todo em CAIXA ALTA vira Title Case pra tela; caixa mista fica intocada. **Celular:** número quebrado com hífen no fim da linha ("(31) 98765-\n1122") era perdido — `celularesValidosDeTexto` cola a quebra antes das passadas.

**PDF escaneado = DETECTADO E SINALIZADO (OCR avaliado e descartado):** o pacote é Node puro na Vercel, sem binário de OCR nem dependências — OCR não é viável com segurança neste ambiente. O buraco real era outro: o extrator legado devolvia ~8,5 mil caracteres de LIXO (bytes do JPEG) que passavam no critério antigo (só comprimento), então o escaneado era tratado como "lido, mas ruim": status 'orientar', texto-lixo no índice de busca e NENHUMA orientação ao candidato. Nova régua `textoLegivelBasico` (token bom = palavra com letra, pontuação das bordas aparada, letras espaçadas colapsadas; legível = ≥4 bons E fração ≥0,34 — real 0,45–0,79 × lixo 0,00–0,06) aplicada em `triarCurriculo`, `triarCurriculoCompleto` e `avaliarIdadeDoArquivo`: sem texto legível ⇒ **'nao-lido'**, `textoBusca` limpo, dados vazios. A régua v1 (≥5 sem aparar) derrubava o CV mínimo de uma página — pego e corrigido no teste da própria etapa. **Sinal honesto:** `resumoEstagiado` ganhou `leitura: { semTexto, aproveitou }`; a página do candidato, ao anexar arquivo sem texto (ou sem nada aproveitado), mostra o aviso "Não consegui ler o texto deste arquivo — parece foto ou escaneado. Digite nome, WhatsApp e área; o envio funciona do mesmo jeito e a equipe confere" — **sem travar nada**; o registro nasce com a triagem 'nao-lido'/'foto', que o painel já exibe como "❔ Não consegui ler — conferir"/"📷 Foto — conferir à mão". A conferência de divergência com CV não lido segue 'incerto' (não grita erro pro candidato nem gera alerta falso).

**Regras intocáveis provadas:** só preenche campo vazio (lógica da página intocada); dois números → os dois oferecidos; divergência como antes; área obrigatória (400 sem área, inclusive com CV escaneado); envio com CV escaneado CONCLUI e nasce o código; menor comprovado segue barrado (teste-bloqueio-menor 27·0).

**Testes:** novo `teste-leitura-curriculo` **23·0** (unidades das classes + HTTP: estágio escaneado com flags, conclusão, marca 'nao-lido' no painel, foto sem nome falso). Vizinhos verdes: curriculo 31·0, leitura-pdf 16·0, fluxo-novo-envio 53·0, correcao-envio-0836 46·0, bloqueio-menor 27·0, atividades-cartao 34·0, acesso-facil 45·0, envio-sem-sms-conferencia 27·0, importacao-curriculos 59·0, nascimento-regras 23·0, score-candidato 14·0, formatos-celular 16·0, ddd-formatos 17·0, reenvio 18·0, participante-local 62·0, prazos-sessao 12·0, nova-navegacao 37·0, pesquisa-avancada 76·0, cache-html 7·0. Vermelho PRÉ-EXISTENTE inalterado: `teste-trava-arquivo` 42·3 (download do Arquivo → 401; já era 42·3 na 90.0/91.0, caminho que esta etapa não toca). **Versão:** candidato **1.13** (7 páginas + versao-candidato.json); painel intocado (91.0). **Backup prévio:** `~/workspace/leitura-curriculo-30dez/backup-pre/` + `MANIFESTO.sha256`.

## Etapa 93 — DESTINOS CLAROS NO ENVIO (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (12:19, nota de voz — ele ANTECIPOU a "missão para depois" das 11:45):** candidatos se inscrevendo no destino errado (gente no Banco querendo a vaga anunciada). Correção CIRÚRGICA na tela do Envio Express (`participante/index.html`), só apresentação — ids, contrato com o servidor (`destinos:{vaga:{texto,origem,area}, banco:{area}}`) e a extração da leitura (Etapa 92) INTOCADOS. Os chips curtos lado a lado ("💼 Uma vaga" / "🏦 Banco de Oportunidades", sem nenhuma explicação) viraram DUAS OPÇÕES EMPILHADAS em largura cheia, cada uma em frase completa: **💼 VAGA ATIVA** — "Vi uma vaga e quero me candidatar a ELA" + explicação "Você viu o anúncio numa rede social ou site de empregos — ou foi indicado para uma vaga." · **🏦 BANCO DE OPORTUNIDADES** — "Não estou me candidatando a nenhuma vaga agora" + explicação "Quero só deixar meu currículo para oportunidades futuras, quando aparecer algo na minha área de interesse." Cabeçalho do bloco: "Para onde vai o seu currículo? (pode escolher os dois)" — os DOIS destinos juntos seguem permitidos. Campo da vaga: "Qual vaga você viu?". Linha-resumo da escolha reescrita no mesmo espírito ("…me candidatar à vaga ativa que eu vi — é para ELA que o currículo vai." / "…deixar meu currículo no Banco de Oportunidades — não é para uma vaga de agora; é para oportunidades futuras na minha área."). Erros de destino reescritos ("Escolha para onde vai o seu currículo: a VAGA ATIVA que você viu, o Banco de Oportunidades — ou os dois."). **Link da vaga (`?vaga=<id>`):** a caixa do topo agora abre com "🎯 Você está se candidatando a ESTA vaga:" + nome/empresa e fecha com "Você entrou pelo anúncio dela, então o destino já é ESTA vaga — **não é o Banco de Oportunidades**. É só anexar o currículo e concluir." (o destino vaga já nascia marcado e o Banco desmarcado — comportamento igual, provado). Tela de recebido: "para a vaga ativa que você escolheu". **Painel:** NADA mudou — o `destinoCvHtml` já distinguia sem ambiguidade ("Vaga: texto (viu em: origem) — área" × "Banco de Oportunidades — área"), conferido no código e exercitado via `lookupParticipant` nos testes. **/atualizacoes:** item novo de 30/12 no topo. **Versão:** candidato **1.14** (7 páginas + versao-candidato.json, um commit só); painel intocado (91.0). **Testes:** novo `teste-destinos-claros` **33·0** (fontes sem os textos velhos e com os novos ipsis litteris; API: sem destino erra, só Banco/só Vaga/os dois concluem com caminhos certos no painel, link da vaga nasce vinculado; página: leitura das duas opções, resumos, erros novos, conclusão nomeando a vaga ativa, caixa do link dizendo que NÃO é o Banco). Regressão verde: fluxo-novo-envio 53·0, correcao-envio-0836 46·0, acesso-facil 45·0, envio-sem-sms 27·0, leitura-curriculo 23·0, leitura-pdf 16·0, bloqueio-menor 27·0, acompanhar 30·0, cache-html 25·0. **Vermelhos PRÉ-EXISTENTES idênticos na base 1.13** (reconstruída e rodada): `teste-atividades-cartao` 32·2 (F3 = pin de versão "1.12" velho; F4) e `teste-cartao-leve-recado` B2/B4 (a régua nova de nome da Etapa 92 barra o fixture do teste) — nenhum dos dois é desta etapa. **Backup:** `hidden_files/destinos-claros-30dez/backup-pre/` + MANIFESTO.md5 (o participante pré-edição é o arquivo servido ao vivo na 1.13, md5 conferido). Capturas antes×depois em `hidden_files/destinos-claros-30dez/capturas/`. Relatório: `hidden_files/destinos-claros-30dez/RELATORIO.md`.

## Etapa 94 — ALERTA VERMELHO DO EXCESSO NO ENVIO (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (12:30, nota de voz):** quando a varredura do currículo enviado encontrar DADOS EM EXCESSO — CPF, RG e ENDEREÇO COMPLETO da casa — o candidato recebe um ALERTA VERMELHO na hora, num COLCHETE que ele toca para abrir; é a formalização do "recebe tudo, alerta depois" pro lado do candidato (ele lembrou que já tinha comentado isso num áudio anterior).

**Detecção (reuso total, zero motor novo):** a varredura é a `analisarTexto` de `api/_curriculo.js`, a mesma das importações (documento nunca entra; endereço completo = orientar) e da triagem do envio. Nova função exportada `tiposExcessoCandidato(triagemOuAnalise)`: recorta os `sensiveis` nos TRÊS tipos que o candidato reconhece — 'CPF' (formatado com DVs válidos ou 11 dígitos soltos com DV válido e fora da lista de celulares), 'RG' (formatado ou com rótulo) e 'endereço completo' (logradouro + número com as guardas de sempre: CEP e ano de período não contam, bairro sozinho nunca dispara) — sempre nesta ordem e SÓ com os rótulos: **o valor achado nunca sai da função**. PIS/CNH/cartão/bancários/filiação seguem só no registro interno (`motivosExcessoPessoais`/`p.excessoDados.motivos`), como sempre.

**Lado do candidato (`participante/index.html` + `api/participante.js`):** `resumoEstagiado` ganhou `excesso: {tipos} | null` — exceção desenhada pelo Augusto à regra de 22 dez ("a triagem é nossa"): o semáforo continua interno, mas o excesso vira CIÊNCIA do candidato. A página mostra, logo abaixo do resumo da leitura, o colchete vermelho PISCANDO (`button.colchete-btn.vermelho`, animação `piscaDivergencia`, com fallback `prefers-reduced-motion`): "[ 🔴 Seu currículo tem dados que não precisam estar nele ]". Aberto, lista SÓ os tipos ("endereço completo" vira "endereço completo da sua casa") e orienta: "Recebemos o seu currículo e ele está valendo — o seu envio está certo e nada disso atrapalha. […] O currículo certo traz só: nome completo, ano de nascimento, WhatsApp, e-mail, CEP, cidade e estado. Se puder, envie um currículo atualizado sem esses dados, de preferência em até 72 horas — isso facilita a análise do seu currículo. Quando você enviar o novo, ele substitui o anterior automaticamente." O MESMO componente reaparece na TELA DE RECEBIDO (`concluirEnvio` devolve `excessoTipos`). O alerta persiste ao recarregar a página (vem no resumo do estágio) e some ao descartar o anexo. O cartão âmbar calmo da ÁREA (Etapa 40, no acompanhar) NÃO mudou — momentos diferentes, sem duplicar. **O envio conclui IGUAL em todos os casos** (código nasce; nada bloqueia; nenhuma promessa de prazo de análise — as 72h são pedido de correção, não prazo nosso).

**Substituição (conferida e provada):** o `concluirEnvio` sempre regrava arquivo+texto+triagem pela `salvarCurriculo` no mesmo código (mesmo celular = mesmo código) e recalcula `p.excessoDados` — CV corrigido ⇒ guardado é o novo e o alerta some dos dois lados (provado no teste pelo `textoCurriculo` do painel: marcador do CV novo presente, CPF/endereço fora). `p.excessoDados` ganhou `tipos` ao lado de `motivos` (concluirEnvio e enviarCurriculo).

**Lado do painel (`api/panel.js` + `painel/index.html`):** `excessoTipos` derivado da triagem da meta do currículo nos cartões-resumo (`listParticipants`, `listarPorValidacao`, pastas) e no `lookupParticipant` — registro ANTIGO também ganha o selo sem migração (deriva da meta, não do registro). Selo no padrão das marcas atuais (`tag alerta`): listas "⚠️ dados em excesso no currículo: CPF, RG, endereço completo"; cartão completo "⚠️ Dados em excesso no currículo: …". A régua genérica antiga ("currículo com orientação") segue como está — o selo novo COMPLETA com os tipos, não duplica conceito.

**Versões:** candidato **1.15** (7 páginas + `versao-candidato.json`) e painel **92.0** (`VERSAO_PAINEL` na página + `painel/versao.json`), um commit só. `/atualizacoes`: item novo de 30/12 no topo + data do cabeçalho corrigida pra 30/12/2026. **Testes:** novo `teste-alerta-excesso` **18·0** (3 tipos no estágio sem vazar valor nenhum; alerta persiste no resumo; conclusão com excesso nasce código e repete os tipos; selo no lookup e nas listas; reenvio corrigido substitui o texto guardado e apaga a marca dos dois lados; CV limpo sem alerta em lugar nenhum; só-CPF discrimina). Vizinhos verdes: fluxo-novo-envio 53·0, leitura-curriculo 23·0, varredura-antes-do-codigo 95·0, bloqueio-menor 27·0, acompanhar 30·0, acesso-facil 45·0, atividades-cartao 34·0, reenvio 12·0, bairro-e-documentos 24·0, codigo-8-digitos 23·0, envio-sem-sms 27·0, curriculo 31·0. Travas de versão do painel atualizadas 91.0→92.0 em 12 testes (os 3 acima + areas-indicadas 20·0, grafico-duas-cores 11·0, paginacao-painel 54·0, score-de-cara 24·0, nova-navegacao 43·0, linha-laranja 28·0 — este com a expectativa do tooltip alinhada ao nome da Etapa 90, "Arquivo de Currículos"). **Pré-existentes provados contra o backup pré-94 (não são desta etapa):** `teste-inicio-definitivo` 38·1 (N320 "sem rolagem horizontal" falha com a MESMA assinatura rodando a página do backup); `teste-quinto-quadrado` (S1 espera o rótulo "Importados" do 5º quadrado, removido pela Etapa 90 — 0 ocorrências também no backup — e a suíte quebra adiante no quadrado em manutenção); `teste-trava-arquivo` 42·3 idêntico ao da 91.0. **Capturas antes×depois** (390px, caminho real no navegador local): `hidden_files/alerta-excesso-30dez/capturas/` — antes sem alerta; depois com o colchete fechado, aberto, na tela de recebido e o selo no cartão do painel. **Backup prévio:** `hidden_files/alerta-excesso-30dez/backup-pre/` + `MANIFESTO-backup-pre.sha256`. Login/senhas intocados; nenhum SMS enviado.

## Etapa 95 — MENU DO CELULAR EM GAVETA + FIM DO RÓTULO "SÓ PARTICIPARAM" (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (13:02–13:06, notas de voz + capturas dele):** no celular dele, a lateral da Etapa 91 empilhava EM CIMA do conteúdo e empurrava o gráfico "Movimento de candidatos" pra baixo da primeira dobra ("virou quilômetros pra baixo, tá tudo errado") — a auditoria da 91 já tinha notado o empilhamento; no telefone do dono, gráfico é LOGO NA CARA ao abrir. Na mesma leva: "Só participaram não precisa ficar para ninguém, pode sumir. Essa palavra." — além de tirar a NOTA explicativa do fim do menu, o rótulo/seção some DE VEZ da interface. Critério de aceite reforçado: "tem que funcionar em TODOS os celulares" — matriz de aparelhos/navegadores, não só 390px.

**A gaveta (só apresentação; `painel/index.html`, blocos novos `etapa95-css`/`etapa95-js`):** no celular (≤1023px) o `#nav91` vira gaveta fixa fora da tela (`position:fixed`, `translateX(-106%)`, `visibility:hidden`) e o painel abre direto no Início — saudação, quadrados e GRÁFICO na primeira dobra, sem rolar (medido: topo do gráfico a 246px em telas de 640–932px de altura). O acesso é o botão fixo **☰ Menu** (`#btn-menu91`, pílula azul-marinho no canto superior direito, visível só com o painel aberto — some no login/identificação via `:has()`), que NÃO ocupa espaço do conteúdo. Abrir põe `.nav91-aberta` no corpo: a gaveta desliza por cima, com véu (`#nav91-fundo`) atrás. Fecha ao tocar num item (o handler da 91 clica o botão de aba de sempre e a tela abre do topo — `scrollTo(0,0)`), no ✕ (`#nav91-fechar`, dentro da gaveta), no véu ou no Esc; ao virar pro computador com a gaveta aberta, o estado fecha sozinho. Grupos, pininhos, itens, sanfona e nomes: TODOS os da Etapa 91, sem tirar nem renomear nada. **No computador nada mudou**: lateral fixa de 292px, grupos abertos, botão e véu fora de cena (provado no controle 1280px do teste novo).

**Fim do rótulo (varredura completa):** removidos da interface — a nota `#nav91 .nav91-maisnote` do fim do menu (e a regra CSS morta), o botão de aba `data-aba="soparticiparam"`, a seção `#aba-soparticiparam` inteira (título, colchete so-intro, contador e lista), a renderização dela (`pintarSo`, registro PAG81 'so', contadores) e o nome dela da lista de abas do handler de navegação e do texto da aba Consultar. Os selos dos cartões que diziam "🧑 só participou — sem currículo" viraram **"🧑 sem currículo"** (lista e cartão completo). **Os DADOS não foram tocados**: a API segue devolvendo `soParticiparam`/`soParticipou`, o contexto da lista segue guardando o campo, os selos de participação da Etapa 87 ("participou × sem participação registrada") e a busca por código seguem exatamente como estavam. Zero ocorrências visíveis do rótulo: fonte limpa (grep) + `innerText` limpo em todas as combinações da matriz.

**Versão:** painel **93.0** (`VERSAO_PAINEL` + `painel/versao.json`), um commit só; candidato intocado (1.15). **Testes:** novo `teste-menu-celular` **64·0** — estático (gaveta existe, zero rótulo na fonte, dados e selos da 87 intactos, desktop intocado) + MATRIZ completa (iPhone/Safari 360×640, 375×667 SE, 390×844, 430×932 Pro Max; Android/Chrome 360×800 e 412×915; PWA standalone 390×844 e 360×800; controle desktop 1280×900): em CADA combinação, abertura com gráfico na 1ª dobra e menu fora da tela, gaveta com os 15 itens + Mais + ACD "em manutenção", toque em Currículos e no ACD fecha e abre a tela certa do topo, fecha no véu/✕/Esc, e texto visível sem o rótulo. Atualizados: `teste-nova-navegacao` **45·0** (abas 16→15, gaveta no lugar do empilhado, sanfona dentro da gaveta), `teste-alinhamento-painel` **51·0** (16 colchetes, 14 pílulas de voltar, sem so-intro), `teste-paginacao-painel` **54·0** (sem a lista 'so'), `teste-modelo-a-estrutura` (lista P6 sem a aba removida — conferida à parte, porque a suíte quebra antes num clique pré-existente), `teste-auditoria-pastas` (lista de abas sem a removida) e as travas de versão 92.0→93.0 nos 12 testes de sempre. Vizinhos verdes: autoupdate 19·0, atividades-cartao 34·0, acesso-facil 45·0, areas-indicadas 20·0, grafico-duas-cores 11·0, linha-laranja 28·0, score-de-cara 24·0, reenvio 12·0. **Pré-existentes provados contra o backup pré-95 (não são desta etapa):** `teste-inicio-definitivo` 38·1 (N320, mesma assinatura no backup); `teste-trava-arquivo` 42·3 (download do Arquivo → 401, idêntico desde a 90.0); `teste-auditoria-pastas` com a MESMA 1 falha (verdinho em Importados vazio) + quebra no clique da linha 192 rodando o backup; `teste-modelo-a-estrutura` A2–A4 (página do candidato, mudada nas Etapas 93/94) + quebra no clique da linha 194, idênticos ao baseline. **Capturas** (390px, caminho real no navegador local): `hidden_files/menu-celular-30dez/capturas/` — `abertura-390.png` (Início com o gráfico inteiro na cara e o botão ☰ Menu) e `gaveta-aberta-390.png` (gaveta sobre o conteúdo, sem a nota). **Backup prévio:** `hidden_files/menu-celular-30dez/backup-pre/` + `MANIFESTO-backup-pre.sha256`. Login/senhas intocados; nenhum SMS enviado.

## Etapa 96 — LOCAL DO CURRÍCULO NO REGISTRO (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Origem:** sugestão do Fábio (assessor de imprensa), relay do Augusto na nota das 11:53: a varredura já lia nome/telefone/profissão — faltava aproveitar o LOCAL que quase todo currículo traz (CEP, bairro, cidade, UF) e gravar no registro do participante (o "formulário" dele), alimentando a busca por CEP+raio e completando o cartão.

**Diagnóstico (o que já existia × o que faltava):** a `extrairDados` (api/_curriculo.js) JÁ extraía CEP (00000-000 e rotulado 00000000), cidade ("Cidade - UF" ou "Cidade:") e UF (só SIGLA) e gravava nos `dados` da META do currículo — e as buscas do painel (buscarPorCep, buscarCepCargo, Pesquisa Avançada) já liam o local DA META, com backfill do arquivo. FALTAVA: (1) BAIRRO — não era extraído em lugar nenhum; (2) UF pelo NOME do estado ("Campinas - São Paulo", "Estado: Pernambuco"); (3) o REGISTRO do participante não tinha campo de local nenhum; (4) o cartão completo do participante não mostrava local (o do importado mostrava, pela meta).

**Extração (api/_curriculo.js):** `extrairDados` ganhou `bairro` e UF por extenso — mapa `ESTADOS_NOMES` (nome normalizado → sigla), alternância sigla+nome nos padrões "Cidade - UF" (com cópia do texto com os estados acentuados: "Sao Paulo" → "São Paulo") e "Estado:" aceitando nome. Bairro por `extrairBairroDoTexto`: (1) ROTULADO ("Bairro: X"); (2) segmento colado na cidade no endereço ("..., 123 - Centro, São Paulo - SP", inclusive com a cidade na linha seguinte); (3) segmento final da linha do logradouro quando a cidade/UF vem linhas abaixo. Tudo passa por `limparBairro`: rejeita logradouro (rua/av./...), CEP, sequência longa de dígitos (número da casa/telefone), rótulos e prosa ("Trabalhei em loja, ..." não vira bairro — guarda de início de frase + teto de palavras no padrão de início de linha). Guardas anti-regressão da própria etapa: o grupo da cidade NÃO cruza quebra de linha ([ \t], senão o sobrenome de cima virava cidade com o estado por extenso) e o rótulo "Cidade:" idem (senão "Estado:" vazava pra dentro da cidade). **Logradouro + número NUNCA viram campo**: seguem EXCESSO (Etapa 94) — só o NOME do bairro entra. Sem o dado no texto, os campos ficam vazios (nada é inventado).

**Registro (api/participante.js):** nova `preencherLocalDoRegistro(p, dados)` — copia cep/bairro/cidade/uf dos dados lidos SÓ para campo VAZIO do registro (o que já está gravado MANDA, nunca é sobrescrito; reenvio sem local não apaga o que havia). Ligada nos TRÊS caminhos de recepção que salvam o registro com currículo novo: `concluirEnvio` (dados do estagiado), `enviarCurriculo` da Área e `recepcionarCorrecaoPendente`. O envio nunca trava por isso.

**Painel (api/panel.js + painel/index.html):** `lookupParticipant` devolve o local EFETIVO no participant (registro primeiro; registro antigo completa da meta, sem migração) e `cardResumo`/listParticipants idem. O cartão completo ganhou a linha compacta 📍 (`localLinhaHtml`: "Bairro · Cidade - UF · CEP 00000-000", só com o que existe) logo abaixo da linha 📱/🎯/💼 — sem bloco novo. Buscas com local EFETIVO (registro → meta): buscarPorCep, buscarCepCargo, Pesquisa Avançada (filtros de UF/cidade e o agrupamento por raio leem o efetivo) e buscarParaLote; os itens ganharam `bairro` e as linhas de local dos resultados e dos cartões do Arquivo mostram o bairro junto (`resumoImportado` passou a expor `dados.bairro`).

**Versões:** candidato **1.16** (7 páginas + versao-candidato.json; a página do candidato NÃO mudou de comportamento — a leitura só ficou mais completa no servidor) e painel **94.0** (VERSAO_PAINEL + painel/versao.json), um commit só. **Testes:** novo `teste-local-curriculo` **23·0** (unidades de extração — bairro rotulado/colado/linha do logradouro, UF por extenso, CEP 8 dígitos rotulado, sem-local vazio, rua/número fora dos campos; ponta a ponta: registro nasce com os 4 campos, excesso do endereço segue discriminado, listas carregam o local, buscarCepCargo com distância medida e Pesquisa Avançada por cidade/UF/CEP+raio acham quem só tem o local do currículo, reenvio completa os vazios e NÃO sobrescreve o gravado, CV corrigido substitui e apaga o excesso como sempre). Vizinhos verdes: leitura-curriculo 23·0, curriculo 31·0, bairro-e-documentos 24·0, alerta-excesso 18·0, fluxo-novo-envio 53·0, reenvio 12·0, atividades-cartao 34·0, acesso-facil 45·0, participante-local 36·0, envio-sem-sms 27·0, destinos-claros 33·0, correcao-envio-0836 46·0, bloqueio-menor 27·0, central-fase1 60·0, menu-celular 64·0, nova-navegacao 45·0. Travas de versão atualizadas (painel 93.0→94.0 em 13 testes; candidato 1.15→1.16 no teste-atividades-cartao). **Pré-existentes PROVADOS contra o backup pré-96 (árvore reconstruída, falhas idênticas, nome por nome):** busca-cep 27·8, busca-combinada 32·9, pesquisa-avancada 54·19, cartao-importado (crash), score-candidato C1 e importacao-curriculos (crash) — todos da família da TRAVA DO ARQUIVO (Etapa 90) com fixtures anteriores a ela; cartao-leve-recado B2/B4 é o fixture da régua de nome da Etapa 92, documentado desde a 93. **Nenhuma regressão nova.** **Backup prévio:** `hidden_files/local-curriculo-30dez/backup-pre/` + `MANIFESTO-backup-pre.sha256`. Relatório: `hidden_files/local-curriculo-30dez/RELATORIO.md`. Login/senhas intocados; nenhum SMS enviado; nenhum registro criado em produção (a prova ao vivo foi versão + HTML servido + estágio descartado).

## Etapa 97 — PROVENIÊNCIA DOS CAMPOS DO ENVIO: DADO DA PESSOA ANTERIOR NÃO FICA NA TELA (30 dez 2026 — PUBLICADO E VERIFICADO NO AR)

**Ordem do Augusto (14:28, nota de voz + vídeo dele no MacBook):** fez a varredura, enviou (ou descartou) o currículo — e os dados daquela pessoa CONTINUAVAM preenchidos na tela. Foi enviar OUTRO currículo: apertou pra zerar/descartar, anexou o novo, e a tela seguia com nome e WhatsApp da pessoa ANTERIOR (no vídeo: "Misleyde Alves" / (11) 96601-1959 persistindo com outro PDF anexado). Risco real: o currículo de um sair com nome/telefone de outro. "Tem que funcionar redondinho."

**Causa confirmada no código (`participante/index.html`):** a régua "só preenche campo vazio, nunca apaga o digitado" não distinguia valor vindo da LEITURA (autofill) de valor DIGITADO. `aplicarSugestoes` só escrevia em campo vazio — uma vez "sujo" pelo autofill, o campo nunca mais recebia a leitura seguinte; `descartarAnexoEstagiado` limpava resumo/alertas e `envLidoCv`, mas NÃO os campos; e a conclusão do envio trocava de tela sem zerar o formulário. Bônus do mesmo defeito: `envLidoCv` (a base da conferência de divergência) também sobrevivia à troca de anexo — a pessoa nova seria comparada com o currículo da anterior.

**A regra de proveniência (só `participante/index.html`, cliente):** `origemEnv = {nome, celular, area}` com valores `'leitura' | 'digitado' | null`. Toda escrita da leitura passa por `escreverDaLeitura(el, valor)` (segura a flag `escrevendoDaLeitura` ao disparar input/change) e marca a origem `'leitura'`: as sugestões do anexo, os botões de escolha entre os números lidos e os botões "usar o do currículo" das divergências. Digitar — ou DITAR por voz, que dispara os mesmos eventos — marca `'digitado'` (listeners em env-nome/env-celular/env-area/env-area-busca). A régua sagrada fica com o sentido certo: **o que a leitura pôs, a leitura pode tirar/trocar; o que a pessoa digitou, ninguém mexe** (a correção do "9 a mais" escreve sem evento e não muda a origem — deriva do valor que já está no campo).

**Os três momentos:**
- **Descarte** (`descartarAnexoEstagiado`): além do que já limpava, `limparCamposDaLeitura()` esvazia nome/WhatsApp/área/busca SOMENTE onde a origem é `'leitura'` e esconde as opções de números da leitura anterior.
- **Anexo novo** (`anexarEstagiado`, sucesso): ANTES de mostrar o resumo novo, `limparCamposDaLeitura()` + `envLidoCv = null` — a leitura nova manda nos campos dela e a conferência esquece o currículo velho; `aplicarSugestoes` reaplica com a origem marcada.
- **Envio concluído** (`zerarTelaEnvio()`, chamada nos TRÊS desfechos de `concluirEnvioNovo` — sucesso, pendente da Etapa 40 e bloqueio de menor da Etapa 84 — sempre DEPOIS das leituras dos campos da conclusão): zera TUDO, digitado inclusive (o envio daquela pessoa acabou): nome, WhatsApp, área+busca, texto da vaga, destinos desmarcados, resumo, sugestões, opções de números, divergências, caixa do 9 a mais, alerta de divergência, alerta de excesso e o aviso de leitura (que moram no resumo) — e o `anm_staged_token` já saiu do sessionStorage nesses caminhos, então nada renasce ao recarregar/voltar. A tela de recebido/Acompanhar não guarda estado do formulário de envio; o fluxo de troca de currículo da Área (`enviarArquivoCv`/`enviarCurriculo`, com sessão) é separado e ficou INTOCADO — o reenvio legítimo do mesmo celular segue substituindo o próprio currículo com o mesmo código.

**Coordenação:** construído sobre a árvore da Etapa 96 (candidato 1.16/painel 94.0) sem tocar em `api/` nem no painel — a captura de local (CEP/bairro/cidade/UF) é do servidor e não usa os campos do formulário. **Versão:** candidato **1.17** (7 páginas + `versao-candidato.json`); painel intocado (94.0). `/atualizacoes`: item novo de 30/12 no topo. **Testes:** novo `teste-proveniencia-envio` **26·0** — caminho real na página (Puppeteer) reproduzindo O CASO DO VÍDEO: (1) anexa A → campos de A; descarta → campos da leitura limpos; anexa B → SÓ B; (2) troca direta A→B sem descartar → SÓ B; (3) A envia → código nasce e a tela de envio fica TODA vazia (campos, resumo, sugestões, excesso, destinos, staged token) e recarregar não ressuscita nada; (4) nome DIGITADO no teclado sobrevive ao descarte e à troca de anexo, enquanto celular/área da leitura saem e viram os de B; (5) API: reenvio do mesmo celular mantém o código e o texto guardado vira o do currículo novo. Vizinhos verdes: fluxo-novo-envio 53·0, destinos-claros 33·0, alerta-excesso 18·0, leitura-curriculo 23·0, correcao-envio-0836 46·0, bloqueio-menor 27·0, acesso-facil 45·0, envio-sem-sms-conferencia 27·0, local-curriculo 23·0, cache-html 25·0, atividades-cartao 34·0 (pin do candidato atualizado 1.16→1.17), reenvio 12·0, acompanhar-candidaturas 30·0, curriculo 31·0, leitura-pdf 16·0. **Backup prévio:** `hidden_files/proveniencia-envio-30dez/backup-pre/` + `MANIFESTO.sha256`. Relatório: `hidden_files/proveniencia-envio-30dez/RELATORIO.md`. Login/senhas intocados; nenhum SMS enviado; nenhum registro criado em produção.

## BLITZ DO RADAR — "ABRE UMA, NÃO ABRE A OUTRA" + CONTEÚDO DO DIA COM DATA ESCRITA (30 dez 2026 — NO AR, VERIFICADO)

**Reclamação do Augusto (14:26, no MacBook dele):** "o Radar de Oportunidades tá bagunçado, não tá abrindo... tá em todas as abas, tem coisa sobrando... às vezes abre uma, não abre a outra... todo lugar tá travado." Pediu uma blitz.

**Causa raiz (reproduzida em Chromium de verdade, desktop 1280 e celular 390):** os botões "Ver detalhes" das vagas tinham DOIS donos. O script `nova-tela-inicial-js` (Etapa 49/50) alterna o detalhe no clique; o script `tela-inicial-v3-js` (Etapa 51) tinha um ouvinte delegado na seção que, para "fechar os outros", chamava `.click()` nos botões abertos — o clique sintético subia de volta à seção, o delegado enxergava o detalhe RECÉM-aberto como "outro aberto" e clicava nele também. Resultado medido: com um detalhe aberto, tocar em outro fechava OS DOIS (nenhum abria). Sem outro aberto, o primeiro clique funcionava — daí o "às vezes abre". Cartão, "veja as outras", filtro e vizinhos sempre funcionaram; sem erro de JS e sem sobra horizontal.

**Correção (só `desafios/profissoes.html`):** o `nova-tela-inicial-js` virou o DONO ÚNICO dos detalhes — ao abrir um, fecha os outros direto (`fecharDetalheOd`, sem disparar evento); o ouvinte delegado ping-pong da Etapa 51 foi REMOVIDO (forma nova substitui a velha, sem duplicar). **Conteúdo:** o cartão seguia com o acúmulo de 11 vagas (incl. o Cate com seleção presencial de 28–29/12 JÁ ENCERRADA) e a linha "Atualizado hoje de manhã" SEM a data escrita — a troca diária estava devida. Entraram as 3 do Alerta de Oportunidades de 30/12, no formato de sempre (2 destaques + 1 na listagem recolhível + cartão do Chance): **Cate +1.200 vagas — ÚLTIMO DIA, inscrições até hoje 30/12 às 18h** (Portal Cate), **PM-SP Aluno-Soldado 2.000 vagas, R$ 5.482,51, até 07/01/2027** (Vunesp) e **Ypê 562 vagas em 5 estados** (Gupy), e a linha do cartão virou "📅 Oportunidades do Dia — quarta-feira, 30 de dezembro de 2026 · atualizado hoje de manhã".

**Publicação:** as edições entraram no pacote compartilhado e foram AO AR no commit da Etapa 97 (que publicou as 7 páginas do candidato lidas do disco, já com esta correção); conferência posterior: `desafios/profissoes.html` ao vivo BYTE A BYTE idêntico ao pacote (MD5 igual, pin 1.17 = versao-candidato.json 1.17). **Testes:** novo `teste-radar-detalhes` **50·0** no pacote E **50·0** sobre os bytes servidos (abrir um detalhe e depois outro, troca cruzada destaque↔listagem, filtro, busca do cartão Vagas, os 8 cartões vizinhos, conteúdo/data/links do dia, sem sobra nem erro de JS, desktop+celular). `teste-nova-tela-inicial` atualizado pro conteúdo do dia (bloco R da Etapa 57 + N13/N32) e verde: **177·0**. Backup prévio: `hidden_files/radar-blitz-30dez/backup-pre/` + `MANIFESTO.sha256`; capturas do defeito e do depois em `hidden_files/radar-blitz-30dez/capturas/`; relatório em `hidden_files/radar-blitz-30dez/RELATORIO.md`.

## REAUDITORIA DE DDD (30 dez 2026 — painel 94.1)

Reauditoria completa e atualizada da Blitz da Etapa 60, pedida pelo Augusto ("auditoria em todos os padrões de DDD, pra não passar vergonha quando o erro é nosso de DDD"), cobrindo o que mudou depois (leitura da Etapa 92, alerta da 94, local da 96). Novo teste permanente `test/teste-reauditoria-ddd-30dez.mjs`: **668 PASS · 0 FAIL** (tabela × varredura 00–99 nas 5 portas × matriz de 20 formatos × ponta a ponta).

**Tabela:** a lista oficial segue com **67 DDDs** (Anatel, conferida em dez/2026 — sem DDD novo nem aposentado; a mudança de 2026 foi nas áreas locais da telefonia fixa, não nos códigos). As **5 cópias** da lista no sistema (`api/participante.js`, `api/enviar-codigo.js`, `api/_curriculo.js`, `participante/index.html`, `api/panel.js`) estão **byte a byte idênticas à oficial**: nenhum a mais, nenhum faltando. A página do painel não tem lista — por desenho, a busca não barra por DDD.

**Varredura 00–99:** só os 67 reais entram nas 5 portas. A ambiguidade documentada do 0 de tronco segue **uniforme** no gate, na ponte e na leitura: "(01) 98765-4321" lê-se 019+número antigo = DDD 19 (vale 01→19, 04→49, 06→69, 07→79, 08→89, 09→99); a importação, sem leitura de tronco, recusa esses com "DDD inválido" (a lista se corrige na origem).

**Duas divergências reais achadas e corrigidas (só `api/panel.js`, painel 94.0 → 94.1):**
1. **Importação aceitava o "9 a mais" como celular.** `normalizarCelularBR('11 9 2450-7370')` devolvia ok com a chave-fantasma `11924507370` — número que não existe e nunca casa com o cadastro real da pessoa (o portão grava `1124507370`). Agora recusa com o motivo "telefone fixo com o 9 a mais (a lista precisa do celular, sem o 9 depois do DDD)", na faixa 2–4 da Etapa 53-A (o 5 fica fora: celular 95xxx existe — o TIM do Augusto importou normal no teste).
2. **A busca por celular do painel não tinha a volta tolerante.** Buscar `11 9 2450-7370` respondia 404 para a pessoa cadastrada como `1124507370`. `buscarPorCelular` agora confere as duas formas (nova `varianteNoveAMaisPainel`, gêmea da `varianteNoveAMais` do participante, faixa 2–5 nos dois sentidos), com deduplicação e a trava do Arquivo valendo igual pras duas formas.

**Provado de ponta a ponta:** envio com DDD 20/sem DDD barra 400 ensinando, "9 a mais" barra 400 com o número corrigido; SMS com DDD 23 barra 400 e **nenhum SMS sai**; a ponte direta com DDD 20 devolve 400 com **zero chamadas à Infobip** (fetch contado); a busca acha o mesmo participante digitado puro, com máscara, com +55 e com 0 de tronco.

**Regressão:** suítes de DDD (384+110+38+36+20), importação-grupo 39·0 e os 13 testes com pino de versão atualizados pra 94.1 — verdes. Vermelhos **pré-existentes provados por A/B** (idem com o panel.js 94.0): `teste-consulta-celular-nome`, `teste-busca-imp-digitos` (13F), `teste-duplicados-importacao` e `teste-quinto-quadrado` — todos travados na trava do Arquivo da Etapa 90 (os arneses importam sem o desbloqueio de diretoria que a trava exige); `teste-inicio-definitivo` N320 e `teste-trava-arquivo` 42·3, as assinaturas já registradas nas Etapas 94/95. Backup prévio em `hidden_files/reauditoria-ddd-30dez/backup-pre/` + `MANIFESTO.md5`; relatório completo e a matriz em `hidden_files/reauditoria-ddd-30dez/RELATORIO.md`.

## Etapa 98 — QUEM VIU SEM NOME DA EMPRESA (30 dez 2026 — PUBLICADO)

**Ordem do Augusto (18:03–18:07, prévia aprovada `previa-quem-viu-meu-curriculo-sem-nome-da-empresa`) + REFORÇO (18:12):** NENHUM nome de empresa aparece para o CANDIDATO, em nenhuma tela dele — o CNV é uma central de indicação e recomendação profissional e quem acompanha o currículo é a equipe da central. E por dentro NADA muda: empresa, centro de custo, CNPJ, grupo e tudo o que alimenta o extrato de fim de mês seguem gravados exatamente como estavam; a mudança é SOMENTE na superfície do candidato (payload que ele consome + o que a tela dele mostra).

**Auditoria prévia (onde vazava):** (1) `consultar` → visualizações levavam `nomeFantasia` (empresa de quem abriu o cartão) e a Área exibia "visualizado por NOME · EMPRESA"; (2) `consultar` → recados levavam `nomeFantasia` do autor e a Área assinava "— NOME · EMPRESA · data"; (3) `resolverVagaLink` devolvia `empresaNome` e o banner da vaga mostrava "🏢 EMPRESA"; (4) `concluirEnvio` devolvia `empresaNome` e a tela de recebido mostrava "Vaga: X — EMPRESA". Não vazava: desafios/atualizações/tutorial (zero ocorrências), resumoPublico do CV, status suave, participações. Detalhe em `hidden_files/etapa98-quem-viu-sem-empresa/AUDITORIA-PREVIA.md`.

**O formato novo (só `api/participante.js` + `participante/index.html`):** cada visualização vira um cartão (`cartaoQuemViu`, CSS `.qv-*`) na ordem da prévia: selo 👁️ VISUALIZADO → PRIMEIRO NOME de quem viu em destaque → "CNV · Chance na Vaga — equipe da central" → a linha obrigatória "💼 Vaga: ..." (destino vaga) ou "🎯 Área de interesse: ..." (Banco) → o tempo (hoje/ontem/data) por último. A PRIMEIRA consulta — a que vira a situação de "novo" para "em análise" na definição de `situacaoParticipante` — carrega também o selo dourado **ANP · ENTROU EM ANÁLISE**. Na API, as visualizações saem `{nome (1º nome, firstName reaplicado na saída como defesa p/ legados), quando, entrouEmAnalise}` e os recados `{texto, nome, quando}` — SEM campo de empresa; `resolverVagaLink` e `concluirEnvio` não devolvem mais `empresaNome` (o registro interno `p.empresaNome` e a meta do CV seguem gravando). O payload do `consultar` ganhou `vagaTexto`/`areaInteresse` do próprio envio (ajuda `vagaTextoDoCartao98`: no Banco puro, o marcador interno vaga='Banco de Oportunidades' NÃO é nome de vaga — a linha do cartão é a área). Recados assinados "— NOME · CNV · Chance na Vaga · data".

**Interno INTACTO (prova):** consultations seguem gravando `{userId, nome, nomeFantasia, ts}`, recados com `registradoPor {nome, nomeFantasia, centroCusto}`, registro com `empresaNome`, identificação com empresa/CNPJ/centro de custo. Na bateria nova: (e3) o cross devolvido ao PAINEL continua com a empresa de quem viu; (e6) o registro do candidato da vaga segue com `empresaNome`; (e7) as consultations internas seguem com `nomeFantasia` em todas; e a Central (fase1 F7, 60·0) reconfirma o vínculo interno com empresa/modalidade. Painel INTOCADO (segue 94.1, nenhum arquivo dele no commit).

**Versões:** candidato **1.19** (7 páginas + `versao-candidato.json`); o commit também alcança o repo com o que o pacote local já tinha das Etapas 96/97 e do micro-ajuste do texto do Banco (1.18) nos mesmos arquivos. **Testes:** novo `teste-quem-viu-sem-empresa` **35·0** (payload sem empresa nas 3 respostas, ordem do cartão, vaga × Banco, VISUALIZADO × ANP, internos intactos, caminho real da página em 390px sem erro de JS, participantes de teste excluídos com 404 ao reconsultar). Vizinhos verdes: correcao-envio-0836 46·0, participante-local 37·0, xss 7·0, central-fase1 60·0, destinos-claros 33·0, alerta-excesso 18·0, proveniencia-envio 26·0, atividades-cartao 34·0, acesso-facil 45·0, varredura-antes-do-codigo 96·0. Asserções atualizadas pra regra nova (a forma nova substitui a velha): cartao-leve-recado B5, correcao-envio M3b/M3d, participante-local, varredura U2b (+U2b2 nova), central-fase1 E1/F3, destinos-claros P11; pinos de versão 1.17→1.19 em proveniencia-envio F3 e atividades-cartao F3/F4 (já defasados desde a 1.18). **Pré-existentes idênticos no backup pré-98:** cartao-leve-recado 22·2 (B2/B4, régua de nome da Etapa 92) e consulta-pastas-contratos (trava do ACD da Etapa 90 no setup) — sem regressão. **Backup prévio:** `hidden_files/etapa98-quem-viu-sem-empresa/backup-pre/` (pacote completo) + `AUDITORIA-PREVIA.md` + `RELATORIO.md` + capturas do cartão novo pelo caminho real em `capturas/`.

---

## ETAPA 101 — QUEM VIU SEM EMPRESA NA EXIBIÇÃO DO PAINEL (30 dez 2026)

**Ordem do Augusto (foto da própria tela, 18:51):** a linha do bloco "👁️ Quem viu este cartão" do painel saía "👁 Luis · L A BRASIL · 30/12/2026, 18:49" e ele foi taxativo: "não é para aparecer L A BRASIL". A Etapa 98 tinha tirado a empresa da superfície do CANDIDATO; faltava a EXIBIÇÃO da linha de consulta no PAINEL.

**O que mudou (só exibição, só `painel/index.html`):** `quemViuHtml` (usada pelo cartão do participante E pelo cartão do importado) não renderiza mais o `nomeFantasia` — a linha fica "👁️ **<Primeiro Nome>** · <data, hora>". A etiqueta "Já consultado por NOME · EMPRESA" (a mesma linha de consulta em forma de selo) virou "Já consultado por NOME". Painel **94.5** (página + `painel/versao.json`); pinos de versão atualizados nas baterias vizinhas.

**Interno INTACTO (prova):** a API segue gravando e devolvendo ao painel as consultas com `{userId, nome, nomeFantasia, ts}` — empresa, CNPJ e centro de custo seguem no registro (controle/extrato, reforço dele das 18:12). Só a linha exibida mudou.

**Re-auditoria do candidato (repetição da 98):** payload do `consultar` sem `nomeFantasia`/`empresaNome` em campo ou valor (visualizações saem `{nome, quando, entrouEmAnalise}`, recados `{texto, nome, quando}`); convites só contados, nunca serializados; `resumoPublico`, status e pendente sem empresa. Nenhum caminho (inclusive snapshots antigos) reintroduz empresa pro candidato.

**Baterias:** nova `teste-quem-viu-sem-empresa-exibicao` **25·0** (fonte sem empresa na exibição × interno com empresa; página do painel pelo caminho real com o bloco renderizado; candidato re-auditado; limpeza 404). Vizinhas: quem-viu-98 **35·0** · nome-augusto **33·0** · atividades-cartao **34·0** · acesso-facil **45·0** · limpar-minha-atividade **23·0** · menu-celular **64·0**.

## ETAPA 102 — VISUALIZADO + ANP TAMBÉM NA LINHA DO PAINEL (30 dez 2026)

**Pedido dele (19:08, logo depois da 101):** "Só vai ver Luis, data e tal? Não vai aparecer a palavra VISUALIZADO, mais aquela sigla de letra, nada?" — ele esperava na linha do painel a MESMA linguagem do formato que desenhou pro candidato (Etapa 98): a palavra VISUALIZADO e a sigla ANP. **O que mudou (só exibição, só `painel/index.html`):** `quemViuHtml` (cartão do participante E do importado) agora rende TODA linha como "👁️ VISUALIZADO · **<Primeiro Nome>** · <data, hora>" e a linha da PRIMEIRA vista (menor `ts` da lista INTEIRA — a que fez o perfil entrar em análise, a mesma definição da Etapa 98) ganha o selo dourado discreto "ANP · ENTROU EM ANÁLISE" (cores do selo do candidato: fundo #FFF3D6, texto #7A5200, borda #E3A008). Empresa segue FORA da exibição (101 intacta). **Etiqueta "Já consultado por <Nome>": NÃO ganhou o VISUALIZADO** — ela mora no topo do MESMO cartão que traz o bloco "Quem viu"; a palavra duplicaria na mesma tela (critério registrado no pedido da etapa). Painel **94.6** (página + `painel/versao.json`); pinos de versão atualizados nas baterias vizinhas.

**Interno INTACTO (prova):** registros e API sem nenhuma mudança — as consultas seguem gravadas e devolvidas ao painel com `{userId, nome, nomeFantasia, ts}` (empresa no registro, fora da tela). Candidato intocado (já estava no formato dele desde a 98).

**Baterias:** nova `teste-visualizado-anp-painel` **23·0** (fonte; API com 3 vistas — Danilo 1º, Augusto 2× — e o ANP calculado sobre o menor ts; página pelo caminho real: VISUALIZADO em todas as linhas, ANP uma vez só na linha da 1ª vista, empresa fora, etiqueta sem VISUALIZADO; a mesma função provada com a lista no formato do importado e no caso de 12 vistas). As 3 asserções de FORMATO da bateria da 101 foram atualizadas pra linha nova (a regra da 101 — sem empresa — segue coberta e verde: **28·0**). Vizinhas: quem-viu-98 **35·0** · nome-augusto **33·0** · atividades-cartao **34·0** · limpar-minha-atividade **23·0** · menu-celular **64·0** · acesso-facil **45·0** · area-escolhida-envio **26·0**.

## ETAPA 103 — BOTÃO INSTALAR TRAVADO NO IPHONE DELE (30 dez 2026)

**Reclamação repetida (29/12 e 30/12 20:52, com foto da home):** ele toca na pílula azul "📲 Instale o Chance na Vaga na tela do seu celular — toque aqui" (`desafios/profissoes.html`, `#btnInstalarApp`) e NADA acontece ("tá travado"). A Etapa 85 tinha trocado o scrollIntoView pela telinha (modal) — e ele nunca confirmou a correção no aparelho dele.

**Investigação (reprodução ANTES da correção, em WebKit de verdade — o motor do Safari, via Playwright; a bateria da Etapa 85 simulava iPhone no Chromium):** na página SERVIDA, o tap real abre a telinha em TODOS os cenários — iPhone 390/393, UA do iOS 17 e do iOS atual, tap sem rolagem prévia, volta pelo histórico (bfcache), zero erro de JS, nada cobrindo a pílula (`elementFromPoint` = o próprio botão). Bytes servidos = bytes do pacote (MD5 idêntico), `Cache-Control: no-store` no ar, versão 1.19 = a do `versao-candidato.json`. A autoatualização foi provada: com o servidor dizendo versão maior, a página recarrega sozinha (2 cargas). O único service worker é o `/participante/sw.js` (só push, sem fetch handler, escopo /participante/) — não serve HTML velho de /desafios/. **Conclusão honesta:** em carga nova, o que está no ar funciona; o travamento mora (1) na cópia/aba antiga do aparelho dele — uma aba carregada ANTES da Etapa 85 (29/12 22:17) roda o handler velho (Etapa 58), cujo único efeito era um scrollIntoView que o Safari do iPhone descarta em silêncio, e uma aba de antes do script de autoatualização (também 29/12) nunca se cura sozinha; e (2) na FRAGILIDADE da forma da 85: um único listener de click num script no FIM de um arquivo de 631 KB com dezenas de scripts — qualquer elo que falhe deixa a pílula morta sem sinal.

**A correção (só `desafios/profissoes.html`):** o dono do toque SUBIU pro `<head>` — `<script id="icone-app-head-js">` roda antes de qualquer script do corpo e ouve o toque por DELEGAÇÃO em capture no document (não depende de ordem do HTML, de outro script funcionar, nem de rolagem); o CSS da telinha (`#instalar-modal-css`, regras `.iam-*` idênticas) também subiu pro `<head>`. Rede extra: se o toque não virar `click` em 450 ms (navegador embutido que suprime o click), o `touchend` trata o toque à mão. A forma velha foi REMOVIDA (o `<script id="icone-app-js">` e o `<style id="instalar-modal-css">` do corpo saíram — forma nova substitui a velha). Mantidos: prompt nativo quando há `beforeinstallprompt`; telinha com os passos de cada sistema; standalone ⇒ pílula some; fallback final pro bloquinho da Ajuda. CSS do botão ganhou `touch-action:manipulation` e `-webkit-tap-highlight-color:transparent` (sem atraso/zoom de toque duplo nem flash cinza no iOS). **Versão do candidato 1.20** (7 páginas + `versao-candidato.json`) — toda cópia com autoatualização recarrega pra forma nova no próximo ciclo.

**Achado lateral (provado, sem mudança de produto):** o Chromium headless dispara um `beforeinstallprompt` REAL por causa do `<link rel="manifest">` — no Android, o tap chama o prompt nativo e a telinha não abre (num celular de verdade é a janelinha do Chrome: comportamento certo). A bateria nova testa a telinha Android numa variante servida sem o link do manifest e o caminho do prompt nas duas formas (real e injetado).

**Escopo conferido:** a pílula de instalar do CANDIDATO existe SÓ em `desafios/profissoes.html` — `participante/index.html`, `desafios/index.html`, jogos, tutorial e atualizações NÃO têm botão/pílula de instalar (nada a tocar neles). O botão do PAINEL é outra frente (já tinha a telinha da Etapa 85 e segue verde na bateria antiga).

**Baterias:** nova `teste-instalar-toque` **23·0** (tap REAL: WebKit iPhone 390/393 abre a telinha iOS sem erro de JS; página SABOTADA com scripts do corpo lançando erro — a telinha abre do mesmo jeito; touchend sem click — a rede de 450 ms abre; standalone — a pílula some; Chromium Android 390/412 — telinha Android sem manifest, prompt nativo com manifest e com prompt injetado). Vizinhas: instalar-ios (Etapa 85) **13·0** · acesso-facil **45·0** · destinos-claros **33·0** · leitura-varredura-100 **31·0** · proveniencia-envio **26·0** e quem-viu-sem-empresa **35·0** (pinos de versão 1.19→1.20 atualizados). Varredura de celulares (matriz completa, 9 combinações): **249·0**, incluindo I2 (toque abre a telinha do iOS) em todas as larguras de iPhone. **Backup prévio:** `hidden_files/etapa103-instalar-iphone/backup-pre/pacote-pre103.tar.gz`; capturas da telinha aberta após o tap em `hidden_files/etapa103-instalar-iphone/capturas/`.
## ETAPA 104 — VALIDAÇÃO DE CELULAR (31 dez 2026, ordem do Augusto às 04:04)

**Objetivo:** elevar a validação de celular de ~5% (1 em 20) para 80%, facilitando a vida do candidato, sem aumentar telas/etapas e sem tocar no envio de currículo (1º envio segue SEM SMS — regra sagrada; a validação vive no Acompanhar/Área e no convite pós-envio).

**Candidato (versão 1.21):**
- Passo 1 do Acompanhar: UM botão só — verde, grande, largura cheia: "📲 RECEBER CÓDIGO POR SMS", sempre visível, DESABILITADO até o número ser válido (formato/DDD/"9 a mais" — a mesma conferência de sempre, `problemaDoCelularDigitado`). Abaixo, a frase: "Confirme seu celular para acompanhar suas candidaturas e receber convites para entrevistas." Saíram o botão "Conferir e continuar" e o segundo botão escondido.
- A VARREDURA não morreu: roda DENTRO do toque único (quando há Código Único digitado). 'bate'/'divergente-simples'/'incerto' → o SMS sai no mesmo toque; 'divergente' → o aviso + "Receber o código mesmo assim" seguram o SMS como antes; 'nao-encontrado' → erro neutro, sem SMS.
- Passo 2 abre NA MESMA TELA. Campo do código com autocomplete="one-time-code" + inputmode="numeric". CONFIRMAÇÃO AUTOMÁTICA ao completar os 6 dígitos (debounce 350ms) — os botões "Confirmar" (Passo 2, pós-envio e reconfirmação da exclusão) SAÍRAM; as três confirmações viraram funções nomeadas disparadas pelo input. Reenvio NO Passo 2 com espera de 30s; "⬅ Corrigir o número" volta ao Passo 1 sem perder o restante.
- Sucesso: banner verde "✅ CELULAR VALIDADO COM SUCESSO" no Passo 3 e na tela final do envio.
- Convite pós-envio: botão SMS verde com o mesmo rótulo novo + a mesma frase; reenvio de lá também caiu de 60s para 30s.
- Guia de voz (Etapa 61) reescrito nos passos 1–2: um clique só no botão verde; no Passo 2 só dita os 6 números e espera (a página confirma sozinha). Palavra falada = palavra na tela.

**Servidor:**
- Reenvio: espera de 60s → **30s** (CONFIRM_RL_S=30). TETO NOVO: **5 envios por número por hora** (chave `part:confirm:envios:<sha256>`, 429 com `limiteEnvios:true`). Código segue valendo 10 min; sessão validada segue 24h; tentativas de código seguem 3.
- NOVO `api/_validacao.js`: funil da validação no KV — contadores `informados` (passou formato/DDD/9-a-mais, antes das travas de ritmo), `solicitados` (provedor aceitou), `entregues`, `falhas`, `validados` (só sessão nova; reconfirmação não conta), acumulados + por dia (SP), chaves `panel:validfunil:*`; registro por mensagem `panel:smsmsg:<messageId>` (TTL 7 dias) + SET de pendentes.
- `api/enviar-codigo.js` devolve messageId + status da resposta da Infobip no sucesso.
- ENTREGA COMPROVADA, nunca presumida: disparo/débito NÃO conta. `entregues`/`falhas` só andam com relatório de entrega — webhook NOVO `api/dlr-infobip.js` (POST, token opcional DLR_WEBHOOK_TOKEN; processa results[] com aplicarStatusMensagem idempotente: grupo 3=entregue, 2/4/5=falha, 1=pendente) ou reconciliação pelos logs da Infobip (GET /sms/3/logs) na abertura do funil. Status final já na resposta do envio (REJECTED etc.) também conta na hora.
- ⚠️ PASSO EXTERNO PENDENTE: cadastrar a URL `https://desafios.chancenavaga.com.br/api/dlr-infobip` nos delivery reports da conta Infobip. Até lá, entregues/falhas andam pelo status final da resposta do envio + reconciliação por logs quando o admin abre os indicadores.

**Painel (versão 94.7):** cartão NOVO "📲 Funil da validação de celular (só admin)" na aba Admin, após o cartão de usuários: tabela Hoje × Acumulado (informados, solicitados, entregues, falhas, validados, taxa %) + nota de DLR + nº de SMS pendentes de relatório. Ação nova `funilValidacao` ADMIN-ONLY (recrutador = 403; sem token = 401) — a experiência dos recrutadores NÃO muda (resumoInicio intocado, provado pela bateria do Acesso Fácil).

**NÃO tocado:** banco/registros, códigos únicos, fluxo de envio, score (segue removido/dormente), demais páginas (desafios/atualizacoes só subiram a constante de versão 1.21).

**Baterias:** nova `test/teste-validacao-sms-104.mjs` (funil, DLR, teto, página 390px + Android 360px). Atualizadas: teste-varredura-antes-do-codigo (desenho de um toque), teste-acesso-facil, teste-formatos-celular, teste-correcao-envio-0836, teste-quem-viu-sem-empresa(+exibicao), teste-modelo-a-gpt (ids removidos com aval + ids novos), pinos 94.7/1.21 nas demais. Suíte completa comparada arquivo a arquivo contra a cópia pristine pré-etapa: nenhuma falha nova (as falhas/ERROs existentes são idênticos na pristine — pré-existentes neste ambiente).

**Backup:** `hidden_files/etapa104-validacao-sms/backup-pre/` + capturas antes/depois em `hidden_files/etapa104-validacao-sms/capturas/`.

## ETAPA 105 — VALIDAÇÃO PELO WHATSAPP (31 dez 2026, ordem do Augusto às 11:45 — "já faz agora urgente"; desenho da pesquisa da manhã do mesmo dia)

**Objetivo:** o código de validação passa a viajar pelo WhatsApp (onde todo mundo está) porque o SMS não está chegando (26 reclamações por e-mail + o teste dele de manhã sem entrega). O código continua sendo o MESMO sistema da Etapa 104 (6 dígitos, hash no KV, vale 10 min, sessão 24h, tentativas 3, reenvio 30s, teto 5/número/hora) — muda só o TRANSPORTE, escolhido pela pessoa na mesma tela.

**Candidato (versão 1.22):**
- Nos DOIS pontos de validação (Passo 1 do Acompanhar/Área e convite pós-envio "Proteja seu cadastro"), sob o campo de celular: botão PRINCIPAL verde, grande, largura cheia — "📲 RECEBER CÓDIGO PELO WHATSAPP" — e botão SECUNDÁRIO menor — "Receber por SMS". Os dois disparam o mesmo código; a varredura anti-desperdício segue DENTRO do toque (nos dois canais); reenvio usa o canal em que o código viajou; confirmação automática, "Corrigir o número" e o banner "✅ CELULAR VALIDADO COM SUCESSO" não mudaram.
- O botão do pós-envio que dizia "em breve — Fase 2" (Acesso Fácil Fase 1) SAIU: o WhatsApp agora envia de verdade (a Fase 2 chegou por este caminho).
- **FALLBACK AUTOMÁTICO:** se o WhatsApp estiver indisponível (envs não configuradas ou Infobip recusando o template), o servidor envia o MESMO código por SMS na mesma resposta — o candidato nunca fica travado. E a tela mostra o aviso DISCRETO e honesto (refino dele, 11:52): "📩 Desta vez seu código foi por SMS — confira no aplicativo de mensagens do seu celular." Quando o WhatsApp entrega, o Passo 2 avisa que o código foi pelo WhatsApp.
- Textos explicativos atualizados ("chega no seu WhatsApp (ou por SMS)") e guia de voz apontando o botão novo — palavra falada = palavra na tela.

**Servidor:**
- `api/participante.js`: `solicitarConfirmacao` aceita `canal` ('whatsapp' padrão; 'sms' explícito) e repassa à ponte; resposta ganha `canal` (usado) e `caiuParaSms`. `enviarCodigoConfirmacao` devolve o corpo mesmo em erro quando vem `canalIndisponivel` — é assim que a queda pro SMS acontece sem 503 pro candidato. Teto de 5 envios/número/hora SOMANDO os dois canais (a chave é por número, não por canal — provado na bateria).
- `api/enviar-codigo.js` (ponte): canal whatsapp → POST `https://<INFOBIP_BASE>/whatsapp/1/message/template` com template de autenticação: remetente da env `WA_SENDER` (oficial: 551124507806), template da env `WA_TEMPLATE_NOME` (codigo_validacao), idioma pt_BR, código no placeholder do corpo e no botão COPY_CODE. Sem as duas envs → 503 `canalIndisponivel:true`; recusa da Infobip → 502 com a mesma marca. Resposta de sucesso no mesmo formato do SMS (messageId + status).
- `api/_validacao.js`: funil ganhou a dimensão CANAL — contadores por canal (`panel:validfunil:<escopo>:<canal>:<metrica>`): pedidos (canal SOLICITADO) × solicitados/entregues/falhas/lidos/validados (canal EFETIVAMENTE usado); o registro de cada mensagem guarda `canal` + `canalPedido`; os agregados da Etapa 104 continuam idênticos. `lerFunil()` devolve `porCanal {sms, whatsapp} {hoje, total, taxaValidacao}`.
- `api/dlr-infobip.js`: o mesmo webhook recebe os relatórios do WhatsApp — o nome do status vai junto e o MESSAGE_SEEN conta **LIDOS** (implica entregue; idempotente, sem duplicar entregues). Reconciliação por logs segue só de SMS (o WhatsApp anda pelo DLR).
- Remetente oficial: **(11) 2450-7806** (Chance na Vaga, com o Gustavo em Londrina) — decisão dele de 31 dez 11:19; entra SÓ como valor das envs na Vercel, nada hardcoded espalhado (o padrão no código é o próprio número oficial).

**Painel (versão 94.8):** o cartão "📲 Funil da validação de celular (só admin)" ganhou duas tabelas POR CANAL (WhatsApp × SMS; Hoje × Acumulado) com Pedidos neste canal × Enviados por este canal × Entregues × Lidos × Com falha × Validados × Taxa do canal — a diferença Pedidos × Enviados mostra a queda automática pro SMS. A tabela geral da Etapa 104 segue no topo. Nada muda pra recrutador (a ação `funilValidacao` segue admin-only).

**NÃO tocado:** envio de currículo (1º envio segue SEM código), banco de participantes, códigos únicos, score (removido/dormente), demais fluxos do painel.

**⚠️ PASSO EXTERNO PENDENTE (sessão guiada com ele, a partir de sáb 02 jan 16h):** cadastrar o remetente WhatsApp na Infobip (embedded signup Meta no 7806, em coexistência — avisar o Gustavo: aparelhos vinculados caem e listas de transmissão desligam), criar o template de autenticação `codigo_validacao`, cadastrar as envs `WA_SENDER`/`WA_TEMPLATE_NOME` na Vercel e a URL do DLR pros relatórios do WhatsApp. ATÉ LÁ, o botão do WhatsApp está no ar e quem toca nele recebe por SMS automaticamente, com o aviso discreto na tela — sem travar ninguém e sem cobrança dupla (só sai a mensagem que realmente foi enviada).

**Baterias:** nova `test/teste-validacao-whatsapp-105.mjs` (**43 PASS · 0 FAIL** — Infobip falsa local controlável + ponte real: WA sem env → fallback; WA aceito → template certo; WA recusado → fallback; teto somado; funil pedido × usado; DLR entregue/lido sem duplicar; página 390px/360px com o aviso discreto). Atualizadas: teste-validacao-sms-104 (56·0), teste-acesso-facil (45·0 — saiu a checagem do "em breve" superado), pinos 94.8/1.22 nas demais. Suíte completa comparada contra a cópia pristine pré-etapa: nenhuma falha nova.

**Backup:** `hidden_files/etapa105-validacao-whatsapp/backup-pre/` + capturas antes/depois em `hidden_files/etapa105-validacao-whatsapp/capturas/`.

## ETAPA 106 — DESTINO DO WHATSAPP DO CANDIDATO DE VOLTA AO OFICIAL 7806 (31 dez 2026, ordem do Augusto às 13:28 por toque em opção; execução autorizada por ele às 13:31 — a primeira tentativa parou numa verificação de segurança antes de editar)

**Objetivo:** reverter a TROCA TEMPORÁRIA da Etapa 56 (campanha de 25 dez 2026), que apontava o destino padrão do WhatsApp do candidato pro número direto dele, (11) 2450-7370. Ele testou a ferramenta ao vivo, viu o botão "Avisar pelo WhatsApp" abrindo conversa no 7370 (L A Brasil) e mandou trocar AGORA pro (11) 2450-7806, o WhatsApp oficial do Chance na Vaga (com o Gustavo em Londrina).

**Mudanças (só 2 pontos vivos):**
- `api/participante.js`: `montarWhatsFinal` voltou a usar `WHATS_OFICIAL_DIGITOS` ('551124507806') no destino padrão e na reserva da Modalidade B sem número próprio; a constante `WHATS_CAMPANHA_DIGITOS` foi APOSENTADA e os marcadores [CAMPANHA-7370] sumiram (registro histórico em comentário). A mensagem pré-preenchida (1º nome + Código Único + vaga/Banco) NÃO mudou.
- `participante/index.html`: botão "💬 Falar no WhatsApp" da Área — href `wa.me/551124507806` e exibição (11) 2450-7806; comentário atualizado.
- Versão do candidato: **1.22 → 1.23** (página + `versao-candidato.json`). Painel intocado (94.8).

**NÃO mexido (de propósito):** o 2450-7370 como EXEMPLO da regra do "9 a mais" (`ERRO_NOVE_A_MAIS`, caixa de aviso da página, comentário em `api/_curriculo.js`) e as fixtures de DDD/9-a-mais — texto explicativo e dados de teste; no painel, o 7370 só existe em comentários da busca com/sem o 9.

**Baterias:** atualizadas `teste-troca-whats-7370` (15·0 — agora afirma a reversão: T1/T3/T4/T6 no OFICIAL, T9 constante aposentada, T10 sem marcadores, T11/T12/T13 no 7806), `teste-central-fase1` G2/G3/I5 (60·0) e `teste-homologacao-central` 1c (30·0) de volta pra 551124507806, `teste-correcao-envio-0836` M4a (a Etapa 56 também a tinha virado pro 7370) e os pinos de versão 1.23 (instalar-toque, proveniencia-envio, quem-viu-sem-empresa, validacao-104, validacao-105). Vizinhas: acesso-facil 45·0, exibicao 28·0, validacao-104 56·0, validacao-105 43·0, varredura 94·0. **Suíte inteira (118 arquivos) × pristine pré-etapa: resultados idênticos, nenhuma falha nova** — os únicos arquivos com números diferentes são os 2 artefatos de caminho já documentados na Etapa 105 (icone-painel 47·1 no vivo × 45·1 na cópia; modelo-a-gpt 60·5 no vivo × ERRO de caminho na cópia), com as mesmas contagens de FAIL.

**Cruzamento de formatos de telefone (instrução adicional dele, 13:49):** contra o pacote já trocado — formatos-celular 38·0, ddd-formatos 110·0, nove-a-mais 36·0, reauditoria-ddd 668·0, verificacao-ddd-completa 384·0, varredura 94·0, leitura-varredura 31·0 = **1.361 casos · 0 falhas** (DDD com/sem zero à esquerda, espaços, traço, parênteses, +55, com/sem o 9; "9 a mais" e DDD inexistente barrando ANTES do SMS). Único vizinho com falhas: busca-imp-digitos 12·13 — pré-existente e idêntico na pristine: a bateria importa currículos e o ACD está TRAVADO "em manutenção" pela Etapa 90 (recusa por desenho, não por formato).

**Grep final:** ZERO '551124507370'/'wa.me/551124507370' no código vivo do candidato (restou só no histórico desta ARQUITETURA e nas baterias, como constante de negação/fixture).

**Backup:** `hidden_files/etapa106-troca-whats-7806/backup-pre/` + suítes em `suite-depois.txt`/`suite-pristine.txt` na mesma pasta.

**Publicação (31 dez 2026):** commits no repo `augustoshow46-ship-it/chance-na-vaga-desafios` — api/participante.js `66decb98`, participante/index.html `17301570`, versao-candidato.json `a116125e`, ARQUITETURA `eb9ced5a` + 9 arquivos de teste (troca-whats e homologacao-central criados no repo nesta etapa: `63aabc45`/`020f0ef1`). **Conferido nos bytes servidos:** `versao-candidato.json` = 1.23; página `/participante/` servida byte a byte idêntica à testada (sha256 b21348fb…), com `wa.me/551124507806` e a exibição (11) 2450-7806, ZERO `wa.me/551124507370`; `/api/ping` ok (kv + panelKey).

## ETAPA 107 — AJUSTE FINAL DA JORNADA DO CANDIDATO (31 dez 2026, especificação do Augusto às 20:29)

**Objetivo:** a jornada vira uma linha reta — ENVIO → CONFIRMAÇÃO → ACOMPANHAMENTO — com os dois botões principais colados num bloco só, a confirmação comemorando e apontando o próximo passo, e a validação aparecendo direto, com o número já preenchido. Sem página intermediária nova, sem clique desnecessário, sem etapa obrigatória nova. Decisões anteriores preservadas: bloco do Código Único + Copiar + Avisar (Etapa 80), validação WhatsApp×SMS com fallback e "Confirmar mais tarde" (Etapas 104/105), 1º envio sem código, painel intocado.

**Mudanças:**
- `desafios/index.html` (home): logo abaixo do botão verde nasce o 🔵 **ACOMPANHAR MINHAS CANDIDATURAS** (href `/participante/?ir=acompanhar`, com repasse de origem/campanha via `data-dest`), colado no mesmo bloco `.envio`, com o selo "Acesso pelo WhatsApp ou SMS"; o verde do envio vira o **#087D49** da especificação e o azul é **#12376B**. A `<p class="linha-independe">` SAIU da vista e virou COLCHETE recolhível (`#abre-independe`/`#bloco-independe`, padrão da Etapa 94). A home não tem botão Instalar (ele vive na página do Desafio e na Área) — nada a mover nela.
- `desafios/profissoes.html`: o mesmo par colado dentro do `.ni-envio` (`.ni-btn-acompanhar` #12376B, verde em #087D49); a `.ni-nota` SAIU e virou fold recolhível (`btnFoldIndepende`/`foldIndepende`, ligado no `wireFold` da página); o `#btnInstalarApp` segue LOGO ABAIXO do bloco; os 8 cartões do painel v2 intactos.
- `participante/index.html`:
  - **Pós-envio:** título vira **"✅ PARABÉNS! SEU CURRÍCULO FOI RECEBIDO."** (HTML + JS da conclusão) e o texto vira a frase dele: "Agora você pode acompanhar suas candidaturas, consultar visualizações e verificar convites para entrevistas." O botão de acompanhar vira `#btn-acompanhar-enviado` **"🔵 ACOMPANHAR MINHA CANDIDATURA"** em #12376B com **pulso suave e TEMPORÁRIO** (`acompanharPulso107`, 5 voltas e para; `prefers-reduced-motion` desliga). O bloco do Código Único gigante + Copiar + Avisar pelo WhatsApp CONTINUA (Etapa 80).
  - **Acompanhar direto:** os Passos 1/2/3 subiram para o topo da tela de consulta (logo após a introdução, que encolheu para 2 linhas); o botão **"▶ Começar"**, a seta e a fileira 1→2→3 SAÍRAM (com o CSS órfão junto); a caixa dos dois códigos e os 3 colchetes desceram para depois dos passos, como referência. O cartão da Maga (guia de voz) segue acima do Passo 1 (âncora de inserção trocada de `btn-comecar` para `passo-1`) e os passos da guia aceitam a tela de resultado como chegada.
  - **Número pré-preenchido:** ao concluir o envio (inclusive o pendente), o celular digitado fica guardado NO APARELHO (`anm_ultimo_celular`, mesma régua do rascunho/sessão: localStorage + espelho); ao abrir o Acompanhar, o campo já vem preenchido e os botões habilitam — só preenche campo vazio, nunca sobrescreve digitação. **Sair** e **Excluir meus dados** apagam o número guardado.
  - **Consulta direta:** a lógica do botão "Ver meu andamento" virou `consultarAgora()`; ao validar o celular com o Código Único já digitado no Passo 1, a consulta roda SOZINHA (mesma sessão, mesma conferência no servidor — nenhum mecanismo de segurança mudou). Sem o código, cai no Passo 3 manual de sempre (com o colchete de recuperar o código).
  - **Identidade:** folha nova `jornada-107-css` — botão WhatsApp da validação (Passo 1 e convite pós-envio) no verde **#168549**.
- Versão do candidato: **1.24** nas 7 páginas + `versao-candidato.json`. Painel intocado (94.8); `api/` intocada.

**Baterias:** nova `teste-jornada-candidato-107` **58·0** (fonte das 3 páginas + geometria no navegador + jornada REAL completa: enviar → PARABÉNS → Acompanhar com número preenchido → código → consulta automática → reenvio sem duplicar, mesmo Código Único). Atualizadas pelo novo fluxo: `teste-varredura-antes-do-codigo` 94·0, `teste-quem-viu-sem-empresa` 35·0, `teste-quem-viu-sem-empresa-exibicao` 28·0, `teste-correcao-envio-0836` 46·0 (inclui limpar o campo pré-preenchido antes de digitar outro número — como a pessoa faz), `teste-modelo-a-gpt` 60·5 (= baseline vivo da Etapa 106; `btn-comecar` entrou nos removidos com aval e os ids novos da etapa nas listas) e os pinos 1.24 (instalar-toque, proveniencia-envio, quem-viu, validacao-104, validacao-105). **Suíte inteira (119 arquivos) × pristine pré-etapa: nenhuma falha nova** — o diff final mostra só os artefatos de caminho já documentados (icone-painel 47·1 no vivo × 45·1 na cópia, mesmo FAIL; instalar-toque e modelo-a-gpt que só rodam no pacote vivo) e a bateria nova. Capturas antes/depois em 360px e 390px conferidas em vista cheia (sem rolagem horizontal, sem corte) em `hidden_files/etapa107-jornada-candidato/capturas/`.

**Backup:** `hidden_files/etapa107-jornada-candidato/backup-pre/pacote/` + suítes em `resultado-pristine.txt`/`resultado-modificado.txt` na mesma pasta.

**Publicação (31 dez 2026):** commits no repo `augustoshow46-ship-it/chance-na-vaga-desafios` — desafios/index.html `e7d51486`, desafios/profissoes.html `808a4503`, desafios/olho-vivo.html `1a653374`, desafios/mente-magica.html `bd5d831f`, participante/index.html `8854319c`, tutorial/index.html `ead6b88f`, atualizacoes/index.html `0df58e6d`, versao-candidato.json `3f3cbddb` + 10 arquivos de teste (a bateria nova criada no repo: `8015f5fe`). **Conferido nos bytes servidos:** `versao-candidato.json` = **1.24**; `/` e `/desafios/profissoes.html` servem o par 🟢 ENVIE + 🔵 ACOMPANHAR MINHAS CANDIDATURAS colado no topo; `/participante/` serve o PARABÉNS, a frase oficial, o botão ACOMPANHAR MINHA CANDIDATURA e o Passo 1 logo após a introdução, sem o botão "Começar".

## ETAPA 108 — ACD: TOTAL VISÍVEL × CONSULTA TRAVADA (31 dez 2026, 23:47)

**Ordem dele:** "Pode contar e mostrar os 66 mil — só não permita consultar eles. Somente eu. Sábado a gente trava de novo." Interpretação conservadora executada: o painel pode EXIBIR O TOTAL da base importada (só a contagem); a CONSULTA aos registros (lista, texto, download, presença nas buscas) continua BLOQUEADA para toda a equipe; só o Augusto com o destrave de diretoria da sessão acessa. A flag `panel:acd:travado` NÃO foi tocada; o lado do candidato não foi tocado.

**Estado encontrado:** o servidor já devolvia o total a TODAS as sessões no `resumoInicio` (`contadores.importados` = SCARD do índice `panel:cvimp:index`, Etapa 82) e a tela ainda chamava `animarContador(el('cont-importados'), …)` — mas a Etapa 90 tinha removido o elemento do quadrado, então o número chegava e não aparecia em lugar nenhum. A linha laranja do gráfico já mostrava a legenda "Arquivo de Currículos" (série por dia, sem total). Faltava só EXIBIR a contagem.

**Mudança (só `painel/index.html` + `painel/versao.json`):** o quadrado ACD da Início volta a ter o número — `<span id="cont-importados">` dentro do botão, com o rótulo "currículos arquivados" e o selo "🔧 em manutenção" de sempre, no mesmo desenho discreto da Etapa 90 (cinza, sigla pequena). Preenchimento novo `mostrarTotalArquivo(...)`: direto, sem animação, formatado pt-BR (60.366). **Total real lido em produção nesta etapa: 60.366** (resumoInicio com login comum E com o do Augusto sem desbloqueio — os dois recebem o mesmo total; `listCurriculosImportados` respondeu 403 "em manutenção" para os dois, e `me.arquivoLiberado=false`).

**Versões:** painel **94.9** (VERSAO_PAINEL + painel/versao.json); candidato intocado (1.24); `api/` intocada.

**Testes:** bateria nova `teste-acd-total-visivel` **18·0** (front com o total dentro do botão + rótulo + selo; setup importa 3 fictícios; recrutador comum recebe importados=3 no resumo SEM vazar nome/código IMP e leva 403 na lista/texto/download e nada na busca por nome; Augusto sem desbloquear idem; Augusto desbloqueado abre lista e texto). `teste-trava-arquivo` **41·4 — as MESMAS 4 falhas da pristine** (pino de versão 94.4 velho + 3 checks de download GET cujo token foi redigido numa sessão antiga; a asserção do quadrado foi atualizada pra regra nova: MOSTRA o total). `teste-quinto-quadrado`: asserções S3/N4 atualizadas (preenchimento novo + formato 4.378); segue ERRO no bloco de navegador, como na pristine (expectativas da era Etapa 82). Vizinhas idênticas à pristine: linha-laranja 28·0, nova-navegacao 44·1, inicio-definitivo 38·1, modelo-a-gpt 60·5, importados-paginacao 3·14, menu-celular 64·0, nome-augusto 33·0, grafico-duas-cores 11·0, autoupdate-painel 19·0, checagem-geral 3·0, acesso-facil 45·0. Pinos de versão 94.8→94.9 atualizados em 15 baterias. **Suíte inteira (120 arquivos) × pristine pré-etapa: nenhuma falha nova** — o diff bruto mostra só a bateria nova (18·0) e dois desvios PROVADOS instáveis sob carga (correcao-capacidade e bloqueio-menor: reexecutadas 2× em cada árvore, 20·0 e 27·0 nas duas; arquivos em `hidden_files/etapa108-acd-total-visivel/`).

**Capturas:** antes/depois do quadrado e da abertura a 390px em `hidden_files/etapa108-acd-total-visivel/capturas/` (mock com o total real 60.366, sessão comum): depois mostra "ACD · 60.366 currículos arquivados · 🔧 em manutenção", sem rolagem horizontal.

**Backup:** `hidden_files/etapa108-acd-total-visivel/backup-pre/pacote/` + suítes em `resultado-pristine.txt`/`resultado-modificado.txt` na mesma pasta.

## ETAPA 109 — REESTRUTURAÇÃO DA EXPERIÊNCIA DO CANDIDATO — PRÉVIA (01 jan 2027, 12:43)

**Ordem dele:** "PROJETO DE REESTRUTURAÇÃO — CHANCE NA VAGA": home nova com SOMENTE 3 botões grandes (🟢 ENVIAR MEU CURRÍCULO "100% gratuito" · 🔵 MINHAS CANDIDATURAS · 🟠 VAGAS E OPORTUNIDADES) + "🎧 Preciso de ajuda" pequeno + rodapé "🔒 Candidatura gratuita"; paleta nova (verde #087B43 · azul #153F82 · laranja #C56B08 · fundo #F5F7FA · texto #142F4C). **FASE DESTA ETAPA (item 10 da especificação dele): construir em PRÉVIA, testar o fluxo completo e entregar para aprovação — a home pública NÃO foi substituída.**

**Onde mora a prévia:** rota nova `/previa-nova-home/` no mesmo domínio, com faixa "🧪 PRÉVIA" no topo da home e `no-store` próprio no `vercel.json`. Quatro arquivos novos: `index.html` (a home de 3 botões, com o repasse de `?vaga=`/`?origem=` da home atual), `area.html` (cópia adaptada de `participante/index.html`), `vagas.html` e `ajuda.html`. Versões oficiais seguem: candidato **1.24**, painel **94.9** — nenhum arquivo oficial do candidato ou do painel foi alterado.

**`previa-nova-home/area.html` (a cópia):** paleta nova nas variáveis (fundo/texto/verde/azul; o verde #168549 do botão WhatsApp da validação foi MANTIDO — a especificação nova não cita esse botão); acompanhar renomeado **MINHAS CANDIDATURAS** (título da tela, cabeçalho da página e botões), com os textos do Desafio fora do acompanhamento (convite e parágrafo da pontuação removidos da área; a lista de participações — histórico real — fica, no colchete de sempre) e o cabeçalho da tela de exclusão neutralizado; **resumo novo no topo do resultado** (`#mc-resumo`, preenchido por `pintarResumoMC` a partir da MESMA resposta do `consultar`: Código Único grande, celular validado, currículo recebido + data, destino vaga/área, nº de visualizações, nº de empresas que tentaram contato, nº de recados — tudo real, zero aparece como zero); **destino com TRÊS opções** — os chips viram VAGA ANUNCIADA / BANCO DE OPORTUNIDADES / **AMBAS AS OPÇÕES** (o chip AMBAS marca/desmarca os dois destinos de sempre e é refletido por `pintarDestinos`; por baixo, o envio é o mesmo); links internos apontam para a prévia; cookie da sessão com `Path=/previa-nova-home/`; **script de autoatualização REMOVIDO da cópia** (a prévia é uma foto fixa para aprovação; a página oficial segue com a autoatualização dela).

**`previa-nova-home/vagas.html`:** duas portas — 🔵 **Vagas Chance na Vaga** (lê a ação nova da API; cada vaga com prazo e botão "Candidatar-me a esta vaga" que cai no envio já amarrado pelo `?vaga=`) e 🟠 **Oportunidades do mercado** (os 3 itens REAIS do Radar vigente, extraídos da página do Desafio: Cate, PM-SP e Ypê); busca por texto nas duas portas e filtro de modalidade nas externas; **REGRA NOVA aplicada: oportunidade com prazo encerrado sai sozinha das ativas** — a do Cate (prazo 30/12/2026) já não aparece, provando a regra com dado real; externas identificadas como externas e apontando para o site oficial do anunciante.

**API (`api/participante.js`) — ação NOVA e aditiva `listarVagasPlataforma`:** lê o índice `panel:vagalink:index`, ignora link desativado e link com `periodoAte` anterior a hoje (America/Sao_Paulo) e devolve SÓ `{id, vagaTexto, periodoAte}` — **nunca** o nome da empresa (Etapa 98), nunca o WhatsApp do link e nunca a modalidade A/B/C (é o canal interno de entrega, não a modalidade de trabalho). Rate-limit por IP no padrão das demais ações públicas. Nenhum comportamento existente mudou.

**`previa-nova-home/ajuda.html`:** acordeão simples com os 5 temas da especificação (enviar currículo, validação, recuperar acesso/Código Único, dúvidas sobre candidaturas, segurança e privacidade) + o atendimento da Maga (guia por voz na tela de envio, conforme a disponibilidade real) — e o aviso honesto de que o 7806 envia o código e **não é canal de conversa**.

**Regras sagradas preservadas na prévia:** 1º envio sem validação (o envio NUNCA é bloqueado); "Confirmar mais tarde" continua; validação integrada ao pós-envio com WhatsApp 1ª opção e fallback atual; reenvio do mesmo celular mantém o mesmo Código Único (provado); Desafio, Simulador, Profissões e Salários e Radar seguem existindo nas páginas oficiais (só saíram da home nova); painel do recrutador intocado.

**Testes:** bateria nova `teste-reestruturacao-109` **50·0** (fonte das 4 telas + API semeada: ativa entra, vencida e desativada ficam fora, resposta sem empresa/WhatsApp/modalidade + jornada REAL completa na prévia: home → AMBAS → PARABÉNS + código → validar → Minhas Candidaturas com o resumo real → reenvio sem duplicar + vagas com expiração e filtros + ajuda). **Suíte inteira (122 arquivos) × pristine pré-etapa: nenhuma falha nova** — o diff mostra só a bateria nova e os artefatos de caminho já documentados (icone-painel 47·1 no vivo × 45·1 na cópia, mesmo FAIL; modelo-a-gpt e os testes de tutorial, que dependem de arquivos fora do tar de backup — tutorial.mp4 excluído do pacote de backup). Capturas 360/390/desktop conferidas em vista cheia em `hidden_files/etapa109-reestruturacao-candidato/capturas/`.

**Backup:** `hidden_files/etapa109-reestruturacao-candidato/backup-pre/pacote-pre109.tar.gz` + `checksums-pre.txt` (sha256 de painel, api/panel, participante, desafios e vercel.json ANTES da etapa).

**Pontos da especificação que conflitam com regras anteriores (listados para decisão dele, NÃO decididos aqui):** (1) o item 4, passo 6, põe "Confirmar o celular" como passo do envio × a regra sagrada dele (1º envio sem validação; validação nunca bloqueia) — a prévia manteve a regra sagrada; (2) a paleta nova substitui a da Etapa 107, especificada por ele em 31 dez, e não cita o verde #168549 do botão WhatsApp da validação (mantido na prévia); (3) os rótulos dos destinos da Etapa 93 ("Vi uma vaga e quero me candidatar a ELA" × "Não estou me candidatando a nenhuma vaga agora") viraram os nomes da especificação nova (Vaga anunciada / Banco / Ambas), mantidas as frases de esclarecimento; (4) a sequência do item 4 não menciona o convite do Desafio dentro do fluxo de envio — o convite foi preservado na prévia (formulário atual preservado); (5) "remover o Desafio do acompanhamento" × o histórico real de participações exibido na área (rótulos e textos neutralizados; os dados do histórico ficam); (6) a regra "forma nova substitui a velha" × a coexistência home atual × prévia (o item 10 da especificação manda prévia primeiro); (7) o filtro de modalidade não se aplica às vagas da plataforma: os links de vaga não guardam modalidade de trabalho (A/B/C é canal interno) — a porta CNV tem busca por texto; a modalidade filtra só as externas.

## ETAPA 110 — PUBLICAÇÃO DA NOVA HOME (01 jan 2027, 13:28 + correção 13:51)

**Ordem dele:** "Pode publicar a nova home" (01 jan 2027, 13:28) — a prévia da Etapa 109 foi PROMOVIDA às rotas oficiais do candidato. **Correção dele no meio da etapa (nota de voz, 13:51):** o **BANNER ROLANTE DAS PLATAFORMAS (Etapa 54) FICA** no topo da nova home, acima do cabeçalho "CHANCE NA VAGA" — **sobrescreve o item 3 da especificação** da reestruturação (que mandava tirar a faixa da home). A faixa entrou EXATA como é na página do Desafio: nomes do Brasil e do exterior, só texto, sem link e sem logomarca, rolando sem parar (trilha duplicada, emenda em −50%, pausa com `prefers-reduced-motion`).

**O que foi publicado:**
- **`index.html` NOVO na raiz** — a nova home (3 botões 🟢/🔵/🟠 + 🎧 ajuda + rodapé gratuito, paleta #087B43/#153F82/#C56B08) mora em `/`; o `vercel.json` perdeu o redirect `/` → `/desafios/`. Botões apontam pras rotas oficiais (`/participante/?ir=enviar`, `/participante/?ir=acompanhar`, `/vagas.html`, `/ajuda.html`), com o repasse de `?vaga=`/`?origem=` de sempre. **Banner das plataformas no topo** (correção das 13:51). Autoatualização do candidato ATIVA (1.25) com o selo "Atualizado em".
- **`participante/index.html`** — recebeu as adaptações da `area.html` da prévia (paleta nova, destino com TRÊS opções incl. AMBAS, Minhas Candidaturas com o resumo de dados reais, textos do Desafio fora do acompanhamento), com os ajustes de oficialização: links internos oficiais, cookie `Path=/participante/`, link de compartilhar `/participante/`, botões "⬆ Voltar ao início" pra raiz e a **autoatualização de volta (1.25)**.
- **`vagas.html` e `ajuda.html` NOVOS na raiz** — as telas da prévia promovidas (duas portas + expiração automática; ajuda em 6 seções), links oficiais e autoatualização 1.25.
- **APOSENTADAS (forma nova substitui a velha):** `desafios/index.html` (a home velha) e os 4 arquivos de `previa-nova-home/` foram APAGADOS do repo; o `vercel.json` redireciona `/desafios`, `/desafios/`, `/desafios/index.html`, `/previa-nova-home`, `/previa-nova-home/` e `/previa-nova-home/:path*` → `/`. Nenhum link antigo quebra: anúncios, `?vaga=`, `?origem=`, `/desafios/profissoes.html` (e as outras páginas), `/participante/`, `/painel/` e `/painel1/` seguem nos endereços de sempre. `no-store` novo para `/index.html`, `/vagas.html` e `/ajuda.html`.
- **Versões:** candidato **1.25** (`VERSAO_CANDIDATO` em TODAS as páginas do candidato + `versao-candidato.json`); painel **94.9 INTOCADO** (sha256 idêntico ao pré-etapa, local e servido); `api/` intocada nesta etapa (a ação `listarVagasPlataforma` já era da Etapa 109).

**Defeito REAL achado pela auditoria e corrigido ANTES de publicar (não foi pro ar):** na cópia da prévia, o `<label>` do destino BANCO **não era fechado** e a opção **AMBAS nascia aninhada dentro dele** — a 390px a AMBAS ficava espremida ao lado do Banco e **vazava 25px pra fora da tela** (medido; a bateria `teste-botao-voltar` B11 acusou). Correção de UMA linha (`</label>` no lugar certo): as três opções empilham em largura cheia, overflow **zero**. A prévia aprovada tinha o defeito latente — a home em si estava certa; quem quebrou foi a tela de envio, e foi a suíte da publicação que pegou.

**Testes:** bateria nova `teste-reestruturacao-110` **60·0** (fontes das 4 telas oficiais + banner rolando de verdade no navegador (animação `bpRolar` andando, acima do cabeçalho) + rotas aposentadas 404 local/redirect no `vercel.json` + jornada REAL completa na raiz oficial: home → AMBAS → PARABÉNS + código → validar → Minhas Candidaturas com resumo real → reenvio sem duplicar). A bateria 109 foi aposentada junto com a prévia. Pinos atualizados SÓ onde a mudança é a própria etapa: `teste-jornada-candidato-107` 58·0 (seção da home reescrita pra home nova; cor do pós-envio #153F82), `teste-botao-voltar` 47·0 (voltar → raiz), `teste-cache-html` 27·0 (redirects novos), `teste-destinos-claros` 33·0 (VAGA ANUNCIADA), `teste-enxugar` 43·0 (Minhas Candidaturas), versão 1.25 em proveniencia-envio/quem-viu/validacao-104/validacao-105/instalar-toque. **Suíte inteira (122 arquivos) × pristine pré-etapa: nenhuma falha nova** — os únicos desvios são os artefatos de caminho já documentados (icone-painel 47·1 no vivo × 45·1 na cópia, mesmo FAIL; modelo-a-gpt 60·5 no vivo × ERRO de caminho na cópia). Capturas 360/390/desktop da home oficial (com o banner) e das telas ligadas conferidas em vista cheia em `hidden_files/etapa110-publicar-nova-home/capturas/`.

**Verificação em produção:** bytes servidos na raiz = a home nova (3 botões + banner, sem a faixa de prévia); `/versao-candidato.json` = 1.25; `/participante/` serve a área promovida; `/vagas.html` e `/ajuda.html` no ar; `/previa-nova-home/` e `/desafios/` respondem redirect pra raiz; `/desafios/profissoes.html` segue no ar; auditoria do painel em produção (login comum + admin, `me`, `resumoInicio`, `funilValidacao`, busca por código) íntegra — a engrenagem dos dois lados segue de pé.

**Backup:** `hidden_files/etapa110-publicar-nova-home/backup-pre/pacote-pre110.tar.gz` + `checksums-pre.txt`.

## ETAPA 111 — CORREÇÃO DA TELA ANTIGA PRESA NO APARELHO (02 jan 2027)

**Ordem dele:** ele abriu a ferramenta no iPhone (01:47) e viu a home ANTIGA (v1.24), com a captura: "Essa daqui não é a nova". A fase de diagnóstico provou a causa; ele aprovou a correção em palavras claras em 02 jan, 05:40: "Pode ir, aplica a correção".

**Causa (provada na fase de diagnóstico, não rediagnosticada):** servidor limpo — a raiz serve só a home nova com no-store e nunca houve service worker de cache na raiz (o único SW era o de push em /participante/). A página antiga vive só no aparelho: antes da Etapa 110, `/` redirecionava pra `/desafios/` e a home era `desafios/index.html` v1.24; o ícone/aba guarda esse endereço antigo e o iOS restaura a página salva sem navegar; o autoupdate antigo recarregava a mesma URL e dependia de redirect 307 (/desafios/ → /).

**A correção aplicada:**
1. **vercel.json — rewrites no lugar de redirects:** /desafios, /desafios/ e /desafios/index.html viraram REWRITE pra /index.html — a home nova é servida NO endereço antigo (200 + no-store, headers já existentes + novo pra /desafios), sem salto de redirect. Header no-store novo também pra /sw.js. Redirects da prévia e rewrites do /painel1 intactos.
2. **/sw.js NOVO na raiz:** install com skipWaiting; no activate APAGA TODOS os caches do domínio e clients.claim; fetch rede-primeiro SÓ pras navegações (mode navigate) das páginas do candidato, com fallback pra última cópia guardada e pra raiz como último recurso; qualquer outra requisição (painel, API, arquivos) NÃO é tocada. O push segue no /participante/sw.js, intocado, e o recurso de instalar o app não muda (o worker não é requisito dele e o manifest segue o mesmo).
3. **Autoupdate v2 nas 9 páginas do candidato — versão 1.26** (bloco segue byte-idêntico nas 9): (a) na divergência de versão, em vez de location.reload() da mesma URL, NAVEGA com location.replace() pra mesma página + ?atualizacao=<versão nova> — endereço nunca cacheado, que derrota a cópia local; ao abrir, a página limpa o parâmetro via history.replaceState (mantém ?vaga=/?origem=/?ir=); (b) gatilho extra em pageshow PERSISTIDO (página restaurada da memória confere a versão na hora); (c) registro do /sw.js. Trava anti-loop (1 navegação/5 min) e adiamento com formulário em preenchimento preservados.

**Testes:** bateria nova `test/teste-pagina-antiga-111.mjs` **23·0** — fonte (vercel.json, sw.js, bloco idêntico nas 9, painel intocado, fixture v1.24 real) + 3 cenários de navegador: (A) aparelho preso reproduzido com a fixture v1.24 servida como "cópia do aparelho" em /desafios/ → o reload dela cai na home nova pelo rewrite, no mesmo endereço, resposta 200, SEM nenhum gesto; (B) página nova × cache-eterno dirigido pelo servidor (a URL pura sempre devolve a 1.26 enquanto o JSON anuncia 1.27) → a página escapa pela URL ?atualizacao=1.27, vira 1.27 e limpa o parâmetro; (C) worker: caches lixo pré-semeados somem no activate, offline a navegação do candidato sai da última cópia e o PAINEL offline NÃO é interceptado (a navegação falha — o worker não toca nele). Lição de laboratório: documento servido via req.respond() do Puppeteer faz o Chrome resolver a navegação com query na memória, sem requisição observável — por isso o cenário B é dirigido pelo servidor (HTTP de verdade, como a Vercel). Pinos atualizados SÓ onde a mudança é a própria etapa: versão 1.26 em reestruturacao-110/cache-html/jornada-107/proveniencia/quem-viu/validacao-104/validacao-105/instalar-toque (+ T5 do 110 e as checagens de redirect do cache-html reescritas pros rewrites). **Suíte inteira (123 arquivos) × pristine pré-etapa: nenhuma falha nova** — o diff tem só: cache-html 27·0 → 29·0 (as 2 checagens novas), a bateria nova 23·0 e os artefatos de caminho já documentados (icone-painel 45·1 na cópia × 47·1 no vivo, mesmo FAIL; modelo-a-gpt ERRO de caminho na cópia × 60·5 no vivo). **Observação honesta:** um bloco de baterias do painel (buscas/importação) falha hoje de forma idêntica nas DUAS cópias, inclusive isoladas — a importação local responde "🔧 O Arquivo de Currículos está em manutenção" (a trava da Etapa 108 no ambiente de teste local); é pré-existente, está em código que esta etapa NÃO tocou (api/ e painel/ byte-idênticos ao pristine) e não tem relação com a correção; fica registrado pra investigação própria, sem bloquear a etapa.

**Verificação em produção (bytes servidos, 02 jan ~06:30):** `/` → 200, 1.26, byte-igual ao local, no-store · **`/desafios/` → 200 (rewrite, sem salto), servindo a home nova byte-idêntica, com no-store** · `/desafios` e `/desafios/index.html` → 200 com a home nova · `/sw.js` → 200 byte-igual, no-store · `/versao-candidato.json` → {"versao":"1.26"} · `/painel/` → 94.9 byte-igual (intocado) · `/participante/` → 1.26 byte-igual.

**O gesto dele no aparelho continua necessário** (nenhuma mudança de servidor alcança uma página que nunca navega): fechar a ferramenta por completo e reabrir; se o ícone seguir abrindo a antiga, apagar o ícone e entrar pelo Safari em desafios.chancenavaga.com.br. Com a correção, quem voltar pelo endereço antigo /desafios/ recebe a home nova direto no endereço (rewrite), e as páginas novas ganham o resgate ?atualizacao= + o worker — mas a cópia v1.24 já restaurada na memória do aparelho dele só sai com o gesto de fechar/reabrir.

**Backup:** pré-111 da fase de diagnóstico em `hidden_files/etapa111-pagina-antiga-pres/backup-pre/pacote-pre111.tar.gz` + cópia pristine pré-111 em `hidden_files/etapa111-pagina-antiga/pristine-pre111/`.
