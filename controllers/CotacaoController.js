const { Cotacao, CotacaoAnexo, Pedido, Sequencia, Sistema } = require("../models");
const { sequelize } = require("../models");

const ESTADOS = ["pendente", "selecionada", "rejeitada", "comprada"];

const MIME_ANEXO = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
function mimeDoAnexo(nome) {
  const ext = String(nome || "").toLowerCase().slice(nome.lastIndexOf("."));
  return MIME_ANEXO[ext] || "application/octet-stream";
}

async function proximoNumero(organizacao_id) {
  return sequelize.transaction(async (t) => {
    const [seq] = await Sequencia.findOrCreate({
      where: { organizacao_id },
      defaults: { organizacao_id },
      transaction: t,
    });
    const ano = new Date().getFullYear();
    const seqAno = Number(seq.ultimo_ano_cotacao) || 0;
    let atual = Number(seq.ultimo_numero_cotacao) || 0;
    if (seqAno !== ano) atual = 0;
    const proximo = atual + 1;
    await seq.update({ ultimo_numero_cotacao: proximo, ultimo_ano_cotacao: ano }, { transaction: t });
    return `COT-${String(proximo).padStart(4, '0')}/${ano}`;
  });
}

function serializar(c, { incluirAnexos = true } = {}) {
  if (!c) return null;
  const v = c.toJSON ? c.toJSON() : c;
  const base = {
    id: v.id,
    numero: v.numero,
    pedido_id: v.pedido_id || null,
    fornecedor_id: v.fornecedor_id || null,
    fornecedor_nome: v.fornecedor_nome,
    descricao: v.descricao || "",
    quantidade: Number(v.quantidade) || 1,
    unidade: v.unidade || "un",
    preco_unit: Number(v.preco_unit) || 0,
    valor_total: Number(v.valor_total) || 0,
    prazo_entrega: v.prazo_entrega || "",
    validade: v.validade || null,
    data_cotacao: v.data_cotacao || v.createdAt || null,
    estado: v.estado || "pendente",
    observacoes: v.observacoes || "",
    createdAt: v.createdAt,
  };
  if (incluirAnexos) {
    base.anexos = (v.anexos || []).map((a) => ({
      id: a.id,
      nome_original: a.nome_original,
      mime: a.mime,
      tamanho: a.tamanho,
      createdAt: a.createdAt,
    }));
  }
  return base;
}

exports.listar = async (req, res) => {
  try {
    const where = { organizacao_id: req.organizacao_id };
    if (req.query.pedido_id) where.pedido_id = req.query.pedido_id;
    const lista = await Cotacao.findAll({
      where,
      include: [{ model: CotacaoAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } }],
      order: [["createdAt", "DESC"]],
    });
    // Limite de aprovação da Direção (alçada configurada em Configurações).
    const sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    const limiteDirecao = Number(sistema?.compras_alcada_valor_superior) || Number(sistema?.compras_alcada_valor) || 200000;
    return res.json(lista.map((c) => {
      const item = serializar(c);
      item.exige_aprovacao = Number(item.valor_total) > limiteDirecao;
      return item;
    }));
  } catch (e) {
    console.error("Erro ao listar cotações:", e);
    return res.status(500).json({ erro: "Erro ao listar cotações" });
  }
};

exports.criar = async (req, res) => {
  try {
    const { fornecedor_id, fornecedor_nome, descricao, material_id, material_nome, quantidade, unidade, preco_unit, valor_total, prazo_entrega, validade, data_cotacao, observacoes, pedido_id } = req.body;
    if (!fornecedor_nome || !String(fornecedor_nome).trim()) {
      return res.status(422).json({ erro: "Informe o fornecedor da cotação" });
    }
    if (pedido_id) {
      const pedido = await Pedido.findOne({ where: { id: pedido_id, organizacao_id: req.organizacao_id } });
      if (!pedido) return res.status(422).json({ erro: "Encomenda associada inválida" });
    }
    const numero = await proximoNumero(req.organizacao_id);
    const q = Number(quantidade) || 1;
    const pu = Number(preco_unit) || 0;
    const vt = valor_total != null && valor_total !== "" ? Number(valor_total) : q * pu;
    const cotacao = await Cotacao.create({
      organizacao_id: req.organizacao_id,
      numero,
      pedido_id: pedido_id || null,
      fornecedor_id: fornecedor_id || null,
      fornecedor_nome: String(fornecedor_nome).trim(),
      descricao: descricao || null,
      quantidade: q,
      unidade: unidade || "un",
      preco_unit: pu,
      valor_total: vt,
      prazo_entrega: prazo_entrega || null,
      validade: validade || null,
      data_cotacao: data_cotacao || new Date().toISOString().slice(0, 10),
      estado: "pendente",
      observacoes: observacoes || null,
      usuario_id: req.usuario?.id || null,
    });
    const completa = await Cotacao.findByPk(cotacao.id, {
      include: [{ model: CotacaoAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } }],
    });
    return res.status(201).json(serializar(completa));
  } catch (e) {
    console.error("Erro ao criar cotação:", e);
    return res.status(500).json({ erro: "Erro ao registar cotação" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const cotacao = await Cotacao.findOne({ where: { id: req.params.id, organizacao_id: req.organizacao_id } });
    if (!cotacao) return res.status(404).json({ erro: "Cotação não encontrada" });
    const { fornecedor_nome, descricao, material_id, material_nome, quantidade, unidade, preco_unit, valor_total, prazo_entrega, validade, observacoes } = req.body;
    const q = quantidade != null ? (Number(quantidade) || 1) : cotacao.quantidade;
    const pu = preco_unit != null ? (Number(preco_unit) || 0) : cotacao.preco_unit;
    const vt = valor_total != null && valor_total !== "" ? Number(valor_total) : q * pu;
    await cotacao.update({
      fornecedor_nome: fornecedor_nome != null ? String(fornecedor_nome).trim() : cotacao.fornecedor_nome,
      descricao: descricao != null ? descricao : cotacao.descricao,
      quantidade: q,
      unidade: unidade != null ? unidade : cotacao.unidade,
      preco_unit: pu,
      valor_total: vt,
      prazo_entrega: prazo_entrega != null ? prazo_entrega : cotacao.prazo_entrega,
      validade: validade != null ? validade : cotacao.validade,
      observacoes: observacoes != null ? observacoes : cotacao.observacoes,
    });
    const completa = await Cotacao.findByPk(cotacao.id, {
      include: [{ model: CotacaoAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } }],
    });
    return res.json(serializar(completa));
  } catch (e) {
    console.error("Erro ao atualizar cotação:", e);
    return res.status(500).json({ erro: "Erro ao atualizar cotação" });
  }
};

exports.atualizarEstado = async (req, res) => {
  try {
    const { estado } = req.body;
    if (!ESTADOS.includes(estado)) {
      return res.status(422).json({ erro: "Estado de cotação inválido" });
    }
    const cotacao = await Cotacao.findOne({ where: { id: req.params.id, organizacao_id: req.organizacao_id } });
    if (!cotacao) return res.status(404).json({ erro: "Cotação não encontrada" });
    await cotacao.update({ estado });
    const completa = await Cotacao.findByPk(cotacao.id, {
      include: [{ model: CotacaoAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } }],
    });
    return res.json(serializar(completa));
  } catch (e) {
    console.error("Erro ao atualizar cotação:", e);
    return res.status(500).json({ erro: "Erro ao atualizar cotação" });
  }
};

exports.remover = async (req, res) => {
  try {
    const cotacao = await Cotacao.findOne({ where: { id: req.params.id, organizacao_id: req.organizacao_id } });
    if (!cotacao) return res.status(404).json({ erro: "Cotação não encontrada" });
    await CotacaoAnexo.destroy({ where: { cotacao_id: cotacao.id, organizacao_id: req.organizacao_id } });
    await cotacao.destroy();
    return res.json({ ok: true });
  } catch (e) {
    console.error("Erro ao remover cotação:", e);
    return res.status(500).json({ erro: "Erro ao remover cotação" });
  }
};

exports.anexarFicheiros = async (req, res) => {
  try {
    const cotacao = await Cotacao.findOne({ where: { id: req.params.id, organizacao_id: req.organizacao_id } });
    if (!cotacao) return res.status(404).json({ erro: "Cotação não encontrada" });
    const ficheiros = req.files || [];
    if (!ficheiros.length) return res.status(400).json({ erro: "Nenhum ficheiro recebido" });
    const anexos = [];
    for (const f of ficheiros) {
      anexos.push(
        await CotacaoAnexo.create({
          organizacao_id: req.organizacao_id,
          cotacao_id: cotacao.id,
          nome_original: f.originalname || f.filename || "anexo",
          mime: f.mimetype || "",
          tamanho: f.size || 0,
          conteudo: f.buffer || null,
        })
      );
    }
    return res.status(201).json(
      anexos.map((a) => ({ id: a.id, nome_original: a.nome_original, mime: a.mime, tamanho: a.tamanho }))
    );
  } catch (e) {
    console.error("Erro ao anexar ficheiros à cotação:", e);
    return res.status(500).json({ erro: "Erro ao anexar ficheiros" });
  }
};

exports.downloadAnexo = async (req, res) => {
  try {
    const anexo = await CotacaoAnexo.findOne({
      where: { id: req.params.anexoId, organizacao_id: req.organizacao_id },
    });
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado" });
    if (!anexo.conteudo || !anexo.conteudo.length) {
      return res.status(410).json({ erro: "Ficheiro indisponível (não existe cópia guardada)" });
    }
    const nomeSeguro = String(anexo.nome_original || "anexo").replace(/[^\w.\- ]+/g, "_");
    const mime = mimeDoAnexo(nomeSeguro);
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Length", anexo.conteudo.length);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const disposicao = mime === "application/octet-stream" ? "attachment" : "inline";
    res.setHeader("Content-Disposition", `${disposicao}; filename*=UTF-8''${encodeURIComponent(nomeSeguro)}`);
    return res.end(anexo.conteudo);
  } catch (e) {
    console.error("Erro ao devolver anexo da cotação:", e);
    return res.status(500).json({ erro: "Erro ao devolver anexo" });
  }
};

exports.removerAnexo = async (req, res) => {
  try {
    const anexo = await CotacaoAnexo.findOne({
      where: { id: req.params.anexoId, organizacao_id: req.organizacao_id },
    });
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado" });
    await anexo.destroy();
    return res.json({ ok: true });
  } catch (e) {
    console.error("Erro ao remover anexo da cotação:", e);
    return res.status(500).json({ erro: "Erro ao remover anexo" });
  }
};
