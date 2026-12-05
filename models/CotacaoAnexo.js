const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Ficheiros anexados a uma cotação (propostas PDF/imagem). Conteúdo guardado
// na BD (BLOB) para sobreviver a redeploys (disco efémero).
const CotacaoAnexo = sequelize.define("cotacao_anexo", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  cotacao_id: { type: DataTypes.INTEGER, allowNull: false },
  nome_original: { type: DataTypes.STRING(255), allowNull: false },
  mime: { type: DataTypes.STRING(100), allowNull: false },
  tamanho: { type: DataTypes.INTEGER, defaultValue: 0 },
  conteudo: { type: DataTypes.BLOB("long"), allowNull: true },
});

module.exports = CotacaoAnexo;
