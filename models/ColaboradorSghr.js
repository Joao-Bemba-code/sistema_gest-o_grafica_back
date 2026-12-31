const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Cópia local (cache) dos colaboradores lidos da API de integração do SGHR
// (sistema de Recursos Humanos). O SGHR é a fonte de verdade: aqui guardamos
// apenas os dados não sensíveis que a API devolve, para pesquisa rápida e para
// ligar registos locais (termos de guarda, bens, produção) ao id estável do
// colaborador sem criar duplicados.
const ColaboradorSghr = sequelize.define("colaborador_sghr", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  sghr_id: { type: DataTypes.STRING(36), allowNull: false },
  numero_colaborador: { type: DataTypes.STRING(50) },
  nome_completo: { type: DataTypes.STRING(200), allowNull: false },
  nome_curto: { type: DataTypes.STRING(100) },
  email_institucional: { type: DataTypes.STRING(150) },
  telefone: { type: DataTypes.STRING(50) },
  tipo_colaborador: { type: DataTypes.STRING(50) },
  estado: { type: DataTypes.STRING(30) },
  data_admissao: { type: DataTypes.STRING(20) },
  data_desligamento: { type: DataTypes.STRING(20) },
  departamento_nome: { type: DataTypes.STRING(150) },
  cargo_nome: { type: DataTypes.STRING(150) },
  unidade_nome: { type: DataTypes.STRING(150) },
  funcao: { type: DataTypes.STRING(150) },
  numero_contrato: { type: DataTypes.STRING(60) },
  contrato: { type: DataTypes.JSON },
  atualizado_em: { type: DataTypes.DATE, allowNull: true },
  sincronizado_em: { type: DataTypes.DATE, allowNull: true },
  busca_normalizada: { type: DataTypes.TEXT },
}, {
  indexes: [
    {
      unique: true,
      name: "colaborador_sghr_org_sghr_uk",
      fields: ["organizacao_id", "sghr_id"],
    },
  ],
});

module.exports = ColaboradorSghr;
