const sequelize = require("../config");
const { Importacao, Pedido, PedidoItem, Cliente, Material, MovimentoEstoque } = require("../models");

// Fluxo do processo: encomendada -> em_transito -> em_desalfandegamento ->
// desalfandegado -> concluida. "cancelado" encerra o processo sem stock.
const ESTADOS = ["encomendada", "em_transito", "em_desalfandegamento", "desalfandegado", "concluida", "cancelado"];
const CANAIS = ["pendente", "verde", "azul", "amarelo", "vermelho"];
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

// Custo nacionalizado (landed cost): valor CIF em Kz + encargos da AGT
// (direitos, emolumentos, IVA de importação, impostos especiais) +
// despachante + armazenagem/transporte + taxas de terminal.
function calcularCustos(dados) {
  const moeda = MOEDAS.includes(dados.moeda) ? dados.moeda : "EUR";
  const cambio = parseNum(dados.cambio) > 0 ? parseNum(dados.cambio) : 1;
  const valorMoeda = parseNum(dados.valor_cif_moeda);
  const valorKz = arred(valorMoeda * cambio);
  const direitos = arred(parseNum(dados.direitos_aduaneiros));
  const emolumentos = arred(parseNum(dados.emolumentos));
  const iva = arred(parseNum(dados.iva_importacao));
  const especiais = arred(parseNum(dados.impostos_especiais));
  const encargos = arred(direitos + emolumentos + iva + especiais);
  const despesas = arred(parseNum(dados.despesas_aduancias));
  const honorarios = arred(parseNum(dados.honorarios_despachante));
  const armazenagem = arred(parseNum(dados.armazenagem_transporte));
  const terminal = arred(parseNum(dados.taxas_terminal));
  return {
    moeda,
    cambio,
    valor_cif_moeda: arred(valorMoeda),
    valor_cif_kz: valorKz,
    direitos_aduaneiros: direitos,
    emolumentos,
    iva_importacao: iva,
    impostos_especiais: especiais,
    total_encargos: encargos,
    despesas_aduancias: despesas,
    honorarios_despachante: honorarios,
    armazenagem_transporte: armazenagem,
    taxas_terminal: terminal,
    custo_total: arred(valorKz + encargos + despesas + honorarios + armazenagem + terminal),
  };
}

// Marcos do desalfandegamento, para a lista mostrar o andamento.
function etapas(i) {
  return [
    { chave: "chegada", label: "Manifesto e chegada", feito: !!(i.data_chegada || i.manifesto_numero) },
    { chave: "du", label: "DU e liquidação", feito: !!(i.du_numero && i.du_registado_em) },
    { chave: "pagamento", label: "Pagamento dos encargos", feito: !!i.encargos_pagos },
    { chave: "canal", label: "Canal de conferência", feito: !!(i.canal_conferencia && i.canal_conferencia !== "pendente") },
    { chave: "desalfandegamento", label: "Nota de desalfandegamento", feito: !!i.data_desalfandegamento },
    { chave: "saida", label: "Saída para o armazém", feito: !!i.data_saida },
  ];
}

function serializar(i) {
  const listaEtapas = etapas(i);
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
    du_registado_em: i.du_registado_em || null,
    referencia_rupe: i.referencia_rupe || "",
    manifesto_numero: i.manifesto_numero || "",
    data_chegada: i.data_chegada || null,
    terminal: i.terminal || "",
    moeda: i.moeda || "EUR",
    cambio: Number(i.cambio) || 1,
    valor_cif_moeda: Number(i.valor_cif_moeda) || 0,
    valor_cif_kz: Number(i.valor_cif_kz) || 0,
    direitos_aduaneiros: Number(i.direitos_aduaneiros) || 0,
    emolumentos: Number(i.emolumentos) || 0,
    iva_importacao: Number(i.iva_importacao) || 0,
    impostos_especiais: Number(i.impostos_especiais) || 0,
    total_encargos: Number(i.total_encargos) || 0,
    encargos_pagos: !!i.encargos_pagos,
    data_pagamento_encargos: i.data_pagamento_encargos || null,
    canal_conferencia: i.canal_conferencia || "pendente",
    nota_desalfandegamento: i.nota_desalfandegamento || "",
    data_desalfandegamento: i.data_desalfandegamento || null,
    despesas_aduancias: Number(i.despesas_aduancias) || 0,
    honorarios_despachante: Number(i.honorarios_despachante) || 0,
    // Total pago ao despachante: reembolsos + honorarios do servico.
    total_despachante: arred(parseNum(i.despesas_aduancias) + parseNum(i.honorarios_despachante)),
    armazenagem_transporte: Number(i.armazenagem_transporte) || 0,
    taxas_terminal: Number(i.taxas_terminal) || 0,
    nota_saida: i.nota_saida || "",
    data_saida: i.data_saida || null,
    custo_total: Number(i.custo_total) || 0,
    estoque_lancado: !!i.estoque_lancado,
    etapas: listaEtapas,
    etapas_feitas: listaEtapas.filter((e) => e.feito).length,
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

function texto(v) {
  const s = String(v === undefined || v === null ? "" : v).trim();
  return s || null;
}

function dataValida(v) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
}

// Regras de passagem de estado. Devolve null quando está tudo certo.
function validarEstado(estadoFinal, atual) {
  if (atual.estado === "cancelado") return "O processo está cancelado e não pode avançar.";
  if (estadoFinal === "desalfandegado" || estadoFinal === "concluida") {
    if (!atual.du_numero) return "Indique o número do DU antes de marcar como desalfandegado.";
    if (!atual.encargos_pagos) return "Confirme o pagamento dos encargos aduaneiros antes de marcar como desalfandegado.";
    if (!atual.data_desalfandegamento) return "Indique a data da nota de desalfandegamento (libertação).";
    if (!(Number(atual.valor_cif_moeda) > 0) || !(Number(atual.custo_total) > 0)) {
      return "Indique o valor da mercadoria (CIF) e confirme os custos finais em Kz.";
    }
  }
  if (estadoFinal === "concluida") {
    if (atual.estado !== "desalfandegado") return "Só pode concluir um processo já desalfandegado.";
    if (!atual.data_saida) return "Indique a data de saída da carga do terminal.";
  }
  return null;
}

// Lança a entrada no stock: soma as quantidades da encomenda, atualiza o custo
// médio ponderado com o custo nacionalizado repartido pelos itens e fecha a OC.
async function lancarEntradaStock(item, usuario_id) {
  const t = await sequelize.transaction();
  try {
    const pedido = await Pedido.findOne({
      where: { id: item.pedido_id, organizacao_id: item.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
      transaction: t,
    });
    if (!pedido) {
      const erro = new Error("A encomenda ligada ao processo não existe.");
      erro.status = 422;
      throw erro;
    }
    const itens = (pedido.pedido_items || []).filter((i) => Number(i.quantidade) > 0);
    if (!itens.length) {
      const erro = new Error("A encomenda não tem itens para entrar no stock.");
      erro.status = 422;
      throw erro;
    }
    const totalQtd = itens.reduce((s, i) => s + Number(i.quantidade), 0);
    const custoTotal = Number(item.custo_total) || 0;

    for (const i of itens) {
      const qtd = Number(i.quantidade);
      const custoItem = totalQtd > 0 ? (custoTotal * qtd) / totalQtd : 0;
      const custoUnit = qtd > 0 ? custoItem / qtd : 0;
      await i.update(
        { quantidade_recebida: qtd, preco_unit: arred(custoUnit), total: arred(custoItem) },
        { transaction: t }
      );
      const material = i.material_id
        ? await Material.findOne({
            where: { id: i.material_id, organizacao_id: item.organizacao_id },
            transaction: t,
          })
        : null;
      // Compra direta ou item sem material: não mexe no stock.
      if (!material || pedido.compra_direta || !material.mover_estoque) continue;

      const qtdAtual = Number(material.quantidade) || 0;
      const custoAtual = Number(material.custo_unit) || 0;
      const novoCusto = qtdAtual + qtd > 0
        ? (qtdAtual * custoAtual + qtd * custoUnit) / (qtdAtual + qtd)
        : custoUnit;
      await material.update(
        { quantidade: arred(qtdAtual + qtd), custo_unit: arred(novoCusto) },
        { transaction: t }
      );
      await MovimentoEstoque.create(
        {
          organizacao_id: item.organizacao_id,
          material_id: material.id,
          tipo: "entrada",
          quantidade: qtd,
          referencia_tipo: "importacao",
          referencia_id: item.id,
          motivo: `Entrada da importação ${item.numero}`,
          observacoes: `Custo nacionalizado ${arred(custoUnit)} Kz/${material.unidade || "un"}`,
          fornecedor_nome: item.fornecedor_internacional,
          usuario_id: usuario_id || null,
        },
        { transaction: t }
      );
    }

    await pedido.update(
      { estado: "recebido", data_recebimento: new Date() },
      { transaction: t }
    );
    await item.update(
      { estoque_lancado: true, data_saida: item.data_saida || new Date().toISOString().slice(0, 10) },
      { transaction: t }
    );
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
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
    const estado = ESTADOS.includes(b.estado) ? b.estado : "encomendada";
    const custos = calcularCustos(b);
    const numero = await proximoNumero(req.organizacao_id);

    const item = await Importacao.create({
      organizacao_id: req.organizacao_id,
      numero,
      pedido_id: b.pedido_id || null,
      fornecedor_id: forne.fornecedor_id || null,
      fornecedor_internacional: forne.nome.slice(0, 200),
      transitario: texto(b.transitario)?.slice(0, 200) || null,
      estado,
      // A fatura proforma usa sempre o número da encomenda ligada.
      fatura_proforma: oc.pedido.numero,
      incoterm: texto(b.incoterm)?.slice(0, 50) || null,
      bl_awb: texto(b.bl_awb)?.slice(0, 100) || null,
      du_numero: texto(b.du_numero)?.slice(0, 100) || null,
      ...custos,
      manifesto_numero: texto(b.manifesto_numero)?.slice(0, 100) || null,
      terminal: texto(b.terminal)?.slice(0, 150) || null,
      data_chegada: dataValida(b.data_chegada) ? b.data_chegada : null,
      du_registado_em: dataValida(b.du_registado_em) ? b.du_registado_em : null,
      referencia_rupe: texto(b.referencia_rupe)?.slice(0, 100) || null,
      encargos_pagos: !!b.encargos_pagos,
      data_pagamento_encargos: dataValida(b.data_pagamento_encargos) ? b.data_pagamento_encargos : null,
      canal_conferencia: CANAIS.includes(b.canal_conferencia) ? b.canal_conferencia : "pendente",
      nota_desalfandegamento: texto(b.nota_desalfandegamento)?.slice(0, 100) || null,
      data_desalfandegamento: dataValida(b.data_desalfandegamento) ? b.data_desalfandegamento : null,
      nota_saida: texto(b.nota_saida)?.slice(0, 100) || null,
      data_saida: dataValida(b.data_saida) ? b.data_saida : null,
      documentos: normalizarDocumentos(b.documentos),
      observacoes: b.observacoes || null,
      data_processo: dataValida(b.data_processo) ? b.data_processo : new Date().toISOString().slice(0, 10),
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
        dados[k] = texto(b[k])?.slice(0, limite) || null;
      }
    });
    ["manifesto_numero", "referencia_rupe", "nota_desalfandegamento", "nota_saida", "terminal"].forEach((k) => {
      if (b[k] !== undefined) {
        const limite = k === "terminal" ? 150 : 100;
        dados[k] = texto(b[k])?.slice(0, limite) || null;
      }
    });
    ["data_chegada", "du_registado_em", "data_pagamento_encargos", "data_desalfandegamento", "data_saida"].forEach((k) => {
      if (b[k] !== undefined) dados[k] = dataValida(b[k]) ? b[k] : null;
    });
    if (b.encargos_pagos !== undefined) dados.encargos_pagos = !!b.encargos_pagos;
    if (b.canal_conferencia !== undefined) {
      if (!CANAIS.includes(b.canal_conferencia)) return res.status(422).json({ erro: "Canal de conferência inválido" });
      dados.canal_conferencia = b.canal_conferencia;
    }
    if (b.observacoes !== undefined) dados.observacoes = b.observacoes || null;
    if (b.data_processo !== undefined) dados.data_processo = dataValida(b.data_processo) ? b.data_processo : null;
    if (b.documentos !== undefined) dados.documentos = normalizarDocumentos(b.documentos);

    const camposCusto = [
      "moeda", "cambio", "valor_cif_moeda",
      "direitos_aduaneiros", "emolumentos", "iva_importacao", "impostos_especiais",
      "despesas_aduancias", "honorarios_despachante", "armazenagem_transporte", "taxas_terminal",
    ];
    if (camposCusto.some((k) => b[k] !== undefined)) {
      const atual = (k) => (b[k] !== undefined ? b[k] : item[k]);
      Object.assign(dados, calcularCustos({
        moeda: atual("moeda"),
        cambio: atual("cambio"),
        valor_cif_moeda: atual("valor_cif_moeda"),
        direitos_aduaneiros: atual("direitos_aduaneiros"),
        emolumentos: atual("emolumentos"),
        iva_importacao: atual("iva_importacao"),
        impostos_especiais: atual("impostos_especiais"),
        despesas_aduancias: atual("despesas_aduancias"),
        honorarios_despachante: atual("honorarios_despachante"),
        armazenagem_transporte: atual("armazenagem_transporte"),
        taxas_terminal: atual("taxas_terminal"),
      }));
    }

    // Valida a passagem de estado já com os valores novos.
    const novoEstado = dados.estado || item.estado;
    const combinado = { ...item.get({ plain: true }), ...dados };
    if (novoEstado !== item.estado) {
      const erroEstado = validarEstado(novoEstado, combinado);
      if (erroEstado) return res.status(422).json({ erro: erroEstado });
    }

    if (novoEstado === "concluida" && !item.estoque_lancado) {
      // Grava os dados novos antes de lançar o stock (o lançamento usa o custo).
      if (Object.keys(dados).length) await item.update(dados);
      try {
        await lancarEntradaStock(item, req.usuario.id);
      } catch (e) {
        return res.status(e.status || 500).json({ erro: e.message || "Erro ao lançar a entrada no stock" });
      }
    } else {
      await item.update(dados);
    }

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
    if (item.estoque_lancado) {
      return res.status(422).json({
        erro: "Este processo já lançou a entrada no stock. Cancele-o em vez de o remover.",
      });
    }
    await item.update({ deleted: true, deletedAt: new Date() });
    return res.json({ mensagem: "Processo de importação removido" });
  } catch (e) {
    console.error("Erro ao remover importação:", e);
    return res.status(500).json({ erro: "Erro ao remover processo de importação" });
  }
};
