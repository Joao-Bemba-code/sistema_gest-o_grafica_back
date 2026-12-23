const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Chaves de acesso às redes sociais de cada organização. Os tokens ficam
// cifrados (AES-256-GCM, chave derivada do SECRET) e nunca são devolvidos
// ao frontend: o GET diz apenas se estão definidos.
const MarketingConfiguracao = sequelize.define("marketing_configuracao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  // Page access token do Facebook (com read_insights) e o mesmo token serve
  // o Instagram quando a conta profissional está ligada à Página.
  meta_access_token_cifrado: { type: DataTypes.TEXT, allowNull: true },
  // ID da conta profissional do Instagram ligada à Página.
  ig_user_id: { type: DataTypes.STRING(50), allowNull: true },
  // Token do TikTok com o escopo video.list.
  tiktok_access_token_cifrado: { type: DataTypes.TEXT, allowNull: true },
});

module.exports = MarketingConfiguracao;
