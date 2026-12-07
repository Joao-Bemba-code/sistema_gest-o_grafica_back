const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Campanha de marketing: acção de divulgação (campanha, rede social ou evento).
const MarketingCampanha = sequelize.define("marketing_campanha", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  // Código da campanha (ex.: CMP-MKT-2026-01).
  codigo: { type: DataTypes.STRING(30) },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  // Tipo de acção de marketing.
  tipo: { type: DataTypes.ENUM("campanha", "rede_social", "evento"), defaultValue: "campanha" },
  // Canal de divulgação (ex.: Facebook, Instagram, rádio, outdoors).
  canal: { type: DataTypes.STRING(100) },
  objetivo: { type: DataTypes.TEXT },
  // Unidade de negócio beneficiária (UN-01 Artes Gráficas, ...).
  unidade_beneficiaria: { type: DataTypes.STRING(120) },
  publico_alvo: { type: DataTypes.TEXT },
  orcamento: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  // Metas do mapa semanal de execução.
  meta_alcance: { type: DataTypes.INTEGER, allowNull: true },
  meta_leads: { type: DataTypes.INTEGER, allowNull: true },
  meta_amostras: { type: DataTypes.INTEGER, allowNull: true },
  meta_encomendas: { type: DataTypes.INTEGER, allowNull: true },
  data_inicio: { type: DataTypes.DATEONLY },
  data_fim: { type: DataTypes.DATEONLY },
  estado: { type: DataTypes.ENUM("planeada", "activa", "concluida", "cancelada"), defaultValue: "planeada" },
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

module.exports = MarketingCampanha;