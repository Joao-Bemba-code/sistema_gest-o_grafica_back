const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Fecho de comissões guardado por um utilizador: define o período (tempo),
// a meta e o funcionário do Comercial, e guarda o resultado do apuramento.
const FechoComissao = sequelize.define("fecho_comissao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  funcionario_id: { type: DataTypes.INTEGER, allowNull: true },
  funcionario_nome: { type: DataTypes.STRING(150), allowNull: true },
  empresa: { type: DataTypes.STRING(150), allowNull: true },
  periodo_inicio: { type: DataTypes.DATEONLY, allowNull: false },
  periodo_fim: { type: DataTypes.DATEONLY, allowNull: false },
  meta: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  faturado: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  recebido: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  atingimento: { type: DataTypes.DECIMAL(7, 2), allowNull: false, defaultValue: 0 },
  escalao_taxa: { type: DataTypes.DECIMAL(7, 2), allowNull: false, defaultValue: 0 },
  comissao_apurada: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  t1: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  t2: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  total_pagar: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  estado: { type: DataTypes.ENUM("homologado", "anulado"), defaultValue: "homologado" },
  usuario_id: { type: DataTypes.INTEGER, allowNull: false },
});

module.exports = FechoComissao;
