const sequelize = require("../config");
const Organizacao = require("./Organizacao");
const Plano = require("./Plano");
const PedidoDemonstracao = require("./PedidoDemonstracao");
const Subscricao = require("./Subscricao");
const Usuario = require("./Usuario");
const LoginLog = require("./LoginLog");
const Cliente = require("./Cliente");
const Categoria = require("./Categoria");
const Material = require("./Material");
const MovimentoEstoque = require("./MovimentoEstoque");
const Orcamento = require("./Orcamento");
const OrcamentoItem = require("./OrcamentoItem");
const OrcamentoMaterial = require("./OrcamentoMaterial");
const OrdemProducao = require("./OrdemProducao");
const PreImpressao = require("./PreImpressao");
const Impressao = require("./Impressao");
const Acabamento = require("./Acabamento");
const Qualidade = require("./Qualidade");
const ReservaEstoque = require("./ReservaEstoque");
const Faturacao = require("./Faturacao");
const FaturaAnexo = require("./FaturaAnexo");
const Sistema = require("./Sistema");
const Seguranca = require("./Seguranca");
const Fornecedor = require("./Fornecedor");
const Sequencia = require("./Sequencia");
const Pedido = require("./Pedido");
const PedidoItem = require("./PedidoItem");
const Importacao = require("./Importacao");
const ImportacaoDocumento = require("./ImportacaoDocumento");
const Cotacao = require("./Cotacao");
const CotacaoAnexo = require("./CotacaoAnexo");
const RequisicaoMaterial = require("./RequisicaoMaterial");
const RequisicaoMaterialItem = require("./RequisicaoMaterialItem");
const OrcamentoServico = require("./OrcamentoServico");
const Servico = require("./Servico");
const ServicoExecucao = require("./ServicoExecucao");
const Maquina = require("./Maquina");
const Notificacao = require("./Notificacao");
const ContaBancaria = require("./ContaBancaria");
const TesourariaMovimento = require("./TesourariaMovimento");
const TesourariaAnexo = require("./TesourariaAnexo");
const Divida = require("./Divida");
const SerieAGT = require("./SerieAGT");
const AgtConfiguracao = require("./AgtConfiguracao");
const Bem = require("./Bem");
const TermoGuarda = require("./TermoGuarda");
const ColaboradorSghr = require("./ColaboradorSghr");
const SghrConfiguracao = require("./SghrConfiguracao");
const SuporteUsuario = require("./SuporteUsuario");
const SuporteAuditoria = require("./SuporteAuditoria");
const Auditoria = require("./Auditoria");
const CaixaSessao = require("./CaixaSessao");
const RateioCusto = require("./RateioCusto");
const Proposta = require("./Proposta");
const PropostaEvento = require("./PropostaEvento");
const PropostaDocumento = require("./PropostaDocumento");
const ClienteDocumento = require("./ClienteDocumento");
const FechoDiario = require("./FechoDiario");
const FechoComissao = require("./FechoComissao");
const MetaUnidade = require("./MetaUnidade");
const AprovacaoGestao = require("./AprovacaoGestao");
const TravaSistemica = require("./TravaSistemica");
const ReuniaoSemanal = require("./ReuniaoSemanal");
const AcaoSemanal = require("./AcaoSemanal");
const VisaoGeralAnexo = require("./VisaoGeralAnexo");
const MarketingCampanha = require("./MarketingCampanha");
const MarketingLead = require("./MarketingLead");
const MarketingCatalogo = require("./MarketingCatalogo");
const MarketingPublicacao = require("./MarketingPublicacao");
const MarketingConfiguracao = require("./MarketingConfiguracao");
const UnidadeNegocio = require("./UnidadeNegocio");

SuporteUsuario.hasMany(SuporteAuditoria, { foreignKey: "suporte_usuario_id" });
SuporteAuditoria.belongsTo(SuporteUsuario, { foreignKey: "suporte_usuario_id" });

Organizacao.hasMany(Usuario, { foreignKey: "organizacao_id" });
Usuario.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Plano.hasMany(Organizacao, { foreignKey: "plano_id", as: "organizacoes" });
Organizacao.belongsTo(Plano, { foreignKey: "plano_id", as: "plano" });

PedidoDemonstracao.belongsTo(Organizacao, { foreignKey: "organizacao_id", as: "organizacao" });

Organizacao.hasMany(Subscricao, { foreignKey: "organizacao_id", as: "subscricoes" });
Subscricao.belongsTo(Organizacao, { foreignKey: "organizacao_id", as: "organizacao" });
Plano.hasMany(Subscricao, { foreignKey: "plano_id", as: "subscricoes" });
Subscricao.belongsTo(Plano, { foreignKey: "plano_id", as: "plano" });
PedidoDemonstracao.hasMany(Subscricao, { foreignKey: "pedido_demonstracao_id", as: "subscricoes" });
Subscricao.belongsTo(PedidoDemonstracao, { foreignKey: "pedido_demonstracao_id", as: "pedido_demonstracao" });

Organizacao.hasMany(LoginLog, { foreignKey: "organizacao_id" });
LoginLog.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(LoginLog, { foreignKey: "usuario_id" });
LoginLog.belongsTo(Usuario, { foreignKey: "usuario_id" });

Organizacao.hasMany(Auditoria, { foreignKey: "organizacao_id" });
Auditoria.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(Auditoria, { foreignKey: "usuario_id" });
Auditoria.belongsTo(Usuario, { foreignKey: "usuario_id" });

Organizacao.hasMany(Cliente, { foreignKey: "organizacao_id" });
Cliente.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(MarketingCampanha, { foreignKey: "organizacao_id" });
MarketingCampanha.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(MarketingLead, { foreignKey: "organizacao_id" });
MarketingLead.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(MarketingCatalogo, { foreignKey: "organizacao_id" });
MarketingCatalogo.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(MarketingPublicacao, { foreignKey: "organizacao_id" });
MarketingPublicacao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasOne(MarketingConfiguracao, { foreignKey: "organizacao_id" });
MarketingConfiguracao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(UnidadeNegocio, { foreignKey: "organizacao_id" });
UnidadeNegocio.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

// Cada publicação pode gerar leads; o lead guarda a publicação de origem.
MarketingPublicacao.hasMany(MarketingLead, { foreignKey: "publicacao_id", as: "leads" });
MarketingLead.belongsTo(MarketingPublicacao, { foreignKey: "publicacao_id", as: "publicacao" });

// Lead convertido gera um cliente na área Comercial.
Cliente.hasMany(MarketingLead, { foreignKey: "cliente_id", as: "leads_convertidos" });
MarketingLead.belongsTo(Cliente, { foreignKey: "cliente_id", as: "cliente" });

Organizacao.hasMany(ClienteDocumento, { foreignKey: "organizacao_id" });
ClienteDocumento.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(ClienteDocumento, { foreignKey: "cliente_id", as: "documentos" });
ClienteDocumento.belongsTo(Cliente, { foreignKey: "cliente_id" });

Organizacao.hasMany(Categoria, { foreignKey: "organizacao_id" });
Categoria.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(Fornecedor, { foreignKey: "organizacao_id" });
Fornecedor.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(Material, { foreignKey: "organizacao_id" });
Material.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
  Categoria.hasMany(Material, { foreignKey: "categoria_id", as: "materiais" });
  Material.belongsTo(Categoria, { foreignKey: "categoria_id", as: "categoria" });

Categoria.hasMany(Maquina, { foreignKey: "categoria_id", as: "maquinas" });
  Maquina.belongsTo(Categoria, { foreignKey: "categoria_id", as: "categoria" });

Organizacao.hasMany(MovimentoEstoque, { foreignKey: "organizacao_id" });
MovimentoEstoque.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Material.hasMany(MovimentoEstoque, { foreignKey: "material_id" });
MovimentoEstoque.belongsTo(Material, { foreignKey: "material_id" });

Organizacao.hasMany(Orcamento, { foreignKey: "organizacao_id" });
Orcamento.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(Orcamento, { foreignKey: "cliente_id" });
Orcamento.belongsTo(Cliente, { foreignKey: "cliente_id" });
Orcamento.hasMany(OrcamentoItem, { foreignKey: "orcamento_id" });
OrcamentoItem.belongsTo(Orcamento, { foreignKey: "orcamento_id" });
OrcamentoItem.hasMany(OrcamentoMaterial, { foreignKey: "orcamento_item_id", as: "materiais" });
OrcamentoMaterial.belongsTo(OrcamentoItem, { foreignKey: "orcamento_item_id" });
Orcamento.hasMany(OrcamentoServico, { foreignKey: "orcamento_id", as: "servicos" });
OrcamentoServico.belongsTo(Orcamento, { foreignKey: "orcamento_id" });
Material.hasMany(OrcamentoMaterial, { foreignKey: "material_id" });
OrcamentoMaterial.belongsTo(Material, { foreignKey: "material_id" });

Organizacao.hasMany(Servico, { foreignKey: "organizacao_id" });
Servico.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Categoria.hasMany(Servico, { foreignKey: "categoria_id", as: "servicos" });
Servico.belongsTo(Categoria, { foreignKey: "categoria_id", as: "categoria" });
OrcamentoServico.belongsTo(Servico, { foreignKey: "servico_id", as: "servicoCatalogo" });

// Serviços executados pela equipa (módulo Recursos Humanos).
Organizacao.hasMany(ServicoExecucao, { foreignKey: "organizacao_id" });
ServicoExecucao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
ServicoExecucao.belongsTo(Servico, { foreignKey: "servico_id", as: "servicoCatalogo" });
Usuario.hasMany(ServicoExecucao, { foreignKey: "usuario_id" });
ServicoExecucao.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

Organizacao.hasMany(OrdemProducao, { foreignKey: "organizacao_id" });
OrdemProducao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(OrdemProducao, { foreignKey: "cliente_id" });
OrdemProducao.belongsTo(Cliente, { foreignKey: "cliente_id" });
Orcamento.hasMany(OrdemProducao, { foreignKey: "orcamento_id" });
OrdemProducao.belongsTo(Orcamento, { foreignKey: "orcamento_id" });

Organizacao.hasMany(PreImpressao, { foreignKey: "organizacao_id" });
PreImpressao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
OrdemProducao.hasMany(PreImpressao, { foreignKey: "ordem_producao_id" });
PreImpressao.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });

Organizacao.hasMany(Impressao, { foreignKey: "organizacao_id" });
Impressao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
OrdemProducao.hasMany(Impressao, { foreignKey: "ordem_producao_id" });
Impressao.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });

Organizacao.hasMany(Acabamento, { foreignKey: "organizacao_id" });
Acabamento.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
OrdemProducao.hasMany(Acabamento, { foreignKey: "ordem_producao_id" });
Acabamento.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });

Organizacao.hasMany(Qualidade, { foreignKey: "organizacao_id" });
Qualidade.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
OrdemProducao.hasMany(Qualidade, { foreignKey: "ordem_producao_id" });
Qualidade.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });

Organizacao.hasMany(ReservaEstoque, { foreignKey: "organizacao_id" });
ReservaEstoque.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
OrdemProducao.hasMany(ReservaEstoque, { foreignKey: "ordem_producao_id" });
ReservaEstoque.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });
Material.hasMany(ReservaEstoque, { foreignKey: "material_id" });
ReservaEstoque.belongsTo(Material, { foreignKey: "material_id" });

Organizacao.hasMany(Faturacao, { foreignKey: "organizacao_id" });
Faturacao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Orcamento.hasMany(Faturacao, { foreignKey: "orcamento_id" });
Faturacao.belongsTo(Orcamento, { foreignKey: "orcamento_id" });
Cliente.hasMany(Faturacao, { foreignKey: "cliente_id" });
Faturacao.belongsTo(Cliente, { foreignKey: "cliente_id" });
OrdemProducao.hasMany(Faturacao, { foreignKey: "ordem_producao_id" });
Faturacao.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id" });

Faturacao.hasMany(FaturaAnexo, { foreignKey: "fatura_id", as: "anexos" });
FaturaAnexo.belongsTo(Faturacao, { foreignKey: "fatura_id" });

Organizacao.hasMany(SerieAGT, { foreignKey: "organizacao_id" });
SerieAGT.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasOne(AgtConfiguracao, { foreignKey: "organizacao_id" });
AgtConfiguracao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasOne(SghrConfiguracao, { foreignKey: "organizacao_id" });
SghrConfiguracao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(Bem, { foreignKey: "organizacao_id" });
Bem.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(TermoGuarda, { foreignKey: "organizacao_id" });
TermoGuarda.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Bem.hasMany(TermoGuarda, { foreignKey: "bem_id", as: "termos_guarda" });
TermoGuarda.belongsTo(Bem, { foreignKey: "bem_id", as: "bem" });

Organizacao.hasOne(Sistema, { foreignKey: "organizacao_id" });
Sistema.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasOne(Seguranca, { foreignKey: "organizacao_id" });
Seguranca.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasOne(Sequencia, { foreignKey: "organizacao_id" });
Sequencia.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(Pedido, { foreignKey: "organizacao_id" });
Pedido.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

// Importação e despacho aduaneiro (Compras F06): ligada à ordem de compra.
Organizacao.hasMany(Importacao, { foreignKey: "organizacao_id" });
Importacao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Pedido.hasMany(Importacao, { foreignKey: "pedido_id", as: "importacoes" });
Importacao.belongsTo(Pedido, { foreignKey: "pedido_id" });
Importacao.belongsTo(Cliente, { foreignKey: "fornecedor_id", as: "fornecedor" });
Usuario.hasMany(Importacao, { foreignKey: "usuario_id", as: "importacoes" });
Importacao.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });
Importacao.hasMany(ImportacaoDocumento, { foreignKey: "importacao_id", as: "documentos_ficheiros" });
ImportacaoDocumento.belongsTo(Importacao, { foreignKey: "importacao_id" });

Organizacao.hasMany(Cotacao, { foreignKey: "organizacao_id" });
Cotacao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cotacao.hasMany(CotacaoAnexo, { foreignKey: "cotacao_id", as: "anexos" });
CotacaoAnexo.belongsTo(Cotacao, { foreignKey: "cotacao_id" });
Pedido.hasMany(PedidoItem, { foreignKey: "pedido_id" });
PedidoItem.belongsTo(Pedido, { foreignKey: "pedido_id" });
Material.hasMany(PedidoItem, { foreignKey: "material_id" });
PedidoItem.belongsTo(Material, { foreignKey: "material_id" });

Organizacao.hasMany(RequisicaoMaterial, { foreignKey: "organizacao_id" });
RequisicaoMaterial.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(RequisicaoMaterial, { foreignKey: "cliente_id" });
RequisicaoMaterial.belongsTo(Cliente, { foreignKey: "cliente_id", as: "cliente" });
OrdemProducao.hasMany(RequisicaoMaterial, { foreignKey: "ordem_producao_id", as: "requisicoes_material" });
RequisicaoMaterial.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id", as: "ordem_producao" });
RequisicaoMaterial.hasMany(RequisicaoMaterialItem, { foreignKey: "requisicao_id", as: "itens" });
RequisicaoMaterialItem.belongsTo(RequisicaoMaterial, { foreignKey: "requisicao_id" });
Material.hasMany(RequisicaoMaterialItem, { foreignKey: "material_id" });
RequisicaoMaterialItem.belongsTo(Material, { foreignKey: "material_id" });
Usuario.hasMany(RequisicaoMaterial, { foreignKey: "usuario_id" });
RequisicaoMaterial.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

Organizacao.hasMany(Notificacao, { foreignKey: "organizacao_id" });
Notificacao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(ContaBancaria, { foreignKey: "organizacao_id" });
ContaBancaria.belongsTo(Organizacao, { foreignKey: "organizacao_id" });

Organizacao.hasMany(TesourariaMovimento, { foreignKey: "organizacao_id" });
TesourariaMovimento.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
ContaBancaria.hasMany(TesourariaMovimento, { foreignKey: "conta_bancaria_id", as: "movimentos" });
TesourariaMovimento.belongsTo(ContaBancaria, { foreignKey: "conta_bancaria_id", as: "conta" });
Cliente.hasMany(TesourariaMovimento, { foreignKey: "cliente_id" });
TesourariaMovimento.belongsTo(Cliente, { foreignKey: "cliente_id", as: "cliente" });
Faturacao.hasMany(TesourariaMovimento, { foreignKey: "fatura_id" });
TesourariaMovimento.belongsTo(Faturacao, { foreignKey: "fatura_id", as: "fatura" });
TesourariaMovimento.belongsTo(ContaBancaria, { foreignKey: "conta_destino_id", as: "contaDestino" });
Usuario.hasMany(TesourariaMovimento, { foreignKey: "usuario_id" });
TesourariaMovimento.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });
Usuario.hasMany(TesourariaMovimento, { foreignKey: "aprovado_por", as: "aprovacoes" });
TesourariaMovimento.belongsTo(Usuario, { foreignKey: "aprovado_por", as: "aprovador" });

TesourariaMovimento.hasMany(TesourariaAnexo, { foreignKey: "movimento_id", as: "anexos" });
TesourariaAnexo.belongsTo(TesourariaMovimento, { foreignKey: "movimento_id" });

Organizacao.hasMany(Divida, { foreignKey: "organizacao_id" });
Divida.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(Divida, { foreignKey: "cliente_id", as: "dividas" });
Divida.belongsTo(Cliente, { foreignKey: "cliente_id", as: "cliente" });
Faturacao.hasMany(Divida, { foreignKey: "fatura_id", as: "dividas" });
Divida.belongsTo(Faturacao, { foreignKey: "fatura_id", as: "fatura" });
ContaBancaria.hasMany(Divida, { foreignKey: "conta_bancaria_id", as: "dividas" });
Divida.belongsTo(ContaBancaria, { foreignKey: "conta_bancaria_id", as: "conta" });
Usuario.hasMany(Divida, { foreignKey: "usuario_id", as: "dividas_criadas" });
Divida.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

Organizacao.hasMany(CaixaSessao, { foreignKey: "organizacao_id" });
CaixaSessao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
ContaBancaria.hasMany(CaixaSessao, { foreignKey: "conta_bancaria_id", as: "sessoes_caixa" });
CaixaSessao.belongsTo(ContaBancaria, { foreignKey: "conta_bancaria_id", as: "conta" });

Organizacao.hasMany(RateioCusto, { foreignKey: "organizacao_id" });
RateioCusto.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
TesourariaMovimento.hasMany(RateioCusto, { foreignKey: "movimento_id", as: "rateios" });
RateioCusto.belongsTo(TesourariaMovimento, { foreignKey: "movimento_id", as: "movimento" });
OrdemProducao.hasMany(RateioCusto, { foreignKey: "ordem_producao_id", as: "rateios" });
RateioCusto.belongsTo(OrdemProducao, { foreignKey: "ordem_producao_id", as: "ordem" });

Organizacao.hasMany(Proposta, { foreignKey: "organizacao_id" });
Proposta.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Cliente.hasMany(Proposta, { foreignKey: "cliente_id" });
Proposta.belongsTo(Cliente, { foreignKey: "cliente_id" });
Usuario.hasMany(Proposta, { foreignKey: "usuario_id", as: "propostas" });
Proposta.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });
Orcamento.hasMany(Proposta, { foreignKey: "orcamento_id", as: "propostas" });
Proposta.belongsTo(Orcamento, { foreignKey: "orcamento_id", as: "orcamento" });
Proposta.hasMany(PropostaEvento, { foreignKey: "proposta_id", as: "eventos" });
PropostaEvento.belongsTo(Proposta, { foreignKey: "proposta_id" });
PropostaEvento.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });
Organizacao.hasMany(PropostaDocumento, { foreignKey: "organizacao_id" });
PropostaDocumento.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Proposta.hasMany(PropostaDocumento, { foreignKey: "proposta_id", as: "documentos" });
PropostaDocumento.belongsTo(Proposta, { foreignKey: "proposta_id" });

Organizacao.hasMany(FechoDiario, { foreignKey: "organizacao_id" });
FechoDiario.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(FechoDiario, { foreignKey: "usuario_id" });
FechoDiario.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

Organizacao.hasMany(MetaUnidade, { foreignKey: "organizacao_id" });
MetaUnidade.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(MetaUnidade, { foreignKey: "usuario_id" });
MetaUnidade.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

Organizacao.hasMany(AprovacaoGestao, { foreignKey: "organizacao_id" });
AprovacaoGestao.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(AprovacaoGestao, { foreignKey: "criado_por", as: "aprovacoes_criadas" });
AprovacaoGestao.belongsTo(Usuario, { foreignKey: "criado_por", as: "criador" });
Usuario.hasMany(AprovacaoGestao, { foreignKey: "decidido_por", as: "aprovacoes_decididas" });
AprovacaoGestao.belongsTo(Usuario, { foreignKey: "decidido_por", as: "decisor" });

Organizacao.hasMany(TravaSistemica, { foreignKey: "organizacao_id" });
TravaSistemica.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(TravaSistemica, { foreignKey: "criado_por", as: "travas_criadas" });
TravaSistemica.belongsTo(Usuario, { foreignKey: "criado_por", as: "criador" });
Usuario.hasMany(TravaSistemica, { foreignKey: "regularizado_por", as: "travas_regularizadas" });
TravaSistemica.belongsTo(Usuario, { foreignKey: "regularizado_por", as: "regularizador" });

Organizacao.hasMany(ReuniaoSemanal, { foreignKey: "organizacao_id" });
ReuniaoSemanal.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(ReuniaoSemanal, { foreignKey: "usuario_id" });
ReuniaoSemanal.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });
ReuniaoSemanal.hasMany(AcaoSemanal, { foreignKey: "ata_id", as: "acoes" });
AcaoSemanal.belongsTo(ReuniaoSemanal, { foreignKey: "ata_id", as: "ata" });

Organizacao.hasMany(AcaoSemanal, { foreignKey: "organizacao_id" });
AcaoSemanal.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(AcaoSemanal, { foreignKey: "responsavel_id", as: "acoes_responsaveis" });
AcaoSemanal.belongsTo(Usuario, { foreignKey: "responsavel_id", as: "responsavel" });
Usuario.hasMany(AcaoSemanal, { foreignKey: "criado_por", as: "acoes_criadas" });
AcaoSemanal.belongsTo(Usuario, { foreignKey: "criado_por", as: "criador" });

Organizacao.hasMany(VisaoGeralAnexo, { foreignKey: "organizacao_id" });
VisaoGeralAnexo.belongsTo(Organizacao, { foreignKey: "organizacao_id" });
Usuario.hasMany(VisaoGeralAnexo, { foreignKey: "usuario_id" });
VisaoGeralAnexo.belongsTo(Usuario, { foreignKey: "usuario_id", as: "usuario" });

module.exports = {
  sequelize,
  Organizacao,
  Plano,
  Usuario,
  LoginLog,
  Cliente,
  Categoria,
  Fornecedor,
  Material,
  MovimentoEstoque,
  Orcamento,
  OrcamentoItem,
  OrcamentoMaterial,
  OrcamentoServico,
  Servico,
  ServicoExecucao,
  OrdemProducao,
  PreImpressao,
  Impressao,
  Acabamento,
  Qualidade,
  ReservaEstoque,
  Faturacao,
  FaturaAnexo,
  Sistema,
  Seguranca,
  Sequencia,
  Pedido,
  PedidoItem,
  Importacao,
  ImportacaoDocumento,
  Cotacao,
  CotacaoAnexo,
  RequisicaoMaterial,
  RequisicaoMaterialItem,
  Maquina,
  Notificacao,
  ContaBancaria,
  TesourariaMovimento,
  TesourariaAnexo,
  Divida,
  SerieAGT,
  AgtConfiguracao,
  Bem,
  TermoGuarda,
  ColaboradorSghr,
  SghrConfiguracao,
  SuporteUsuario,
  SuporteAuditoria,
  Auditoria,
  CaixaSessao,
  RateioCusto,
  Proposta,
  PropostaEvento,
  PropostaDocumento,
  ClienteDocumento,
  FechoDiario,
  FechoComissao,
  MetaUnidade,
  AprovacaoGestao,
  TravaSistemica,
  ReuniaoSemanal,
  AcaoSemanal,
  VisaoGeralAnexo,
  MarketingCampanha,
  MarketingLead,
  MarketingCatalogo,
  MarketingPublicacao,
  MarketingConfiguracao,
  UnidadeNegocio,
  PedidoDemonstracao,
  Subscricao,
};
