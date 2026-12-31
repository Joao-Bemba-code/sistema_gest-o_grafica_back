const { TermoGuarda, Bem } = require("../models");
const sghr = require("../services/sghrColaboradores");

const ESTADOS_ENTREGA = ["novo", "bom", "com_marcas"];
const ESTADOS_DEVOLUCAO = ["conforme", "com_avaria", "com_falta_acessorio"];

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

function texto(v, limite) {
  const s = String(v == null ? "" : v).trim();
  return s ? s.slice(0, limite) : null;
}

function serializar(t) {
  const bem = t.bem || null;
  return {
    id: t.id,
    numero: t.numero,
    bem_id: t.bem_id,
    bem_codigo: bem?.codigo || null,
    bem_nome: bem?.nome || null,
    bem_numero_serie: bem?.numero_serie || null,
    bem_localizacao: bem?.localizacao || null,
    colaborador_sghr_id: t.colaborador_sghr_id || null,
    colaborador_nome: t.colaborador_nome,
    colaborador_numero: t.colaborador_numero || "",
    colaborador_cargo: t.colaborador_cargo || "",
    colaborador_departamento: t.colaborador_departamento || "",
    acessorios: t.acessorios || "",
    valor_referencia: Number(t.valor_referencia) || 0,
    estado_entrega: t.estado_entrega || "bom",
    data_entrega: t.data_entrega || null,
    entregue_por: t.entregue_por || "",
    observacoes: t.observacoes || "",
    estado: t.estado,
    data_devolucao: t.data_devolucao || null,
    estado_devolucao: t.estado_devolucao || null,
    observacoes_devolucao: t.observacoes_devolucao || "",
    recebido_por: t.recebido_por || "",
  };
}

// Numeração anual própria: TGR-0001/2026.
async function proximoNumero(organizacao_id) {
  const ano = new Date().getFullYear();
  const termos = await TermoGuarda.findAll({
    where: { organizacao_id },
    attributes: ["numero"],
  });
  const re = new RegExp(`^TGR-(\\d{4})/${ano}$`);
  let maximo = 0;
  termos.forEach((t) => {
    const m = re.exec(String(t.numero || ""));
    if (m) maximo = Math.max(maximo, parseInt(m[1], 10));
  });
  return `TGR-${String(maximo + 1).padStart(4, "0")}/${ano}`;
}

exports.listar = async (req, res) => {
  try {
    const where = { organizacao_id: req.organizacao_id };
    if (req.query.bem_id) where.bem_id = req.query.bem_id;
    if (req.query.estado) where.estado = req.query.estado;
    const termos = await TermoGuarda.findAll({
      where,
      include: [{ model: Bem, as: "bem", required: false, attributes: ["id", "codigo", "nome", "numero_serie", "localizacao"] }],
      order: [["createdAt", "DESC"]],
    });
    return res.json(termos.map(serializar));
  } catch (e) {
    console.error("Erro ao listar termos de guarda:", e);
    return res.status(500).json({ erro: "Erro ao listar termos de guarda" });
  }
};

exports.buscarPorId = async (req, res) => {
  try {
    const termo = await TermoGuarda.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
      include: [{ model: Bem, as: "bem", required: false }],
    });
    if (!termo) return res.status(404).json({ erro: "Termo não encontrado" });
    return res.json(serializar(termo));
  } catch (e) {
    console.error("Erro ao buscar termo de guarda:", e);
    return res.status(500).json({ erro: "Erro ao buscar termo de guarda" });
  }
};

exports.criar = async (req, res) => {
  try {
    const { bem_id, colaborador_nome, estado_entrega } = req.body || {};
    if (!bem_id) return res.status(422).json({ erro: "Selecione o bem a entregar" });

    // Se o colaborador foi escolhido no cadastro do SGHR (RH), o vínculo é
    // feito pelo id estável e os dados oficiais prevalecem sobre texto livre.
    let colaborador = {
      sghr_id: null,
      nome: texto(colaborador_nome, 200),
      numero: texto(req.body.colaborador_numero, 50),
      cargo: texto(req.body.colaborador_cargo, 100),
      departamento: texto(req.body.colaborador_departamento, 100),
    };
    const sghrId = texto(req.body.colaborador_sghr_id, 36);
    if (sghrId) {
      const row = await sghr.obterParaVinculo(req.organizacao_id, sghrId);
      if (!row) {
        return res.status(422).json({
          erro: "Colaborador selecionado do RH não foi encontrado na integração SGHR. Sincronize novamente ou escreva o nome manualmente.",
        });
      }
      const campos = sghr.camposParaVinculo(row);
      colaborador = {
        sghr_id: campos.sghr_id,
        nome: campos.nome_completo ? campos.nome_completo.slice(0, 200) : null,
        numero: campos.numero_colaborador ? campos.numero_colaborador.slice(0, 50) : null,
        cargo: (campos.funcao || campos.cargo_nome) ? String(campos.funcao || campos.cargo_nome).slice(0, 100) : null,
        departamento: (campos.departamento_nome || campos.unidade_nome)
          ? String(campos.departamento_nome || campos.unidade_nome).slice(0, 100)
          : null,
      };
    }
    if (!colaborador.nome) {
      return res.status(422).json({ erro: "Informe o nome do colaborador responsável" });
    }

    const bem = await Bem.findOne({
      where: { id: bem_id, organizacao_id: req.organizacao_id },
    });
    if (!bem) return res.status(422).json({ erro: "Bem inválido" });

    const aberto = await TermoGuarda.findOne({
      where: { organizacao_id: req.organizacao_id, bem_id: bem.id, estado: "aberto" },
    });
    if (aberto) {
      return res.status(422).json({
        erro: `Este bem já está sob guarda de ${aberto.colaborador_nome} (termo ${aberto.numero}). Registe a devolução antes de emitir novo termo.`,
      });
    }

    const numero = await proximoNumero(req.organizacao_id);
    const termo = await TermoGuarda.create({
      organizacao_id: req.organizacao_id,
      numero,
      bem_id: bem.id,
      colaborador_sghr_id: colaborador.sghr_id,
      colaborador_nome: colaborador.nome,
      colaborador_numero: colaborador.numero,
      colaborador_cargo: colaborador.cargo,
      colaborador_departamento: colaborador.departamento,
      acessorios: texto(req.body.acessorios, 2000),
      valor_referencia: Number(req.body.valor_referencia) || 0,
      estado_entrega: ESTADOS_ENTREGA.includes(estado_entrega) ? estado_entrega : "bom",
      data_entrega: req.body.data_entrega || hojeISO(),
      entregue_por: texto(req.body.entregue_por, 200) || req.usuario?.nome || null,
      observacoes: texto(req.body.observacoes, 2000),
      estado: "aberto",
      usuario_id: req.usuario?.id || null,
    });

    // O responsável de guarda do bem passa a ser o signatário do termo.
    await bem.update({
      responsavel_guarda: termo.colaborador_nome,
      responsavel_sghr_id: termo.colaborador_sghr_id || null,
    });

    const completo = await TermoGuarda.findByPk(termo.id, {
      include: [{ model: Bem, as: "bem", required: false }],
    });
    return res.status(201).json(serializar(completo));
  } catch (e) {
    console.error("Erro ao criar termo de guarda:", e);
    return res.status(500).json({ erro: "Erro ao criar termo de guarda" });
  }
};

exports.devolver = async (req, res) => {
  try {
    const termo = await TermoGuarda.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!termo) return res.status(404).json({ erro: "Termo não encontrado" });
    if (termo.estado !== "aberto") {
      return res.status(422).json({ erro: "Este termo já foi encerrado" });
    }

    const estadoDevolucao = ESTADOS_DEVOLUCAO.includes(req.body?.estado_devolucao)
      ? req.body.estado_devolucao
      : "conforme";

    await termo.update({
      estado: "devolvido",
      data_devolucao: req.body?.data_devolucao || hojeISO(),
      estado_devolucao: estadoDevolucao,
      observacoes_devolucao: texto(req.body?.observacoes_devolucao, 2000),
      recebido_por: texto(req.body?.recebido_por, 200) || req.usuario?.nome || null,
    });

    const bem = await Bem.findOne({
      where: { id: termo.bem_id, organizacao_id: req.organizacao_id },
    });
    if (bem) await bem.update({ responsavel_guarda: null, responsavel_sghr_id: null });

    const completo = await TermoGuarda.findByPk(termo.id, {
      include: [{ model: Bem, as: "bem", required: false }],
    });
    return res.json(serializar(completo));
  } catch (e) {
    console.error("Erro ao registar devolução:", e);
    return res.status(500).json({ erro: "Erro ao registar a devolução" });
  }
};
