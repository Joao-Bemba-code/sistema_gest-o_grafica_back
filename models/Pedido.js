const { DataTypes } = require("sequelize");
const sequelize = require("../config");

const Pedido = sequelize.define("pedido", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  numero: { type: DataTypes.STRING(20), allowNull: false },
  fornecedor_id: { type: DataTypes.INTEGER },
  fornecedor_nome: { type: DataTypes.STRING(200), allowNull: false },
  estado: { type: DataTypes.STRING(20), defaultValue: "enviado" },
  observacoes: { type: DataTypes.TEXT },
  solicitado_por: { type: DataTypes.STRING(200) },
  // Ficha de Requisição de Compra (CMP-REQ-001): setor que pede,
  // prioridade do pedido e quadro comparativo de cotações da área de compras.
  setor_solicitante: { type: DataTypes.STRING(150) },
  prioridade: { type: DataTypes.STRING(20), defaultValue: "normal" },
  justificativa: { type: DataTypes.TEXT },
  cotacoes: { type: DataTypes.JSON },
  // Quem cotou (Área de Compras), impresso na assinatura da requisição.
  cotado_por: { type: DataTypes.STRING(200) },
  aprovado_por: { type: DataTypes.STRING(200) },
  data_aprovacao: { type: DataTypes.DATE },
  // Instância que aprovou a encomenda: "compras" (alçada autónoma) ou
  // "direcao" (valor acima da alçada ou fracionamento sinalizado).
  aprovacao_nivel: { type: DataTypes.STRING(20) },
  // Sinalização da regra anti-fracionamento: a soma mensal ao mesmo
  // fornecedor ultrapassa a alçada mesmo que esta encomenda isolada não.
  fracionamento_suspeito: { type: DataTypes.BOOLEAN, defaultValue: false },
  motivo_rejeicao: { type: DataTypes.STRING(400) },
  data_envio: { type: DataTypes.DATE },
  data_pedido: { type: DataTypes.DATE },
  data_recebimento: { type: DataTypes.DATE },
  total: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  moeda: { type: DataTypes.STRING(5), defaultValue: "AOA" },
  cambio: { type: DataTypes.DECIMAL(14, 4), defaultValue: 1 },
  // Crédito de fornecedor: "a_vista" liquida na criação; "credito" fica em
  // aberto até ser registado o pagamento.
  forma_pagamento: { type: DataTypes.STRING(20), defaultValue: "a_vista" },
  data_vencimento: { type: DataTypes.DATEONLY },
  valor_pago: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  data_pagamento: { type: DataTypes.DATEONLY },
  metodo_pagamento: { type: DataTypes.STRING(50) },
  conta_bancaria_id: { type: DataTypes.INTEGER },
  usuario_id: { type: DataTypes.INTEGER },
  // Compra direta (serviços/compra sem entrada em stock): não movimenta stock na receção.
  compra_direta: { type: DataTypes.BOOLEAN, defaultValue: false },
  // Encomenda de importação (fornecedor internacional ou transitário): a
  // requisição leva só material e quantidade; o preço entra na importação.
  importacao: { type: DataTypes.BOOLEAN, defaultValue: false },
  // Cotação de origem (quando a compra foi gerada a partir de uma cotação selecionada).
  cotacao_id: { type: DataTypes.INTEGER },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = Pedido;
