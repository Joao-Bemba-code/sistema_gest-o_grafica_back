const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Plano comercial do KAMGEST, gerido no painel de suporte.
// Preços em Kz; um plano com preco_mensal = 0 aparece como "Sob consulta".
const Plano = sequelize.define("plano", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  nome: { type: DataTypes.STRING(120), allowNull: false },
  subtitulo: { type: DataTypes.STRING(150) },
  descricao: { type: DataTypes.TEXT },
  preco_mensal: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  duracao_dias: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30 },
  max_utilizadores: { type: DataTypes.INTEGER, allowNull: true },
  funcionalidades: { type: DataTypes.JSON, allowNull: true },
  // Módulos do sistema permitidos pelo plano (lista de chaves de services/permissoes).
  // null = todos os módulos.
  modulos: { type: DataTypes.JSON, allowNull: true },
  destaque: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: "plano",
  timestamps: true,
  indexes: [{ fields: ["activo"] }],
});

module.exports = Plano;
