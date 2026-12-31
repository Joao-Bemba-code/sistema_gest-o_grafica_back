const sghrClient = require("../services/sghrClient");
const sghr = require("../services/sghrColaboradores");

function responderErro(res, e) {
  if (e && e.name === "ErroSghr") {
    return res.status(e.status || 502).json({ erro: e.message, codigo: e.codigo });
  }
  console.error("Erro na integração SGHR:", e);
  return res.status(500).json({ erro: "Erro na integração com o SGHR" });
}

exports.estado = async (req, res) => {
  try {
    const integracao = await sghr.estadoIntegracao(req.organizacao_id);
    return res.json(integracao);
  } catch (e) {
    return responderErro(res, e);
  }
};

exports.listarColaboradores = async (req, res) => {
  try {
    const cfg = await sghrClient.configuracao(req.organizacao_id);
    let aviso = null;

    if (!cfg.apiKey) {
      const integracao = await sghr.estadoIntegracao(req.organizacao_id);
      return res.json({
        dados: [],
        paginacao: { pagina: 1, limite: 50, total: 0, total_paginas: 0 },
        integracao: {
          ...integracao,
          aviso:
            "Integração com o SGHR não configurada para esta organização. Indique a chave da API em Configurações -> Recursos Humanos (SGHR). Pode escrever o nome do colaborador manualmente.",
        },
      });
    }

    const antes = await sghr.estadoIntegracao(req.organizacao_id);
    if (antes.total === 0) {
      try {
        await sghr.sincronizar({ organizacao_id: req.organizacao_id });
      } catch (e) {
        aviso = e?.message || "Não foi possível sincronizar com o SGHR.";
      }
    }

    const resultado = await sghr.listarCache({
      organizacao_id: req.organizacao_id,
      busca: req.query.busca,
      estado: req.query.estado,
      pagina: req.query.pagina,
      limite: req.query.limite,
    });
    const integracao = await sghr.estadoIntegracao(req.organizacao_id);
    if (aviso) integracao.aviso = aviso;
    return res.json({ ...resultado, integracao });
  } catch (e) {
    return responderErro(res, e);
  }
};

exports.obterColaborador = async (req, res) => {
  try {
    const dados = await sghr.obter({
      organizacao_id: req.organizacao_id,
      id: req.params.id,
    });
    return res.json({ dados });
  } catch (e) {
    return responderErro(res, e);
  }
};

exports.sincronizar = async (req, res) => {
  try {
    const completa =
      req.body?.completa === true ||
      req.body?.completa === "true" ||
      req.query?.completa === "true" ||
      req.query?.completa === "1";
    const resultado = await sghr.sincronizar({
      organizacao_id: req.organizacao_id,
      completa,
    });
    const integracao = await sghr.estadoIntegracao(req.organizacao_id);
    return res.json({ ...resultado, integracao });
  } catch (e) {
    return responderErro(res, e);
  }
};
