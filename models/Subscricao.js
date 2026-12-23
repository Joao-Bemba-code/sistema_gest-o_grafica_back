const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Subscrição de uma organização. O tipo "Teste" é criado a partir de um
// pedido de demonstração e expira ao fim dos dias definidos (por omissão 7).
const Subscricao = sequelize.define("subscricao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  plano_id: { type: DataTypes.INTEGER, allowNull: true },
  pedido_demonstracao_id: { type: DataTypes.INTEGER, allowNull: true },
  tipo: {
    type: DataTypes.ENUM("Teste", "Pago"),
    allowNull: false,
    defaultValue: "Teste",
  },
  data_inicio: { type: DataTypes.DATEONLY, allowNull: false },
  data_fim: { type: DataTypes.DATEONLY, allowNull: false },
  estado: {
    type: DataTypes.ENUM("Activa", "Expirada", "Cancelada"),
    allowNull: false,
    defaultValue: "Activa",
  },
  observacoes: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: "subscricao",
  timestamps: true,
  indexes: [
    { fields: ["organizacao_id", "estado"] },
    { fields: ["pedido_demonstracao_id"] },
    { fields: ["data_fim"] },
  ],
});

module.exports = Subscricao;
