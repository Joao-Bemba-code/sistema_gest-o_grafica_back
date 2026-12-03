const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Publicação em redes sociais: conteúdo agendado/publicado.
const MarketingPublicacao = sequelize.define("marketing_publicacao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  plataforma: { type: DataTypes.ENUM("facebook", "instagram", "linkedin", "tiktok", "x", "outro"), defaultValue: "instagram" },
  data_publicacao: { type: DataTypes.DATEONLY, allowNull: false },
  hora_publicacao: { type: DataTypes.STRING(10) },
  conteudo: { type: DataTypes.TEXT, allowNull: false },
  estado: { type: DataTypes.ENUM("agendada", "publicada", "cancelada"), defaultValue: "agendada" },
  // Alcance: meta planeada e valor medido na plataforma (nº de contas alcançadas).
  alcance_meta: { type: DataTypes.INTEGER, allowNull: true },
  alcance: { type: DataTypes.INTEGER, allowNull: true },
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