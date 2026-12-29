const { TesourariaMovimento, TesourariaAnexo, ContaBancaria, Cliente, Faturacao, Usuario } = require("../models");
const { Op, fn, col, literal } = require("sequelize");
const { gerarExcel } = require("../services/tesourariaExcel");
const auditoria = require("../services/auditoria");
const limiteDivida = require("../services/limiteDivida");
const notificacoes = require("../services/notificacoes");

const ESTADOS = ["pendente", "confirmado", "cancelado", "anulado"];
const TIPOS = ["entrada", "saida", "transferencia"];

// As contas bancárias nunca podem ser obtidas apenas pelo id: o id é enviado
// pelo cliente e podia pertencer a outra empresa. Toda a movimentação de saldo
// passa por aqui, com o filtro de organização incluído.
async function contaDaOrganizacao(id, organizacaoId) {
  if (id == null || id === "") return null;
  return ContaBancaria.findOne({ where: { id, organizacao_id: organizacaoId } });
}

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

function normalizarCategoria(tipo, valor) {
  const texto = String(valor || "").trim().slice(0, 100);
  if (!texto) {
    return tipo === "entrada" ? "venda" : tipo === "saida" ? "despesa" : "transferencia_interna";
  }
  // “Comissão” escrita à mão continua a ser contabilizada como comissão.
  const canonica = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (canonica === "comissao") return "comissao";
  return texto;
}

function resolverClienteId(body) {
  if (body.cliente_id) return body.cliente_id;
  return null;
}

exports.listar = async (req, res) => {
  try {
    const { tipo, categoria, estado, conta_id, data_inicio, data_fim, cliente_id } = req.query;
    const where = { organizacao_id: req.organizacao_id, deleted: false };
    if (tipo) where.tipo = tipo;
    if (categoria) where.categoria = categoria;
    if (estado) where.estado = estado;
    if (conta_id) where.conta_bancaria_id = conta_id;
    if (cliente_id) where.cliente_id = cliente_id;
    if (data_inicio || data_fim) {
      where.data_movimento = {};
      if (data_inicio) where.data_movimento[Op.gte] = data_inicio;
      if (data_fim) where.data_movimento[Op.lte] = data_fim;
    }
    const movimentos = await TesourariaMovimento.findAll({
      where,
      include: [
        { model: ContaBancaria, as: "conta", attributes: ["id", "banco_nome", "numero_conta", "tipo_conta"], required: false },
        { model: ContaBancaria, as: "contaDestino", attributes: ["id", "banco_nome", "numero_conta", "tipo_conta"], required: false },
        { model: Cliente, as: "cliente", attributes: ["id", "nome", "empresa"], required: false },
        { model: Faturacao, as: "fatura", attributes: ["id", "numero", "total"], required: false },
        { model: Usuario, as: "usuario", attributes: ["id", "nome"], required: false },
        { model: TesourariaAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } },
      ],
      order: [["data_movimento", "DESC"], ["createdAt", "DESC"]],
    });
    return res.json(movimentos);
  } catch (e) {
    console.error("Erro ao listar movimentos:", e);
    return res.status(500).json({ erro: "Erro ao listar movimentos de tesouraria" });
  }
};

// Painel de alertas: parâmetros globais de crédito e dívidas por cliente,
// com juro sobre atraso e desconto disponível por pagamento antecipado.
exports.alertasDividas = async (req, res) => {
  try {
    const info = await limiteDivida.obterAlertas(req.organizacao_id);
    return res.json(info);
  } catch (e) {
    console.error("Erro ao calcular alertas de dívidas:", e);
    return res.status(500).json({ erro: "Erro ao carregar alertas de dívidas" });
  }
};

// A Administração desbloqueia o crédito de um cliente que ultrapassou o limite,
// permitindo novos orçamentos sem o cliente terminar de pagar as dívidas.
exports.desbloquearCredito = async (req, res) => {
  try {
    if (req.usuario?.perfil !== "admin") {
      return res.status(403).json({ erro: "Apenas o administrador pode desbloquear o crédito." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    await cliente.update({
      credito_desbloqueado: true,
      credito_desbloqueado_por: req.usuario?.nome || null,
      credito_desbloqueado_em: new Date(),
    });
    auditoria.registrar({
      req,
      acao: "tesouraria.desbloquear_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { nome: cliente.nome || cliente.empresa || null },
    });
    return res.json({ mensagem: "Crédito desbloqueado para o cliente.", credito_desbloqueado: true });
  } catch (e) {
    console.error("Erro ao desbloquear crédito:", e);
    return res.status(500).json({ erro: "Erro ao desbloquear crédito" });
  }
};

// Volta a aplicar o bloqueio ao cliente (remove o desbloqueio concedido).
exports.bloquearCredito = async (req, res) => {
  try {
    if (req.usuario?.perfil !== "admin") {
      return res.status(403).json({ erro: "Apenas o administrador pode bloquear o crédito." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    await cliente.update({
      credito_desbloqueado: false,
      credito_desbloqueado_por: null,
      credito_desbloqueado_em: null,
    });
    auditoria.registrar({
      req,
      acao: "tesouraria.bloquear_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { nome: cliente.nome || cliente.empresa || null },
    });
    return res.json({ mensagem: "Bloqueio de crédito reposto para o cliente.", credito_desbloqueado: false });
  } catch (e) {
    console.error("Erro ao bloquear crédito:", e);
    return res.status(500).json({ erro: "Erro ao bloquear crédito" });
  }
};

// O utilizador do Comercial pede autorização à Administração para orçamentar um
// cliente bloqueado, indicando o motivo. Fica "pendente" até a decisão do admin.
exports.pedirDesbloqueio = async (req, res) => {
  try {
    const motivo = String(req.body?.motivo || "").trim();
    if (!motivo) {
      return res.status(422).json({ erro: "Indique o motivo do pedido de autorização." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    if (cliente.credito_desbloqueado) {
      return res.status(422).json({ erro: "O crédito deste cliente já está desbloqueado." });
    }
    if (cliente.credito_pedido_estado === "pendente") {
      return res.status(409).json({ erro: "Já existe um pedido pendente para este cliente." });
    }
    await cliente.update({
      credito_pedido_estado: "pendente",
      credito_pedido_motivo: motivo,
      credito_pedido_por: req.usuario?.nome || null,
      credito_pedido_em: new Date(),
      credito_pedido_decidido_por: null,
      credito_pedido_decidido_em: null,
    });
    auditoria.registrar({
      req,
      acao: "tesouraria.pedir_desbloqueio_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { motivo },
    });

    // A campainha da Administração mostra o pedido com o motivo, para que a
    // decisão (autorizar/rejeitar) seja tomada na aba Dívidas da Tesouraria.
    const nomeCliente = cliente.nome || cliente.empresa || `Cliente #${cliente.id}`;
    const descricao = `Motivo: ${motivo} Solicitado por ${req.usuario?.nome || "utilizador do Comercial"}.`;
    const admins = await Usuario.findAll({
      where: { organizacao_id: req.organizacao_id, perfil: "admin", ativo: true },
      attributes: ["id"],
    });
    // Se a organização ainda não tiver administrador ativo, a notificação fica
    // visível a toda a organização para não perder o pedido.
    const alvos = admins.length ? admins.map((a) => a.id) : [null];
    await Promise.all(alvos.map((usuarioId) => notificacoes.criar({
      organizacaoId: req.organizacao_id,
      tipo: "comercial",
      nivel: "warning",
      icone: "lock",
      titulo: `Pedido de crédito: ${nomeCliente}`,
      descricao,
      link: "/tesouraria?tab=dividas",
      usuarioId,
    })));

    return res.status(201).json({
      mensagem: "Pedido de autorização enviado à Administração.",
      credito_pedido_estado: "pendente",
    });
  } catch (e) {
    console.error("Erro ao pedir desbloqueio de crédito:", e);
    return res.status(500).json({ erro: "Erro ao registar o pedido de autorização" });
  }
};

// A Administração aprova o pedido: o cliente fica desbloqueado e o Comercial
// pode orçamentá-lo sem pagar as dívidas.
exports.aprovarDesbloqueio = async (req, res) => {
  try {
    if (req.usuario?.perfil !== "admin") {
      return res.status(403).json({ erro: "Apenas o administrador pode autorizar o desbloqueio." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    // O admin pode autorizar directamente a partir do orçamento, indicando o
    // motivo. O motivo do pedido anterior mantém-se quando não é enviado.
    const motivo = String(req.body?.motivo || "").trim();
    await cliente.update({
      credito_desbloqueado: true,
      credito_desbloqueado_por: req.usuario?.nome || null,
      credito_desbloqueado_em: new Date(),
      credito_pedido_estado: "aprovado",
      credito_pedido_decidido_por: req.usuario?.nome || null,
      credito_pedido_decidido_em: new Date(),
      ...(motivo ? { credito_pedido_motivo: motivo } : {}),
    });
    auditoria.registrar({
      req,
      acao: "tesouraria.aprovar_desbloqueio_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { motivo: cliente.credito_pedido_motivo || null },
    });

    // Avisa o Comercial que pediu a autorização para que possa orçamentar o
    // cliente. Sem isto, o pedido ficava aprovado mas ninguém era avisado.
    const nomeCliente = cliente.nome || cliente.empresa || `Cliente #${cliente.id}`;
    const solicitante = cliente.credito_pedido_por;
    if (solicitante) {
      const usuarios = await Usuario.findAll({
        where: { organizacao_id: req.organizacao_id, nome: solicitante, ativo: true },
        attributes: ["id"],
      });
      const alvos = usuarios.length ? usuarios.map((u) => u.id) : [null];
      await Promise.all(alvos.map((usuarioId) => notificacoes.criar({
        organizacaoId: req.organizacao_id,
        tipo: "comercial",
        nivel: "success",
        icone: "check_circle",
        titulo: `Crédito autorizado: ${nomeCliente}`,
        descricao: `A Administração autorizou o orçamento para ${nomeCliente}. Já pode orçamentar este cliente.`,
        link: "/orcamentos/novo",
        usuarioId,
      })));
    }

    return res.json({
      mensagem: "Pedido autorizado. O cliente pode voltar a ser orçamentado.",
      credito_pedido_estado: "aprovado",
      credito_desbloqueado: true,
    });
  } catch (e) {
    console.error("Erro ao autorizar desbloqueio de crédito:", e);
    return res.status(500).json({ erro: "Erro ao autorizar o pedido" });
  }
};

// A Administração rejeita o pedido: o cliente continua bloqueado.
exports.rejeitarDesbloqueio = async (req, res) => {
  try {
    if (req.usuario?.perfil !== "admin") {
      return res.status(403).json({ erro: "Apenas o administrador pode decidir o pedido." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    await cliente.update({
      // Rejeitar garante o bloqueio: sem isto, uma autorização anterior deixava
      // o cliente desbloqueado contra a decisão da Administração.
      credito_desbloqueado: false,
      credito_desbloqueado_por: null,
      credito_desbloqueado_em: null,
      credito_pedido_estado: "rejeitado",
      credito_pedido_decidido_por: req.usuario?.nome || null,
      credito_pedido_decidido_em: new Date(),
    });
    auditoria.registrar({
      req,
      acao: "tesouraria.rejeitar_desbloqueio_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { motivo: cliente.credito_pedido_motivo || null },
    });

    // Avisa o Comercial que o pedido foi rejeitado, para não ficar à espera.
    const nomeClienteR = cliente.nome || cliente.empresa || `Cliente #${cliente.id}`;
    const solicitanteR = cliente.credito_pedido_por;
    if (solicitanteR) {
      const usuariosR = await Usuario.findAll({
        where: { organizacao_id: req.organizacao_id, nome: solicitanteR, ativo: true },
        attributes: ["id"],
      });
      const alvosR = usuariosR.length ? usuariosR.map((u) => u.id) : [null];
      await Promise.all(alvosR.map((usuarioId) => notificacoes.criar({
        organizacaoId: req.organizacao_id,
        tipo: "comercial",
        nivel: "error",
        icone: "cancel",
        titulo: `Crédito rejeitado: ${nomeClienteR}`,
        descricao: `A Administração rejeitou o pedido de orçamento para ${nomeClienteR}. O cliente mantém-se bloqueado.`,
        link: "/tesouraria?tab=dividas",
        usuarioId,
      })));
    }

    return res.json({
      mensagem: "Pedido rejeitado. O cliente mantém-se bloqueado.",
      credito_pedido_estado: "rejeitado",
      credito_desbloqueado: false,
    });
  } catch (e) {
    console.error("Erro ao rejeitar desbloqueio de crédito:", e);
    return res.status(500).json({ erro: "Erro ao rejeitar o pedido" });
  }
};

// Define o limite de crédito próprio de um cliente (0 = usa o limite global).
exports.atualizarLimiteCredito = async (req, res) => {
  try {
    if (req.usuario?.perfil !== "admin") {
      return res.status(403).json({ erro: "Apenas o administrador pode definir o limite de crédito." });
    }
    const valor = Number(req.body?.limite);
    if (!Number.isFinite(valor) || valor < 0) {
      return res.status(422).json({ erro: "Limite inválido." });
    }
    const cliente = await Cliente.findOne({
      where: { id: req.params.clienteId, organizacao_id: req.organizacao_id },
    });
    if (!cliente) return res.status(404).json({ erro: "Cliente não encontrado" });
    await cliente.update({ limite_credito: Number(valor.toFixed(2)) });
    auditoria.registrar({
      req,
      acao: "tesouraria.definir_limite_credito",
      alvoTipo: "cliente",
      alvoId: cliente.id,
      detalhe: { limite: Number(valor.toFixed(2)) },
    });
    return res.json({ mensagem: "Limite de crédito atualizado.", limite_credito: Number(valor.toFixed(2)) });
  } catch (e) {
    console.error("Erro ao atualizar limite de crédito:", e);
    return res.status(500).json({ erro: "Erro ao atualizar o limite de crédito" });
  }
};

exports.buscar = async (req, res) => {
  try {
    const movimento = await TesourariaMovimento.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [
        { model: ContaBancaria, as: "conta", required: false },
        { model: Cliente, as: "cliente", required: false },
        { model: Faturacao, as: "fatura", required: false },
        { model: Usuario, as: "usuario", attributes: ["id", "nome"], required: false },
        { model: Usuario, as: "aprovador", attributes: ["id", "nome"], required: false },
        { model: TesourariaAnexo, as: "anexos", required: false, attributes: { exclude: ["conteudo"] } },
      ],
    });
    if (!movimento) return res.status(404).json({ erro: "Movimento não encontrado" });
    return res.json(movimento);
  } catch (e) {
    console.error("Erro ao buscar movimento:", e);
    return res.status(500).json({ erro: "Erro ao buscar movimento" });
  }
};

exports.criar = async (req, res) => {
  try {
    const {
      tipo, categoria, descricao, valor, data_movimento, hora_movimento,
      referencia, referencia_tipo, referencia_id, cliente_id, fatura_id,
      conta_bancaria_id, conta_destino_id, metodo_pagamento, comprovativo,
      estado, observacoes,
    } = req.body;

    if (!tipo || !TIPOS.includes(tipo)) return res.status(400).json({ erro: "Tipo de movimento inválido" });
    const categoriaFinal = normalizarCategoria(tipo, categoria);
    if (!descricao || !String(descricao).trim()) return res.status(400).json({ erro: "Descrição é obrigatória" });
    const valorNum = parseFloat(valor);
    if (!valorNum || valorNum <= 0) return res.status(400).json({ erro: "Valor deve ser maior que zero" });

    const movimento = await TesourariaMovimento.create({
      organizacao_id: req.organizacao_id,
      usuario_id: req.usuario.id,
      tipo,
      categoria: categoriaFinal,
      descricao: String(descricao).trim(),
      valor: valorNum,
      data_movimento: data_movimento || new Date().toISOString().split("T")[0],
      hora_movimento: hora_movimento || new Date().toTimeString().split(" ")[0],
      referencia: referencia || null,
      referencia_tipo: referencia_tipo || null,
      referencia_id: referencia_id || null,
      cliente_id: resolverClienteId(req.body),
      fatura_id: fatura_id || null,
      conta_bancaria_id: conta_bancaria_id || null,
      conta_destino_id: conta_destino_id || null,
      metodo_pagamento: metodo_pagamento || null,
      comprovativo: comprovativo || null,
      estado: ESTADOS.includes(estado) ? estado : "confirmado",
      observacoes: observacoes || null,
    });

    if (conta_bancaria_id) {
      const conta = await contaDaOrganizacao(conta_bancaria_id, req.organizacao_id);
      if (!conta) {
        await movimento.destroy();
        return res.status(422).json({ erro: "Conta bancária inválida para esta empresa" });
      }
      if (movimento.estado === "confirmado") {
        const novoSaldo = tipo === "entrada"
          ? Number(conta.saldo_atual) + valorNum
          : Number(conta.saldo_atual) - valorNum;
        await conta.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
      }
    }

    if (tipo === "transferencia" && conta_destino_id) {
      const contaDest = await contaDaOrganizacao(conta_destino_id, req.organizacao_id);
      if (!contaDest) {
        await movimento.destroy();
        return res.status(422).json({ erro: "Conta de destino inválida para esta empresa" });
      }
      if (movimento.estado === "confirmado") {
        const novoSaldo = Number(contaDest.saldo_atual) + valorNum;
        await contaDest.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
      }
    }

    const completa = await TesourariaMovimento.findByPk(movimento.id, {
      include: [
        { model: ContaBancaria, as: "conta", required: false },
        { model: Cliente, as: "cliente", required: false },
        { model: Usuario, as: "usuario", attributes: ["id", "nome"], required: false },
      ],
    });
    return res.status(201).json(completa);
  } catch (e) {
    console.error("Erro ao criar movimento:", e?.message || e);
    if (e?.original) console.error("DB Error:", e.original.code, e.original.sqlMessage);
    return res.status(500).json({ erro: "Erro ao criar movimento" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const movimento = await TesourariaMovimento.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!movimento) return res.status(404).json({ erro: "Movimento não encontrado" });
    const dados = { ...req.body };
    delete dados.id;
    delete dados.organizacao_id;
    delete dados.usuario_id;
    if (dados.tipo && !TIPOS.includes(dados.tipo)) delete dados.tipo;
    if (dados.categoria !== undefined) {
      dados.categoria = normalizarCategoria(dados.tipo || movimento.tipo, dados.categoria);
    }
    if (dados.estado && !ESTADOS.includes(dados.estado)) delete dados.estado;
    await movimento.update(dados);
    const completa = await TesourariaMovimento.findByPk(movimento.id, {
      include: [
        { model: ContaBancaria, as: "conta", required: false },
        { model: Cliente, as: "cliente", required: false },
        { model: Usuario, as: "usuario", attributes: ["id", "nome"], required: false },
      ],
    });
    return res.json(completa);
  } catch (e) {
    console.error("Erro ao atualizar movimento:", e);
    return res.status(500).json({ erro: "Erro ao atualizar movimento" });
  }
};

// Anulação (estorno): o movimento confirmado é revertido no saldo das contas,
// mas o registo permanece na base de dados com estado "anulado" — nunca é apagado.
exports.anular = async (req, res) => {
  try {
    const movimento = await TesourariaMovimento.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!movimento) return res.status(404).json({ erro: "Movimento não encontrado" });
    if (movimento.estado === "anulado") {
      return res.status(422).json({ erro: "Movimento já anulado" });
    }
    const eraConfirmado = movimento.estado === "confirmado";
    if (eraConfirmado) {
      // Repor o saldo da conta de origem.
      if (movimento.conta_bancaria_id) {
        const conta = await contaDaOrganizacao(movimento.conta_bancaria_id, req.organizacao_id);
        if (conta) {
          const novoSaldo = movimento.tipo === "entrada"
            ? Number(conta.saldo_atual) - Number(movimento.valor)
            : Number(conta.saldo_atual) + Number(movimento.valor);
          await conta.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
        }
      }
      // Repor o saldo da conta destino (transferência).
      if (movimento.tipo === "transferencia" && movimento.conta_destino_id) {
        const contaDest = await contaDaOrganizacao(movimento.conta_destino_id, req.organizacao_id);
        if (contaDest) {
          const novoSaldo = Number(contaDest.saldo_atual) - Number(movimento.valor);
          await contaDest.update({ saldo_atual: Number(novoSaldo.toFixed(2)) });
        }
      }
    }
    await movimento.update({
      estado: "anulado",
      anulado_por: req.usuario?.nome || null,
      data_anulacao: new Date(),
      motivo_anulacao: req.body?.motivo ? String(req.body.motivo).trim() : null,
    });

    // Se o movimento era o pagamento de uma fatura/encomenda, reverter também
    // o valor pago e o estado da fatura (deixa de aparecer como paga).
    let faturaAtualizada = null;
    if (eraConfirmado && movimento.tipo === "entrada") {
      const faturaId = movimento.fatura_id
        || ((movimento.referencia_tipo === "fatura" || movimento.referencia_tipo === "recibo")
          ? movimento.referencia_id
          : null);
      if (faturaId) {
        const fatura = await Faturacao.findOne({
          where: { id: faturaId, organizacao_id: req.organizacao_id },
        });
        if (fatura && fatura.estado !== "cancelada") {
          const outrasEntradas = await TesourariaMovimento.findAll({
            where: {
              organizacao_id: req.organizacao_id,
              estado: "confirmado",
              tipo: "entrada",
              [Op.or]: [
                { fatura_id: fatura.id },
                { referencia_tipo: { [Op.in]: ["fatura", "recibo"] }, referencia_id: fatura.id },
              ],
            },
          });
          const totalRecebido = outrasEntradas.reduce((s, m) => s + (Number(m.valor) || 0), 0);
          const totalFatura = parseFloat(fatura.total || fatura.valor) || 0;
          const valorPago = Math.min(totalFatura, Number(totalRecebido.toFixed(2)));
          const liquidada = totalFatura > 0 && valorPago >= totalFatura - 0.005;
          const estado = liquidada ? "paga" : valorPago > 0 ? "parcial" : (fatura.estado === "em_analise" ? "em_analise" : "emitida");
          await fatura.update({
            valor_pago: valorPago,
            estado,
            data_pagamento: valorPago > 0 ? fatura.data_pagamento : null,
            metodo_pagamento: valorPago > 0 ? fatura.metodo_pagamento : null,
          });
          faturaAtualizada = {
            id: fatura.id,
            numero: fatura.numero,
            valor_pago: valorPago,
            estado,
          };
        }
      }
    }

    auditoria.registrar({
      req,
      acao: "tesouraria.anular",
      alvoTipo: "movimento",
      alvoId: movimento.id,
      detalhe: {
        tipo: movimento.tipo,
        valor: Number(movimento.valor),
        motivo: req.body?.motivo ? String(req.body.motivo).trim() : null,
        fatura: faturaAtualizada,
      },
    });
    return res.json({
      mensagem: "Movimento anulado com sucesso",
      movimento: movimento.id,
      fatura: faturaAtualizada,
    });
  } catch (e) {
    console.error("Erro ao anular movimento:", e);
    return res.status(500).json({ erro: "Erro ao anular movimento" });
  }
};

exports.resumo = async (req, res) => {
  try {
    const org = req.organizacao_id;
    const hoje = new Date();
    const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString().split("T")[0];
    const fimMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toISOString().split("T")[0];
    const inicioAno = new Date(hoje.getFullYear(), 0, 1).toISOString().split("T")[0];
    const fimAno = new Date(hoje.getFullYear(), 11, 31).toISOString().split("T")[0];

    const whereBase = { organizacao_id: org, estado: "confirmado" };

    const [entradasMes, saidasMes, entradasAno, saidasAno, totalContas, comissoesMes, emprestimosMes] = await Promise.all([
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, tipo: "entrada", data_movimento: { [Op.between]: [inicioMes, fimMes] } },
      }),
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, tipo: "saida", data_movimento: { [Op.between]: [inicioMes, fimMes] } },
      }),
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, tipo: "entrada", data_movimento: { [Op.between]: [inicioAno, fimAno] } },
      }),
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, tipo: "saida", data_movimento: { [Op.between]: [inicioAno, fimAno] } },
      }),
      ContaBancaria.sum("saldo_atual", {
        where: { organizacao_id: org, ativo: true },
      }),
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, categoria: "comissao", data_movimento: { [Op.between]: [inicioMes, fimMes] } },
      }),
      TesourariaMovimento.sum("valor", {
        where: { ...whereBase, categoria: "emprestimo", data_movimento: { [Op.between]: [inicioMes, fimMes] } },
      }),
    ]);

    const contas = await ContaBancaria.findAll({
      where: { organizacao_id: org, ativo: true },
      attributes: ["id", "banco_nome", "numero_conta", "saldo_atual", "tipo_conta", "favorita"],
    });

    const movimentosHoje = await TesourariaMovimento.count({
      where: { ...whereBase, data_movimento: hoje.toISOString().split("T")[0] },
    });

    return res.json({
      saldoTotal: Number(totalContas || 0),
      entradasMes: Number(entradasMes || 0),
      saidasMes: Number(saidasMes || 0),
      saldoMes: Number((entradasMes || 0) - (saidasMes || 0)),
      entradasAno: Number(entradasAno || 0),
      saidasAno: Number(saidasAno || 0),
      comissoesMes: Number(comissoesMes || 0),
      emprestimosMes: Number(emprestimosMes || 0),
      movimentosHoje,
      contas,
    });
  } catch (e) {
    console.error("Erro ao gerar resumo de tesouraria:", e);
    return res.status(500).json({ erro: "Erro ao gerar resumo de tesouraria" });
  }
};

// Conciliação bancária: marca ou desmarca movimentos como conciliados.
// Usado pela aba Conciliação da tesouraria para conferir com o extrato do banco.
exports.conciliar = async (req, res) => {
  try {
    const { ids, conciliado = true } = req.body || {};
    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ erro: "Indique os movimentos a conciliar" });
    }
    const agora = new Date();
    await TesourariaMovimento.update(
      { conciliado: !!conciliado, conciliado_em: conciliado ? agora : null },
      { where: { id: { [Op.in]: ids }, organizacao_id: req.organizacao_id } }
    );
    const total = await TesourariaMovimento.count({ where: { id: { [Op.in]: ids } } });
    return res.json({
      mensagem: conciliado
        ? `${total} movimento(s) conciliado(s) com sucesso`
        : `${total} movimento(s) desmarcado(s) da conciliação`,
      conciliado: !!conciliado,
      total,
    });
  } catch (e) {
    console.error("Erro ao conciliar movimentos:", e);
    return res.status(500).json({ erro: "Erro ao conciliar movimentos" });
  }
};

exports.movimentosPorConta = async (req, res) => {
  try {
    const { conta_id } = req.params;
    const { data_inicio, data_fim } = req.query;
    const where = { organizacao_id: req.organizacao_id, conta_bancaria_id: conta_id };
    if (data_inicio || data_fim) {
      where.data_movimento = {};
      if (data_inicio) where.data_movimento[Op.gte] = data_inicio;
      if (data_fim) where.data_movimento[Op.lte] = data_fim;
    }
    const movimentos = await TesourariaMovimento.findAll({
      where,
      include: [
        { model: Cliente, as: "cliente", attributes: ["id", "nome"], required: false },
        { model: Usuario, as: "usuario", attributes: ["id", "nome"], required: false },
      ],
      order: [["data_movimento", "DESC"]],
    });
    return res.json(movimentos);
  } catch (e) {
    console.error("Erro ao listar movimentos por conta:", e);
    return res.status(500).json({ erro: "Erro ao listar movimentos" });
  }
};

exports.exportar = async (req, res) => {
  try {
    const { tipo, categoria, data_inicio, data_fim, conta_id } = req.query;
    const where = { organizacao_id: req.organizacao_id, deleted: false };
    if (tipo) where.tipo = tipo;
    if (categoria) where.categoria = categoria;
    if (conta_id) where.conta_bancaria_id = conta_id;
    if (data_inicio || data_fim) {
      where.data_movimento = {};
      if (data_inicio) where.data_movimento[Op.gte] = data_inicio;
      if (data_fim) where.data_movimento[Op.lte] = data_fim;
    }
    const movimentos = await TesourariaMovimento.findAll({
      where,
      include: [
        { model: ContaBancaria, as: "conta", attributes: ["id", "banco_nome", "numero_conta"], required: false },
        { model: ContaBancaria, as: "contaDestino", attributes: ["id", "banco_nome", "numero_conta"], required: false },
        { model: Cliente, as: "cliente", attributes: ["id", "nome", "empresa"], required: false },
      ],
      order: [["data_movimento", "ASC"], ["createdAt", "ASC"]],
    });

    function fmtData(v) {
      if (!v) return "";
      const d = new Date(v + "T00:00:00");
      if (isNaN(d.getTime())) return String(v);
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }

    function fmtHora(v) {
      if (!v) return "";
      const s = String(v).split(":").slice(0, 2).join(":");
      return s;
    }

    function fmtValor(v) {
      return Number(v || 0).toFixed(2).replace(".", ",");
    }

    const capitalizar = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

    // Entrada soma, saída subtrai; transferência não altera o total global.
    function sinalDe(tipo, valor) {
      const t = String(tipo || "").toLowerCase();
      if (t === "entrada") return Number(valor || 0);
      if (t === "saida") return -Number(valor || 0);
      return 0;
    }

    // Saldo actual (todas as contas activas ou apenas a conta filtrada)
    const saldoAtual = Number((await ContaBancaria.sum("saldo_atual", {
      where: conta_id
        ? { id: conta_id, organizacao_id: req.organizacao_id }
        : { organizacao_id: req.organizacao_id, ativo: true },
    })) || 0);

    // Começamos o saldo acumulado a partir dos saldos actuais e retrocedemos.
    // Para o extracto, simplesmente percorremos os movimentos e acumulamos.
    // Melhor abordagem: usar o saldo da conta antes do período (se pedido).
    let saldoAnterior = 0;
    if (conta_id && movimentos.length) {
      // Calcular o total dos movimentos confirma dos fora do período para a mesma conta.
      const ids = movimentos.map((m) => m.id);
      const fora = await TesourariaMovimento.sum("valor", {
        where: {
          organizacao_id: req.organizacao_id,
          deleted: false,
          conta_bancaria_id: conta_id,
          estado: "confirmado",
          id: { [Op.notIn]: ids },
        },
      });
      const saldoAtualConta = await ContaBancaria.sum("saldo_atual", {
        where: { id: conta_id, organizacao_id: req.organizacao_id },
      });
      saldoAnterior = Number(saldoAtualConta || 0) - Number(fora || 0);
    } else if (!conta_id && movimentos.length) {
      // Sem filtro de conta: o saldo acumulado começa antes do período para
      // terminar exactamente no saldo actual do momento.
      const deltaExportado = movimentos.reduce(
        (s, m) => (m.estado === "confirmado" ? s + sinalDe(m.tipo, m.valor) : s),
        0
      );
      saldoAnterior = Number((saldoAtual - deltaExportado).toFixed(2));
    }

    // Exportação para Excel (.xlsx) com formatação — ?formato=xlsx
    if (String(req.query.formato || "").toLowerCase() === "xlsx") {
      const moeda = String(req.query.moeda || "KZ").toUpperCase();
      const buffer = await gerarExcel({ movimentos, conta_id, saldoAnterior, saldoAtual, moeda });
      const dataExport = new Date().toISOString().split("T")[0];
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="extrato_tesouraria_${dataExport}.xlsx"`);
      return res.send(Buffer.from(buffer));
    }

    const estilos = { entrada: "Entrada", saida: "Saída", transferencia: "Transferência" };

    const linhas = [];
    // Cabecalho principal igual ao formato bancário/extracto.
    const cabecalho = [
      "Data",
      "Hora",
      "Tipo",
      "Categoria",
      "Descrição",
      "Valor Entrada",
      "Valor Saída",
      "Saldo Acumulado",
      "Método",
      "Conta Origem",
      "Conta Destino",
      "Estado",
      "Referência",
      "Cliente",
      "Observações",
    ].join(";");

    // Para extracto por conta, começamos com o saldo anterior.
    linhas.push(cabecalho);

    let saldo = saldoAnterior;
    for (const m of movimentos) {
      const tipoLabel = estilos[m.tipo] || m.tipo;
      const isEntrada = m.tipo === "entrada";
      const isTransferencia = m.tipo === "transferencia";
      // Transferência: não afecta o saldo global (sai da origem, entra no destino).
      // Saída: reduz o saldo. Entrada: aumenta o saldo.
      const delta = isEntrada ? Number(m.valor) : isTransferencia ? 0 : -Number(m.valor);
      saldo = Number((saldo + delta).toFixed(2));
      const origem = m.conta ? `${m.conta.banco_nome || ""}${m.conta.numero_conta ? ` (${m.conta.numero_conta})` : ""}`.trim() : "";
      const destino = m.contaDestino ? `${m.contaDestino.banco_nome || ""}${m.contaDestino.numero_conta ? ` (${m.contaDestino.numero_conta})` : ""}`.trim() : "";
      const cliente = m.cliente ? (m.cliente.empresa || m.cliente.nome || "") : "";
      linhas.push([
        fmtData(m.data_movimento),
        fmtHora(m.hora_movimento),
        tipoLabel,
        capitalizar(m.categoria || ""),
        String(m.descricao || "").replace(/"/g, '""'),
        isEntrada ? fmtValor(m.valor) : "",
        isEntrada ? "" : fmtValor(m.valor),
        fmtValor(saldo),
        capitalizar(m.metodo_pagamento || ""),
        origem,
        destino,
        capitalizar(m.estado || ""),
        String(m.referencia || "").replace(/"/g, '""'),
        String(cliente).replace(/"/g, '""'),
        String(m.observacoes || "").replace(/"/g, '""'),
      ].map((c) => `"${c}"`).join(";"));
    }

    if (movimentos.length === 0) {
      linhas.push(['"", "", "", "", "", "", "", "", "", "", "", "", "", "", ""'].join(";"));
    }

    // Resumo / rodapé.
    const totalEntradas = movimentos.filter((m) => m.tipo === "entrada").reduce((s, m) => s + Number(m.valor || 0), 0);
    const totalSaidas = movimentos.filter((m) => m.tipo === "saida" || m.tipo === "transferencia").reduce((s, m) => s + Number(m.valor || 0), 0);
    linhas.push("");
    linhas.push(`"TOTAL ENTRADAS";"${fmtValor(totalEntradas)}"`);
    linhas.push(`"TOTAL SAÍDAS";"${fmtValor(totalSaidas)}"`);
    linhas.push(`"SALDO DO PERÍODO";"${fmtValor(Number((totalEntradas - totalSaidas).toFixed(2)))}"`);
    linhas.push(`"SALDO ATUAL";"${fmtValor(saldoAtual)}"`);
    linhas.push(`"EXPORTADO EM";"${new Date().toLocaleString("pt-AO")}"`);

    const csv = "\uFEFF" + linhas.join("\r\n");

    const dataExport = new Date().toISOString().split("T")[0];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="extrato_tesouraria_${dataExport}.csv"`);
    return res.send(csv);
  } catch (e) {
    console.error("Erro ao exportar tesouraria:", e);
    return res.status(500).json({ erro: "Erro ao exportar dados" });
  }
};

// Anexa ficheiros (PDF/imagem) a um movimento — recibos de pagamento, comprovativos.
// O conteúdo é guardado na base de dados (BLOB) para sobreviver a redeploys.
exports.anexarFicheiros = async (req, res) => {
  try {
    const movimento = await TesourariaMovimento.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!movimento) return res.status(404).json({ erro: "Movimento não encontrado" });

    const ficheiros = req.files || [];
    if (!ficheiros.length) return res.status(400).json({ erro: "Nenhum ficheiro recebido" });

    const anexos = [];
    for (const f of ficheiros) {
      anexos.push(await TesourariaAnexo.create({
        organizacao_id: req.organizacao_id,
        movimento_id: movimento.id,
        nome_original: f.originalname || f.filename || "anexo",
        caminho: null,
        mime: f.mimetype || "",
        tamanho: f.size || 0,
        conteudo: f.buffer || null,
      }));
    }
    return res.status(201).json(anexos);
  } catch (e) {
    console.error("Erro ao anexar ficheiros:", e);
    return res.status(500).json({ erro: "Erro ao anexar ficheiros" });
  }
};

// Devolve o conteúdo do anexo (PDF/imagem) guardado na base de dados.
exports.downloadAnexo = async (req, res) => {
  try {
    const anexo = await TesourariaAnexo.findOne({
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
    console.error("Erro ao devolver anexo:", e);
    return res.status(500).json({ erro: "Erro ao devolver anexo" });
  }
};

// Remove um anexo (o conteúdo está na base de dados)
exports.removerAnexo = async (req, res) => {
  try {
    const anexo = await TesourariaAnexo.findOne({
      where: { id: req.params.anexoId, organizacao_id: req.organizacao_id },
    });
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado" });

    await anexo.destroy();
    return res.json({ mensagem: "Anexo removido" });
  } catch (e) {
    console.error("Erro ao remover anexo:", e);
    return res.status(500).json({ erro: "Erro ao remover anexo" });
  }
};
