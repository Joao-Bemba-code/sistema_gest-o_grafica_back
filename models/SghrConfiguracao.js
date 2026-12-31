const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Configuração da integração com o SGHR (Recursos Humanos) de cada
// organização. A chave da API fica cifrada (AES-256-GCM, chave derivada do
// SECRET) e nunca é devolvida ao frontend: o GET diz apenas se está definida.
const SghrConfiguracao = sequelize.define("sghr_configuracao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  api_key_cifrada: { type: DataTypes.TEXT, allowNull: true },
  base_url: { type: DataTypes.STRING(300), allowNull: true },
});

module.exports = SghrConfiguracao;
