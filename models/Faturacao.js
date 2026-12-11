const { DataTypes } = require("sequelize");
const sequelize = require("../config");

const Faturacao = sequelize.define("faturacao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  orcamento_id: { type: DataTypes.INTEGER },
  orcamentos_ids: { type: DataTypes.JSON },
  ordem_producao_id: { type: DataTypes.INTEGER },
  cliente_id: { type: DataTypes.INTEGER },
  tipo: {
    type: DataTypes.ENUM("fatura", "recibo", "proforma", "nota_credito", "factura_recibo"),
    defaultValue: "fatura",
  },
  numero: { type: DataTypes.STRING(30), allowNull: false },
  data_emissao: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW },
  data_vencimento: { type: DataTypes.DATEONLY },
  data_pagamento: { type: DataTypes.DATEONLY },
  itens: { type: DataTypes.JSON },
  subtotal: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  iva: { type: DataTypes.DECIMAL(5, 2), defaultValue: 0 },
  valor_iva: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  total: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  valor: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  valor_pago: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  estado: {
    type: DataTypes.ENUM("em_analise", "emitida", "paga", "parcial", "vencida", "cancelada"),
    defaultValue: "em_analise",
  },
  // Aprovação no Comercial e validação na Tesouraria: a fatura nasce
  // "em_analise" e só é contada/enviada à AGT depois de validada.
  aprovado_por: { type: DataTypes.STRING(200) },
  data_aprovacao: { type: DataTypes.DATE, allowNull: true },
  validado_por: { type: DataTypes.STRING(200) },
  data_validacao: { type: DataTypes.DATE, allowNull: true },
  anulado_por: { type: DataTypes.STRING(200) },
  data_anulacao: { type: DataTypes.DATE, allowNull: true },
  motivo_anulacao: { type: DataTypes.TEXT },
  metodo_pagamento: { type: DataTypes.STRING(50) },
  conta_bancaria_id: { type: DataTypes.INTEGER },
  // Recebimento por Ordem de Saque: número e emissão da OS, recibo de
  // pagamento e imposto retido para o Estado, descontado ao valor recebido.
  os_numero: { type: DataTypes.STRING(60) },
  os_data_emissao: { type: DataTypes.DATEONLY },
  recibo_numero: { type: DataTypes.STRING(60) },
  recibo_data_emissao: { type: DataTypes.DATEONLY },
  imposto_valor: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  observacoes: { type: DataTypes.TEXT },
  usuario_id: { type: DataTypes.INTEGER },
  agt_document_no: { type: DataTypes.STRING(60) },
  agt_request_id: { type: DataTypes.STRING(15) },
  agt_status: { type: DataTypes.ENUM("pendente", "valida", "invalida") },
  agt_erros: { type: DataTypes.JSON },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = Faturacao;
