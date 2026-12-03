const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Lead de marketing: contacto potencial com triagem e SLA de 24h.
const MarketingLead = sequelize.define("marketing_lead", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  empresa: { type: DataTypes.STRING(200) },
  email: { type: DataTypes.STRING(150) },
  telefone: { type: DataTypes.STRING(30) },
  origem: { type: DataTypes.STRING(100) },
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