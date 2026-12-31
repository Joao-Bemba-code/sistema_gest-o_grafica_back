const { FechoComissao } = require("../models");

const num = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

exports.listar = async (req, res) => {
  try {
    const fechos = await FechoComissao.findAll({
      where: { organizacao_id: req.organizacao_id, estado: "homologado" },
      order: [["createdAt", "DESC"]],
      limit: 100,
    });
    return res.json(fechos);
  } catch (e) {
    console.error("Erro ao listar fechos de comissão:", e);
    return res.status(500).json({ erro: "Erro ao listar fechos de comissão" });
  }
};

exports.criar = async (req, res) => {
  try {
    const {
      funcionario_id,
      funcionario_nome,
      empresa,
      periodo_inicio,
      periodo_fim,
      meta,
      faturado,
      recebido,
      atingimento,
      escalao_taxa,
      comissao_apurada,
      t1,
      t2,
      total_pagar,
    } = req.body || {};

    if (!periodo_inicio || !periodo_fim) {
      return res.status(400).json({ erro: "Indique o período (data de início e data de fim)" });
    }
    if (String(periodo_fim) < String(periodo_inicio)) {
      return res.status(400).json({ erro: "A data de fim tem de ser igual ou depois da data de início" });
    }
    if (num(meta) <= 0) {
      return res.status(400).json({ erro: "Indique a meta do período" });
    }

    const fecho = await FechoComissao.create({
      organizacao_id: req.organizacao_id,
      funcionario_id: funcionario_id || null,
      funcionario_nome: funcionario_nome || null,
      empresa: empresa || null,
      periodo_inicio,
      periodo_fim,
      meta: num(meta),
      faturado: num(faturado),
      recebido: num(recebido),
      atingimento: num(atingimento),
      escalao_taxa: num(escalao_taxa),
      comissao_apurada: num(comissao_apurada),
      t1: num(t1),
      t2: num(t2),
      total_pagar: num(total_pagar),
      usuario_id: req.usuario.id,
    });
    return res.status(201).json(fecho);
  } catch (e) {
    console.error("Erro ao guardar fecho de comissão:", e);
    return res.status(500).json({ erro: "Erro ao guardar fecho de comissão" });
  }
};

exports.remover = async (req, res) => {
  try {
    const fecho = await FechoComissao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fecho) return res.status(404).json({ erro: "Fecho não encontrado" });
    await fecho.destroy();
    return res.json({ ok: true });
  } catch (e) {
    console.error("Erro ao remover fecho de comissão:", e);
    return res.status(500).json({ erro: "Erro ao remover fecho de comissão" });
  }
};
