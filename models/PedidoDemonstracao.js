const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Pedido de demonstração enviado pela landing page pública do KAMGEST.
const PedidoDemonstracao = sequelize.define("pedido_demonstracao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  empresa: { type: DataTypes.STRING(200), allowNull: false },
  email: { type: DataTypes.STRING(200), allowNull: false },
  telefone: { type: DataTypes.STRING(50) },
  mensagem: { type: DataTypes.TEXT, allowNull: false },
  consentimento: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "novo" },
  origem: { type: DataTypes.STRING(100), defaultValue: "landing" },
  // Organização criada quando o pedido é convertido em conta de cliente.
  organizacao_id: { type: DataTypes.INTEGER, allowNull: true },
});

module.exports = PedidoDemonstracao;
