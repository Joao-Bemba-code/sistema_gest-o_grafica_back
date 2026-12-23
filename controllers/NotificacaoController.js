const { Op } = require("sequelize");
const { Notificacao } = require("../models");
const { pode } = require("../services/permissoes");

// Cada tipo de notificação pertence a um módulo. Só chegam ao utilizador as
// notificações dos módulos que ele pode ver (perfil ou permissões próprias).
// O tipo "sistema" é para todos.
const MODULOS_POR_TIPO = {
  estoque: ["estoque"],
  producao: ["producao"],
  comercial: ["comercial", "faturacao"],
  sistema: [],
};

function tiposPermitidos(usuario) {
  return Object.entries(MODULOS_POR_TIPO)
    .filter(([, modulos]) => modulos.length === 0 || modulos.some((m) => pode(usuario, m, "ver")))
    .map(([tipo]) => tipo);
}

// Uma notificação pode ser da organização (usuario_id nulo) ou dirigida a um
// utilizador específico (ex.: pedido de crédito enviado só à Administração).
function escopoUtilizador(req) {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) return { usuario_id: null };
  return { [Op.or]: [{ usuario_id: null }, { usuario_id: usuarioId }] };
}

// Notificações antigas de requisição de material foram guardadas com um link
// genérico ("/estoque"), o que deixava o utilizador sem caminho para o painel
// de aprovação. Corrige-se na leitura, para as notificações que já existem nas
// bases (local e produção) passarem a abrir o painel correcto.
function linkParaAprovacao(n) {
  const json = n.toJSON ? n.toJSON() : n;
  if (
    json.tipo === "estoque" &&
    /^Requisição de material\b/i.test(json.titulo || "") &&
    (!json.link || json.link === "/estoque")
  ) {
    return { ...json, link: "/estoque?requisicoes=1" };
  }
  return json;
}

exports.listar = async (req, res) => {
  try {
    const { limite = 30, apenas_nao_lidas } = req.query;
    const where = {
      organizacao_id: req.organizacao_id,
      ...escopoUtilizador(req),
      tipo: { [Op.in]: tiposPermitidos(req.usuario) },
    };
    if (apenas_nao_lidas === "true") where.lida = false;
    const registos = await Notificacao.findAll({
      where,
      order: [["createdAt", "DESC"]],
      limit: Math.min(parseInt(limite, 10) || 30, 100),
    });
    const notificacoes = registos.map(linkParaAprovacao);
    return res.json({ notificacoes });
  } catch (e) {
    console.error("Erro ao listar notificações:", e);
    return res.status(500).json({ erro: "Erro ao listar notificações" });
  }
};

exports.marcarLida = async (req, res) => {
  try {
    const notif = await Notificacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id, ...escopoUtilizador(req) },
    });
    if (!notif) return res.status(404).json({ erro: "Notificação não encontrada" });
    if (!notif.lida) await notif.update({ lida: true });
    return res.json(notif);
  } catch (e) {
    console.error("Erro ao marcar notificação como lida:", e);
    return res.status(500).json({ erro: "Erro ao marcar notificação como lida" });
  }
};

exports.marcarTodasLidas = async (req, res) => {
  try {
    await Notificacao.update(
      { lida: true },
      {
        where: {
          organizacao_id: req.organizacao_id,
          lida: false,
          ...escopoUtilizador(req),
          tipo: { [Op.in]: tiposPermitidos(req.usuario) },
        },
      }
    );
    return res.json({ mensagem: "Todas as notificações marcadas como lidas" });
  } catch (e) {
    console.error("Erro ao marcar notificações como lidas:", e);
    return res.status(500).json({ erro: "Erro ao marcar notificações como lidas" });
  }
};
