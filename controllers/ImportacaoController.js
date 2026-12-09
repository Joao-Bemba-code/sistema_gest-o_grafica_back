const { Importacao, Pedido, Cliente } = require("../models");

const ESTADOS = ["em_transito", "em_desalfandegamento", "desalfandegado", "recebido", "cancelado"];
const DOCUMENTOS = [
  "fatura_comercial_packing",
  "certificado_origem",
  "bl_original",
  "nota_liquidacao_agt",
  "guia_entrega_armazem",
];
const MOEDAS = ["EUR", "USD", "AOA"];

function parseNum(v) {
  if (v === undefined || v === null || v === "") return 0;
  const s = String(v).replace(/[^\d,.\-]/g, "").replace(",", ".");
  return parseFloat(s) || 0;
}

function arred(n) {
  return Number(Number(n || 0).toFixed(2));
}

function normalizarDocumentos(v) {
  const entrada = v && typeof v === "object" ? v : {};
  const saida = {};
  DOCUMENTOS.forEach((d) => {
    saida[d] = !!entrada[d];
  });
  return saida;
}

// O custo nacionalizado soma o valor CIF já em Kz e os custos locais.
function calcularCustos(dados) {
  const moeda = MOEDAS.includes(dados.moeda) ? dados.moeda : "EUR";
  const cambio = parseNum(dados.cambio) > 0 ? parseNum(dados.cambio) : 1;
  const valorMoeda = parseNum(dados.valor_cif_moeda);
  const valorKz = arred(valorMoeda * cambio);
  const despesas = arred(parseNum(dados.despesas_aduancias));
  const honorarios = arred(parseNum(dados.honorarios_despachante));
  const armazenagem = arred(parseNum(dados.armazenagem_transporte));
  return {
    moeda,
    cambio,
    valor_cif_moeda: arred(valorMoeda),
    valor_cif_kz: valorKz,
    despesas_aduancias: despesas,
    honorarios_despachante: honorarios,
    armazenagem_transporte: armazenagem,
    custo_total: arred(valorKz + despesas + honorarios + armazenagem),
  };
}

function serializar(i) {
  return {
    id: i.id,
    numero: i.numero,
    pedido_id: i.pedido_id || null,
    pedido_numero: i.pedido?.numero || null,
    fornecedor_id: i.fornecedor_id || null,
    fornecedor_ambito: i.fornecedor ? (i.fornecedor.ambito === "internacional" ? "internacional" : "nacional") : null,
    fornecedor_internacional: i.fornecedor_internacional,
    transitario: i.transitario || "",
    estado: i.estado,
    fatura_proforma: i.fatura_proforma || "",
    incoterm: i.incoterm || "",
    bl_awb: i.bl_awb || "",
    du_numero: i.du_numero || "",
    moeda: i.moeda || "EUR",
    cambio: Number(i.cambio) || 1,
    valor_cif_moeda: Number(i.valor_cif_moeda) || 0,
    valor_cif_kz: Number(i.valor_cif_kz) || 0,
    direitos_aduaneiros: Number(i.direitos_aduaneiros) || 0,
    despesas_aduancias: Number(i.despesas_aduancias) || 0,
    honorarios_despachante: Number(i.honorarios_despachante) || 0,
    // Total pago ao despachante: reembolsos + honorarios do servico.
    total_despachante: arred(parseNum(i.despesas_aduancias) + parseNum(i.honorarios_despachante)),
    armazenagem_transporte: Number(i.armazenagem_transporte) || 0,
    custo_total: Number(i.custo_total) || 0,
    documentos: normalizarDocumentos(i.documentos),
    observacoes: i.observacoes || "",
    data_processo: i.data_processo || null,
    createdAt: i.createdAt,
  };
}

async function proximoNumero(organizacao_id) {
  const ano = new Date().getFullYear();
  // unscoped: processos removidos na base também contam para o número não repetir.
  const total = await Importacao.unscoped().count({ where: { organizacao_id } });
  let n = total + 1;
  for (let tentativa = 0; tentativa < 50; tentativa++) {
    const numero = `IMP-${ano}-${String(n).padStart(4, "0")}`;
    const existe = await Importacao.unscoped().findOne({
      where: { organizacao_id, numero },
    });
    if (!existe) return numero;
    n += 1;
  }
  return `IMP-${ano}-${Date.now().toString().slice(-5)}`;
}

// Só uma OC já aprovada (ou em fase posterior) pode ter processo de importação.
const ESTADOS_OC_ELEGIVEL = ["aprovado", "enviado", "recebido"];

// O fornecedor vem do cadastro (nacional ou internacional), por id. Sem id,
// aceita o nome enviado, como nos processos antigos.
async function resolverFornecedor(b, organizacao_id) {
  const id = Number(b.fornecedor_id) || 0;
  if (id > 0) {
    const c = await Cliente.findOne({ where: { id, organizacao_id, tipo: "fornecedor" } });
    if (!c) return { erro: "Fornecedor inválido" };
    if (c.ambito === "internacional" && !String(c.pais || "").trim()) {
      return {
        erro: "O fornecedor " + c.nome + " é internacional e não tem país de origem. Complete o cadastro em Compras > Fornecedores.",
      };
    }
    return { fornecedor_id: c.id, nome: c.nome };
  }
  const nome = String(b.fornecedor_internacional || "").trim();
  if (!nome) return { erro: "Escolha o fornecedor do processo" };
  const c = await Cliente.findOne({ where: { organizacao_id, tipo: "fornecedor", nome } });
  return { fornecedor_id: c ? c.id : null, nome };
}

async function validarPedido(pedido_id, organizacao_id) {
  const pedido = await Pedido.findOne({ where: { id: pedido_id, organizacao_id } });
  if (!pedido) return { erro: "Ordem de compra inválida" };
  if (!ESTADOS_OC_ELEGIVEL.includes(pedido.estado)) {
    return { erro: "Só é possível ligar uma ordem de compra aprovada. Estado atual: " + (pedido.estado || "—") };
  }
  return { pedido };
}

exports.listar = async (req, res) => {
  try {
    const where = { organizacao_id: req.organizacao_id };
    if (req.query.estado) where.estado = req.query.estado;
    const lista = await Importacao.findAll({
      where,
      include: [
        { model: Pedido, attributes: ["id", "numero", "fornecedor_nome", "total"], required: false },
        { model: Cliente, as: "fornecedor", attributes: ["id", "nome", "ambito", "pais"], required: false },
      ],
      order: [["createdAt", "DESC"]],
    });
    return res.json(lista.map(serializar));
  } catch (e) {
    console.error("Erro ao listar importações:", e);
    return res.status(500).json({ erro: "Erro ao listar importações" });
  }
};

exports.buscar = async (req, res) => {
  try {
    const item = await Importacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [
        { model: Pedido, attributes: ["id", "numero", "fornecedor_nome", "total"], required: false },
        { model: Cliente, as: "fornecedor", attributes: ["id", "nome", "ambito", "pais"], required: false },
      ],
    });
    if (!item) return res.status(404).json({ erro: "Processo de importação não encontrado" });
    return res.json(serializar(item));
  } catch (e) {
    console.error("Erro ao buscar importação:", e);
    return res.status(500).json({ erro: "Erro ao buscar importação" });
  }
};

exports.criar = async (req, res) => {
  try {
    const b = req.body || {};
    const forne = await resolverFornecedor(b, req.organizacao_id);
    if (forne.erro) return res.status(422).json({ erro: forne.erro });
    if (!b.pedido_id) {
      return res.status(422).json({ erro: "Ligue a importação a uma ordem de compra (encomenda)" });
    }
    const oc = await validarPedido(b.pedido_id, req.organizacao_id);
    if (oc.erro) return res.status(422).json({ erro: oc.erro });
    const estado = ESTADOS.includes(b.estado) ? b.estado : "em_transito";
    const custos = calcularCustos(b);
    const numero = await proximoNumero(req.organizacao_id);

    const item = await Importacao.create({
      organizacao_id: req.organizacao_id,
      numero,
      pedido_id: b.pedido_id || null,
      fornecedor_id: forne.fornecedor_id || null,
      fornecedor_internacional: forne.nome.slice(0, 200),
      transitario: String(b.transitario || "").trim().slice(0, 200) || null,
      estado,
      // A fatura proforma usa sempre o número da encomenda ligada.
      fatura_proforma: oc.pedido.numero,
      incoterm: String(b.incoterm || "").trim().slice(0, 50) || null,
      bl_awb: String(b.bl_awb || "").trim().slice(0, 100) || null,
      du_numero: String(b.du_numero || "").trim().slice(0, 100) || null,
      ...custos,
      documentos: normalizarDocumentos(b.documentos),
      observacoes: b.observacoes || null,
      data_processo: b.data_processo || new Date().toISOString().slice(0, 10),
      usuario_id: req.usuario.id,
    });

    const completo = await Importacao.findOne({
      where: { id: item.id },
      include: [
        { model: Pedido, attributes: ["id", "numero", "fornecedor_nome", "total"], required: false },
        { model: Cliente, as: "fornecedor", attributes: ["id", "nome", "ambito", "pais"], required: false },
      ],
    });
    return res.status(201).json(serializar(completo));
  } catch (e) {
    console.error("Erro ao criar importação:", e);
    return res.status(500).json({ erro: "Erro ao criar processo de importação" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const item = await Importacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!item) return res.status(404).json({ erro: "Processo de importação não encontrado" });

    const b = req.body || {};
    const dados = {};
    if (b.pedido_id !== undefined) {
      let oc = null;
      if (b.pedido_id) {
        oc = await validarPedido(b.pedido_id, req.organizacao_id);
        if (oc.erro) return res.status(422).json({ erro: oc.erro });
      }
      dados.pedido_id = b.pedido_id || null;
      // O número da fatura proforma é o número da encomenda.
      if (oc && oc.pedido) dados.fatura_proforma = oc.pedido.numero;
    }
    if (b.fornecedor_id !== undefined || b.fornecedor_internacional !== undefined) {
      const forne = await resolverFornecedor(b, req.organizacao_id);
      if (forne.erro) return res.status(422).json({ erro: forne.erro });
      dados.fornecedor_id = forne.fornecedor_id || null;
      dados.fornecedor_internacional = forne.nome.slice(0, 200);
    }
    if (b.estado !== undefined) {
      if (!ESTADOS.includes(b.estado)) return res.status(422).json({ erro: "Estado inválido" });
      dados.estado = b.estado;
    }
    ["transitario", "incoterm", "bl_awb", "du_numero"].forEach((k) => {
      if (b[k] !== undefined) {
        const limite = k === "transitario" ? 200 : k === "incoterm" ? 50 : 100;
        dados[k] = String(b[k] || "").trim().slice(0, limite) || null;
      }
    });
    if (b.observacoes !== undefined) dados.observacoes = b.observacoes || null;
    if (b.data_processo !== undefined) dados.data_processo = b.data_processo || null;
    if (b.documentos !== undefined) dados.documentos = normalizarDocumentos(b.documentos);

    const camposCusto = [
      "moeda", "cambio", "valor_cif_moeda",
      "despesas_aduancias", "honorarios_despachante", "armazenagem_transporte",
    ];
    if (camposCusto.some((k) => b[k] !== undefined)) {
      Object.assign(dados, calcularCustos({
        moeda: b.moeda !== undefined ? b.moeda : item.moeda,
        cambio: b.cambio !== undefined ? b.cambio : item.cambio,
        valor_cif_moeda: b.valor_cif_moeda !== undefined ? b.valor_cif_moeda : item.valor_cif_moeda,
        despesas_aduancias: b.despesas_aduancias !== undefined ? b.despesas_aduancias : item.despesas_aduancias,
        honorarios_despachante: b.honorarios_despachante !== undefined ? b.honorarios_despachante : item.honorarios_despachante,
        armazenagem_transporte: b.armazenagem_transporte !== undefined ? b.armazenagem_transporte : item.armazenagem_transporte,
      }));
    }

    await item.update(dados);
    const completo = await Importacao.findOne({
      where: { id: item.id },
      include: [
        { model: Pedido, attributes: ["id", "numero", "fornecedor_nome", "total"], required: false },
        { model: Cliente, as: "fornecedor", attributes: ["id", "nome", "ambito", "pais"], required: false },
      ],
    });
    return res.json(serializar(completo));
  } catch (e) {
    console.error("Erro ao atualizar importação:", e);
    return res.status(500).json({ erro: "Erro ao atualizar processo de importação" });
  }
};

exports.remover = async (req, res) => {
  try {
    const item = await Importacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!item) return res.status(404).json({ erro: "Processo de importação não encontrado" });
    await item.update({ deleted: true, deletedAt: new Date() });
    return res.json({ mensagem: "Processo de importação removido" });
  } catch (e) {
    console.error("Erro ao remover importação:", e);
    return res.status(500).json({ erro: "Erro ao remover processo de importação" });
  }
};
