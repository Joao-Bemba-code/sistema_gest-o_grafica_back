const { Faturacao, FaturaAnexo, Cliente, Orcamento, OrcamentoItem, OrdemProducao, TesourariaMovimento, ContaBancaria, Organizacao, SerieAGT } = require("../models");
const { Op } = require("sequelize");
const agtClient = require("../services/agtClient");
const { obterConfigAGT, agtPronto, faltasAgt } = require("../services/agtConfig");
const auditoria = require("../services/auditoria");
const limiteDivida = require("../services/limiteDivida");
const descontoPagamento = require("../services/descontoPagamento");

const ESTADOS = ["em_analise", "emitida", "paga", "parcial", "vencida", "cancelada"];
const TIPOS = ["fatura", "recibo", "proforma", "nota_credito", "factura_recibo"];

// Tipo devolvido ao browser derivado da extensão guardada, nunca do mimetype
// enviado pelo cliente (que permitia servir HTML como se fosse PDF).
const MIME_ANEXO = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function mimeDoAnexo(nome) {
  const ext = String(nome || "").toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || "";
  return MIME_ANEXO[ext] || "application/octet-stream";
}

// Tipos de documento que representam recebimento de dinheiro (geram entrada automática).
const TIPOS_ENTRADA = ["fatura", "recibo", "factura_recibo"];

// Include padrão de uma fatura com o cliente, orçamento, OP e anexos (sem o
// conteúdo binário dos anexos, que só é devolvido no download).
function includeFatura() {
  return [
    { model: Cliente, required: false },
    { model: Orcamento, required: false },
    { model: OrdemProducao, required: false },
    { model: FaturaAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } },
  ];
}

/**
 * Regista automaticamente a ENTRADA de tesouraria quando uma fatura/recibo é
 * liquidada (paga). As saídas e transferências são sempre manuais.
 * Evita duplicados: só cria se ainda não existir um movimento de entrada ligado
 * à fatura. Devolve true se criar, false caso contrário.
 */
async function registarEntradaTesouraria(req, fatura, valorPago, metodo, contaId) {
  try {
    if (!fatura || !fatura.id) return false;
    if (!TIPOS_ENTRADA.includes(fatura.tipo)) return false;
    const valor = parseFloat(valorPago);
    if (!valor || valor <= 0) return false;

    const existente = await TesourariaMovimento.findOne({
      where: { fatura_id: fatura.id, tipo: "entrada", organizacao_id: req.organizacao_id },
    });
    if (existente) return false;

    const numero = fatura.numero || `#${fatura.id}`;
    const rotulo = fatura.tipo === "factura_recibo" ? "Factura Recibo" : fatura.tipo === "recibo" ? "Recibo" : "Fatura";

    // A conta pode vir do pedido ou da fatura; em qualquer caso tem de pertencer
    // à empresa autenticada, senão o saldo de outra empresa seria alterado.
    const contaEscolhida = contaId || fatura.conta_bancaria_id || null;
    const contaValida = contaEscolhida
      ? await ContaBancaria.findOne({
          where: { id: contaEscolhida, organizacao_id: req.organizacao_id },
        })
      : null;
    if (contaEscolhida && !contaValida) {
      console.error("Conta bancária recusada: não pertence à organização", contaEscolhida);
      return false;
    }

    const movimento = await TesourariaMovimento.create({
      organizacao_id: req.organizacao_id,
      usuario_id: req.usuario.id,
      tipo: "entrada",
      categoria: "venda",
      descricao: `Pagamento ${rotulo} ${numero}`,
      valor,
      data_movimento: fatura.data_pagamento || new Date().toISOString().split("T")[0],
      hora_movimento: new Date().toTimeString().split(" ")[0],
      referencia: numero,
      referencia_tipo: fatura.tipo === "factura_recibo" ? "recibo" : "fatura",
      referencia_id: fatura.id,
      cliente_id: fatura.cliente_id || null,
      fatura_id: fatura.id,
      conta_bancaria_id: contaValida ? contaValida.id : null,
      metodo_pagamento: metodo || fatura.metodo_pagamento || null,
      estado: "confirmado",
      observacoes: [
        "Entrada automática gerada pela liquidação da fatura",
        fatura.os_numero ? `OS nº ${fatura.os_numero}${fatura.os_data_emissao ? ` de ${fatura.os_data_emissao}` : ""}` : null,
        fatura.recibo_numero ? `Recibo nº ${fatura.recibo_numero}${fatura.recibo_data_emissao ? ` de ${fatura.recibo_data_emissao}` : ""}` : null,
        Number(fatura.imposto_valor) > 0
          ? `Imposto retido ${Number(fatura.imposto_valor).toLocaleString("pt-AO")} Kz (entregue ao Estado)`
          : null,
      ].filter(Boolean).join(" · "),
    });

    if (contaValida) {
      const novoSaldo = Number(contaValida.saldo_atual) + valor;
      await contaValida.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
    }
    return true;
  } catch (e) {
    console.error("Erro ao registar entrada automática de tesouraria:", e);
    return false;
  }
}

function resolverClienteId(body) {
  if (body.cliente_id) return body.cliente_id;
  return null;
}

function normalizarItens(itens) {
  return (itens || [])
    .map((i) => {
      const quantidade = parseInt(i.quantidade, 10) || 0;
      const preco = parseFloat(i.preco_unit != null ? i.preco_unit : i.valorUnitario) || 0;
      return {
        descricao: String(i.descricao || "").trim(),
        quantidade,
        preco_unit: preco,
        total: Number((quantidade * preco).toFixed(2)),
      };
    })
    .filter((i) => i.descricao);
}

function calcularTotais(body, itens) {
  let subtotal = 0;
  if (itens.length) {
    subtotal = itens.reduce((s, i) => s + i.total, 0);
  } else {
    subtotal = parseFloat(body.subtotal != null ? body.subtotal : body.valor) || 0;
  }
  const ivaPct = parseFloat(body.iva != null ? body.iva : 0) || 0;
  const valorIva = subtotal * (ivaPct / 100);
  const total = parseFloat(body.total != null ? body.total : 0) || subtotal + valorIva;
  return {
    subtotal: Number(subtotal.toFixed(2)),
    iva: ivaPct,
    valor_iva: Number(valorIva.toFixed(2)),
    total: Number(total.toFixed(2)),
  };
}

async function proximoNumero(organizacao_id, tipo) {
  const prefixo =
    tipo === "recibo" ? "KREC" :
    tipo === "proforma" ? "KPRF" :
    tipo === "factura_recibo" ? "KFR" :
    tipo === "nota_credito" ? "KNC" :
    "KFAT";
  const ano = new Date().getFullYear();
  const count = await Faturacao.count({ where: { organizacao_id } });
  return `${prefixo}-${ano}-${String(count + 1).padStart(4, "0")}`;
}

async function resolverCliente(req, body) {
  const id = resolverClienteId(body);
  if (id) return id;
  if (body.cliente && String(body.cliente).trim()) {
    const cli = await Cliente.findOne({
      where: { nome: String(body.cliente).trim(), organizacao_id: req.organizacao_id },
    });
    if (cli) return cli.id;
  }
  return null;
}

function arredondarExcesso(valor) {
  return Math.ceil((Number(valor) + Number.EPSILON) * 100) / 100;
}

function montarDocumentoAGT(fatura, cliente, nif, serie, cfg) {
  const numero = String(serie.nextDocumentNo);
  const documentNo = `${serie.documentType} ${serie.seriesCode}/${numero}`;
  const netTotal = Number(fatura.subtotal) || 0;
  const taxPayable = Number(fatura.valor_iva) || 0;
  const grossTotal = Number(fatura.total) || Number((netTotal + taxPayable).toFixed(2));
  const percentual = parseFloat(fatura.iva);
  const pctFinal = !isNaN(percentual) ? percentual : cfg.ivaDefault;

  // A AGT exige que, fora das notas de crédito, a soma dos valores a crédito
  // das linhas seja superior à dos valores a débito. Vendas (FT, FR, VD) levam
  // creditAmount; só a NC usa debitAmount.
  const usaCredito = serie.documentType !== "NC";

  const linhas = (fatura.itens || []).map((i, idx) => {
    const quantidade = Number(i.quantidade) || 0;
    const preco = Number(i.preco_unit) || 0;
    const total = Number(i.total) || Number((quantidade * preco).toFixed(2));
    const valorLinha = Number(total.toFixed(2));
    return {
      lineNumber: idx + 1,
      operationType: "TB",
      productCode: String(i.sku || i.codigo || `ITEM${idx + 1}`).slice(0, 60),
      productDescription: String(i.descricao || "Serviço").slice(0, 200),
      quantity: quantidade,
      unitOfMeasure: "UN",
      unitPriceBase: preco,
      unitPrice: preco,
      creditAmount: usaCredito ? valorLinha : 0,
      debitAmount: usaCredito ? 0 : valorLinha,
      settlementAmount: 0,
      taxes: [],
    };
  });

  const somaBase = linhas.reduce((s, l) => s + l.creditAmount - l.debitAmount, 0);
  let taxaRestante = taxPayable;
  linhas.forEach((l, idx) => {
    const valorLinha = l.creditAmount - l.debitAmount;
    let contribuicao = 0;
    if (somaBase > 0) {
      contribuicao = idx === linhas.length - 1 ? Number(taxaRestante.toFixed(2)) : arredondarExcesso(taxPayable * (valorLinha / somaBase));
      taxaRestante = Number((taxaRestante - contribuicao).toFixed(2));
    }
    l.taxes =
      contribuicao > 0
        ? [{ taxType: "IVA", taxCountryRegion: "AO", taxCode: "NOR", taxPercentage: pctFinal, taxContribution: Number(contribuicao.toFixed(2)) }]
        : [{ taxType: "NS", taxCountryRegion: "AO", taxPercentage: 0 }];
  });

  const customerTaxID = cliente?.nif ? String(cliente.nif).trim() : "999999999";
  const companyName = String(cliente?.nome || fatura.cliente || "Consumidor Final").slice(0, 200);
  const documentTotals = {
    taxPayable: Number(taxPayable.toFixed(2)),
    netTotal: Number(netTotal.toFixed(2)),
    grossTotal: Number(grossTotal.toFixed(2)),
  };

  const documento = {
    documentNo,
    documentStatus: "N",
    documentDate: fatura.data_emissao,
    documentType: serie.documentType,
    systemEntryDate: new Date().toISOString().slice(0, 19),
    customerTaxID,
    customerCountry: "AO",
    companyName,
    lines: linhas,
    documentTotals,
  };

  documento.jwsDocumentSignature = agtClient.assinarDocumento(
    {
      documentNo,
      taxRegistrationNumber: nif,
      documentType: serie.documentType,
      documentDate: fatura.data_emissao,
      customerTaxID,
      customerCountry: "AO",
      companyName,
      documentTotals,
    },
    cfg
  );

  if (cfg.eacCode) documento.eacCode = cfg.eacCode;
  return documento;
}

async function registarSerieAGT(organizacao_id, dados, cfg) {
  const r = dados?.seriesFEResult;
  if (!r?.seriesCode) return null;
  return SerieAGT.create({
    organizacao_id,
    seriesCode: r.seriesCode,
    documentType: dados.documentType || "FT",
    seriesYear: dados.seriesYear || new Date().getFullYear(),
    establishmentNumber: dados.establishmentNumber || cfg.establishment,
    contingencyIndicator: dados.seriesContingencyIndicator || "N",
    firstDocumentNo: r.firstDocumentNo || "1",
    lastDocumentNo: r.lastDocumentNo || r.firstDocumentNo || "1",
    nextDocumentNo: parseInt(r.firstDocumentNo, 10) || 1,
    status: "A",
  });
}

async function obterOuCriarSerieFT(organizacao, nif, cfg) {
  const ano = new Date().getFullYear();
  const onde = { organizacao_id: organizacao.id, documentType: "FT", seriesYear: ano, contingencyIndicator: "N" };
  const serie = await SerieAGT.findOne({ where: onde, order: [["createdAt", "DESC"]] });
  if (serie && serie.nextDocumentNo <= parseInt(serie.lastDocumentNo, 10)) return serie;
  const { status, dados } = await agtClient.solicitarSerie({
    nif,
    establishment: cfg.establishment,
    seriesYear: ano,
    documentType: "FT",
    contingencyIndicator: "N",
  }, cfg);
  if (status === 200 && dados?.seriesFEResult?.seriesCode) {
    return registarSerieAGT(organizacao.id, { ...dados, documentType: "FT", seriesYear: ano, establishmentNumber: cfg.establishment, seriesContingencyIndicator: "N" }, cfg);
  }
  const erro = new Error("AGT: falha ao solicitar série de faturação");
  erro.detalhes = dados;
  erro.statusAGT = status;
  throw erro;
}

async function submitFaturaAGT(fatura) {
  const cfg = await obterConfigAGT(fatura.organizacao_id);
  if (!agtPronto(cfg)) return null;
  const organizacao = await Organizacao.findByPk(fatura.organizacao_id);
  if (!organizacao || !organizacao.nif) return null;
  const nif = cfg.nif || String(organizacao.nif).trim();
  const cliente = fatura.cliente_id ? await Cliente.findByPk(fatura.cliente_id) : null;
  const serie = await obterOuCriarSerieFT(organizacao, nif, cfg);
  const documento = montarDocumentoAGT(fatura, cliente, nif, serie, cfg);
  const { status, dados } = await agtClient.registarFacturas({ nif, documentos: [documento] }, cfg);
  if (status === 200 && dados?.requestID) {
    await fatura.update({ agt_document_no: documento.documentNo, agt_request_id: dados.requestID, agt_status: "pendente", agt_erros: null });
    await SerieAGT.increment("nextDocumentNo", { where: { id: serie.id } });
  } else {
    await fatura.update({ agt_document_no: documento.documentNo, agt_erros: dados || { status } });
  }
  return { status, dados, documento };
}

async function atualizarEstadoAGT(fatura, cfgJaResolvida) {
  const cfg = cfgJaResolvida || (await obterConfigAGT(fatura.organizacao_id));
  if (!agtPronto(cfg) || !fatura.agt_request_id) return null;
  const organizacao = await Organizacao.findByPk(fatura.organizacao_id);
  if (!organizacao || !organizacao.nif) return null;
  const nif = cfg.nif || String(organizacao.nif).trim();
  const { status, dados } = await agtClient.obterEstado({ nif, requestID: fatura.agt_request_id }, cfg);
  const linhas = status === 200 && Array.isArray(dados?.documentStatusList) ? dados.documentStatusList : [];
  const linha = linhas.find((l) => l.documentNo === fatura.agt_document_no) || linhas[0];
  if (linha) {
    const novoEstado = linha.documentStatus === "V" ? "valida" : linha.documentStatus === "I" ? "invalida" : fatura.agt_status;
    await fatura.update({ agt_status: novoEstado, agt_erros: linha.documentStatus === "I" ? linha.errorList || [] : null });
  }
  return { status, dados };
}

exports.listar = async (req, res) => {
  try {
    const { estado, tipo } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (estado) where.estado = estado;
    if (tipo) where.tipo = tipo;
    const faturas = await Faturacao.findAll({
      where,
      include: includeFatura(),
      order: [["createdAt", "DESC"]],
    });
    return res.json(faturas);
  } catch (e) {
    console.error("Erro ao listar faturas:", e);
    return res.status(500).json({ erro: "Erro ao listar faturas" });
  }
};

exports.buscar = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: includeFatura(),
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    return res.json(fatura);
  } catch (e) {
    console.error("Erro ao buscar fatura:", e);
    return res.status(500).json({ erro: "Erro ao buscar fatura" });
  }
};

exports.exportar = async (req, res) => {
  try {
    const { estado, tipo } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (estado && estado !== "todas" && estado !== "todos") where.estado = estado;
    if (tipo) where.tipo = tipo;
    const faturas = await Faturacao.findAll({ where, include: [{ model: Cliente, required: false }] });
    const linhas = [
      ["id", "numero", "tipo", "cliente", "data_emissao", "data_vencimento", "subtotal", "iva", "valor_iva", "total", "valor_pago", "estado", "metodo_pagamento"],
      ...faturas.map((f) => [
        f.id, f.numero, f.tipo, f.cliente?.nome || "", f.data_emissao, f.data_vencimento || "",
        f.subtotal, f.iva, f.valor_iva, f.total, f.valor_pago, f.estado, f.metodo_pagamento || "",
      ]),
    ];
    const csv = linhas
      .map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="faturas_${new Date().toISOString().split("T")[0]}.csv"`);
    return res.send(csv);
  } catch (e) {
    console.error("Erro ao exportar faturas:", e);
    return res.status(500).json({ erro: "Erro ao exportar faturas" });
  }
};

/**
 * Resolve e valida os orçamentos ligados à fatura (um ou vários).
 * Devolve { ids, orcamentos, clienteId } ou lança erro com status 422 quando:
 * algum não existe, pertencem a clientes diferentes ou já foram facturados
 * (faturas canceladas não bloqueiam).
 */
async function resolverOrcamentosFatura(req, body, clienteBase) {
  let ids = Array.isArray(body.orcamentos_ids)
    ? body.orcamentos_ids.map((v) => parseInt(v, 10)).filter((v) => Number.isInteger(v) && v > 0)
    : [];
  ids = [...new Set(ids)];
  if (!ids.length && body.orcamento_id) {
    const unico = parseInt(body.orcamento_id, 10);
    if (Number.isInteger(unico) && unico > 0) ids = [unico];
  }
  if (!ids.length) return { ids, orcamentos: [], clienteId: clienteBase };

  const orcamentos = await Orcamento.findAll({
    where: { id: ids, organizacao_id: req.organizacao_id },
  });
  if (orcamentos.length !== ids.length) {
    const erro = new Error("Um ou mais orçamentos indicados não foram encontrados");
    erro.status = 422;
    throw erro;
  }
  const clientes = [...new Set(orcamentos.map((o) => Number(o.cliente_id) || 0))];
  if (clientes.length > 1) {
    const erro = new Error("Todos os orçamentos devem pertencer ao mesmo cliente");
    erro.status = 422;
    throw erro;
  }
  if (clienteBase && clientes[0] && Number(clienteBase) !== clientes[0]) {
    const erro = new Error("Os orçamentos selecionados pertencem a outro cliente");
    erro.status = 422;
    throw erro;
  }

  const existentes = await Faturacao.findAll({
    where: { organizacao_id: req.organizacao_id, estado: { [Op.ne]: "cancelada" } },
    attributes: ["id", "numero", "orcamento_id", "orcamentos_ids"],
  });
  const facturados = new Set();
  for (const f of existentes) {
    if (f.orcamento_id) facturados.add(Number(f.orcamento_id));
    for (const vid of Array.isArray(f.orcamentos_ids) ? f.orcamentos_ids : []) facturados.add(Number(vid));
  }
  const repetidos = ids.filter((id) => facturados.has(id));
  if (repetidos.length) {
    const erro = new Error(`Orçamento(s) já facturado(s): ${repetidos.join(", ")}`);
    erro.status = 422;
    throw erro;
  }

  return { ids, orcamentos, clienteId: clienteBase || clientes[0] || null };
}

async function criarRegisto(req, body) {
  const tipo = TIPOS.includes(body.tipo) ? body.tipo : "fatura";
  const itens = normalizarItens(body.itens);
  const totais = calcularTotais(body, itens);
  const hoje = new Date();
  const hojeStr = hoje.toISOString().split("T")[0];
  const dataEmissao = body.data_emissao || hojeStr;
  const dataVencimento =
    body.data_vencimento || new Date(hoje.getTime() + 30 * 86400000).toISOString().split("T")[0];
  const clienteBase = await resolverCliente(req, body);
  const ligados = await resolverOrcamentosFatura(req, body, clienteBase);
  const clienteId = ligados.clienteId;
  const origem = ligados.orcamentos.length
    ? `Origem: ${ligados.orcamentos.map((o) => o.numero || o.id).join(", ")}`
    : "";
  let valorPago = parseFloat(body.valor_pago) || 0;
  if (tipo === "factura_recibo") valorPago = totais.total;
  let estado = ESTADOS.includes(body.estado) ? body.estado : null;
  if (!estado) {
    if (tipo === "fatura") estado = "em_analise";
    else if (tipo === "factura_recibo") estado = "paga";
    else estado = valorPago >= totais.total ? "paga" : valorPago > 0 ? "parcial" : "emitida";
  }
  const numero = body.numero || (await proximoNumero(req.organizacao_id, tipo));
  const fatura = await Faturacao.create({
    organizacao_id: req.organizacao_id,
    usuario_id: req.usuario.id,
    orcamento_id: ligados.ids.length === 1 ? ligados.ids[0] : null,
    orcamentos_ids: ligados.ids.length ? ligados.ids : null,
    ordem_producao_id: body.op || body.ordem_producao_id || null,
    cliente_id: clienteId,
    tipo,
    numero,
    data_emissao: dataEmissao,
    data_vencimento: dataVencimento,
    data_pagamento: estado === "paga" ? body.data_pagamento || hojeStr : body.data_pagamento || null,
    itens,
    ...totais,
    valor: totais.total,
    valor_pago: valorPago,
    estado,
    metodo_pagamento: body.metodo || body.metodo_pagamento || null,
    conta_bancaria_id: body.conta_bancaria_id || null,
    observacoes: body.observacoes ? `${body.observacoes}${origem ? ` · ${origem}` : ""}` : origem || null,
  });
  // A submissão automática só acontece quando a fatura já foi validada na
  // Tesouraria (estado != "em_analise") e a empresa tem a configuração AGT
  // completa; submitFaturaAGT devolve null nos restantes casos.
  if (tipo === "fatura" && estado !== "em_analise") {
    try {
      await submitFaturaAGT(fatura);
    } catch (eSubmit) {
      console.error("AGT: falha ao submeter fatura automaticamente", eSubmit.detalhes || eSubmit.message);
    }
  }
  if (estado === "paga" && valorPago > 0) {
    await registarEntradaTesouraria(req, { ...fatura.toJSON(), data_pagamento: fatura.data_pagamento }, valorPago, fatura.metodo_pagamento, fatura.conta_bancaria_id);
  }
  return Faturacao.findByPk(fatura.id, { include: includeFatura() });
}

exports.criar = async (req, res) => {
  try {
    const completa = await criarRegisto(req, req.body || {});
    return res.status(201).json(completa);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    console.error("Erro ao criar fatura:", e);
    return res.status(500).json({ erro: "Erro ao criar fatura" });
  }
};

exports.fromOrcamento = async (req, res) => {
  try {
    const orcamento = await Orcamento.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: Cliente, required: false }, { model: OrcamentoItem, required: false }],
    });
    if (!orcamento) return res.status(404).json({ erro: "Orçamento não encontrado" });
    const itens = (orcamento.orcamento_items || []).map((i) => ({
      descricao: i.descricao,
      quantidade: Number(i.quantidade) || 0,
      preco_unit: Number(i.preco_unit) || 0,
    }));
    const subtotal = Number(orcamento.total_sem_iva) || 0;
    const ivaPct = subtotal > 0 ? Number(((Number(orcamento.total_iva) / subtotal) * 100).toFixed(2)) : 0;
    const body = {
      tipo: req.body?.tipo || "fatura",
      orcamento_id: orcamento.id,
      cliente_id: orcamento.cliente_id,
      itens,
      iva: ivaPct,
      total: Number(orcamento.total_com_iva) || 0,
      data_emissao: new Date().toISOString().split("T")[0],
    };
    const completa = await criarRegisto(req, body);
    return res.status(201).json(completa);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    console.error("Erro ao faturar orçamento:", e);
    return res.status(500).json({ erro: "Erro ao faturar orçamento" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    const dados = { ...req.body };
    delete dados.id;
    delete dados.organizacao_id;
    delete dados.usuario_id;
    delete dados.cliente;
    if (dados.estado !== undefined && !ESTADOS.includes(dados.estado)) delete dados.estado;
    if (dados.valor_pago !== undefined) {
      const total = parseFloat(fatura.total || fatura.valor) || 0;
      const vp = parseFloat(dados.valor_pago) || 0;
      dados.estado = vp >= total ? "paga" : vp > 0 ? "parcial" : "emitida";
    }
    await fatura.update(dados);
    const estadoPos = dados.estado !== undefined ? dados.estado : fatura.estado;
    const valorPos = dados.valor_pago !== undefined ? parseFloat(dados.valor_pago) || 0 : parseFloat(fatura.valor_pago) || 0;
    if (estadoPos === "paga" && valorPos > 0) {
      await registarEntradaTesouraria(req, { ...fatura.toJSON(), data_pagamento: dados.data_pagamento || fatura.data_pagamento }, valorPos, dados.metodo_pagamento || dados.metodo || fatura.metodo_pagamento, dados.conta_bancaria_id || fatura.conta_bancaria_id);
    }
    const completa = await Faturacao.findByPk(fatura.id, { include: includeFatura() });
    return res.json(completa);
  } catch (e) {
    console.error("Erro ao atualizar fatura:", e);
    return res.status(500).json({ erro: "Erro ao atualizar fatura" });
  }
};

exports.marcarPaga = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    if (fatura.estado === "cancelada") {
      return res.status(400).json({ erro: "Fatura cancelada não pode ser marcada como paga" });
    }
    if (fatura.estado === "em_analise") {
      return res.status(400).json({ erro: "A fatura está em análise. Valide-a na Tesouraria antes de registar pagamento." });
    }
    const body = req.body || {};
    const total = parseFloat(fatura.total || fatura.valor) || 0;
    // Ordem de Saque: nº/emissão da OS, recibo de pagamento e imposto retido
    // para o Estado. O imposto sai do valor que entra na conta bancária.
    const osNumero = body.os_numero ? String(body.os_numero).trim().slice(0, 60) : "";
    const reciboNumero = body.recibo_numero ? String(body.recibo_numero).trim().slice(0, 60) : "";
    const impostoValor = Math.max(0, parseFloat(body.imposto_valor) || 0);
    const dataPagamento = body.data_pagamento || new Date().toISOString().split("T")[0];
    const aplicarDesconto = body.aplicar_desconto === true || body.aplicar_desconto === "true";
    const desconto = aplicarDesconto
      ? await limiteDivida.calcularDescontoPagamento(req.organizacao_id, fatura, dataPagamento)
      : { percentual: 0, valor: 0 };
    const totalEfetivo = Math.max(0, total - desconto.valor);
    let valorPago = parseFloat(body.valor_pago) || 0;
    if (valorPago <= 0 || valorPago >= totalEfetivo) valorPago = totalEfetivo;
    valorPago = Math.min(valorPago, totalEfetivo);
    const liquidada = valorPago >= totalEfetivo - 0.005;
    const notaDesconto = desconto.valor > 0
      ? ` · Desconto de ${desconto.percentual}% (${desconto.valor.toLocaleString("pt-AO")} Kz) por pagamento antecipado`
      : "";
    await fatura.update({
      valor_pago: valorPago,
      estado: liquidada ? "paga" : "parcial",
      metodo_pagamento: body.metodo || body.metodo_pagamento || fatura.metodo_pagamento,
      data_pagamento: dataPagamento,
      conta_bancaria_id: body.conta_bancaria_id || body.conta || fatura.conta_bancaria_id,
      os_numero: osNumero || fatura.os_numero,
      os_data_emissao: body.os_data_emissao || fatura.os_data_emissao,
      recibo_numero: reciboNumero || fatura.recibo_numero,
      recibo_data_emissao: body.recibo_data_emissao || fatura.recibo_data_emissao,
      imposto_valor: liquidada ? Math.min(impostoValor, totalEfetivo) : Number(fatura.imposto_valor) || 0,
      observacoes: `${fatura.observacoes || ""}${notaDesconto}` || null,
    });
    if (liquidada) {
      // O imposto retido (Ordem de Saque) não entra na conta: só o líquido.
      const valorEntrada = Math.max(0, Number((valorPago - Math.min(impostoValor, valorPago)).toFixed(2)));
      await registarEntradaTesouraria(
        req,
        { ...fatura.toJSON(), data_pagamento: dataPagamento },
        valorEntrada,
        body.metodo || body.metodo_pagamento || fatura.metodo_pagamento,
        body.conta_bancaria_id || body.conta || fatura.conta_bancaria_id
      );
      if (desconto.valor > 0) {
        await descontoPagamento.registarDesconto(
          req,
          fatura,
          desconto,
          body.metodo || body.metodo_pagamento || fatura.metodo_pagamento,
          body.conta_bancaria_id || body.conta || fatura.conta_bancaria_id
        );
      }
    }
    const completa = await Faturacao.findByPk(fatura.id, { include: includeFatura() });
    return res.json(completa);
  } catch (e) {
    console.error("Erro ao marcar fatura como paga:", e);
    return res.status(500).json({ erro: "Erro ao marcar fatura como paga" });
  }
};

// Anulação de fatura: o registo NUNCA é apagado — fica com estado "cancelada".
// Movimentos de tesouraria ligados (pagamentos automáticos) são estornados:
// os saldos das contas são repostos e os movimentos ficam "anulados".
exports.anular = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    if (fatura.estado === "cancelada") {
      return res.status(422).json({ erro: "Fatura já anulada" });
    }
    const motivo = req.body?.motivo ? String(req.body.motivo).trim() : "";
    if (!motivo) {
      return res.status(400).json({ erro: "Indique o motivo da anulação" });
    }
    const movimentos = await TesourariaMovimento.findAll({
      where: { fatura_id: fatura.id, organizacao_id: req.organizacao_id, estado: "confirmado" },
    });
    for (const movimento of movimentos) {
      if (movimento.conta_bancaria_id) {
        const conta = await ContaBancaria.findOne({
          where: { id: movimento.conta_bancaria_id, organizacao_id: req.organizacao_id },
        });
        if (conta) {
          const novoSaldo = movimento.tipo === "entrada"
            ? Number(conta.saldo_atual) - Number(movimento.valor)
            : Number(conta.saldo_atual) + Number(movimento.valor);
          await conta.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
        }
      }
      if (movimento.tipo === "transferencia" && movimento.conta_destino_id) {
        const contaDest = await ContaBancaria.findOne({
          where: { id: movimento.conta_destino_id, organizacao_id: req.organizacao_id },
        });
        if (contaDest) {
          const novoSaldo = Number(contaDest.saldo_atual) - Number(movimento.valor);
          await contaDest.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
        }
      }
      await movimento.update({
        estado: "anulado",
        anulado_por: req.usuario?.nome || null,
        data_anulacao: new Date(),
        motivo_anulacao: `Estorno automático pela anulação da fatura ${fatura.numero}`,
      });
    }
    await fatura.update({
      estado: "cancelada",
      anulado_por: req.usuario?.nome || null,
      data_anulacao: new Date(),
      motivo_anulacao: motivo,
      valor_pago: 0,
    });
    auditoria.registrar({
      req,
      acao: "faturacao.anular",
      alvoTipo: "fatura",
      alvoId: fatura.id,
      detalhe: {
        numero: fatura.numero,
        valor: Number(fatura.valor_total || 0),
        estornos: movimentos.length,
        motivo,
      },
    });
    const completa = await Faturacao.findByPk(fatura.id, { include: includeFatura() });
    return res.json({ ...completa.toJSON(), estornos: movimentos.length });
  } catch (e) {
    console.error("Erro ao anular fatura:", e);
    return res.status(500).json({ erro: "Erro ao anular fatura" });
  }
};

exports.agtConfig = async (req, res) => {
  try {
    const cfg = await obterConfigAGT(req.organizacao_id);
    return res.json({
      pronto: agtPronto(cfg),
      ambiente: cfg.ambiente,
      baseUrl: cfg.baseUrl,
      nif: cfg.nif,
      establishment: cfg.establishment,
      productId: cfg.productId,
      productVersion: cfg.productVersion,
      softwareValidationNumber: cfg.softwareValidationNumber,
      eacCode: cfg.eacCode,
      iva: cfg.ivaDefault,
    });
  } catch (e) {
    console.error("Erro ao obter config AGT:", e);
    return res.status(500).json({ erro: "Erro ao obter config AGT" });
  }
};

exports.solicitarSerie = async (req, res) => {
  try {
    const organizacao = await Organizacao.findByPk(req.organizacao_id);
    if (!organizacao || !organizacao.nif) {
      return res.status(400).json({ erro: "NIF da organização não definido" });
    }
    const cfg = await obterConfigAGT(req.organizacao_id);
    if (!agtPronto(cfg)) {
      const faltas = faltasAgt(cfg);
      return res.status(400).json({
        erro: faltas.length
          ? `Configuração AGT incompleta. Faltam: ${faltas.join(", ")}.`
          : "Configuração AGT incompleta para esta empresa",
        faltas,
      });
    }
    const nif = cfg.nif || String(organizacao.nif).trim();
    const ano = parseInt(req.body?.seriesYear, 10) || new Date().getFullYear();
    const documentType = req.body?.documentType || "FT";
    const resultado = await agtClient.solicitarSerie({
      nif,
      establishment: req.body?.establishment || cfg.establishment,
      seriesYear: ano,
      documentType,
      contingencyIndicator: req.body?.contingency || "N",
    }, cfg);
    if (resultado.status === 200 && resultado.dados?.seriesFEResult?.seriesCode) {
      await registarSerieAGT(
        organizacao.id,
        {
          ...resultado.dados,
          documentType,
          seriesYear: ano,
          establishmentNumber: req.body?.establishment || cfg.establishment,
          seriesContingencyIndicator: req.body?.contingency || "N",
        },
        cfg
      );
      return res.status(201).json(resultado.dados);
    }
    return res.status(resultado.status >= 400 ? resultado.status : 400).json(resultado.dados || { erro: "AGT: falha ao solicitar série" });
  } catch (e) {
    console.error("Erro ao solicitar série AGT:", e);
    return res.status(500).json({ erro: "Erro ao solicitar série AGT", detalhes: e.detalhes || e.message });
  }
};

exports.listarSeries = async (req, res) => {
  try {
    const organizacao = await Organizacao.findByPk(req.organizacao_id);
    if (!organizacao || !organizacao.nif) {
      return res.status(400).json({ erro: "NIF da organização não definido" });
    }
    const cfg = await obterConfigAGT(req.organizacao_id);
    if (!agtPronto(cfg)) return res.status(400).json({ erro: "Configuração AGT incompleta para esta empresa" });
    const nif = cfg.nif || String(organizacao.nif).trim();
    const criterios = {};
    if (req.query?.seriesCode) criterios.seriesCode = req.query.seriesCode;
    if (req.query?.seriesYear) criterios.seriesYear = req.query.seriesYear;
    if (req.query?.documentType) criterios.documentType = req.query.documentType;
    if (req.query?.seriesStatus) criterios.seriesStatus = req.query.seriesStatus;
    const resultado = await agtClient.listarSeries({ nif, criterios }, cfg);
    if (resultado.status !== 200) {
      return res.status(resultado.status >= 400 ? resultado.status : 400).json(resultado.dados || { erro: "AGT: falha ao listar séries" });
    }
    return res.json(resultado.dados);
  } catch (e) {
    console.error("Erro ao listar séries AGT:", e);
    return res.status(500).json({ erro: "Erro ao listar séries AGT", detalhes: e.detalhes || e.message });
  }
};

exports.consultarEstado = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    if (!fatura.agt_request_id) return res.status(400).json({ erro: "Fatura ainda não submetida à AGT" });
    const agt_consulta = await atualizarEstadoAGT(fatura);
    const completa = await Faturacao.findByPk(fatura.id, { include: [{ model: Cliente, required: false }] });
    return res.json({ ...completa.toJSON(), agt_consulta });
  } catch (e) {
    console.error("Erro ao consultar estado AGT:", e);
    return res.status(500).json({ erro: "Erro ao consultar estado AGT", detalhes: e.detalhes || e.message });
  }
};

exports.enviarAGT = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    if (fatura.tipo !== "fatura") {
      return res.status(400).json({ erro: "Apenas faturas (FT) são enviadas à AGT por agora" });
    }
    const cfg = await obterConfigAGT(req.organizacao_id);
    if (!agtPronto(cfg)) {
      const faltas = faltasAgt(cfg);
      return res.status(400).json({
        erro: faltas.length
          ? `Configuração AGT incompleta. Faltam: ${faltas.join(", ")}.`
          : "Configuração AGT incompleta para esta empresa",
        faltas,
      });
    }
    const agt_envio = await submitFaturaAGT(fatura);
    const completa = await Faturacao.findByPk(fatura.id, { include: includeFatura() });
    return res.json({ ...completa.toJSON(), agt_envio });
  } catch (e) {
    console.error("Erro ao enviar fatura à AGT:", e);
    return res.status(500).json({ erro: "Erro ao enviar fatura à AGT", detalhes: e.detalhes || e.message });
  }
};

// Validação na Tesouraria: a fatura nasce "em_analise" no Comercial e só aqui
// passa a "emitida", entrando no fluxo normal (contagem de dívida e envio à AGT).
exports.validar = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });
    if (fatura.estado !== "em_analise") {
      return res.status(422).json({ erro: "Apenas faturas em análise podem ser validadas" });
    }
    await fatura.update({
      estado: "emitida",
      validado_por: req.usuario?.nome || req.usuario?.email || null,
      data_validacao: new Date(),
    });
    // Só depois de validada é que a fatura é submetida à AGT (quando configurada).
    if (fatura.tipo === "fatura") {
      try {
        await submitFaturaAGT(fatura);
      } catch (eSubmit) {
        console.error("AGT: falha ao submeter fatura após validação", eSubmit.detalhes || eSubmit.message);
      }
    }
    auditoria.registrar({
      req,
      acao: "faturacao.validar",
      alvoTipo: "fatura",
      alvoId: fatura.id,
      detalhe: { numero: fatura.numero, estado: "emitida" },
    });
    const completa = await Faturacao.findByPk(fatura.id, { include: includeFatura() });
    return res.json(completa);
  } catch (e) {
    console.error("Erro ao validar fatura:", e);
    return res.status(500).json({ erro: "Erro ao validar fatura" });
  }
};

// Anexa ficheiros (PDF/imagem) a uma fatura — comprovativos/autorizações.
// O conteúdo é guardado na base de dados (BLOB) para sobreviver a redeploys.
exports.anexarFicheiros = async (req, res) => {
  try {
    const fatura = await Faturacao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!fatura) return res.status(404).json({ erro: "Fatura não encontrada" });

    const ficheiros = req.files || [];
    if (!ficheiros.length) return res.status(400).json({ erro: "Nenhum ficheiro recebido" });

    const anexos = [];
    for (const f of ficheiros) {
      anexos.push(await FaturaAnexo.create({
        organizacao_id: req.organizacao_id,
        fatura_id: fatura.id,
        nome_original: f.originalname || f.filename || "anexo",
        mime: f.mimetype || "",
        tamanho: f.size || 0,
        conteudo: f.buffer || null,
      }));
    }
    return res.status(201).json(anexos);
  } catch (e) {
    console.error("Erro ao anexar ficheiros à fatura:", e);
    return res.status(500).json({ erro: "Erro ao anexar ficheiros" });
  }
};

// Devolve o conteúdo do anexo (PDF/imagem) guardado na base de dados.
exports.downloadAnexo = async (req, res) => {
  try {
    const anexo = await FaturaAnexo.findOne({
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
    console.error("Erro ao devolver anexo da fatura:", e);
    return res.status(500).json({ erro: "Erro ao devolver anexo" });
  }
};

// Remove um anexo (o conteúdo está na base de dados).
exports.removerAnexo = async (req, res) => {
  try {
    const anexo = await FaturaAnexo.findOne({
      where: { id: req.params.anexoId, organizacao_id: req.organizacao_id },
    });
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado" });

    await anexo.destroy();
    return res.json({ mensagem: "Anexo removido" });
  } catch (e) {
    console.error("Erro ao remover anexo da fatura:", e);
    return res.status(500).json({ erro: "Erro ao remover anexo" });
  }
};
