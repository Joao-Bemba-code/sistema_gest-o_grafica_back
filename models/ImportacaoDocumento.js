const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Ficheiro enviado para o dossier de importação (fatura, certificado, BL,
// nota da AGT, guia de armazém). O conteúdo fica na base de dados (BLOB) para
// sobreviver aos redeploys — o disco do Render é efémero.
const ImportacaoDocumento = sequelize.define("importacao_documento", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  importacao_id: { type: DataTypes.INTEGER, allowNull: false },
  // Chave do tipo: fatura_comercial_packing, certificado_origem, bl_original,
  // nota_liquidacao_agt ou guia_entrega_armazem.
  tipo: { type: DataTypes.STRING(40), allowNull: false },
  nome_original: { type: DataTypes.STRING(255), allowNull: false },
  mime: { type: DataTypes.STRING(100) },
  tamanho: { type: DataTypes.INTEGER, defaultValue: 0 },
  conteudo: { type: DataTypes.BLOB("long"), allowNull: true },
  anexado_por: { type: DataTypes.STRING(150), allowNull: true },
});

module.exports = ImportacaoDocumento;
