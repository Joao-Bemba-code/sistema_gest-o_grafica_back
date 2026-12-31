const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Bem patrimonial da organização: equipamentos, mobiliário, viaturas, etc.
const Bem = sequelize.define("bem", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  codigo: { type: DataTypes.STRING(50) },
  nome: { type: DataTypes.STRING(200), allowNull: false },
  categoria: { type: DataTypes.STRING(100) },
  familia: { type: DataTypes.STRING(100) },
  subfamilia: { type: DataTypes.STRING(100) },
  grupo: { type: DataTypes.STRING(100) },
  tipo: { type: DataTypes.STRING(100) },
  valor_aquisicao: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  data_aquisicao: { type: DataTypes.DATEONLY },
  // Identificação técnica e documental do bem (ficha PAT-FIC-001).
  marca: { type: DataTypes.STRING(100) },
  modelo: { type: DataTypes.STRING(100) },
  ano_fabrico: { type: DataTypes.INTEGER },
  numero_serie: { type: DataTypes.STRING(100) },
  fornecedor: { type: DataTypes.STRING(200) },
  referencia_oc: { type: DataTypes.STRING(30) },
  garantia_ate: { type: DataTypes.DATEONLY },
  // Colaborador que responde pela guarda do bem (termo PAT-TER-001).
  responsavel_guarda: { type: DataTypes.STRING(200) },
  // Id do colaborador no SGHR (Recursos Humanos), quando escolhido no cadastro.
  responsavel_sghr_id: { type: DataTypes.STRING(36) },
  estado: {
    type: DataTypes.ENUM("ativo", "manutencao", "abate", "avariado"),
    defaultValue: "ativo",
  },
  localizacao: { type: DataTypes.STRING(100) },
  // Unidade / Setor a que o bem está afecto (distinto da localização física).
  unidade_setor: { type: DataTypes.STRING(100) },
  // Titularidade: bem próprio da empresa ou de terceiro (alugado, cedido, etc.).
  propriedade: {
    type: DataTypes.ENUM("proprio", "terceiro", "estado"),
    defaultValue: "proprio",
  },
  // Nome do proprietário/entidade quando o bem é de terceiro.
  proprietario: { type: DataTypes.STRING(200) },
  // Posse actual: na empresa, com colaborador ou com terceiro.
  posse: {
    type: DataTypes.ENUM("empresa", "colaborador", "terceiro"),
    defaultValue: "empresa",
  },
  observacoes: { type: DataTypes.TEXT },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  defaultScope: { where: { deleted: false } },
});

module.exports = Bem;
