const { SghrConfiguracao, ColaboradorSghr } = require("../models");
const { cifrar, decifrar } = require("./agtSegredos");

const BASE_URL_PADRAO = "https://apikamgest.store";

function erro(mensagem, status = 422) {
  const e = new Error(mensagem);
  e.status = status;
  return e;
}

function normalizarBaseUrl(valor) {
  const s = String(valor == null ? "" : valor).trim().replace(/\/+$/, "");
  if (!s) return "";
  const https = /^https:\/\/[^\s/]+/i.test(s);
  const localHttp = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(s);
  if (!https && !localHttp) {
    throw erro(
      "URL da API do SGHR inválida: use https:// (ou http://localhost apenas para testes locais)."
    );
  }
  return s.slice(0, 300);
}

function mascarar(valor) {
  if (!valor) return null;
  const t = String(valor);
  return t.length <= 8 ? "****" : `****${t.slice(-4)}`;
}

function parametrosAmbiente() {
  return {
    timeoutMs:
      Number(process.env.SGHR_TIMEOUT_MS) > 0 ? Number(process.env.SGHR_TIMEOUT_MS) : 20000,
    espera429Ms:
      process.env.SGHR_RETRY_WAIT_MS !== undefined
        ? Math.max(0, Number(process.env.SGHR_RETRY_WAIT_MS) || 0)
        : 60000,
    maxTentativas:
      Number(process.env.SGHR_MAX_TENTATIVAS) > 0
        ? Number(process.env.SGHR_MAX_TENTATIVAS)
        : 3,
  };
}

// Configuração efetiva para uma organização: a chave própria da organização
// (guardada na BD, cifrada) tem prioridade; se não existir, usa-se a chave
// global do servidor (SGHR_API_KEY) como compatibilidade/instalação única.
async function obterConfiguracaoSghr(organizacaoId) {
  const linha = organizacaoId
    ? await SghrConfiguracao.findOne({ where: { organizacao_id: organizacaoId } })
    : null;
  const chaveOrganizacao = decifrar(linha && linha.api_key_cifrada) || "";
  const chaveServidor = String(process.env.SGHR_API_KEY || "").trim();
  const apiKey = chaveOrganizacao || chaveServidor;
  const origem = chaveOrganizacao ? "organizacao" : chaveServidor ? "servidor" : "nenhuma";
  const baseUrl = String(
    (linha && linha.base_url) || process.env.SGHR_API_URL || BASE_URL_PADRAO
  )
    .trim()
    .replace(/\/+$/, "");
  return {
    apiKey,
    origem,
    baseUrl,
    ...parametrosAmbiente(),
  };
}

// Estado para o ecrã de Configurações: nunca devolve a chave, apenas o fim.
async function estadoConfigSghr(organizacaoId) {
  const linha = organizacaoId
    ? await SghrConfiguracao.findOne({ where: { organizacao_id: organizacaoId } })
    : null;
  const chaveOrganizacao = decifrar(linha && linha.api_key_cifrada) || "";
  const cfg = await obterConfiguracaoSghr(organizacaoId);
  return {
    configurada: !!cfg.apiKey,
    origem: cfg.origem,
    api_key_definida: !!cfg.apiKey,
    api_key_final: cfg.apiKey ? mascarar(cfg.apiKey) : null,
    chave_propria_definida: !!chaveOrganizacao,
    base_url: cfg.baseUrl || BASE_URL_PADRAO,
  };
}

async function guardarConfigSghr(organizacaoId, body) {
  const b = body || {};
  let linha = await SghrConfiguracao.findOne({ where: { organizacao_id: organizacaoId } });
  const chaveAnterior = decifrar(linha && linha.api_key_cifrada) || "";
  const dados = {};
  const novaChave =
    b.api_key !== undefined && String(b.api_key).trim() !== ""
      ? String(b.api_key).trim().slice(0, 500)
      : "";
  if (novaChave) dados.api_key_cifrada = cifrar(novaChave);
  if (b.apagar_api_key === true) dados.api_key_cifrada = null;
  if (b.base_url !== undefined) {
    const url = normalizarBaseUrl(b.base_url);
    dados.base_url = url || null;
  }
  if (linha) {
    await linha.update(dados);
  } else {
    linha = await SghrConfiguracao.create({ organizacao_id: organizacaoId, ...dados });
  }
  // Se a chave mudou (ou foi removida), a cópia local pode pertencer a outra
  // conta do SGHR: limpa-se para a próxima pesquisa/sincronização recarregar
  // tudo com a chave atual.
  const chaveMudou =
    (novaChave && novaChave !== chaveAnterior) ||
    (b.apagar_api_key === true && !!chaveAnterior);
  if (chaveMudou) {
    await ColaboradorSghr.destroy({ where: { organizacao_id: organizacaoId } });
  }
  return estadoConfigSghr(organizacaoId);
}

module.exports = {
  BASE_URL_PADRAO,
  normalizarBaseUrl,
  obterConfiguracaoSghr,
  estadoConfigSghr,
  guardarConfigSghr,
};
