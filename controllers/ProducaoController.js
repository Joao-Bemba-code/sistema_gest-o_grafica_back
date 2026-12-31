const { sequelize, OrdemProducao, PreImpressao, Impressao, Acabamento, Qualidade, Cliente, Orcamento, OrcamentoItem, OrcamentoMaterial, OrcamentoServico, ReservaEstoque, Maquina, Material } = require("../models");
const estoqueService = require("../services/estoque");
const notificacoesService = require("../services/notificacoes");
const requisicoesMaterialService = require("../services/requisicoesMaterial");
const sghr = require("../services/sghrColaboradores");

const ESTADOS_ORDEM = ["aguardando", "em_producao", "finalizado", "entregue"];

const MAPA_PRE = {
  arquivoRecebido: "arquivo",
  arquivo: "arquivo",
  tamanhoCorreto: "tamanho",
  tamanho: "tamanho",
  sangria: "sangria",
  CMYK: "cmyk",
  cmyk: "cmyk",
  fontesConvertidas: "fontes",
  fontes: "fontes",
  imagem300DPI: "imagens",
  imagens: "imagens",
  revisaoOrtografica: "revisao",
  revisao: "revisao",
  aprovacaoCliente: "aprovacao",
  aprovacao: "aprovacao",
  responsavel: "responsavel",
  observacoes: "observacoes",
};

const MAPA_IMP = {
  maquina: "maquina",
  operador: "operador",
  horaInicio: "data_inicio",
  inicio: "data_inicio",
  horaFim: "data_fim",
  fim: "data_fim",
  tempoEstimado: "tempo_estimado",
  tempoPrevisto: "tempo_estimado",
  quantidadeProduzida: "quantidade_produzida",
  produzido: "quantidade_produzida",
  quantidadeRejeitada: "quantidade_rejeitada",
  rejeitado: "quantidade_rejeitada",
  observacoes: "observacoes",
};

function paraBooleano(v) {
  if (typeof v === "boolean") return v;
  if (v === "ok") return true;
  if (v === "nok") return false;
  return !!v;
}

// As relações abaixo são todas hasMany. Sem `separate: true` o Sequelize
// gera um único JOIN com produto cartesiano (ordem × itens × materiais × ...),
// o que provoca consultas enormes que falham por timeout/packet MySQL de forma
// intermitente conforme o volume de dados. Com `separate` cada relação é buscada
// numa query própria, eliminando o produto cartesiano.
function includeOrdem() {
  return [
    { model: Cliente, required: false },
    { model: Orcamento, required: false, include: [
      { model: OrcamentoItem, required: false, separate: true, include: [
        { model: OrcamentoMaterial, as: "materiais", required: false, separate: true },
      ] },
      { model: OrcamentoServico, as: "servicos", required: false, separate: true },
    ] },
    { model: PreImpressao, required: false, separate: true },
    { model: Impressao, required: false, separate: true },
    { model: Acabamento, required: false, separate: true },
    { model: Qualidade, required: false, separate: true },
    { model: ReservaEstoque, required: false, separate: true },
  ];
}

// Inclui apenas o essencial (usado como fallback quando a query completa falha)
function includeOrdemSimples() {
  return [
    { model: Cliente, required: false },
    { model: ReservaEstoque, required: false, separate: true },
  ];
}

// Carrega a OP garantindo que pertence à organização autenticada.
// NUNCA usar OrdemProducao.findByPk com um id vindo do cliente: permitia
// que uma empresa alterasse o estado/histórico da OP de outra (IDOR).
async function ordemDaOrganizacao(ordemId, organizacaoId, transaction) {
  if (ordemId === undefined || ordemId === null || ordemId === "") return null;
  return OrdemProducao.findOne({
    where: { id: ordemId, organizacao_id: organizacaoId },
    transaction,
  });
}

async function podeAvancar(ordemId, organizacaoId, transaction) {
  const total = await ReservaEstoque.count({
    where: { ordem_producao_id: ordemId, organizacao_id: organizacaoId },
    transaction,
  });
  if (total === 0) return true;
  const op = await ordemDaOrganizacao(ordemId, organizacaoId, transaction);
  return op?.requisicao_estado === "libertada";
}

// Regra "OP fechada": uma OP finalizada ou entregue não admite movimentos de
// material (requisição, aprovação/saída, complemento). Só reabrindo a OP —
// com motivo auditado no histórico — é possível registar novos movimentos.
function opFechada(ordem) {
  return ["finalizado", "entregue"].includes(ordem?.estado);
}

async function registarProcesso(ordemId, organizacaoId, processo, dados) {
  const op = await ordemDaOrganizacao(ordemId, organizacaoId);
  if (!op) return;
  const hist = Array.isArray(op.historico_processos) ? [...op.historico_processos] : [];
  hist.push({
    processo,
    ...dados,
    data: new Date().toISOString(),
  });
  await op.update({ historico_processos: hist.slice(-200) });
}

exports.listarOrdens = async (req, res) => {
  const { estado } = req.query;
  const where = { organizacao_id: req.organizacao_id };
  if (estado) where.estado = estado;
  const base = { where, order: [["createdAt", "DESC"]] };
  try {
    const ordens = await OrdemProducao.findAll({ ...base, include: includeOrdem() });
    return res.json(ordens);
  } catch (e) {
    console.error("Erro ao listar ordens de produção (query completa):", e?.message || e);
    // Fallback: devolve as OPs com o mínimo de relações para o painel não ficar vazio
    try {
      const ordens = await OrdemProducao.findAll({ ...base, include: includeOrdemSimples() });
      return res.json(ordens);
    } catch (e2) {
      console.error("Erro ao listar ordens de produção (query simples):", e2?.message || e2);
      return res.status(500).json({ erro: "Erro ao listar ordens de produção" });
    }
  }
};

exports.buscarOrdem = async (req, res) => {
  const base = { where: { id: req.params.id, organizacao_id: req.organizacao_id } };
  try {
    const ordem = await OrdemProducao.findOne({ ...base, include: includeOrdem() });
    if (!ordem) return res.status(404).json({ erro: "Ordem de produção não encontrada" });
    return res.json(ordem);
  } catch (e) {
    console.error("Erro ao buscar ordem:", e?.message || e);
    try {
      const ordem = await OrdemProducao.findOne({ ...base, include: includeOrdemSimples() });
      if (!ordem) return res.status(404).json({ erro: "Ordem de produção não encontrada" });
      return res.json(ordem);
    } catch (e2) {
      console.error("Erro ao buscar ordem (query simples):", e2?.message || e2);
      return res.status(500).json({ erro: "Erro ao buscar ordem" });
    }
  }
};

exports.criarOrdem = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const b = req.body || {};
    const quantidade = parseInt(String(b.quantidade).replace(/\D/g, ""), 10) || 0;
    const estado = ESTADOS_ORDEM.includes(b.estado)
      ? b.estado
      : ESTADOS_ORDEM.includes(b.status)
        ? b.status
        : "aguardando";
    const ordem = await OrdemProducao.create({
      organizacao_id: req.organizacao_id,
      usuario_id: req.usuario.id,
      cliente_id: b.cliente_id || null,
      orcamento_id: b.orcamento_id || null,
      numero: b.numero || `KOP-${new Date().getFullYear()}-${Date.now()}`,
      produto: b.produto || null,
      quantidade,
      data_entrada: b.dataEntrada || null,
      data_entrega: b.dataEntrega || null,
      estado,
      observacoes: b.observacoes || null,
    }, { transaction: t });
    await PreImpressao.create(
      { organizacao_id: req.organizacao_id, ordem_producao_id: ordem.id },
      { transaction: t }
    );
    let reservas = [];
    if (Array.isArray(b.itens_materiais) && b.itens_materiais.length) {
      try {
        reservas = await estoqueService.reservarMateriais({
          organizacaoId: req.organizacao_id,
          ordemProducaoId: ordem.id,
          itens: b.itens_materiais,
          usuarioId: req.usuario.id,
          transaction: t,
        });
      } catch (erroReserva) {
        await t.rollback();
        return res.status(erroReserva.status || 422).json({ erro: erroReserva.message || "Estoque insuficiente para reservar materiais" });
      }
    }
    await t.commit();
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.status(201).json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao criar ordem de produção:", e);
    return res.status(500).json({ erro: "Erro ao criar ordem de produção" });
  }
};

exports.complementarMateriais = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: Cliente, required: false }],
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    if (["finalizado", "entregue"].includes(ordem.estado)) {
      await t.rollback();
      return res.status(422).json({ erro: "Não é possível acrescentar material a uma OP já finalizada ou entregue" });
    }
    const b = req.body || {};
    const pedido = (Array.isArray(b.itens_materiais) ? b.itens_materiais : [])
      .filter((i) => i && i.material_id && Number(i.quantidade) > 0);
    if (!pedido.length) {
      await t.rollback();
      return res.status(422).json({ erro: "Seleccione pelo menos um material com quantidade maior que zero" });
    }

    const existentes = await ReservaEstoque.findAll({
      where: { organizacao_id: req.organizacao_id, ordem_producao_id: ordem.id, estado: ["ativa", "parcial"] },
      transaction: t,
    });
    // Só reservas sem consumo associado podem ser aumentadas; se já houver
    // consumo, é criada uma nova reserva para não voltar a debitar o material.
    const porMaterial = new Map();
    for (const r of existentes) {
      if (parseFloat(r.quantidade_consumida || 0) <= 0) {
        porMaterial.set(Number(r.material_id), r);
      }
    }
    const podemAumentar = new Set(porMaterial.keys());

    const novos = pedido.filter((i) => !podemAumentar.has(Number(i.material_id)));
    const aAumentar = pedido.filter((i) => podemAumentar.has(Number(i.material_id)));

    try {
      if (novos.length) {
        await estoqueService.reservarMateriais({
          organizacaoId: req.organizacao_id,
          ordemProducaoId: ordem.id,
          itens: novos,
          usuarioId: req.usuario.id,
          transaction: t,
        });
      }
      for (const item of aAumentar) {
        const reserva = porMaterial.get(Number(item.material_id));
        const material = await Material.findOne({
          where: { id: item.material_id, organizacao_id: req.organizacao_id },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (!material || !reserva) continue;
        const extra = estoqueService.aplicarQuebra(item.quantidade, material.percentual_quebra);
        const disponivel = parseFloat(material.quantidade) - parseFloat(material.estoque_reservado);
        if (disponivel < extra) {
          const erro = new Error(
            `Estoque insuficiente para "${material.nome}" — disponível ${disponivel} ${material.unidade}, necessários ${extra}`
          );
          erro.status = 422;
          throw erro;
        }
        await material.update(
          { estoque_reservado: parseFloat(material.estoque_reservado) + extra },
          { transaction: t }
        );
        await reserva.update(
          { quantidade_reservada: parseFloat(reserva.quantidade_reservada) + extra },
          { transaction: t }
        );
      }
    } catch (erroReserva) {
      await t.rollback();
      return res.status(erroReserva.status || 422).json({
        erro: erroReserva.message || "Estoque insuficiente para reservar materiais",
      });
    }

    // Se os materiais já tinham sido libertados, a OP volta a "requisitada"
    // para que o novo material passe por aprovação do estoque.
    const precisaAprovar = ordem.requisicao_estado === "libertada";
    const dados = { observacoes_requisicao: b.observacoes || ordem.observacoes_requisicao };
    if (ordem.requisicao_estado === "pendente" || precisaAprovar) {
      dados.requisicao_estado = "requisitada";
    }
    if (b.solicitado_por) dados.solicitado_por = b.solicitado_por;
    if (precisaAprovar) dados.permitido_por = null;
    await ordem.update(dados, { transaction: t });

    await t.commit();
    notificacoesService.criar({
      organizacaoId: req.organizacao_id,
      tipo: "producao",
      nivel: "warning",
      icone: "pending_actions",
      titulo: `Material adicional solicitado — OP ${ordem.numero || ordem.id}`,
      descricao: `${ordem.cliente?.nome ? `Cliente: ${ordem.cliente.nome} · ` : ""}${ordem.produto || "Produção"} — ${pedido.length} material(is) acrescentado(s) durante a produção.`,
      link: "/producao",
      usuarioId: req.usuario.id,
    });
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.status(201).json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao complementar materiais:", e);
    return res.status(500).json({ erro: "Erro ao complementar materiais" });
  }
};

exports.requisitarMateriais = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: Cliente, required: false }],
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    if (["requisitada", "libertada"].includes(ordem.requisicao_estado)) {
      await t.rollback();
      return res.status(422).json({ erro: "Esta OP já tem uma requisição registada" });
    }
    if (opFechada(ordem)) {
      await t.rollback();
      return res.status(422).json({ erro: "Esta OP está fechada (finalizada ou entregue) e não admite novos movimentos. Reabra a OP com indicação do motivo para registar uma nova saída de material." });
    }
    const b = req.body || {};
    const existentes = await ReservaEstoque.findAll({
      where: {
        organizacao_id: req.organizacao_id,
        ordem_producao_id: ordem.id,
        estado: ["ativa", "parcial"],
      },
      transaction: t,
    });
    const jaReservados = new Set(existentes.map((r) => r.material_id));
    const novos = (Array.isArray(b.itens_materiais) ? b.itens_materiais : []).filter(
      (i) => i && i.material_id && !jaReservados.has(Number(i.material_id))
    );
    if (novos.length) {
      try {
        await estoqueService.reservarMateriais({
          organizacaoId: req.organizacao_id,
          ordemProducaoId: ordem.id,
          itens: novos,
          usuarioId: req.usuario.id,
          transaction: t,
        });
      } catch (erroReserva) {
        await t.rollback();
        return res.status(erroReserva.status || 422).json({
          erro: erroReserva.message || "Estoque insuficiente para reservar materiais",
        });
      }
    }
    await ordem.update({
      requisicao_estado: "requisitada",
      solicitado_por: b.solicitado_por || ordem.solicitado_por,
      observacoes_requisicao: b.observacoes || ordem.observacoes_requisicao,
    }, { transaction: t });
    await t.commit();
    notificacoesService.criar({
      organizacaoId: req.organizacao_id,
      tipo: "producao",
      nivel: "warning",
      icone: "pending_actions",
      titulo: `Requisição de material pendente de aprovação — OP ${ordem.numero || ordem.id}`,
      descricao: `${ordem.cliente?.nome ? `Cliente: ${ordem.cliente.nome} · ` : ""}${ordem.produto || "Produção"} (${ordem.quantidade}) — aguarda autorização no estoque.`,
      link: "/producao",
      usuarioId: req.usuario.id,
    });
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.status(201).json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao requisitar materiais:", e);
    return res.status(500).json({ erro: "Erro ao requisitar materiais" });
  }
};

exports.aprovarMateriais = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: Cliente, required: false }],
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    if (ordem.requisicao_estado === "libertada") {
      await t.rollback();
      return res.json({ mensagem: "Materiais já foram libertados", ordem: await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() }) });
    }
    if (opFechada(ordem)) {
      await t.rollback();
      return res.status(422).json({ erro: "Esta OP está fechada (finalizada ou entregue) e não admite novos movimentos. Reabra a OP com indicação do motivo para registar a saída de material." });
    }
    if (ordem.requisicao_estado !== "requisitada") {
      await t.rollback();
      return res.status(422).json({ erro: "A requisição desta OP ainda não foi submetida. A produção deve primeiro submeter a requisição dos materiais." });
    }
    const b = req.body || {};
    const permitidoPor = b.permitido_por || req.usuario.nome || null;
    await estoqueService.baixarReservas({
      organizacaoId: req.organizacao_id,
      ordemProducaoId: ordem.id,
      transaction: t,
      motivo: b.motivo || `Saída para produção — ${ordem.numero}`,
      solicitadoPor: ordem.solicitado_por || b.solicitado_por,
      permitidoPor,
      observacoes: b.observacoes || ordem.observacoes_requisicao,
      clienteNome: ordem.cliente?.nome || null,
    });
    await ordem.update({ requisicao_estado: "libertada", permitido_por: permitidoPor }, { transaction: t });
    await t.commit();
    notificacoesService.criar({
      organizacaoId: req.organizacao_id,
      tipo: "producao",
      nivel: "success",
      icone: "inventory",
      titulo: `Requisição de material aprovada — OP ${ordem.numero || ordem.id}`,
      descricao: `${ordem.cliente?.nome ? `Cliente: ${ordem.cliente.nome} · ` : ""}${ordem.produto || "Produção"} (${ordem.quantidade}) — saída de stock registada.`,
      link: "/producao",
      usuarioId: req.usuario.id,
    });
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao aprovar materiais:", e);
    return res.status(500).json({ erro: "Erro ao aprovar materiais" });
  }
};

exports.libertarParaMaquina = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    // OPs sem materiais avançam livremente; OPs com materiais ficam
    // exclusivamente a aguardar a saída até à libertação.
    if (!(await podeAvancar(ordem.id, req.organizacao_id, t))) {
      await t.rollback();
      return res.status(422).json({
        erro: "Os materiais desta OP ainda não foram libertados. Faça primeiro a saída de materiais.",
      });
    }
    const b = req.body || {};
    let maquinaNome = String(b.maquina || "").trim();
    const maquinaId = b.maquina_id ? Number(b.maquina_id) : null;
    if (maquinaId) {
      const maq = await Maquina.findOne({
        where: { id: maquinaId, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      if (maq) maquinaNome = maq.nome_comum;
    }
    if (!maquinaNome && maquinaId) {
      const mat = await Material.findOne({
        where: { id: maquinaId, organizacao_id: req.organizacao_id },
        transaction: t,
      });
      if (mat) maquinaNome = String(mat.nome || "").trim();
    }
    if (!maquinaNome) {
      await t.rollback();
      return res.status(422).json({ erro: "Selecione a máquina para a produção" });
    }
    const dataInicio = b.data_inicio || new Date().toISOString();
    let operadorNome = String(b.operador || "");
    let operadorSghrId = null;
    const idOperadorSghr = String(b.operador_sghr_id || "").trim();
    if (idOperadorSghr) {
      const row = await sghr.obterParaVinculo(req.organizacao_id, idOperadorSghr);
      if (!row) {
        await t.rollback();
        return res.status(422).json({
          erro: "Operador selecionado do RH não foi encontrado na integração SGHR.",
        });
      }
      operadorNome = String(row.nome_completo || "").slice(0, 100);
      operadorSghrId = row.sghr_id;
    }
    const [imp, criado] = await Impressao.findOrCreate({
      where: { ordem_producao_id: ordem.id, organizacao_id: req.organizacao_id },
      defaults: {
        organizacao_id: req.organizacao_id,
        ordem_producao_id: ordem.id,
        maquina: maquinaNome,
        operador: operadorNome,
        operador_sghr_id: operadorSghrId,
        data_inicio: dataInicio,
        usuario_id: req.usuario.id,
      },
      transaction: t,
    });
    if (!criado) {
      const dadosImp = {
        maquina: maquinaNome,
        operador: operadorNome || String(imp.operador || ""),
        data_inicio: dataInicio || imp.data_inicio,
      };
      if (b.operador_sghr_id !== undefined || b.operador !== undefined) {
        dadosImp.operador_sghr_id = operadorSghrId;
      }
      await imp.update(dadosImp, { transaction: t });
    }
    await ordem.update({ estado: "em_producao", impressao_ok: true }, { transaction: t });
    await t.commit();
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao libertar para a máquina:", e);
    return res.status(500).json({ erro: "Erro ao libertar para a máquina" });
  }
};

exports.atualizarOrdem = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    const b = req.body || {};
    const dados = {};
    const estadoAnterior = ordem.estado;
    const estado = ESTADOS_ORDEM.includes(b.estado) ? b.estado : ESTADOS_ORDEM.includes(b.status) ? b.status : null;
    if (estado) dados.estado = estado;
    if (estado === "entregue") dados.entrega_ok = true;
    if (b.produto != null) dados.produto = b.produto;
    if (b.quantidade != null) dados.quantidade = parseInt(String(b.quantidade).replace(/\D/g, ""), 10) || 0;
    if (b.data_entrega != null) dados.data_entrega = b.data_entrega;
    if (b.dataEntrega != null) dados.data_entrega = b.dataEntrega;
    if (b.progresso != null) dados.progresso = b.progresso;
    if (b.observacoes != null) dados.observacoes = b.observacoes;
    if (
      estado &&
      estado !== estadoAnterior &&
      ["em_producao", "finalizado", "entregue"].includes(estado) &&
      !(await podeAvancar(ordem.id, req.organizacao_id, t))
    ) {
      await t.rollback();
      return res.status(422).json({
        erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça a saída dos materiais antes de avançar a produção.",
      });
    }
    await ordem.update(dados, { transaction: t });
    if (estado && (estado === "finalizado" || estado === "entregue") && !["finalizado", "entregue"].includes(estadoAnterior)) {
      await estoqueService.baixarReservas({
        organizacaoId: req.organizacao_id,
        ordemProducaoId: ordem.id,
        transaction: t,
      });
    }
    await t.commit();
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao atualizar ordem:", e);
    return res.status(500).json({ erro: "Erro ao atualizar ordem" });
  }
};

exports.finalizarProducao = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    if (ordem.estado === "finalizado" || ordem.estado === "entregue") {
      await t.rollback();
      const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
      return res.json(completa);
    }
    // Uma OP só é dada como final com todos os processos realmente concluídos.
    // Esta rota serve para fechar a OP depois de a qualidade estar aprovada
    // (a finalização automática também ocorre em salvarQualidade).
    const pendentes = [];
    if (!ordem.pre_impressao_ok) pendentes.push("pré-impressão");
    if (!ordem.impressao_ok) pendentes.push("impressão");
    if (!ordem.acabamento_ok) pendentes.push("acabamento");
    if (!ordem.qualidade_ok) pendentes.push("qualidade");
    if (pendentes.length) {
      await t.rollback();
      return res.status(422).json({
        erro: `Ainda não é possível finalizar: processo(s) por concluir — ${pendentes.join(", ")}. A OP passa a Finalizada automaticamente quando a qualidade for aprovada.`,
      });
    }
    if (!(await podeAvancar(ordem.id, req.organizacao_id, t))) {
      await t.rollback();
      return res.status(422).json({
        erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça primeiro a saída dos materiais antes de finalizar.",
      });
    }
    await estoqueService.baixarReservas({
      organizacaoId: req.organizacao_id,
      ordemProducaoId: ordem.id,
      transaction: t,
      motivo: "Baixa automática — produção finalizada",
    });
    await ordem.update({ estado: "finalizado", progresso: 100 }, { transaction: t });
    await t.commit();
    await registarProcesso(ordem.id, req.organizacao_id, "qualidade", {
      resultado: "aprovado",
      observacoes: "Produção finalizada diretamente",
    });
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao finalizar produção:", e);
    return res.status(500).json({ erro: "Erro ao finalizar produção" });
  }
};

exports.reabrirOrdem = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    if (!opFechada(ordem)) {
      await t.rollback();
      return res.status(422).json({ erro: "Apenas ordens finalizadas ou entregues podem ser reabertas" });
    }
    const motivo = String((req.body || {}).motivo || "").trim();
    if (!motivo) {
      await t.rollback();
      return res.status(422).json({ erro: "Indique o motivo da reabertura para ficar registado no histórico" });
    }
    const estadoAnterior = ordem.estado;
    const reabertaPor = req.usuario?.nome || req.usuario?.email || null;
    await ordem.update(
      {
        estado: "em_producao",
        entrega_ok: false,
        reaberta_por: reabertaPor,
        data_reabertura: new Date(),
        motivo_reabertura: motivo,
      },
      { transaction: t }
    );
    await t.commit();
    await registarProcesso(ordem.id, req.organizacao_id, "reabertura", {
      resultado: "reaberta",
      estado_anterior: estadoAnterior,
      estado_atual: "em_producao",
      motivo,
      reaberta_por: reabertaPor,
    });
    notificacoesService.criar({
      organizacaoId: req.organizacao_id,
      tipo: "producao",
      nivel: "warning",
      icone: "replay",
      titulo: `OP reaberta — ${ordem.numero || ordem.id}`,
      descricao: `A ordem voltou de "${estadoAnterior === "entregue" ? "entregue" : "finalizado"}" para produção. Motivo: ${motivo}`,
      link: "/producao",
      usuarioId: req.usuario.id,
    });
    const completa = await OrdemProducao.findByPk(ordem.id, { include: includeOrdem() });
    return res.json(completa);
  } catch (e) {
    await t.rollback();
    console.error("Erro ao reabrir ordem:", e);
    return res.status(500).json({ erro: "Erro ao reabrir ordem" });
  }
};

exports.removerOrdem = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const ordem = await OrdemProducao.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      transaction: t,
    });
    if (!ordem) {
      await t.rollback();
      return res.status(404).json({ erro: "Ordem não encontrada" });
    }
    await estoqueService.cancelarReservas({
      organizacaoId: req.organizacao_id,
      ordemProducaoId: ordem.id,
      transaction: t,
    });
    await ordem.update({ deleted: 1, deletedAt: new Date() }, { transaction: t });
    await t.commit();
    return res.json({ mensagem: "Ordem removida com sucesso" });
  } catch (e) {
    await t.rollback();
    console.error("Erro ao remover ordem:", e);
    return res.status(500).json({ erro: "Erro ao remover ordem" });
  }
};

exports.salvarPreImpressao = async (req, res) => {
  try {
    const { ordem_producao_id } = req.params;
    const ordem = await ordemDaOrganizacao(ordem_producao_id, req.organizacao_id);
    if (!ordem) {
      return res.status(404).json({ erro: "Ordem de produção não encontrada" });
    }
    const [pre, criado] = await PreImpressao.findOrCreate({
      where: { ordem_producao_id, organizacao_id: req.organizacao_id },
      defaults: { organizacao_id: req.organizacao_id, ordem_producao_id },
    });
    const dados = {};
    Object.entries(MAPA_PRE).forEach(([chave, campo]) => {
      if (req.body[chave] !== undefined && req.body[chave] !== null) {
        if (campo === "responsavel" || campo === "observacoes") dados[campo] = String(req.body[chave]);
        else dados[campo] = paraBooleano(req.body[chave]);
      }
    });
    if (req.body.responsavel_sghr_id !== undefined) {
      const idSghr = String(req.body.responsavel_sghr_id || "").trim();
      if (idSghr) {
        const row = await sghr.obterParaVinculo(req.organizacao_id, idSghr);
        if (!row) {
          return res.status(422).json({
            erro: "Responsável selecionado do RH não foi encontrado na integração SGHR.",
          });
        }
        dados.responsavel = String(row.nome_completo || "").slice(0, 100);
        dados.responsavel_sghr_id = row.sghr_id;
      } else {
        dados.responsavel_sghr_id = null;
      }
    } else if (req.body.responsavel !== undefined) {
      dados.responsavel_sghr_id = null;
    }
    if (Object.keys(dados).length) await pre.update(dados);
    const campos = ["arquivo", "tamanho", "cmyk", "fontes", "imagens", "revisao", "aprovacao"];
    const total = campos.length;
    const ok = campos.filter((c) => pre[c]).length;
    pre.resultado = ok === total ? "aprovado" : ok === 0 ? "pendente" : "reprovado";
    await pre.save();
    const op = ordem;
    if (op) {
      if (ok === total) {
        if (!(await podeAvancar(op.id, req.organizacao_id))) {
          return res.status(422).json({
            erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça a saída dos materiais antes de iniciar a produção.",
          });
        }
        await op.update({
          pre_impressao_ok: true,
          estado: op.estado === "aguardando" ? "em_producao" : op.estado,
        });
      } else {
        await op.update({ pre_impressao_ok: false });
      }
      await registarProcesso(ordem_producao_id, req.organizacao_id, "pre_impressao", {
        resultado: pre.resultado,
        responsavel: pre.responsavel || null,
        responsavel_sghr_id: pre.responsavel_sghr_id || null,
        observacoes: pre.observacoes || null,
      });
    }
    return res.json(pre);
  } catch (e) {
    console.error("Erro ao salvar pré-impressão:", e);
    return res.status(500).json({ erro: "Erro ao salvar pré-impressão" });
  }
};

exports.salvarImpressao = async (req, res) => {
  try {
    const { ordem_producao_id } = req.params;
    const ordem = await ordemDaOrganizacao(ordem_producao_id, req.organizacao_id);
    if (!ordem) {
      return res.status(404).json({ erro: "Ordem de produção não encontrada" });
    }
    if (!(await podeAvancar(ordem_producao_id, req.organizacao_id))) {
      return res.status(422).json({
        erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça a saída dos materiais antes de registar a impressão.",
      });
    }
    const opId = Number(ordem_producao_id);

    // Registo multi-máquina: cada entrada é uma máquina com o seu colaborador
    // e o seu tempo de trabalho. Substitui o plano anterior da OP.
    if (Array.isArray(req.body.registos)) {
      const idsSghr = req.body.registos
        .map((r) => (r && (r.operador_sghr_id || r.operadorSghrId)) || "")
        .map((v) => String(v).trim())
        .filter(Boolean);
      const mapaOperadores = await sghr.obterVariosParaVinculo(req.organizacao_id, idsSghr);
      for (const id of idsSghr) {
        if (!mapaOperadores.has(id)) {
          return res.status(422).json({
            erro: "Operador selecionado do RH não foi encontrado na integração SGHR. Sincronize novamente ou escreva o nome manualmente.",
          });
        }
      }
      const registos = req.body.registos
        .filter((r) => r && String(r.maquina || "").trim())
        .map((r) => {
          const produzida = parseInt(r.quantidadeProduzida ?? r.quantidade_produzida, 10) || 0;
          const rejeitada = parseInt(r.quantidadeRejeitada ?? r.quantidade_rejeitada, 10) || 0;
          const total = produzida + rejeitada;
          const idSghr = String(r.operador_sghr_id || r.operadorSghrId || "").trim();
          const colabSghr = idSghr ? mapaOperadores.get(idSghr) : null;
          return {
            organizacao_id: req.organizacao_id,
            ordem_producao_id: opId,
            maquina: String(r.maquina || "").trim(),
            operador: colabSghr ? String(colabSghr.nome_completo || "").slice(0, 100) : String(r.operador || "").trim(),
            operador_sghr_id: colabSghr ? colabSghr.sghr_id : null,
            data_inicio: String(r.horaInicio || r.data_inicio || "").trim() || null,
            data_fim: String(r.horaFim || r.data_fim || "").trim() || null,
            tempo_estimado: String(r.tempoEstimado || r.tempo_estimado || "").trim() || null,
            quantidade_produzida: produzida,
            quantidade_rejeitada: rejeitada,
            taxa_rejeicao: total > 0 ? Number(((rejeitada / total) * 100).toFixed(2)) : 0,
            observacoes: r.observacoes || null,
            usuario_id: req.usuario.id,
          };
        });
      if (!registos.length) {
        return res.status(422).json({ erro: "Selecione pelo menos uma máquina para a impressão" });
      }
      await Impressao.update(
        { deleted: 1, deletedAt: new Date() },
        { where: { ordem_producao_id: opId, organizacao_id: req.organizacao_id } }
      );
      const criados = await Impressao.bulkCreate(registos);
      await OrdemProducao.update(
        { impressao_ok: true },
        { where: { id: opId, organizacao_id: req.organizacao_id } }
      );
      for (const imp of criados) {
        await registarProcesso(opId, req.organizacao_id, "impressao", {
          maquina: imp.maquina || null,
          operador: imp.operador || null,
          operador_sghr_id: imp.operador_sghr_id || null,
          data_inicio: imp.data_inicio || null,
          data_fim: imp.data_fim || null,
          tempo_estimado: imp.tempo_estimado || null,
          quantidade_produzida: imp.quantidade_produzida ?? 0,
          quantidade_rejeitada: imp.quantidade_rejeitada ?? 0,
          taxa_rejeicao: imp.taxa_rejeicao ?? 0,
          observacoes: imp.observacoes || null,
        });
      }
      return res.json(criados);
    }

    const dados = {};
    Object.entries(MAPA_IMP).forEach(([chave, campo]) => {
      const v = req.body[chave];
      if (v !== undefined && v !== null) {
        if ((campo === "data_inicio" || campo === "data_fim" || campo === "maquina" || campo === "operador") && String(v).trim() === "") return;
        dados[campo] = v;
      }
    });
    const idOperadorLegado = req.body.operador_sghr_id ?? req.body.operadorSghrId;
    if (idOperadorLegado !== undefined) {
      const idLimpo = String(idOperadorLegado || "").trim();
      if (idLimpo) {
        const row = await sghr.obterParaVinculo(req.organizacao_id, idLimpo);
        if (!row) {
          return res.status(422).json({
            erro: "Operador selecionado do RH não foi encontrado na integração SGHR.",
          });
        }
        dados.operador = String(row.nome_completo || "").slice(0, 100);
        dados.operador_sghr_id = row.sghr_id;
      } else {
        dados.operador_sghr_id = null;
      }
    } else if (req.body.operador !== undefined) {
      dados.operador_sghr_id = null;
    }
    if (dados.quantidade_produzida !== undefined) dados.quantidade_produzida = parseInt(dados.quantidade_produzida, 10) || 0;
    if (dados.quantidade_rejeitada !== undefined) dados.quantidade_rejeitada = parseInt(dados.quantidade_rejeitada, 10) || 0;
    const produzida = dados.quantidade_produzida !== undefined ? dados.quantidade_produzida : 0;
    const rejeitada = dados.quantidade_rejeitada !== undefined ? dados.quantidade_rejeitada : 0;
    const total = produzida + rejeitada;
    dados.taxa_rejeicao = total > 0 ? Number(((rejeitada / total) * 100).toFixed(2)) : 0;
    dados.organizacao_id = req.organizacao_id;
    dados.ordem_producao_id = ordem_producao_id;
    const [imp, criado] = await Impressao.findOrCreate({
      where: { ordem_producao_id, organizacao_id: req.organizacao_id },
      defaults: dados,
    });
    if (!criado) await imp.update(dados);
    await OrdemProducao.update(
      { impressao_ok: true },
      { where: { id: ordem_producao_id, organizacao_id: req.organizacao_id } }
    );
    await registarProcesso(ordem_producao_id, req.organizacao_id, "impressao", {
      maquina: imp.maquina || null,
      operador: imp.operador || null,
      operador_sghr_id: imp.operador_sghr_id || null,
      data_inicio: imp.data_inicio || null,
      data_fim: imp.data_fim || null,
      tempo_estimado: imp.tempo_estimado || null,
      quantidade_produzida: imp.quantidade_produzida ?? 0,
      quantidade_rejeitada: imp.quantidade_rejeitada ?? 0,
      taxa_rejeicao: imp.taxa_rejeicao ?? 0,
      observacoes: imp.observacoes || null,
    });
    return res.json(imp);
  } catch (e) {
    console.error("Erro ao salvar impressão:", e);
    return res.status(500).json({ erro: "Erro ao salvar impressão" });
  }
};

exports.salvarAcabamento = async (req, res) => {
  try {
    const { ordem_producao_id } = req.params;
    const ordem = await ordemDaOrganizacao(ordem_producao_id, req.organizacao_id);
    if (!ordem) {
      return res.status(404).json({ erro: "Ordem de produção não encontrada" });
    }
    const body = req.body || {};
    const idsSghr = [
      ...(Array.isArray(body.maquinas)
        ? body.maquinas.map((m) => (m && (m.operador_sghr_id || m.operadorSghrId)) || "")
        : []),
      body.operador_sghr_id || body.operadorSghrId || "",
    ]
      .map((v) => String(v).trim())
      .filter(Boolean);
    const mapaOperadores = await sghr.obterVariosParaVinculo(req.organizacao_id, idsSghr);
    for (const id of idsSghr) {
      if (!mapaOperadores.has(id)) {
        return res.status(422).json({
          erro: "Operador selecionado do RH não foi encontrado na integração SGHR. Sincronize novamente ou escreva o nome manualmente.",
        });
      }
    }
    const operadorDe = (m) => {
      const id = String((m && (m.operador_sghr_id || m.operadorSghrId)) || "").trim();
      const colab = id ? mapaOperadores.get(id) : null;
      return {
        operador: colab ? String(colab.nome_completo || "").slice(0, 100) : String(m?.operador || "").trim() || null,
        operador_sghr_id: colab ? colab.sghr_id : null,
      };
    };
    // Várias máquinas por OP: cada uma com o seu colaborador e tempo de
    // trabalho. Sem `maquinas`, mantém-se o caminho antigo (body.maquina).
    const maquinas = Array.isArray(body.maquinas)
      ? body.maquinas
          .filter((m) => m && String(m.maquina || "").trim())
          .map((m) => ({
            maquina: String(m.maquina || "").trim(),
            ...operadorDe(m),
            tempo_estimado: String(m.tempoEstimado || m.tempo_estimado || "").trim() || null,
            erros: m.erros != null ? Number(m.erros) || 0 : null,
            perdas: m.perdas != null ? Number(m.perdas) || 0 : null,
          }))
      : [];
    const metaOperador = operadorDe({
      operador: body.operador,
      operador_sghr_id: body.operador_sghr_id,
      operadorSghrId: body.operadorSghrId,
    });
    const meta = {
      maquina: body.maquina || null,
      operador: metaOperador.operador,
      operador_sghr_id: metaOperador.operador_sghr_id,
      tempo_estimado: body.tempoEstimado || body.tempo_estimado || null,
      erros: body.erros != null ? Number(body.erros) || 0 : null,
      perdas: body.perdas != null ? Number(body.perdas) || 0 : null,
      observacoes: body.observacoes || null,
    };
    let servicos = null;
    if (Array.isArray(body.servicos)) {
      servicos = body.servicos;
    } else if (body && typeof body === "object") {
      servicos = Object.entries(body)
        .filter(([k]) => k !== "entrega" && k !== "responsavel" && k !== "observacoes" && k !== "maquina" && k !== "operador" && k !== "operador_sghr_id" && k !== "operadorSghrId" && k !== "tempoEstimado" && k !== "tempo_estimado" && k !== "erros" && k !== "perdas" && k !== "maquinas")
        .map(([servico, estado]) => ({ servico, estado: estado || "pendente" }));
    }
    if (servicos && servicos.length) {
      // Confirma o pedido ANTES de gravar: se a OP estiver bloqueada por
      // material, não se apaga o acabamento anterior para nada.
      const entradaConcluida = servicos.every((s) => (s.estado || "pendente") === "concluido");
      if (entradaConcluida && !(await podeAvancar(ordem_producao_id, req.organizacao_id))) {
        return res.status(422).json({
          erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça a saída dos materiais antes de concluir o acabamento.",
        });
      }
      await Acabamento.update({ deleted: 1, deletedAt: new Date() }, { where: { ordem_producao_id, organizacao_id: req.organizacao_id } });
      // Sem máquinas indicadas, grava-se com metadados vazios (máquina é
      // opcional no acabamento) — o estado de cada serviço continua válido.
      const alvos = maquinas.length
        ? maquinas
        : [{
            maquina: meta.maquina,
            operador: meta.operador,
            operador_sghr_id: meta.operador_sghr_id,
            tempo_estimado: meta.tempo_estimado,
            erros: meta.erros,
            perdas: meta.perdas,
          }];
      const items = [];
      for (const s of servicos) {
        for (const m of alvos) {
          items.push({
            organizacao_id: req.organizacao_id,
            ordem_producao_id: parseInt(ordem_producao_id, 10),
            servico: s.servico,
            estado: s.estado || "pendente",
            maquina: m.maquina || null,
            operador: m.operador || null,
            operador_sghr_id: m.operador_sghr_id || null,
            tempo_estimado: m.tempo_estimado || null,
            erros: m.erros != null ? m.erros : null,
            perdas: m.perdas != null ? m.perdas : null,
            observacoes: body.observacoes || meta.observacoes || null,
            usuario_id: req.usuario.id,
          });
        }
      }
      const criados = await Acabamento.bulkCreate(items);
      // Aqui vale o que ficou gravado, não o que foi pedido.
      const todosConcluidos = criados.length > 0 && criados.every((c) => c.estado === "concluido");
      await OrdemProducao.update(
        { acabamento_ok: todosConcluidos },
        { where: { id: ordem_producao_id, organizacao_id: req.organizacao_id } }
      );
      const servicosEstado = Object.fromEntries(servicos.map((s) => [s.servico, s.estado || "pendente"]));
      for (const m of alvos) {
        await registarProcesso(ordem_producao_id, req.organizacao_id, "acabamento", {
          maquina: m.maquina || null,
          operador: m.operador || null,
          operador_sghr_id: m.operador_sghr_id || null,
          tempo_estimado: m.tempo_estimado || null,
          erros: m.erros,
          perdas: m.perdas,
          observacoes: body.observacoes || meta.observacoes || null,
          servicos: servicosEstado,
        });
      }
      return res.json(criados);
    }
    return res.json([]);
  } catch (e) {
    console.error("Erro ao salvar acabamento:", e);
    return res.status(500).json({ erro: "Erro ao salvar acabamento" });
  }
};

exports.salvarQualidade = async (req, res) => {
  try {
    const { ordem_producao_id } = req.params;
    const ordem = await ordemDaOrganizacao(ordem_producao_id, req.organizacao_id);
    if (!ordem) {
      return res.status(404).json({ erro: "Ordem de produção não encontrada" });
    }
    const campos = ["cor", "corte", "quantidade", "acabamento", "embalagem"];
    const dados = {};
    campos.forEach((c) => {
      const v = req.body[c];
      dados[c] = ["aprovado", "reprovado", "pendente"].includes(v) ? v : "pendente";
    });
    if (req.body.observacoes != null) dados.observacoes = req.body.observacoes;
    const [qual, criado] = await Qualidade.findOrCreate({
      where: { ordem_producao_id, organizacao_id: req.organizacao_id },
      defaults: { ...dados, organizacao_id: req.organizacao_id, ordem_producao_id },
    });
    if (!criado) await qual.update(dados);
    const total = campos.length;
    const ok = campos.filter((c) => qual[c] === "aprovado").length;
    qual.resultado = ok === total ? "aprovado" : ok === 0 ? "pendente" : "reprovado";
    await qual.save();
    const op = ordem;
    if (op) {
      if (ok === total) {
        if (!(await podeAvancar(op.id, req.organizacao_id))) {
          return res.status(422).json({
            erro: "Os materiais desta OP ainda não foram libertados pelo estoque. Faça a saída dos materiais antes de concluir.",
          });
        }
        await op.update({
          qualidade_ok: true,
          estado: ["aguardando", "em_producao"].includes(op.estado) ? "finalizado" : op.estado,
        });
      } else {
        await op.update({ qualidade_ok: false });
      }
      await registarProcesso(ordem_producao_id, req.organizacao_id, "qualidade", {
        resultado: qual.resultado,
        cor: qual.cor,
        corte: qual.corte,
        quantidade: qual.quantidade,
        acabamento: qual.acabamento,
        embalagem: qual.embalagem,
        observacoes: qual.observacoes || null,
      });
    }
    return res.json(qual);
  } catch (e) {
    console.error("Erro ao salvar qualidade:", e);
    return res.status(500).json({ erro: "Erro ao salvar qualidade" });
  }
};
