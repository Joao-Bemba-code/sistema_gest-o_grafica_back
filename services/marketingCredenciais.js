const { MarketingConfiguracao, Organizacao } = require("../models");
const { cifrar, decifrar } = require("./agtSegredos");

// Chaves de acesso às redes sociais de cada organização.
// Cada empresa usa as suas próprias chaves: as publicações lidas são sempre
// as da conta dona do token, por isso ninguém vê dados de outra organização.
async function obterCredenciaisMarketing(organizacaoId) {
  const linha = await MarketingConfiguracao.findOne({ where: { organizacao_id: organizacaoId } });
  return {
    metaToken: decifrar(linha && linha.meta_access_token_cifrado) || null,
    igUser: (linha && linha.ig_user_id) || null,
    tiktokToken: decifrar(linha && linha.tiktok_access_token_cifrado) || null,
  };
}

// Nunca devolve os tokens: só diz se estão definidos e mostra os últimos 4
// caracteres, para o utilizador reconhecer qual está guardado.
function mascarar(valor) {
  if (!valor) return null;
  const t = String(valor);
  return t.length <= 4 ? "••••" : `••••${t.slice(-4)}`;
}

async function estadoCredenciaisMarketing(organizacaoId) {
  const linha = await MarketingConfiguracao.findOne({ where: { organizacao_id: organizacaoId } });
  const meta = decifrar(linha && linha.meta_access_token_cifrado);
  const tiktok = decifrar(linha && linha.tiktok_access_token_cifrado);
  return {
    meta_definido: !!meta,
    meta_final: mascarar(meta),
    ig_user_id: (linha && linha.ig_user_id) || "",
    tiktok_definido: !!tiktok,
    tiktok_final: mascarar(tiktok),
  };
}

async function guardarCredenciaisMarketing(organizacaoId, body) {
  const b = body || {};
  const org = await Organizacao.findByPk(organizacaoId);
  if (!org) {
    const erro = new Error("Organização não encontrada");
    erro.status = 404;
    throw erro;
  }
  let linha = await MarketingConfiguracao.findOne({ where: { organizacao_id: organizacaoId } });
  const dados = {};
  if (b.meta_access_token !== undefined && b.meta_access_token !== "") {
    dados.meta_access_token_cifrado = cifrar(String(b.meta_access_token).trim());
  }
  if (b.apagar_meta === true) dados.meta_access_token_cifrado = null;
  if (b.ig_user_id !== undefined) dados.ig_user_id = String(b.ig_user_id || "").trim().slice(0, 50) || null;
  if (b.tiktok_access_token !== undefined && b.tiktok_access_token !== "") {
    dados.tiktok_access_token_cifrado = cifrar(String(b.tiktok_access_token).trim());
  }
  if (b.apagar_tiktok === true) dados.tiktok_access_token_cifrado = null;

  if (linha) {
    await linha.update(dados);
  } else {
    linha = await MarketingConfiguracao.create({ organizacao_id: organizacaoId, ...dados });
  }
  return estadoCredenciaisMarketing(organizacaoId);
}

module.exports = {
  obterCredenciaisMarketing,
  estadoCredenciaisMarketing,
  guardarCredenciaisMarketing,
};
