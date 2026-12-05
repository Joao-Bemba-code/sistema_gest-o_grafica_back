const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Unidade de negócio da organização (ex.: Artes Gráficas, Formação, etc.).
// Cada empresa define as suas próprias unidades.
const UnidadeNegocio = sequelize.define("unidade_negocio", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  nome: { type: DataTypes.STRING(100), allowNull: false },
  descricao: { type: DataTypes.TEXT, allowNull: true },
  ativo: { type: DataTypes.BOOLEAN, defaultValue: true },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = UnidadeNegocio;