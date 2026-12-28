const { sequelize, Pedido, PedidoItem, Material, MovimentoEstoque, Sequencia, Sistema, TesourariaMovimento, ContaBancaria, Cliente } = require("../models");
const { Op, Transaction } = require("sequelize");
const notificacoesService = require("../services/notificacoes");

const ESTADOS = ["pendente", "aprovado", "enviado", "recebido", "rejeitado", "cancelado"];
const PRIORIDADES = ["normal", "urgente", "reposicao"];
const METODOS_PAGAMENTO = ["dinheiro", "transferencia", "deposito", "ordem_saida", "multicaixa", "referencia", "cheque", "tpa"];

function parseNum(v) {
  if (v === undefined || v === null || v === "") return 0;
  const s = String(v).replace(/[^\d,.\-]/g, "").replace(",", ".");
  return parseFloat(s) || 0;
}

function isoDe(d) {
  return d.toISOString().slice(0, 10);
}

function hojeISO() {
  return isoDe(new Date());
}

function vencimentoPadrao() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return isoDe(d);
}

// Nenhuma compra pode ser registada sem preço: valida antes de normalizar,
// para que um preço ausente não seja convertido silenciosamente em zero.
function validarPrecos(itens) {
  const invalidos = [];
  (Array.isArray(itens) ? itens : []).forEach((i, idx) => {
    if (!i.material_id && !String(i.material_nome || "").trim()) return; // linha vazia
    const preco = parseNum(i.preco_unit != null ? i.preco_unit : i.preco);
    if (!(preco > 0)) invalidos.push(String(i.material_nome || i.material_codigo || i.material_id || idx + 1));
  });
  return invalidos.length
    ? `Informe o preço unitário de todos os materiais: ${invalidos.join(", ")}.`
    : null;
}

function normalizarItens(itens, materiaisPorId) {
  return (itens || [])
    .map((i) => {
      const mat = materiaisPorId[String(i.material_id)] || {};
      const quantidade = parseNum(i.quantidade);
      const precoUnit = parseNum(i.preco_unit != null ? i.preco_unit : i.preco);
      return {
        material_id: mat.id || i.material_id || null,
        material_codigo: mat.codigo || i.material_codigo || "",
        material_nome: mat.nome || String(i.material_nome || "").trim(),
        unidade: mat.unidade || i.unidade || "un",
        quantidade,
        preco_unit: precoUnit,
        total: Number((quantidade * precoUnit).toFixed(2)),
        stock_atual: parseNum(mat.quantidade != null ? mat.quantidade : i.stock_atual),
        data_necessaria: i.data_necessaria || null,
      };
    })
    .filter((i) => i.material_nome && i.quantidade > 0);
}

// Quadro comparativo de cotações (CMP-REQ-001): guarda só as linhas com fornecedor.
function normalizarCotacoes(cotacoes) {
  if (!Array.isArray(cotacoes)) return null;
  const linhas = cotacoes
    .map((c, idx) => ({
      ordem: idx + 1,
      fornecedor_id: c.fornecedor_id || null,
      fornecedor: String(c.fornecedor || c.fornecedor_nome || "").trim(),
      valor_total: parseNum(c.valor_total),
      prazo_entrega: String(c.prazo_entrega || "").trim(),
      condicao_pagamento: String(c.condicao_pagamento || "").trim(),
      selecionada: !!c.selecionada,
    }))
    .filter((c) => c.fornecedor);
  return linhas.length ? linhas : null;
}

// Um pagamento de fornecedor gera uma saída na Tesouraria e baixa o saldo da
// conta indicada. Chamado tanto no pagamento à vista como no crédito.
async function lancarPagamento({ pedido, req, t, valor, contaId, metodo, dataPagamento, observacoes }) {
  const movimento = await TesourariaMovimento.create(
    {
      organizacao_id: req.organizacao_id,
      usuario_id: req.usuario.id,
      tipo: "saida",
      categoria: "compra",
      descricao: `Pagamento da encomenda ${pedido.numero} — ${pedido.fornecedor_nome}`,
      valor,
      data_movimento: dataPagamento,
      hora_movimento: new Date().toTimeString().split(" ")[0],
      referencia: String(pedido.numero),
      referencia_tipo: "outro",
      referencia_id: pedido.id,
      conta_bancaria_id: contaId || null,
      metodo_pagamento: metodo,
      estado: "confirmado",
      observacoes: observacoes || `Pagamento da encomenda ${pedido.numero} (pedido #${pedido.id})`,
    },
    { transaction: t }
  );

  if (contaId) {
    const conta = await ContaBancaria.findOne({
      where: { id: contaId, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (conta) {
      const saldo = Number((Number(conta.saldo_atual || 0) - valor).toFixed(2));
      await conta.update({ saldo_atual: saldo }, { transaction: t });
    }
  }

  const valorPago = Number((Number(pedido.valor_pago || 0) + valor).toFixed(2));
  await pedido.update(
    {
      valor_pago: valorPago,
      data_pagamento: dataPagamento,
      metodo_pagamento: metodo,
      conta_bancaria_id: contaId || pedido.conta_bancaria_id || null,
    },
    { transaction: t }
  );
  return movimento;
}

function serializar(p) {
  const totalPedido = Number(p.total) || 0;
  const valorPago = Number(p.valor_pago) || 0;
  const semPreco = !!p.importacao && totalPedido <= 0;
  const itens = (p.pedido_items || []).map((i) => ({
    id: i.id,
    material_id: i.material_id,
    codigo: i.material_codigo,
    nome: i.material_nome,
    unidade: i.unidade,
    quantidade: Number(i.quantidade) || 0,
    preco_unit: Number(i.preco_unit) || 0,
    total: Number(i.total) || 0,
    quantidade_recebida: Number(i.quantidade_recebida) || 0,
    stock_atual: Number(i.stock_atual) || 0,
    data_necessaria: i.data_necessaria || null,
  }));
  return {
    id: p.id,
    numero: p.numero,
    fornecedor_id: p.fornecedor_id,
    fornecedor_nome: p.fornecedor_nome,
    moeda: p.moeda || "AOA",
    cambio: Number(p.cambio) || 1,
    estado: p.estado,
    observacoes: p.observacoes,
    solicitado_por: p.solicitado_por,
    setor_solicitante: p.setor_solicitante || "",
    prioridade: p.prioridade || "normal",
    justificativa: p.justificativa || "",
    cotacoes: (() => {
      let c = p.cotacoes;
      if (typeof c === "string") { try { c = JSON.parse(c); } catch (_) { c = null; } }
      return Array.isArray(c) ? c : [];
    })(),
    aprovado_por: p.aprovado_por,
    data_aprovacao: p.data_aprovacao,
    aprovacao_nivel: p.aprovacao_nivel || null,
    fracionamento_suspeito: !!p.fracionamento_suspeito,
    compra_direta: !!p.compra_direta,
    cotacao_id: p.cotacao_id || null,
    motivo_rejeicao: p.motivo_rejeicao || "",
    data_envio: p.data_envio,
    data_pedido: p.data_pedido || p.createdAt,
    data_recebimento: p.data_recebimento,
    total: totalPedido,
    // Encomenda de importação: o preço entra no processo de importação, por
    // isso não há valor a pagar na encomenda enquanto o preço estiver a zero.
    importacao: !!p.importacao,
    forma_pagamento: p.forma_pagamento || "a_vista",
    data_vencimento: p.data_vencimento || null,
    valor_pago: valorPago,
    saldo: semPreco ? 0 : Math.max(0, Number((totalPedido - valorPago).toFixed(2))),
    pago: semPreco ? false : (totalPedido - valorPago) <= 0.005,
    data_pagamento: p.data_pagamento || null,
    metodo_pagamento: p.metodo_pagamento || null,
    conta_bancaria_id: p.conta_bancaria_id || null,
    itens,
    pendente: itens.some((i) => i.quantidade_recebida < i.quantidade),
  };
}

// Fornecedor internacional ou transitário (despachante aduaneiro): a compra
// dele passa por importação. Nesse caso a requisição leva só material e
// quantidade — o preço entra no processo de importação.
async function fornecedorExigeImportacao({ organizacao_id, fornecedor_id, fornecedor_nome }) {
  try {
    let fornecedor = null;
    if (fornecedor_id) {
      fornecedor = await Cliente.findOne({ where: { id: fornecedor_id, organizacao_id } });
    }
    if (!fornecedor && String(fornecedor_nome || "").trim()) {
      fornecedor = await Cliente.findOne({
        where: { nome: String(fornecedor_nome).trim(), organizacao_id },
      });
    }
    if (!fornecedor) return false;
    return fornecedor.ambito === "internacional" || !!fornecedor.despachante_aduaneiro;
  } catch (e) {
    console.error("Erro ao verificar o âmbito do fornecedor:", e.message);
    return false;
  }
}

// Limites da alçada de compras (manual GK-CP-MCP-001/2026). Quando a empresa
// ainda não tem parâmetros gravados usam-se os valores do manual.
function parametrosAlcada(sistema) {
  const alcada = sistema ? Number(sistema.compras_alcada_valor) || 0 : 200000;
  const superior = sistema ? Number(sistema.compras_alcada_valor_superior) || 0 : 200000;
  return {
    exigeAprovacao: sistema ? !!sistema.compras_exige_aprovacao : true,
    alcada,
    limiteDirecao: superior > 0 ? superior : alcada,
  };
}

function inicioDoMes(data = new Date()) {
  const d = new Date(data);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function inicioDoMesSeguinte(data = new Date()) {
  const d = new Date(data);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

// Soma das encomendas do mesmo fornecedor registadas no mês corrente (as
// canceladas e rejeitadas não contam). Serve a regra anti-fracionamento.
async function somaMensalFornecedor({ organizacao_id, fornecedor_id, fornecedor_nome, transaction }) {
  const where = {
    organizacao_id,
    createdAt: { [Op.gte]: inicioDoMes(), [Op.lt]: inicioDoMesSeguinte() },
    estado: { [Op.notIn]: ["cancelado", "rejeitado"] },
  };
  if (fornecedor_id) where.fornecedor_id = fornecedor_id;
  else where.fornecedor_nome = fornecedor_nome;
  const soma = await Pedido.sum("total", { where, transaction });
  return Number(soma) || 0;
}

async function proximoNumero(organizacao_id) {
  return sequelize.transaction(async (t) => {
    const lock = sequelize.getDialect() === "mysql" ? Transaction.LOCK.UPDATE : undefined;
    let seq = await Sequencia.findOne({ where: { organizacao_id }, transaction: t, lock });
    if (!seq) {
      seq = await Sequencia.create({ organizacao_id, numero: 1 }, { transaction: t });
      return "KPED-0001";
    }
    const novo = Number(seq.numero || 0) + 1;
    await seq.update({ numero: novo }, { transaction: t });
    return `KPED-${String(novo).padStart(4, "0")}`;
  });
}

async function carregarMateriaisPorId(ids, organizacaoId) {
  const unicos = [...new Set(ids.filter(Boolean).map(String))];
  if (!unicos.length) return {};
  // Sem filtro de organização, um pedido podia usar materiais (nome, preço,
  // unidade) de outra empresa.
  const materiais = await Material.findAll({
    where: { id: unicos, organizacao_id: organizacaoId },
  });
  const mapa = {};
  materiais.forEach((m) => {
    mapa[String(m.id)] = m;
  });
  return mapa;
}

exports.listar = async (req, res) => {
  try {
    const { estado } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (estado) where.estado = estado;
    const [pedidos, sistema] = await Promise.all([
      Pedido.findAll({
        where,
        include: [{ model: PedidoItem, required: false }],
        order: [["createdAt", "DESC"]],
      }),
      Sistema.findOne({ where: { organizacao_id: req.organizacao_id } }),
    ]);
    const { limiteDirecao } = parametrosAlcada(sistema);
    return res.json(
      pedidos.map((p) => {
        const item = serializar(p);
        item.exige_direcao = item.fracionamento_suspeito
          || (limiteDirecao > 0 && item.total > limiteDirecao);
        return item;
      })
    );
  } catch (e) {
    console.error("Erro ao listar pedidos:", e);
    return res.status(500).json({ erro: "Erro ao listar pedidos" });
  }
};

exports.buscarPorId = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao buscar pedido:", e);
    return res.status(500).json({ erro: "Erro ao buscar pedido" });
  }
};

exports.criar = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      fornecedor_id, fornecedor_nome, itens, observacoes, solicitado_por, data_pedido,
      forma_pagamento, data_vencimento, metodo_pagamento, conta_bancaria_id,
      compra_direta, cotacao_id, moeda, cambio,
      setor_solicitante, prioridade, justificativa, cotacoes,
    } = req.body;
    if (!fornecedor_nome || !String(fornecedor_nome).trim()) {
      await t.rollback();
      return res.status(422).json({ erro: "Informe o fornecedor do pedido" });
    }
    const MOEDAS_PEDIDO = ["EUR", "USD", "AOA"];
    const moedaPedido = MOEDAS_PEDIDO.includes(String(moeda || "").toUpperCase()) ? String(moeda).toUpperCase() : "AOA";
    const cambioPedido = parseNum(cambio) > 0 ? parseNum(cambio) : 1;
    const compraDireta = !!compra_direta;
    const itensEntrada = Array.isArray(itens) ? itens : [];
    const importacao = await fornecedorExigeImportacao({
      organizacao_id: req.organizacao_id,
      fornecedor_id,
      fornecedor_nome,
    });
    let normalizados = [];
    if (!compraDireta && !importacao) {
      const erroPreco = validarPrecos(itensEntrada);
      if (erroPreco) {
        await t.rollback();
        return res.status(422).json({ erro: erroPreco });
      }
    }
    const forma = forma_pagamento === "credito" ? "credito" : "a_vista";
    const vencimento = data_vencimento || (forma === "credito" ? vencimentoPadrao() : null);
    const metodo = METODOS_PAGAMENTO.includes(metodo_pagamento) ? metodo_pagamento : null;
    const contaId = conta_bancaria_id || null;
    if (contaId) {
      const conta = await ContaBancaria.findOne({
        where: { id: contaId, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      if (!conta) {
        await t.rollback();
        return res.status(422).json({ erro: "Conta bancária inválida" });
      }
    }
   const materiaisPorIdDireta = compraDireta ? await carregarMateriaisPorId(itensEntrada.map((i) => i.material_id), req.organizacao_id) : {};
    if (compraDireta) {
      normalizados = itensEntrada
        .map((i) => {
          const q = parseNum(i.quantidade);
          const pu = parseNum(i.preco_unit);
          const nome = String(i.nome || i.descricao || "").trim();
          const mat = i.material_id ? (materiaisPorIdDireta[String(i.material_id)] || null) : null;
          return {
            material_id: i.material_id ? Number(i.material_id) : (mat?.id || null),
            material_codigo: mat?.codigo || "",
            material_nome: nome || mat?.nome || "Item",
            unidade: mat?.unidade || i.unidade || "un",
            quantidade: q,
            preco_unit: pu,
            total: Number((q * pu).toFixed(2)),
            stock_atual: parseNum(mat?.quantidade != null ? mat.quantidade : i.stock_atual),
            data_necessaria: i.data_necessaria || null,
          };
        })
        .filter((i) => i.quantidade > 0 && i.material_nome);
      const faltandoPreco = normalizados.some((i) => !(i.preco_unit > 0));
      if (faltandoPreco) { await t.rollback(); return res.status(422).json({ erro: "Informe o preço unitário de todos os itens da compra." }); }
    } else {
      const materiaisPorId = await carregarMateriaisPorId(itensEntrada.map((i) => i.material_id), req.organizacao_id);
      normalizados = normalizarItens(itensEntrada, materiaisPorId);
    }
    if (!normalizados.length) {
      await t.rollback();
      return res.status(422).json({ erro: "Adicione pelo menos um item/material com quantidade" });
    }
    if (!compraDireta && normalizados.some((i) => !i.material_id)) {
      await t.rollback();
      return res.status(422).json({ erro: "Compras para stock devem usar materiais registados" });
    }
    const numero = await proximoNumero(req.organizacao_id);
    const total = Number(normalizados.reduce((s, i) => s + i.total, 0).toFixed(2));
    let cotacaoOrigem = null;
    if (cotacao_id) {
      const { Cotacao } = require("../models");
      cotacaoOrigem = await Cotacao.findOne({ where: { id: cotacao_id, organizacao_id: req.organizacao_id }, transaction: t });
      if (!cotacaoOrigem) { await t.rollback(); return res.status(422).json({ erro: "Cotação de origem inválida" }); }
    }

        // Fluxo KSCP: toda compra nasce como REQUISIÇÃO (pendente de aprovação).
    // Um utilizador com permissão de aprovar transforma-a em OC (aprovada) e depois envia.
    // Alçada/anti-fracionamento determinam se a aprovação exige Direção/Administração.
    const sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    const { exigeAprovacao, alcada, limiteDirecao } = parametrosAlcada(sistema);
    let somaMesFornecedor = 0;
    if (exigeAprovacao) {
      somaMesFornecedor = await somaMensalFornecedor({
        organizacao_id: req.organizacao_id,
        fornecedor_id: fornecedor_id || null,
        fornecedor_nome: String(fornecedor_nome).trim(),
        transaction: t,
      });
    }
    const fracionamentoSuspeito = exigeAprovacao
      && alcada > 0
      && total <= alcada
      && somaMesFornecedor + total > alcada;
    const exigeDirecao = fracionamentoSuspeito || (limiteDirecao > 0 && total > limiteDirecao);
    // Por omissão entra como REQUISIÇÃO pendente (sem aprovação não avança para OC/envio).
    // Compra direta (atalho) só é permitida a quem tem perfil de aprovação (Admin/Gestão/Direção).
    const querCompraDireta = !!(req.body.aprovar_agora || req.body.compra_direta_aprovada);
    const podeComprarDireto = ["admin", "gestao"].includes(req.usuario?.perfil);
    if (querCompraDireta && !podeComprarDireto) {
      await t.rollback();
      return res.status(403).json({ erro: "Apenas utilizadores com permissão de aprovação (Administração/Gestão) podem registar compra direta sem requisição." });
    }
    // Mesmo com permissão, valores acima da alçada de direção/fracionamento ficam como requisição para registo/auditoria.
    const requerAprovacao = !(querCompraDireta && podeComprarDireto) || (exigeDirecao && !podeComprarDireto);
    // Se pediu direto mas cai em regra de direção, ainda assim admin/gestao pode aprovar já: criamos como aprovado.
    const criarComoAprovado = querCompraDireta && podeComprarDireto;

    const pedido = await Pedido.create(
      {
        numero,
        organizacao_id: req.organizacao_id,
        fornecedor_id: fornecedor_id || null,
        fornecedor_nome: String(fornecedor_nome).trim(),
        estado: criarComoAprovado ? "aprovado" : "pendente",
        importacao,
        observacoes: observacoes || null,
        solicitado_por: solicitado_por || null,
        setor_solicitante: String(setor_solicitante || "").trim() || null,
        prioridade: PRIORIDADES.includes(String(prioridade || "").toLowerCase())
          ? String(prioridade).toLowerCase() : "normal",
        justificativa: String(justificativa || "").trim() || null,
        cotacoes: normalizarCotacoes(cotacoes),
        data_pedido: data_pedido || new Date(),
        data_envio: null,
        data_aprovacao: criarComoAprovado ? new Date() : null,
        aprovado_por: criarComoAprovado ? (req.usuario?.nome || null) : null,
        aprovacao_nivel: criarComoAprovado ? (exigeDirecao ? "direcao" : "compras") : null,
        total,
        moeda: moedaPedido,
        cambio: cambioPedido,
        forma_pagamento: forma,
        data_vencimento: vencimento,
        conta_bancaria_id: forma === "a_vista" ? contaId : null,
        fracionamento_suspeito: fracionamentoSuspeito,
        usuario_id: req.usuario.id,
        compra_direta: compraDireta,
        cotacao_id: cotacaoOrigem ? cotacaoOrigem.id : null,
      },
      { transaction: t }
    );
    await PedidoItem.bulkCreate(
      normalizados.map((i) => ({ ...i, pedido_id: pedido.id, quantidade_recebida: 0 })),
      { transaction: t }
    );
    if (cotacaoOrigem) { try { await cotacaoOrigem.update({ estado: "comprada", pedido_id: pedido.id }, { transaction: t }); } catch (_) {} }
    //     // Pagamento é registado manualmente (acção "Registar pagamento") para manter controlo e comprovativo.
    await t.commit();
    const valorTexto = importacao
      ? "preço a definir na importação"
      : `${Number(total.toFixed(2))} Kz`;
    try {
      const nivel = exigeDirecao ? "Direção" : "Compras";
      if (criarComoAprovado) {
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "success",
          icone: "verified",
          titulo: `Compra ${numero} registada e aprovada (OC)`,
          descricao: `${normalizados.length} item(ns) para ${String(fornecedor_nome).trim()} — ${valorTexto}. Aprovada por ${req.usuario?.nome || "responsável"} (${exigeDirecao ? "Direção" : "Compras"}).`,
          link: "/compras",
          usuarioId: null,
        });
      } else {
        // Notificação para o módulo de Compras: nova requisição pendente de aprovação.
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "warning",
          icone: "hourglass_top",
          titulo: `Requisição de compra ${numero} aguarda aprovação (${nivel})`,
          descricao: `${normalizados.length} item(ns) para ${String(fornecedor_nome).trim()} — ${valorTexto}. Solicitada por ${solicitado_por || req.usuario?.nome || "utilizador"}.${fracionamentoSuspeito ? ` Soma mensal ao fornecedor: ${Number((somaMesFornecedor + total).toFixed(2))} Kz (fracionamento).` : ""}`,
          link: "/compras",
          usuarioId: null,
        });
        // Notificação para quem solicitou a compra.
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "info",
          icone: "assignment",
          titulo: `A sua requisição ${numero} foi submetida`,
          descricao: `A requisição para ${String(fornecedor_nome).trim()} (${valorTexto}) ficou pendente de aprovação.`,
          link: "/compras",
          usuarioId: req.usuario.id,
        });
      }
    } catch (e) {
      console.error("Erro ao notificar compra:", e);
    }
    const completo = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    const resposta = serializar(completo);
    resposta.exige_direcao = exigeDirecao;
    resposta.soma_mes_fornecedor = Number((somaMesFornecedor + total).toFixed(2));
    return res.status(201).json(resposta);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao criar pedido:", e);
    return res.status(500).json({ erro: "Erro ao criar pedido" });
  }
};

exports.cancelar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado === "recebido") {
      return res.status(422).json({ erro: "Não é possível anular um pedido já recebido" });
    }
    if (Number(pedido.valor_pago) > 0) {
      return res.status(422).json({ erro: "Não é possível anular um pedido com pagamentos registados" });
    }
    await pedido.update({ estado: "cancelado" });
    // Liberta a cotação de origem para poder ser convertida noutra compra.
    if (pedido.cotacao_id) {
      try {
        const { Cotacao } = require("../models");
        await Cotacao.update(
          { estado: "selecionada", pedido_id: null },
          { where: { id: pedido.cotacao_id, organizacao_id: req.organizacao_id } }
        );
      } catch (_) {}
    }
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao anular pedido:", e);
    return res.status(500).json({ erro: "Erro ao anular pedido" });
  }
};

// Aprovação por alçada. A encomenda está "pendente" até ser aprovada; acima do
// limiar superior (ou com fracionamento sinalizado) a aprovação só pode ser
// dada pela Administração/Gestão (Direção).
exports.aprovar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "pendente") {
      return res.status(422).json({ erro: `Só é possível aprovar encomendas pendentes (actual: ${pedido.estado})` });
    }
    const sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    const { alcada, limiteDirecao } = parametrosAlcada(sistema);
    const total = Number(pedido.total) || 0;
    const exigeNivelSuperior = !!pedido.fracionamento_suspeito
      || (limiteDirecao > 0 && total > limiteDirecao);
    if (exigeNivelSuperior && !["admin", "gestao"].includes(req.usuario?.perfil)) {
      const motivo = pedido.fracionamento_suspeito
        ? `a soma mensal ao fornecedor ultrapassa a alçada de ${Number(alcada).toLocaleString("pt-AO")} Kz (regra anti-fracionamento)`
        : `o valor ultrapassa a alçada de ${Number(limiteDirecao).toLocaleString("pt-AO")} Kz`;
      return res.status(403).json({
        erro: `Esta encomenda exige aprovação da Direção: ${motivo}. Só a Administração/Gestão pode aprovar.`,
      });
    }
    const nivelAprovacao = exigeNivelSuperior ? "direcao" : "compras";
    await pedido.update({
      estado: "aprovado",
      aprovado_por: req.usuario?.nome || null,
      data_aprovacao: new Date(),
      aprovacao_nivel: nivelAprovacao,
      motivo_rejeicao: null,
    });
    try {
      await notificacoesService.criar({
        organizacaoId: req.organizacao_id,
        tipo: "estoque",
        nivel: "success",
        icone: "verified",
        titulo: `Compra ${pedido.numero} aprovada (OC)`,
        descricao: `Aprovada por ${req.usuario?.nome || "Gestão"} (${nivelAprovacao === "direcao" ? "Direção" : "Compras"}). Pode enviar a Ordem de Compra ao fornecedor.`,
        link: "/compras",
        usuarioId: null,
      });
      if (pedido.usuario_id) {
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "success",
          icone: "verified",
          titulo: `A sua requisição ${pedido.numero} foi aprovada`,
          descricao: "A compra foi aprovada. Já pode seguir para envio ao fornecedor/receção conforme o fluxo.",
          link: "/compras",
          usuarioId: pedido.usuario_id,
        });
      }
    } catch (e) {
      console.error("Erro ao notificar aprovação da compra:", e);
    }
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao aprovar pedido:", e);
    return res.status(500).json({ erro: "Erro ao aprovar pedido" });
  }
};

exports.rejeitar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "pendente") {
      return res.status(422).json({ erro: `Só é possível rejeitar encomendas pendentes (actual: ${pedido.estado})` });
    }
    const motivo = String(req.body?.motivo || "").trim();
    if (!motivo) return res.status(422).json({ erro: "Indique o motivo da rejeição" });
    await pedido.update({
      estado: "rejeitado",
      motivo_rejeicao: motivo.slice(0, 400),
      aprovado_por: req.usuario?.nome || null,
      data_aprovacao: new Date(),
    });
    try {
      await notificacoesService.criar({
        organizacaoId: req.organizacao_id,
        tipo: "estoque",
        nivel: "error",
        icone: "cancel",
        titulo: `Compra ${pedido.numero} rejeitada`,
        descricao: `Rejeitada por ${req.usuario?.nome || "Gestão"}. Motivo: ${motivo.slice(0, 400)}.`,
        link: "/compras",
        usuarioId: null,
      });
      if (pedido.usuario_id) {
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "error",
          icone: "cancel",
          titulo: `A sua requisição ${pedido.numero} foi rejeitada`,
          descricao: `Motivo: ${motivo.slice(0, 400)}`,
          link: "/compras",
          usuarioId: pedido.usuario_id,
        });
      }
    } catch (e) {
      console.error("Erro ao notificar rejeição da compra:", e);
    }
    const completo = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json(serializar(completo));
  } catch (e) {
    console.error("Erro ao rejeitar pedido:", e);
    return res.status(500).json({ erro: "Erro ao rejeitar pedido" });
  }
};

// Encomendar = enviar ao fornecedor. Só é possível depois da aprovação.
exports.enviar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "aprovado") {
      return res.status(422).json({ erro: "Só é possível encomendar ao fornecedor depois da aprovação" });
    }
    await pedido.update({ estado: "enviado", data_envio: new Date() });
    try {
      await notificacoesService.criar({
        organizacaoId: req.organizacao_id,
        tipo: "estoque",
        nivel: "info",
        icone: "local_shipping",
        titulo: `Ordem de compra ${pedido.numero} enviada ao fornecedor`,
        descricao: `A OC para ${pedido.fornecedor_nome || "fornecedor"} foi enviada. Aguarda receção/conferência.`,
        link: "/compras",
        usuarioId: null,
      });
      if (pedido.usuario_id) {
        await notificacoesService.criar({
          organizacaoId: req.organizacao_id,
          tipo: "estoque",
          nivel: "info",
          icone: "local_shipping",
          titulo: `A sua compra ${pedido.numero} foi enviada ao fornecedor`,
          descricao: "A Ordem de Compra foi enviada ao fornecedor.",
          link: "/compras",
          usuarioId: pedido.usuario_id,
        });
      }
    } catch (e) { console.error("Erro ao notificar envio da OC:", e); }
return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao enviar pedido:", e);
    return res.status(500).json({ erro: "Erro ao enviar pedido" });
  }
};

exports.receber = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
      transaction: t,
    });
    if (!pedido) {
      await t.rollback();
      return res.status(404).json({ erro: "Pedido não encontrado" });
    }
    if (pedido.estado === "cancelado") {
      await t.rollback();
      return res.status(422).json({ erro: "Não é possível receber um pedido cancelado" });
    }
    if (pedido.estado !== "enviado") {
      await t.rollback();
      return res.status(422).json({ erro: "Só é possível receber encomendas enviadas ao fornecedor" });
    }
    const recebimentos = Array.isArray(req.body?.itens) ? req.body.itens : [];
    if (!recebimentos.length) {
      await t.rollback();
      return res.status(422).json({ erro: "Informe os itens a receber" });
    }
    const itens = pedido.pedido_items || [];
    let recebeuAlgo = false;
    let completo = true;
    for (const r of recebimentos) {
      const item = itens.find((i) => i.id === Number(r.id));
      if (!item) continue;
      const novo = parseNum(r.quantidade);
      if (!novo || novo <= 0) continue;
      const jaRecebido = parseFloat(item.quantidade_recebida) || 0;
      const limite = parseFloat(item.quantidade) || 0;
      const aceite = Math.min(novo, Math.max(0, limite - jaRecebido));
      if (aceite <= 0) continue;
      const material = await Material.findOne({
        where: { id: item.material_id, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      // Compra direta (serviço/sem stock) ou item sem material: regista receção sem movimentar stock.
      if (!pedido.compra_direta && item.material_id && material) {
        await material.update({ quantidade: parseFloat(material.quantidade) + aceite }, { transaction: t });
        await MovimentoEstoque.create(
          {
            organizacao_id: req.organizacao_id,
            material_id: item.material_id,
            tipo: "entrada",
            quantidade: aceite,
            referencia_tipo: "pedido",
            referencia_id: pedido.id,
            lote: r.lote || null,
            motivo: `Recebimento do pedido ${pedido.numero}`,
            observacoes: null,
            fornecedor_nome: pedido.fornecedor_nome,
            solicitado_por: pedido.solicitado_por,
            usuario_id: req.usuario.id,
          },
          { transaction: t }
        );
      }
      await item.update({ quantidade_recebida: Number((jaRecebido + aceite).toFixed(2)) }, { transaction: t });
      recebeuAlgo = true;
    }
    if (!recebeuAlgo) {
      await t.rollback();
      return res.status(422).json({ erro: "Nenhuma quantidade válida para receber" });
    }
    completo = itens.every((i) => (parseFloat(i.quantidade_recebida) || 0) >= (parseFloat(i.quantidade) || 0));
    if (completo) {
      await pedido.update({ estado: "recebido", data_recebimento: new Date() }, { transaction: t });
    }
    await t.commit();
    const atualizado = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json(serializar(atualizado));
  } catch (e) {
    await t.rollback();
    console.error("Erro ao receber pedido:", e);
    return res.status(500).json({ erro: "Erro ao receber pedido" });
  }
};

// Pagamento posterior de uma compra a crédito. Lança a saída na tesouraria e
// atualiza o saldo da conta; aceita pagamentos parciais.
exports.pagar = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
      transaction: t,
    });
    if (!pedido) {
      await t.rollback();
      return res.status(404).json({ erro: "Pedido não encontrado" });
    }
    if (pedido.estado === "cancelado") {
      await t.rollback();
      return res.status(422).json({ erro: "Não é possível pagar uma encomenda cancelada" });
    }
    if (pedido.estado === "pendente" || pedido.estado === "rejeitado") {
      await t.rollback();
      return res.status(422).json({ erro: "Só é possível registar pagamento após a compra ser aprovada" });
    }
    const saldo = Math.max(0, Number((Number(pedido.total || 0) - Number(pedido.valor_pago || 0)).toFixed(2)));
    if (saldo <= 0.005) {
      await t.rollback();
      return res.status(422).json({ erro: "Esta encomenda já está totalmente paga" });
    }

    const valor = req.body.valor === undefined || req.body.valor === null || req.body.valor === ""
      ? saldo
      : Number(req.body.valor);
    if (!(valor > 0)) {
      await t.rollback();
      return res.status(422).json({ erro: "O valor do pagamento deve ser maior que zero" });
    }
    if (valor > saldo + 0.005) {
      await t.rollback();
      return res.status(422).json({ erro: `O pagamento não pode ultrapassar ${saldo.toFixed(2)} Kz` });
    }

    const contaId = req.body.conta_bancaria_id || pedido.conta_bancaria_id || null;
    if (contaId) {
      const conta = await ContaBancaria.findOne({
        where: { id: contaId, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      if (!conta) {
        await t.rollback();
        return res.status(422).json({ erro: "Conta bancária inválida" });
      }
    }
    const metodo = METODOS_PAGAMENTO.includes(req.body.metodo_pagamento)
      ? req.body.metodo_pagamento
      : pedido.metodo_pagamento || "transferencia";
    const dataPagamento = req.body.data_pagamento || hojeISO();

    const movimento = await lancarPagamento({
      pedido,
      req,
      t,
      valor,
      contaId,
      metodo,
      dataPagamento,
      observacoes: req.body.observacoes
        ? `Pagamento da encomenda ${pedido.numero} — ${String(req.body.observacoes).slice(0, 200)}`
        : undefined,
    });
    await t.commit();

    const atualizado = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json({
      pedido: serializar(atualizado),
      movimento: { id: movimento.id, valor: Number(movimento.valor), tipo: movimento.tipo },
      saldo: Math.max(0, Number((atualizado.total - atualizado.valor_pago).toFixed(2))),
    });
  } catch (e) {
    await t.rollback();
    console.error("Erro ao pagar encomenda:", e);
    return res.status(500).json({ erro: "Erro ao registar o pagamento da encomenda" });
  }
};
exports.cancelar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado === "recebido") {
      return res.status(422).json({ erro: "Não é possível anular um pedido já recebido" });
    }
    if (Number(pedido.valor_pago) > 0) {
      return res.status(422).json({ erro: "Não é possível anular um pedido com pagamentos registados" });
    }
    await pedido.update({ estado: "cancelado" });
    // Liberta a cotação de origem para poder ser convertida noutra compra.
    if (pedido.cotacao_id) {
      try {
        const { Cotacao } = require("../models");
        await Cotacao.update(
          { estado: "selecionada", pedido_id: null },
          { where: { id: pedido.cotacao_id, organizacao_id: req.organizacao_id } }
        );
      } catch (_) {}
    }
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao anular pedido:", e);
    return res.status(500).json({ erro: "Erro ao anular pedido" });
  }
};

// Aprovação por alçada. A encomenda está "pendente" até ser aprovada; acima do
// limiar superior (ou com fracionamento sinalizado) a aprovação só pode ser
// dada pela Administração/Gestão (Direção).
exports.aprovar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "pendente") {
      return res.status(422).json({ erro: `Só é possível aprovar encomendas pendentes (actual: ${pedido.estado})` });
    }
    const sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    const { alcada, limiteDirecao } = parametrosAlcada(sistema);
    const total = Number(pedido.total) || 0;
    const exigeNivelSuperior = !!pedido.fracionamento_suspeito
      || (limiteDirecao > 0 && total > limiteDirecao);
    if (exigeNivelSuperior && !["admin", "gestao"].includes(req.usuario?.perfil)) {
      const motivo = pedido.fracionamento_suspeito
        ? `a soma mensal ao fornecedor ultrapassa a alçada de ${Number(alcada).toLocaleString("pt-AO")} Kz (regra anti-fracionamento)`
        : `o valor ultrapassa a alçada de ${Number(limiteDirecao).toLocaleString("pt-AO")} Kz`;
      return res.status(403).json({
        erro: `Esta encomenda exige aprovação da Direção: ${motivo}. Só a Administração/Gestão pode aprovar.`,
      });
    }
    const nivelAprovacao = exigeNivelSuperior ? "direcao" : "compras";
    await pedido.update({
      estado: "aprovado",
      aprovado_por: req.usuario?.nome || null,
      data_aprovacao: new Date(),
      aprovacao_nivel: nivelAprovacao,
      motivo_rejeicao: null,
    });
    try {
      await notificacoesService.criar({
        organizacaoId: req.organizacao_id,
        tipo: "estoque",
        nivel: "success",
        icone: "verified",
        titulo: `Encomenda ${pedido.numero} aprovada`,
        descricao: `Aprovada por ${req.usuario?.nome || "Gestão"} (${nivelAprovacao === "direcao" ? "Direção" : "Compras"}) · ${total} Kz. Já pode ser enviada ao fornecedor.`,
        link: "/compras",
        usuarioId: req.usuario?.id || null,
      });
    } catch (e) {
      console.error("Erro ao notificar aprovação da encomenda:", e);
    }
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao aprovar pedido:", e);
    return res.status(500).json({ erro: "Erro ao aprovar pedido" });
  }
};

exports.rejeitar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "pendente") {
      return res.status(422).json({ erro: `Só é possível rejeitar encomendas pendentes (actual: ${pedido.estado})` });
    }
    const motivo = String(req.body?.motivo || "").trim();
    if (!motivo) return res.status(422).json({ erro: "Indique o motivo da rejeição" });
    await pedido.update({
      estado: "rejeitado",
      motivo_rejeicao: motivo.slice(0, 400),
      aprovado_por: req.usuario?.nome || null,
      data_aprovacao: new Date(),
    });
    try {
      await notificacoesService.criar({
        organizacaoId: req.organizacao_id,
        tipo: "estoque",
        nivel: "error",
        icone: "cancel",
        titulo: `Encomenda ${pedido.numero} rejeitada`,
        descricao: `Recusada por ${req.usuario?.nome || "Gestão"}. Motivo: ${motivo.slice(0, 400)}.`,
        link: "/compras",
        usuarioId: req.usuario?.id || null,
      });
    } catch (e) {
      console.error("Erro ao notificar rejeição da encomenda:", e);
    }
    const completo = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json(serializar(completo));
  } catch (e) {
    console.error("Erro ao rejeitar pedido:", e);
    return res.status(500).json({ erro: "Erro ao rejeitar pedido" });
  }
};

// Encomendar = enviar ao fornecedor. Só é possível depois da aprovação.
exports.enviar = async (req, res) => {
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
    });
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado" });
    if (pedido.estado !== "aprovado") {
      return res.status(422).json({ erro: "Só é possível encomendar ao fornecedor depois da aprovação" });
    }
    await pedido.update({ estado: "enviado", data_envio: new Date() });
    return res.json(serializar(pedido));
  } catch (e) {
    console.error("Erro ao enviar pedido:", e);
    return res.status(500).json({ erro: "Erro ao enviar pedido" });
  }
};

exports.receber = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
      transaction: t,
    });
    if (!pedido) {
      await t.rollback();
      return res.status(404).json({ erro: "Pedido não encontrado" });
    }
    if (pedido.estado === "cancelado") {
      await t.rollback();
      return res.status(422).json({ erro: "Não é possível receber um pedido cancelado" });
    }
    if (pedido.estado !== "enviado") {
      await t.rollback();
      return res.status(422).json({ erro: "Só é possível receber encomendas enviadas ao fornecedor" });
    }
    const recebimentos = Array.isArray(req.body?.itens) ? req.body.itens : [];
    if (!recebimentos.length) {
      await t.rollback();
      return res.status(422).json({ erro: "Informe os itens a receber" });
    }
    const itens = pedido.pedido_items || [];
    let recebeuAlgo = false;
    let completo = true;
    for (const r of recebimentos) {
      const item = itens.find((i) => i.id === Number(r.id));
      if (!item) continue;
      const novo = parseNum(r.quantidade);
      if (!novo || novo <= 0) continue;
      const jaRecebido = parseFloat(item.quantidade_recebida) || 0;
      const limite = parseFloat(item.quantidade) || 0;
      const aceite = Math.min(novo, Math.max(0, limite - jaRecebido));
      if (aceite <= 0) continue;
      const material = await Material.findOne({
        where: { id: item.material_id, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      // Compra direta (serviço/sem stock) ou item sem material: regista receção sem movimentar stock.
      if (!pedido.compra_direta && item.material_id && material) {
        await material.update({ quantidade: parseFloat(material.quantidade) + aceite }, { transaction: t });
        await MovimentoEstoque.create(
          {
            organizacao_id: req.organizacao_id,
            material_id: item.material_id,
            tipo: "entrada",
            quantidade: aceite,
            referencia_tipo: "pedido",
            referencia_id: pedido.id,
            lote: r.lote || null,
            motivo: `Recebimento do pedido ${pedido.numero}`,
            observacoes: null,
            fornecedor_nome: pedido.fornecedor_nome,
            solicitado_por: pedido.solicitado_por,
            usuario_id: req.usuario.id,
          },
          { transaction: t }
        );
      }
      await item.update({ quantidade_recebida: Number((jaRecebido + aceite).toFixed(2)) }, { transaction: t });
      recebeuAlgo = true;
    }
    if (!recebeuAlgo) {
      await t.rollback();
      return res.status(422).json({ erro: "Nenhuma quantidade válida para receber" });
    }
    completo = itens.every((i) => (parseFloat(i.quantidade_recebida) || 0) >= (parseFloat(i.quantidade) || 0));
    if (completo) {
      await pedido.update({ estado: "recebido", data_recebimento: new Date() }, { transaction: t });
    }
    await t.commit();
    const atualizado = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json(serializar(atualizado));
  } catch (e) {
    await t.rollback();
    console.error("Erro ao receber pedido:", e);
    return res.status(500).json({ erro: "Erro ao receber pedido" });
  }
};

// Pagamento posterior de uma compra a crédito. Lança a saída na tesouraria e
// atualiza o saldo da conta; aceita pagamentos parciais.
exports.pagar = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const pedido = await Pedido.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: PedidoItem, required: false }],
      transaction: t,
    });
    if (!pedido) {
      await t.rollback();
      return res.status(404).json({ erro: "Pedido não encontrado" });
    }
    if (pedido.estado === "cancelado") {
      await t.rollback();
      return res.status(422).json({ erro: "Não é possível pagar uma encomenda cancelada" });
    }
    if (pedido.estado === "pendente" || pedido.estado === "rejeitado") {
      await t.rollback();
      return res.status(422).json({ erro: "Só é possível registar pagamento após a compra ser aprovada" });
    }
    const saldo = Math.max(0, Number((Number(pedido.total || 0) - Number(pedido.valor_pago || 0)).toFixed(2)));
    if (saldo <= 0.005) {
      await t.rollback();
      return res.status(422).json({ erro: "Esta encomenda já está totalmente paga" });
    }

    const valor = req.body.valor === undefined || req.body.valor === null || req.body.valor === ""
      ? saldo
      : Number(req.body.valor);
    if (!(valor > 0)) {
      await t.rollback();
      return res.status(422).json({ erro: "O valor do pagamento deve ser maior que zero" });
    }
    if (valor > saldo + 0.005) {
      await t.rollback();
      return res.status(422).json({ erro: `O pagamento não pode ultrapassar ${saldo.toFixed(2)} Kz` });
    }

    const contaId = req.body.conta_bancaria_id || pedido.conta_bancaria_id || null;
    if (contaId) {
      const conta = await ContaBancaria.findOne({
        where: { id: contaId, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      if (!conta) {
        await t.rollback();
        return res.status(422).json({ erro: "Conta bancária inválida" });
      }
    }
    const metodo = METODOS_PAGAMENTO.includes(req.body.metodo_pagamento)
      ? req.body.metodo_pagamento
      : pedido.metodo_pagamento || "transferencia";
    const dataPagamento = req.body.data_pagamento || hojeISO();

    const movimento = await lancarPagamento({
      pedido,
      req,
      t,
      valor,
      contaId,
      metodo,
      dataPagamento,
      observacoes: req.body.observacoes
        ? `Pagamento da encomenda ${pedido.numero} — ${String(req.body.observacoes).slice(0, 200)}`
        : undefined,
    });
    await t.commit();

    const atualizado = await Pedido.findByPk(pedido.id, { include: [{ model: PedidoItem, required: false }] });
    return res.json({
      pedido: serializar(atualizado),
      movimento: { id: movimento.id, valor: Number(movimento.valor), tipo: movimento.tipo },
      saldo: Math.max(0, Number((atualizado.total - atualizado.valor_pago).toFixed(2))),
    });
  } catch (e) {
    await t.rollback();
    console.error("Erro ao pagar encomenda:", e);
    return res.status(500).json({ erro: "Erro ao registar o pagamento da encomenda" });
  }
};
