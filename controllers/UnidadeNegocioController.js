const { UnidadeNegocio } = require("../models");

exports.listar = async (req, res) => {
  try {
    const lista = await UnidadeNegocio.findAll({
      where: { organizacao_id: req.organizacao_id },
      order: [["nome", "ASC"]],
    });
    return res.json(lista);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar unidades de negócio" });
  }
};

exports.criar = async (req, res) => {
  try {
    const nome = String(req.body?.nome || "").trim();
    if (!nome) return res.status(400).json({ erro: "Nome é obrigatório" });
    const unidade = await UnidadeNegocio.create({
      organizacao_id: req.organizacao_id,
      nome,
      descricao: req.body?.descricao ? String(req.body.descricao).trim() : null,
      ativo: req.body?.ativo !== undefined ? !!req.body.ativo : true,
    });
    return res.status(201).json(unidade);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar unidade de negócio" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const unidade = await UnidadeNegocio.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!unidade) return res.status(404).json({ erro: "Unidade não encontrada" });
    const dados = {};
    if (req.body?.nome !== undefined) dados.nome = String(req.body.nome).trim();
    if (req.body?.descricao !== undefined) dados.descricao = req.body.descricao ? String(req.body.descricao).trim() : null;
    if (req.body?.ativo !== undefined) dados.ativo = !!req.body.ativo;
    await unidade.update(dados);
    return res.json(unidade);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao actualizar unidade de negócio" });
  }
};

exports.remover = async (req, res) => {
  try {
    const unidade = await UnidadeNegocio.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!unidade) return res.status(404).json({ erro: "Unidade não encontrada" });
    await unidade.update({ deleted: true, deletedAt: new Date() });
    return res.json({ mensagem: "Unidade removida com sucesso" });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao remover unidade de negócio" });
  }
};