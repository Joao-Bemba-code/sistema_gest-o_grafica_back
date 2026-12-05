const { DataTypes } = require("sequelize");
const sequelize = require("../config");

const Cotacao = sequelize.define("cotacao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  numero: { type: DataTypes.STRING(20), allowNull: false },
  pedido_id: { type: DataTypes.INTEGER },
  fornecedor_id: { type: DataTypes.INTEGER },
  fornecedor_nome: { type: DataTypes.STRING(200), allowNull: false },
  descricao: { type: DataTypes.STRING(400) },
  material_id: { type: DataTypes.INTEGER },
  material_nome: { type: DataTypes.STRING(200) },
  quantidade: { type: DataTypes.DECIMAL(12, 3), defaultValue: 1 },
  unidade: { type: DataTypes.STRING(30), defaultValue: "un" },
  preco_unit: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  valor_total: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  prazo_entrega: { type: DataTypes.STRING(100) },
  validade: { type: DataTypes.DATEONLY },
  data_cotacao: { type: DataTypes.DATEONLY },
  estado: { type: DataTypes.STRING(20), defaultValue: "pendente" }, // pendente | selecionada | rejeitada | comprada
  observacoes: { type: DataTypes.TEXT },
  usuario_id: { type: DataTypes.INTEGER },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = Cotacao;
