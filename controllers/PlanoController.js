const { Op } = require("sequelize");
const { Plano } = require("../models");
const { MODULOS } = require("../services/permissoes");
const suporteAuditoria = require("../services/suporteAuditoria");

function normalizarModulos(valor) {
  if (valor === undefined) return undefined;
  if (valor === null) return null; // sem restrição: todos os módulos
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.filter((m) => typeof m === "string" && MODULOS.includes(m)))];
}

function lerFuncionalidades(valor) {
  if (Array.isArray(valor)) {
    return valor.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof valor === "string") {
    return valor
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function numero(valor, fallback = 0) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : fallback;
}

function planoResposta(p) {
  let modulos = p.modulos;
  if (typeof modulos === "string") {
    try { modulos = JSON.parse(modulos); } catch { modulos = null; }
  }
  let funcionalidades = p.funcionalidades;
  if (typeof funcionalidades === "string") {
    try { funcionalidades = JSON.parse(funcionalidades); } catch { funcionalidades = []; }
  }
  return {
    id: p.id,
    nome: p.nome,
    subtitulo: p.subtitulo || "",
    descricao: p.descricao || "",
    preco_mensal: Number(p.preco_mensal) || 0,
    duracao_dias: p.duracao_dias,
    max_utilizadores: p.max_utilizadores,
    funcionalidades: Array.isArray(funcionalidades) ? funcionalidades : [],
    modulos: Array.isArray(modulos) ? modulos : null,
    destaque: p.destaque === true,
    activo: p.activo !== false,
    criado_em: p.createdAt ?? null,
    actualizado_em: p.updatedAt ?? null,
  };
}

async function garantirDestaqueUnico(idDestaque) {
  if (!idDestaque) return;
  await Plano.update(
    { destaque: false },
    { where: { id: { [Op.ne]: idDestaque }, destaque: true } }
  );
}

// GET /api/suporte/planos
// Lista todos os planos (incluindo inactivos) para o painel de suporte.
exports.listar = async (req, res) => {
  try {
    const planos = await Plano.findAll({ order: [["preco_mensal", "ASC"], ["nome", "ASC"]] });
    return res.json({ itens: planos.map(planoResposta), modulos: MODULOS });
  } catch (e) {
    console.error("Erro ao listar planos (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar planos" });
  }
};

// POST /api/suporte/planos
exports.criar = async (req, res) => {
  try {
    const body = req.body || {};
    const nome = String(body.nome || "").trim();
    if (nome.length < 2) return res.status(422).json({ erro: "Indique o nome do plano." });

    const destaque = body.destaque === true;
    const plano = await Plano.create({
      nome,
      subtitulo: String(body.subtitulo || "").trim() || null,
      descricao: String(body.descricao || "").trim() || null,
      preco_mensal: Math.max(0, numero(body.preco_mensal, 0)),
      duracao_dias: Math.max(1, parseInt(body.duracao_dias, 10) || 30),
      max_utilizadores:
        body.max_utilizadores === null || body.max_utilizadores === "" || body.max_utilizadores === undefined
          ? null
          : Math.max(1, parseInt(body.max_utilizadores, 10) || 1),
      funcionalidades: lerFuncionalidades(body.funcionalidades),
      modulos: normalizarModulos(body.modulos) ?? null,
      destaque,
      activo: body.activo !== false,
    });
    await garantirDestaqueUnico(destaque ? plano.id : null);
    await suporteAuditoria.registar(req, "criar_plano", { tipo: "plano", id: plano.id }, { nome: plano.nome });
    return res.status(201).json({ plano: planoResposta(plano) });
  } catch (e) {
    console.error("Erro ao criar plano (suporte):", e);
    return res.status(500).json({ erro: "Erro ao criar plano" });
  }
};

// PUT /api/suporte/planos/:id
exports.atualizar = async (req, res) => {
  try {
    const plano = await Plano.findByPk(req.params.id);
    if (!plano) return res.status(404).json({ erro: "Plano não encontrado" });
    const body = req.body || {};

    if (body.nome !== undefined) {
      const nome = String(body.nome || "").trim();
      if (nome.length < 2) return res.status(422).json({ erro: "Indique o nome do plano." });
      plano.nome = nome;
    }
    if (body.subtitulo !== undefined) plano.subtitulo = String(body.subtitulo || "").trim() || null;
    if (body.descricao !== undefined) plano.descricao = String(body.descricao || "").trim() || null;
    if (body.preco_mensal !== undefined) plano.preco_mensal = Math.max(0, numero(body.preco_mensal, 0));
    if (body.duracao_dias !== undefined) plano.duracao_dias = Math.max(1, parseInt(body.duracao_dias, 10) || 30);
    if (body.max_utilizadores !== undefined) {
      plano.max_utilizadores =
        body.max_utilizadores === null || body.max_utilizadores === ""
          ? null
          : Math.max(1, parseInt(body.max_utilizadores, 10) || 1);
    }
    if (body.funcionalidades !== undefined) plano.funcionalidades = lerFuncionalidades(body.funcionalidades);
    if (body.modulos !== undefined) plano.modulos = normalizarModulos(body.modulos) ?? null;
    if (body.destaque !== undefined) plano.destaque = body.destaque === true;
    if (body.activo !== undefined) plano.activo = body.activo !== false;

    await plano.save();
    if (plano.destaque) await garantirDestaqueUnico(plano.id);
    await suporteAuditoria.registar(req, "atualizar_plano", { tipo: "plano", id: plano.id }, {
      nome: plano.nome,
      activo: plano.activo,
      destaque: plano.destaque,
    });
    return res.json({ plano: planoResposta(plano) });
  } catch (e) {
    console.error("Erro ao atualizar plano (suporte):", e);
    return res.status(500).json({ erro: "Erro ao atualizar plano" });
  }
};

// DELETE /api/suporte/planos/:id
// Remoção lógica: o plano fica inactivo para não perder o histórico das
// organizações que já o usam.
exports.remover = async (req, res) => {
  try {
    const plano = await Plano.findByPk(req.params.id);
    if (!plano) return res.status(404).json({ erro: "Plano não encontrado" });
    plano.activo = false;
    plano.destaque = false;
    await plano.save();
    await suporteAuditoria.registar(req, "desactivar_plano", { tipo: "plano", id: plano.id }, { nome: plano.nome });
    return res.json({ ok: true });
  } catch (e) {
    console.error("Erro ao remover plano (suporte):", e);
    return res.status(500).json({ erro: "Erro ao remover plano" });
  }
};
