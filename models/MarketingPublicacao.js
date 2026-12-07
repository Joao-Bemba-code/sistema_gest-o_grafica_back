const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Publicação em redes sociais: conteúdo agendado/publicado.
const MarketingPublicacao = sequelize.define("marketing_publicacao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  // Código da peça digital (ex.: SOC-2026-0017).
  codigo: { type: DataTypes.STRING(30) },
  // Campanha de marketing associada (opcional).
  campanha_id: { type: DataTypes.INTEGER, allowNull: true },
  plataforma: { type: DataTypes.ENUM("facebook", "instagram", "linkedin", "tiktok", "x", "outro"), defaultValue: "instagram" },
  data_publicacao: { type: DataTypes.DATEONLY, allowNull: false },
  hora_publicacao: { type: DataTypes.STRING(10) },
  conteudo: { type: DataTypes.TEXT, allowNull: false },
  estado: { type: DataTypes.ENUM("agendada", "publicada", "cancelada"), defaultValue: "agendada" },
  // Alcance: meta planeada e valor medido na plataforma (nº de contas alcançadas).
  alcance_meta: { type: DataTypes.INTEGER, allowNull: true },
  alcance: { type: DataTypes.INTEGER, allowNull: true },
  // Chamada para ação e verba de impulsionamento da peça.
  cta: { type: DataTypes.STRING(200) },
  verba_paga: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  ordem_pagamento: { type: DataTypes.STRING(60) },
  aprovado_por: { type: DataTypes.STRING(150) },
  checklist: { type: DataTypes.TEXT },
  responsavel: { type: DataTypes.STRING(150) },
  observacoes: { type: DataTypes.TEXT },
  anulado: { type: DataTypes.BOOLEAN, defaultValue: false },
  motivo_anulacao: { type: DataTypes.TEXT },
  anulado_por: { type: DataTypes.STRING(200) },
  data_anulacao: { type: DataTypes.DATE, allowNull: true },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = MarketingPublicacao;