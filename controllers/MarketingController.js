const { MarketingCampanha, MarketingLead, MarketingCatalogo, MarketingPublicacao, Cliente } = require("../models");
const auditoria = require("../services/auditoria");
const { obterEstatisticas } = require("../services/marketingEstatisticas");
const {
  obterCredenciaisMarketing,
  estadoCredenciaisMarketing,
  guardarCredenciaisMarketing,
} = require("../services/marketingCredenciais");

function normalizar(body) {
  const dados = { ...body };
  delete dados.organizacao_id;
  // Alcance (meta e alcançado) vazio vindo do formulário fica como "sem valor".
  for (const campo of ["alcance_meta", "alcance", "meta_alcance", "meta_leads", "meta_amostras", "meta_encomendas", "tiragem_minima"]) {
    if (!(campo in dados)) continue;
    const n = Number(dados[campo]);
    dados[campo] =
      dados[campo] === "" || dados[campo] === null || isNaN(n) ? null : Math.max(0, Math.round(n));
  }
  for (const campo of ["valor_estimado", "orcamento", "preco", "verba_paga"]) {
    if (!(campo in dados)) continue;
    const n = Number(dados[campo]);
    dados[campo] = dados[campo] === "" || dados[campo] === null || isNaN(n) ? null : n;
  }
  // Estatísticas das redes sociais: podem ser lidas pelas APIs ou preenchidas
  // à mão quando a Meta bloqueia o acesso automático.
  for (const campo of ["visualizacoes", "visualizadores", "gostos", "comentarios", "partilhas"]) {
    if (!(campo in dados)) continue;
    const n = Number(dados[campo]);
    dados[campo] =
      dados[campo] === "" || dados[campo] === null || isNaN(n) ? null : Math.max(0, Math.round(n));
  }
  // A data da última leitura só é gravada pela sincronização com as APIs.
  delete dados.estatisticas_em;
  // Link público da publicação.
  if ("link" in dados) {
    const l = typeof dados.link === "string" ? dados.link.trim() : "";
    dados.link = l ? l.slice(0, 500) : null;
  }
  // Imagem da publicação: aceita apenas data URL de imagem, até ~3 MB.
  if ("imagem" in dados) {
    const img = dados.imagem;
    const valida = typeof img === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(img);
    dados.imagem = valida && img.length <= 3000000 ? img : null;
  }
  return dados;
}

// Código sequencial legível por organização (ex.: LEAD-2026-0001).
async function gerarCodigo(req, Modelo, prefixo, digitos = 4) {
  const total = await Modelo.count({ where: { organizacao_id: req.organizacao_id } });
  return `${prefixo}-${new Date().getFullYear()}-${String(total + 1).padStart(digitos, "0")}`;
}

function serializar(obj) {
  return obj.toJSON ? obj.toJSON() : obj;
}

function preencher(req, Modelo, extras = {}) {
  return Modelo.create({ ...normalizar(req.body), organizacao_id: req.organizacao_id, ...extras });
}

async function encontrar(req, Modelo) {
  return Modelo.findOne({ where: { id: req.params.id, organizacao_id: req.organizacao_id } });
}

function auditar(req, acao, alvoTipo, alvo, detalhe) {
  auditoria.registrar({ req, acao, alvoTipo, alvoId: alvo.id, detalhe });
}

// publicacao_id vazio é NULL; ids de outra organização ou inexistentes são descartados.
async function normalizarPublicacao(req, dados) {
  if (!("publicacao_id" in dados)) return;
  const id = Number(dados.publicacao_id);
  if (!id) {
    dados.publicacao_id = null;
    return;
  }
  const pub = await MarketingPublicacao.findOne({ where: { id, organizacao_id: req.organizacao_id } });
  dados.publicacao_id = pub ? id : null;
}

// campanha_id vazio é NULL; ids de outra organização são descartados.
async function normalizarCampanha(req, dados) {
  if (!("campanha_id" in dados)) return;
  const id = Number(dados.campanha_id);
  if (!id) {
    dados.campanha_id = null;
    return;
  }
  const c = await MarketingCampanha.findOne({ where: { id, organizacao_id: req.organizacao_id } });
  dados.campanha_id = c ? id : null;
}

// Quando um lead é convertido, cria (ou reutiliza) o cliente correspondente
// na área Comercial e liga-o ao lead. Best-effort: não bloqueia a
// actualização do lead se a criação do cliente falhar.
async function converterLeadEmCliente(req, lead) {
  try {
    if (lead.cliente_id) {
      const existente = await Cliente.findOne({ where: { id: lead.cliente_id, organizacao_id: req.organizacao_id } });
      if (existente) return existente;
    }
    // A unidade de negócio do cliente é tomada directamente da unidade
    // escolhida no lead (interesse passou a ser a unidade de negócio).
    const unidadeNegocio = lead.interesse ? String(lead.interesse).trim() : null;
    let cliente = await Cliente.findOne({ where: { organizacao_id: req.organizacao_id, nome: lead.nome } });
    if (!cliente) {
      cliente = await Cliente.create({
        organizacao_id: req.organizacao_id,
        nome: lead.nome,
        empresa: lead.empresa || null,
        email: lead.email || null,
        telefone: lead.telefone || null,
        fonte_origem: lead.origem || "Marketing",
        tipo: "cliente",
        unidade_negocio: unidadeNegocio,
        ativo: true,
      });
      if (!cliente.codigo) {
        await cliente.update({ codigo: `KCLI-${String(cliente.id).padStart(4, "0")}` });
      }
    } else if (!cliente.unidade_negocio && unidadeNegocio) {
      await cliente.update({ unidade_negocio: unidadeNegocio });
    }
    await lead.update({ cliente_id: cliente.id });
    lead.cliente_id = cliente.id;
    return cliente;
  } catch (e) {
    console.error("Erro ao converter lead em cliente:", e && e.message);
    return null;
  }
}

async function anularGenerico(req, res, Modelo, alvoTipo, nomeCampo) {
  try {
    const obj = await encontrar(req, Modelo);
    if (!obj) return res.status(404).json({ erro: "Registo não encontrado" });
    const motivo = (req.body && req.body.motivo) || "";
    if (!String(motivo).trim()) return res.status(400).json({ erro: "Motivo da anulação é obrigatório" });
    await obj.update({
      anulado: true,
      motivo_anulacao: motivo,
      anulado_por: req.usuario && req.usuario.nome,
      data_anulacao: new Date(),
    });
    auditar(req, `${alvoTipo}.anular`, alvoTipo, obj, `${nomeCampo} anulado: ${obj.nome} — ${motivo}`);
    return res.json(serializar(obj));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao anular registo" });
  }
}

/* ── Leads & Triagem ─────────────────────────────────────────────── */

exports.listarLeads = async (req, res) => {
  try {
    const { estado, origem, busca } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (estado) where.estado = estado;
    if (origem) where.origem = origem;
    if (busca) {
      const { Op } = require("sequelize");
      where[Op.or] = [
        { nome: { [Op.like]: `%${busca}%` } },
        { empresa: { [Op.like]: `%${busca}%` } },
        { email: { [Op.like]: `%${busca}%` } },
      ];
    }
    const leads = await MarketingLead.findAll({ where, order: [["prazo_sla", "ASC"], ["id", "DESC"]] });
    return res.json(leads.map(serializar));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar leads" });
  }
};

exports.buscarLead = async (req, res) => {
  try {
    const lead = await encontrar(req, MarketingLead);
    if (!lead) return res.status(404).json({ erro: "Lead não encontrado" });
    return res.json(serializar(lead));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar lead" });
  }
};

exports.criarLead = async (req, res) => {
  try {
    const dados = normalizar(req.body);
    await normalizarPublicacao(req, dados);
    const dataRegisto = dados.data_registo || new Date().toISOString().slice(0, 10);
    // SLA de 24h: prazo = data de registo + 1 dia.
    const prazo = new Date(`${dataRegisto}T00:00:00`);
    prazo.setDate(prazo.getDate() + 1);
    // Ficha 01: código de registo e hora de entrada são atribuídos na criação.
    if (!dados.codigo) dados.codigo = await gerarCodigo(req, MarketingLead, "LEAD");
    if (!dados.hora_entrada) dados.hora_entrada = new Date().toTimeString().slice(0, 5);
    if (!dados.data_transferencia && ["contactado", "qualificado", "convertido"].includes(dados.estado)) {
      dados.data_transferencia = new Date();
    }
    const lead = await MarketingLead.create({
      ...dados,
      organizacao_id: req.organizacao_id,
      data_registo: dataRegisto,
      prazo_sla: prazo,
    });
    auditar(req, "marketing.lead.criar", "marketing_lead", lead, `Lead criado: ${lead.nome}`);
    if (lead.estado === "convertido") await converterLeadEmCliente(req, lead);
    return res.status(201).json(serializar(lead));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar lead" });
  }
};

exports.atualizarLead = async (req, res) => {
  try {
    const lead = await encontrar(req, MarketingLead);
    if (!lead) return res.status(404).json({ erro: "Lead não encontrado" });
    const dados = normalizar(req.body);
    delete dados.anulado;
    delete dados.motivo_anulacao;
    delete dados.prazo_sla;
    await normalizarPublicacao(req, dados);
    // Contactar o lead regista a data de contacto (para o SLA).
    if (dados.data_contacto === undefined && ["contactado", "qualificado", "convertido"].includes(dados.estado)) {
      dados.data_contacto = new Date();
    }
    await lead.update(dados);
    if (lead.estado === "convertido" && !lead.cliente_id) {
      await converterLeadEmCliente(req, lead);
    }
    auditar(req, "marketing.lead.editar", "marketing_lead", lead, `Lead actualizado: ${lead.nome}`);
    return res.json(serializar(lead));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao actualizar lead" });
  }
};

exports.anularLead = (req, res) => anularGenerico(req, res, MarketingLead, "marketing_lead", "Lead");

/* ── Campanhas & Divulgação ──────────────────────────────────────── */

exports.listarCampanhas = async (req, res) => {
  try {
    const { tipo, estado, busca } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (tipo) where.tipo = tipo;
    if (estado) where.estado = estado;
    if (busca) {
      const { Op } = require("sequelize");
      where[Op.or] = [
        { nome: { [Op.like]: `%${busca}%` } },
        { canal: { [Op.like]: `%${busca}%` } },
      ];
    }
    const campanhas = await MarketingCampanha.findAll({ where, order: [["data_inicio", "DESC"], ["id", "DESC"]] });
    return res.json(campanhas.map(serializar));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar campanhas" });
  }
};

exports.buscarCampanha = async (req, res) => {
  try {
    const c = await encontrar(req, MarketingCampanha);
    if (!c) return res.status(404).json({ erro: "Campanha não encontrada" });
    return res.json(serializar(c));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar campanha" });
  }
};

exports.criarCampanha = async (req, res) => {
  try {
    const dados = normalizar(req.body);
    if (!dados.codigo) dados.codigo = await gerarCodigo(req, MarketingCampanha, "CMP-MKT", 2);
    const campanha = await MarketingCampanha.create({ ...dados, organizacao_id: req.organizacao_id });
    auditar(req, "marketing.campanha.criar", "marketing_campanha", campanha, `Campanha criada: ${campanha.nome}`);
    return res.status(201).json(serializar(campanha));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar campanha" });
  }
};

exports.atualizarCampanha = async (req, res) => {
  try {
    const c = await encontrar(req, MarketingCampanha);
    if (!c) return res.status(404).json({ erro: "Campanha não encontrada" });
    const dados = normalizar(req.body);
    delete dados.anulado;
    delete dados.motivo_anulacao;
    await c.update(dados);
    auditar(req, "marketing.campanha.editar", "marketing_campanha", c, `Campanha actualizada: ${c.nome}`);
    return res.json(serializar(c));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao actualizar campanha" });
  }
};

exports.anularCampanha = (req, res) => anularGenerico(req, res, MarketingCampanha, "marketing_campanha", "Campanha");

/* ── Catálogos & Portefólio B2 ───────────────────────────────────── */

exports.listarCatalogos = async (req, res) => {
  try {
    const { categoria, estado, busca } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    if (categoria) where.categoria = categoria;
    if (estado) where.estado = estado;
    if (busca) {
      const { Op } = require("sequelize");
      where[Op.or] = [
        { nome: { [Op.like]: `%${busca}%` } },
        { categoria: { [Op.like]: `%${busca}%` } },
      ];
    }
    const itens = await MarketingCatalogo.findAll({ where, order: [["nome", "ASC"], ["id", "ASC"]] });
    return res.json(itens.map(serializar));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar catálogo" });
  }
};

exports.buscarCatalogo = async (req, res) => {
  try {
    const c = await encontrar(req, MarketingCatalogo);
    if (!c) return res.status(404).json({ erro: "Item não encontrado" });
    return res.json(serializar(c));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar item" });
  }
};

exports.criarCatalogo = async (req, res) => {
  try {
    const dados = normalizar(req.body);
    if (!dados.codigo) dados.codigo = await gerarCodigo(req, MarketingCatalogo, "CAT");
    const item = await MarketingCatalogo.create({ ...dados, organizacao_id: req.organizacao_id });
    auditar(req, "marketing.catalogo.criar", "marketing_catalogo", item, `Item de catálogo criado: ${item.nome}`);
    return res.status(201).json(serializar(item));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar item" });
  }
};

exports.atualizarCatalogo = async (req, res) => {
  try {
    const c = await encontrar(req, MarketingCatalogo);
    if (!c) return res.status(404).json({ erro: "Item não encontrado" });
    const dados = normalizar(req.body);
    delete dados.anulado;
    delete dados.motivo_anulacao;
    await c.update(dados);
    auditar(req, "marketing.catalogo.editar", "marketing_catalogo", c, `Item de catálogo actualizado: ${c.nome}`);
    return res.json(serializar(c));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao actualizar item" });
  }
};

exports.anularCatalogo = (req, res) => anularGenerico(req, res, MarketingCatalogo, "marketing_catalogo", "Item");

/* ── Redes Sociais ───────────────────────────────────────────────── */

exports.listarPublicacoes = async (req, res) => {
  try {
    const { plataforma, estado, busca, incluir_anulados } = req.query;
    const where = { organizacao_id: req.organizacao_id };
    // Publicações anuladas deixam de aparecer na lista.
    if (incluir_anulados !== "1" && incluir_anulados !== "true") where.anulado = false;
    if (plataforma) where.plataforma = plataforma;
    if (estado) where.estado = estado;
    if (busca) {
      const { Op } = require("sequelize");
      where.conteudo = { [Op.like]: `%${busca}%` };
    }
    const pubs = await MarketingPublicacao.findAll({ where, order: [["data_publicacao", "DESC"], ["id", "DESC"]] });
    return res.json(pubs.map(serializar));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar publicações" });
  }
};

exports.buscarPublicacao = async (req, res) => {
  try {
    const p = await encontrar(req, MarketingPublicacao);
    if (!p) return res.status(404).json({ erro: "Publicação não encontrada" });
    return res.json(serializar(p));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar publicação" });
  }
};

exports.criarPublicacao = async (req, res) => {
  try {
    const dados = normalizar(req.body);
    await normalizarCampanha(req, dados);
    if (!dados.codigo) dados.codigo = await gerarCodigo(req, MarketingPublicacao, "SOC");
    const pub = await MarketingPublicacao.create({ ...dados, organizacao_id: req.organizacao_id });
    auditar(req, "marketing.publicacao.criar", "marketing_publicacao", pub, `Publicação agendada: ${pub.plataforma}`);
    return res.status(201).json(serializar(pub));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar publicação" });
  }
};

exports.atualizarPublicacao = async (req, res) => {
  try {
    const p = await encontrar(req, MarketingPublicacao);
    if (!p) return res.status(404).json({ erro: "Publicação não encontrada" });
    const dados = normalizar(req.body);
    delete dados.anulado;
    delete dados.motivo_anulacao;
    await p.update(dados);
    auditar(req, "marketing.publicacao.editar", "marketing_publicacao", p, `Publicação actualizada: ${p.plataforma}`);
    return res.json(serializar(p));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao actualizar publicação" });
  }
};

exports.anularPublicacao = (req, res) => anularGenerico(req, res, MarketingPublicacao, "marketing_publicacao", "Publicação");

/* ── Chaves de acesso às redes sociais ───────────────────────────── */

// Cada organização vê e guarda as suas próprias chaves. Os tokens nunca são
// devolvidos: só se estão definidos.
exports.buscarConfiguracaoMarketing = async (req, res) => {
  try {
    return res.json(await estadoCredenciaisMarketing(req.organizacao_id));
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao ler as chaves de acesso" });
  }
};

exports.guardarConfiguracaoMarketing = async (req, res) => {
  try {
    const estado = await guardarCredenciaisMarketing(req.organizacao_id, req.body);
    await auditoria.registrar({
      req,
      acao: "marketing.chaves.guardar",
      alvoTipo: "organizacao",
      alvoId: req.organizacao_id,
      detalhe: {
        meta: estado.meta_definido,
        instagram: !!estado.ig_user_id,
        tiktok: estado.tiktok_definido,
      },
    });
    return res.json(estado);
  } catch (e) {
    return res.status(e.status || 500).json({ erro: e.status ? e.message : "Erro ao guardar as chaves de acesso" });
  }
};

// Vai buscar visualizações, visualizadores, gostos, comentários e partilhas.
exports.sincronizarEstatisticasPublicacao = async (req, res) => {
  try {
    const p = await encontrar(req, MarketingPublicacao);
    if (!p) return res.status(404).json({ erro: "Publicação não encontrada" });
    const link = (req.body && req.body.link) || p.link;
    if (!link) return res.status(400).json({ erro: "Preencha o link da publicação antes de actualizar as estatísticas." });
    const credenciais = await obterCredenciaisMarketing(req.organizacao_id);
    const m = await obterEstatisticas(link, p.plataforma, credenciais);
    const dados = { link: String(link).trim().slice(0, 500), estatisticas_em: new Date() };
    for (const campo of ["visualizacoes", "visualizadores", "gostos", "comentarios", "partilhas"]) {
      if (m[campo] !== null && m[campo] !== undefined) {
        dados[campo] = Math.max(0, Math.round(Number(m[campo]) || 0));
      }
    }
    await p.update(dados);
    auditar(req, "marketing.publicacao.estatisticas", "marketing_publicacao", p, `Estatísticas actualizadas (${p.plataforma})`);
    return res.json(serializar(p));
  } catch (e) {
    const semConfig = /Falta a chave/.test(e.message || "");
    return res.status(semConfig ? 400 : 502).json({ erro: e.message || "Erro ao obter estatísticas da publicação" });
  }
};