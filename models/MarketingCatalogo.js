const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Catálogo / portefólio B2: item de portefólio para clientes empresariais.
const MarketingCatalogo = sequelize.define("marketing_catalogo", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  // Código do artigo B2B (ex.: CAT-UN01-2027-01).
  codigo: { type: DataTypes.STRING(40) },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  versao_editorial: { type: DataTypes.STRING(40) },
  unidade_portfolio: { type: DataTypes.STRING(120) },
  setor: { type: DataTypes.STRING(80) },
  especificacoes: { type: DataTypes.TEXT },
  tiragem_minima: { type: DataTypes.INTEGER, allowNull: true },
  prazo_entrega: { type: DataTypes.STRING(60) },
  amostra_previa: { type: DataTypes.BOOLEAN, defaultValue: true },
  regra_adjudicacao: { type: DataTypes.TEXT },
  checklist: { type: DataTypes.TEXT },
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