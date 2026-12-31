const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Termo de Responsabilidade de Guarda e Uso (PAT-TER-001): registo da entrega
// de um bem patrimonial a um colaborador e da respetiva devolução. Um bem só
// pode ter um termo em aberto de cada vez.
const TermoGuarda = sequelize.define("termo_guarda", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  numero: { type: DataTypes.STRING(30), allowNull: false },
  bem_id: { type: DataTypes.INTEGER, allowNull: false },
  // Id do colaborador no SGHR (Recursos Humanos). Quando presente, os campos
  // abaixo são preenchidos a partir do cadastro oficial do RH.
  colaborador_sghr_id: { type: DataTypes.STRING(36) },
  colaborador_nome: { type: DataTypes.STRING(200), allowNull: false },
  colaborador_numero: { type: DataTypes.STRING(50) },
  colaborador_cargo: { type: DataTypes.STRING(100) },
  colaborador_departamento: { type: DataTypes.STRING(100) },
  acessorios: { type: DataTypes.TEXT },
  valor_referencia: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  // novo | bom | com_marcas
  estado_entrega: { type: DataTypes.STRING(20), defaultValue: "bom" },
  data_entrega: { type: DataTypes.DATEONLY },
  entregue_por: { type: DataTypes.STRING(200) },
  observacoes: { type: DataTypes.TEXT },
  // aberto -> devolvido
  estado: { type: DataTypes.STRING(20), defaultValue: "aberto" },
  data_devolucao: { type: DataTypes.DATEONLY },
  // conforme | com_avaria | com_falta_acessorio
  estado_devolucao: { type: DataTypes.STRING(30), allowNull: true },
  observacoes_devolucao: { type: DataTypes.TEXT },
  recebido_por: { type: DataTypes.STRING(200) },
  usuario_id: { type: DataTypes.INTEGER },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = TermoGuarda;
