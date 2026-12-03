const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Catálogo / portefólio B2: item de portefólio para clientes empresariais.
const MarketingCatalogo = sequelize.define("marketing_catalogo", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  categoria: { type: DataTypes.STRING(100) },
  descricao: { type: DataTypes.TEXT },
  preco: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  unidade: { type: DataTypes.STRING(50) },
  destaque_b2: { type: DataTypes.BOOLEAN, defaultValue: false },
  estado: { type: DataTypes.ENUM("activo", "inactivo"), defaultValue: "activo" },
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

module.exports = MarketingCatalogo;