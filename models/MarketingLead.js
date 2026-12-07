const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Lead de marketing: contacto potencial com triagem e SLA de 24h.
const MarketingLead = sequelize.define("marketing_lead", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  // Código sequencial da ficha de captação (ex.: LEAD-2026-0001).
  codigo: { type: DataTypes.STRING(30) },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  empresa: { type: DataTypes.STRING(200) },
  email: { type: DataTypes.STRING(150) },
  telefone: { type: DataTypes.STRING(30) },
  origem: { type: DataTypes.STRING(100) },
  // Canal de origem da captação (WhatsApp, LinkedIn, Instagram/Facebook, ...).
  canal: { type: DataTypes.STRING(60) },
  hora_entrada: { type: DataTypes.STRING(5) },
  data_transferencia: { type: DataTypes.DATE, allowNull: true },
  nif: { type: DataTypes.STRING(20) },
  tipo_cliente: { type: DataTypes.STRING(60) },
  ponto_focal: { type: DataTypes.STRING(150) },
  cargo: { type: DataTypes.STRING(120) },
  departamento: { type: DataTypes.STRING(120) },
  valor_estimado: { type: DataTypes.DECIMAL(14, 2) },
  // Consulta prévia de crédito no módulo comercial.
  consulta_credito: { type: DataTypes.ENUM("regular", "alerta", "bloqueado"), defaultValue: "regular" },
  descricao_pedido: { type: DataTypes.TEXT },
  amostra_solicitada: { type: DataTypes.BOOLEAN, defaultValue: false },
  modalidade_pagamento: { type: DataTypes.STRING(60) },
  // Resultado da triagem: qualificado, em nutrição ou descartado.
  resultado_triagem: { type: DataTypes.ENUM("qualificado", "nutricao", "descartado"), allowNull: true },
  gestor_comercial: { type: DataTypes.STRING(150) },
  // Código gerado no módulo comercial (cliente/proposta).
  codigo_gerado: { type: DataTypes.STRING(60) },
  // Publicação das redes sociais que gerou o lead (opcional).
  publicacao_id: { type: DataTypes.INTEGER, allowNull: true },
  // Cliente criado na área Comercial quando o lead é convertido (opcional).
  cliente_id: { type: DataTypes.INTEGER, allowNull: true },
  interesse: { type: DataTypes.STRING(200) },
  estado: { type: DataTypes.ENUM("novo", "contactado", "qualificado", "convertido", "perdido"), defaultValue: "novo" },
  responsavel: { type: DataTypes.STRING(150) },
  data_registo: { type: DataTypes.DATEONLY, allowNull: false },
  prazo_sla: { type: DataTypes.DATE, allowNull: false },
  data_contacto: { type: DataTypes.DATE, allowNull: true },
  notas: { type: DataTypes.TEXT },
  anulado: { type: DataTypes.BOOLEAN, defaultValue: false },
  motivo_anulacao: { type: DataTypes.TEXT },
  anulado_por: { type: DataTypes.STRING(200) },
  data_anulacao: { type: DataTypes.DATE, allowNull: true },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = MarketingLead;