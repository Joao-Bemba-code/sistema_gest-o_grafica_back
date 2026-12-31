const { Op } = require("sequelize");
const { ColaboradorSghr } = require("../models");
const sghrClient = require("./sghrClient");
const { ErroSghr } = sghrClient;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADOS_VALIDOS = ["Activo", "Inactivo", "Suspenso", "Aposentado", "Desligado"];
const sincronizacoesEmCurso = new Map();

function normalizarTexto(valor) {
  return String(valor == null ? "" : valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function dataValida(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function textoOuNulo(valor, limite = null) {
  const s = String(valor == null ? "" : valor).trim();
  if (!s) return null;
  return limite ? s.slice(0, limite) : s;
}

function dataIsoOuNulo(valor) {
  const d = dataValida(valor);
  return d ? d.toISOString() : null;
}

function nomeDoObjeto(valor) {
  if (!valor) return null;
  if (typeof valor === "string") return textoOuNulo(valor, 150);
  return textoOuNulo(valor.nome || valor.nome_completo || valor.descricao, 150);
}

function mapearDados(item, organizacao_id) {
  const nome = textoOuNulo(item.nome_completo || item.nome, 200);
  if (!nome) return null;
  const departamento = nomeDoObjeto(item.departamento);
  const cargo = nomeDoObjeto(item.cargo);
  const unidade = nomeDoObjeto(item.unidade);
  const funcao = textoOuNulo(item.funcao || item?.contrato?.funcao || cargo, 150);
  const numero = textoOuNulo(item.numero_colaborador, 50);
  const email = textoOuNulo(item.email_institucional, 150);
  const contrato = item.contrato && typeof item.contrato === "object" ? item.contrato : null;
  const agora = new Date();

  const busca = normalizarTexto(
    [nome, item.nome_curto, numero, funcao, cargo, departamento, unidade, email]
      .filter(Boolean)
      .join(" ")
  );

  return {
    organizacao_id,
    sghr_id: String(item.id).trim(),
    numero_colaborador: numero,
    nome_completo: nome,
    nome_curto: textoOuNulo(item.nome_curto, 100),
    email_institucional: email,
    telefone: textoOuNulo(item.telefone, 50),
    tipo_colaborador: textoOuNulo(item.tipo_colaborador, 50),
    estado: textoOuNulo(item.estado, 30),
    data_admissao: item.data_admissao ? String(item.data_admissao).slice(0, 20) : null,
    data_desligamento: item.data_desligamento ? String(item.data_desligamento).slice(0, 20) : null,
    departamento_nome: departamento,
    cargo_nome: cargo,
    unidade_nome: unidade,
    funcao,
    numero_contrato: textoOuNulo(item.numero_contrato || contrato?.numero, 60),
    contrato,
    atualizado_em: dataValida(item.atualizado_em),
    sincronizado_em: agora,
    busca_normalizada: busca,
  };
}

async function upsertDados(organizacao_id, item) {
  const campos = mapearDados(item, organizacao_id);
  if (!campos) return { row: null, criado: false };
  const [row, criado] = await ColaboradorSghr.findOrCreate({
    where: { organizacao_id, sghr_id: campos.sghr_id },
    defaults: campos,
  });
  if (!criado) await row.update(campos);
  return { row, criado };
}

function serializar(row) {
  if (!row) return null;
  const atualizado = dataValida(row.atualizado_em);
  return {
    id: row.sghr_id,
    numero_colaborador: row.numero_colaborador || null,
    nome_completo: row.nome_completo,
    nome_curto: row.nome_curto || null,
    email_institucional: row.email_institucional || null,
    telefone: row.telefone || null,
    tipo_colaborador: row.tipo_colaborador || null,
    estado: row.estado || null,
    data_admissao: row.data_admissao || null,
    data_desligamento: row.data_desligamento || null,
    departamento: row.departamento_nome ? { nome: row.departamento_nome } : null,
    cargo: row.cargo_nome ? { nome: row.cargo_nome } : null,
    unidade: row.unidade_nome ? { nome: row.unidade_nome } : null,
    funcao: row.funcao || row.cargo_nome || null,
    numero_contrato: row.numero_contrato || null,
    contrato: row.contrato || null,
    atualizado_em: atualizado ? atualizado.toISOString() : null,
  };
}

async function executarSincronizacao({ organizacao_id, completa = false }) {
  const cfg = await sghrClient.configuracao(organizacao_id);
  if (!cfg.apiKey) {
    throw new ErroSghr(
      "Integração com o SGHR não configurada: indique a chave da API em Configurações -> Recursos Humanos (SGHR).",
      { status: 422, codigo: "SGHR_NAO_CONFIGURADO" }
    );
  }

  let atualizado_desde;
  if (!completa) {
    const ultimo = await ColaboradorSghr.max("atualizado_em", { where: { organizacao_id } });
    if (ultimo) {
      const d = dataValida(ultimo);
      if (d) atualizado_desde = d.toISOString();
    }
  }

  let pagina = 1;
  let totalPaginas = 1;
  let criados = 0;
  let atualizados = 0;
  let processados = 0;
  let organizacaoSghr = null;
  let maiorAtualizado = null;
  const LIMITE_PAGINAS = 500;

  do {
    const resposta = await sghrClient.listarColaboradores(organizacao_id, {
      pagina,
      limite: 200,
      atualizado_desde,
    });
    if (resposta?.organizacao && !organizacaoSghr) organizacaoSghr = resposta.organizacao;
    const dados = Array.isArray(resposta?.dados) ? resposta.dados : [];
    for (const item of dados) {
      if (!item || !item.id) continue;
      const { row, criado } = await upsertDados(organizacao_id, item);
      if (!row) continue;
      processados += 1;
      if (criado) criados += 1;
      else atualizados += 1;
      const d = dataValida(row.atualizado_em);
      if (d && (!maiorAtualizado || d > maiorAtualizado)) maiorAtualizado = d;
    }
    const paginasResposta = Number(resposta?.paginacao?.total_paginas);
    totalPaginas = Number.isFinite(paginasResposta) && paginasResposta > 0 ? paginasResposta : 1;
    pagina += 1;
  } while (pagina <= totalPaginas && pagina <= LIMITE_PAGINAS);

  return {
    processados,
    criados,
    atualizados,
    paginas: Math.min(pagina - 1, LIMITE_PAGINAS),
    completa: !!completa,
    atualizado_desde: atualizado_desde || null,
    organizacao: organizacaoSghr,
    ultimo_atualizado_em: maiorAtualizado ? maiorAtualizado.toISOString() : null,
  };
}

function sincronizar({ organizacao_id, completa = false }) {
  const chave = String(organizacao_id);
  if (sincronizacoesEmCurso.has(chave)) return sincronizacoesEmCurso.get(chave);
  const promessa = executarSincronizacao({ organizacao_id, completa }).finally(() => {
    sincronizacoesEmCurso.delete(chave);
  });
  sincronizacoesEmCurso.set(chave, promessa);
  return promessa;
}

function normalizarPaginacao(pagina, limite) {
  const p = Math.max(1, parseInt(pagina, 10) || 1);
  const l = Math.min(200, Math.max(1, parseInt(limite, 10) || 50));
  return { pagina: p, limite: l };
}

async function listarCache({ organizacao_id, busca, estado, pagina, limite }) {
  const { pagina: p, limite: l } = normalizarPaginacao(pagina, limite);
  const where = { organizacao_id };
  if (estado && ESTADOS_VALIDOS.includes(String(estado))) where.estado = String(estado);

  const termoNormalizado = normalizarTexto(busca);
  if (termoNormalizado) {
    const tokens = termoNormalizado.split(" ").filter(Boolean).slice(0, 8);
    where[Op.and] = tokens.map((token) => ({
      busca_normalizada: { [Op.like]: `%${token}%` },
    }));
  }

  const { rows, count } = await ColaboradorSghr.findAndCountAll({
    where,
    order: [
      ["estado", "ASC"],
      ["nome_completo", "ASC"],
    ],
    limit: l,
    offset: (p - 1) * l,
  });
  const total = Number(count) || 0;
  return {
    dados: rows.map(serializar),
    paginacao: {
      pagina: p,
      limite: l,
      total,
      total_paginas: total > 0 ? Math.ceil(total / l) : 0,
    },
  };
}

async function estadoIntegracao(organizacao_id) {
  const cfg = await sghrClient.configuracao(organizacao_id);
  const where = { organizacao_id };
  const [total, activos, ultimaSincronizacao, ultimoAtualizado] = await Promise.all([
    ColaboradorSghr.count({ where }),
    ColaboradorSghr.count({ where: { ...where, estado: "Activo" } }),
    ColaboradorSghr.max("sincronizado_em", { where }),
    ColaboradorSghr.max("atualizado_em", { where }),
  ]);
  return {
    configurada: !!cfg.apiKey,
    total: Number(total) || 0,
    ativos: Number(activos) || 0,
    ultima_sincronizacao: dataIsoOuNulo(ultimaSincronizacao),
    ultimo_atualizado_rh: dataIsoOuNulo(ultimoAtualizado),
  };
}

async function obterDoCache(organizacao_id, sghrId) {
  const id = String(sghrId || "").trim();
  if (!UUID_RE.test(id)) return null;
  return ColaboradorSghr.findOne({ where: { organizacao_id, sghr_id: id } });
}

// Devolve a linha local do colaborador; se ainda não estiver em cache tenta
// lê-lo agora ao SGHR (ex.: alguém colou o id antes da primeira sincronização).
async function obterParaVinculo(organizacao_id, sghrId) {
  const id = String(sghrId || "").trim();
  if (!id) return null;
  if (!UUID_RE.test(id)) return null;
  let row = await ColaboradorSghr.findOne({ where: { organizacao_id, sghr_id: id } });
  if (row) return row;
  try {
    const resposta = await sghrClient.obterColaborador(organizacao_id, id);
    const dados = resposta?.dados || resposta;
    if (!dados || !dados.id) return null;
    const r = await upsertDados(organizacao_id, dados);
    return r.row;
  } catch {
    return null;
  }
}

async function obterVariosParaVinculo(organizacao_id, ids) {
  const unicos = [...new Set((ids || []).map((v) => String(v || "").trim()).filter(Boolean))];
  const mapa = new Map();
  if (!unicos.length) return mapa;
  const validos = unicos.filter((id) => UUID_RE.test(id));
  if (!validos.length) return mapa;
  const rows = await ColaboradorSghr.findAll({
    where: { organizacao_id, sghr_id: { [Op.in]: validos } },
  });
  rows.forEach((r) => mapa.set(r.sghr_id, r));
  for (const id of validos) {
    if (mapa.has(id)) continue;
    const row = await obterParaVinculo(organizacao_id, id);
    if (row) mapa.set(row.sghr_id, row);
  }
  return mapa;
}

async function obter({ organizacao_id, id }) {
  const sghrId = String(id || "").trim();
  if (!UUID_RE.test(sghrId)) {
    throw new ErroSghr("Identificador de colaborador inválido.", {
      status: 422,
      codigo: "SGHR_ID_INVALIDO",
    });
  }
  const local = await ColaboradorSghr.findOne({ where: { organizacao_id, sghr_id: sghrId } });
  if (local) return serializar(local);
  const resposta = await sghrClient.obterColaborador(organizacao_id, sghrId);
  const dados = resposta?.dados || resposta;
  if (!dados || !dados.id) {
    throw new ErroSghr("Colaborador não encontrado no SGHR.", {
      status: 404,
      codigo: "SGHR_NAO_ENCONTRADO",
    });
  }
  const { row, criado } = await upsertDados(organizacao_id, dados);
  if (criado) {
    // mantém a contagem da integração coerente quando o registo entra por detalhe
  }
  return serializar(row);
}

function camposParaVinculo(row) {
  if (!row) return null;
  return {
    sghr_id: row.sghr_id,
    nome_completo: row.nome_completo,
    numero_colaborador: row.numero_colaborador || null,
    funcao: row.funcao || row.cargo_nome || null,
    cargo_nome: row.cargo_nome || row.funcao || null,
    departamento_nome: row.departamento_nome || null,
    unidade_nome: row.unidade_nome || null,
    email_institucional: row.email_institucional || null,
    estado: row.estado || null,
  };
}

module.exports = {
  UUID_RE,
  ESTADOS_VALIDOS,
  normalizarTexto,
  mapearDados,
  serializar,
  sincronizar,
  listarCache,
  estadoIntegracao,
  obterDoCache,
  obterParaVinculo,
  obterVariosParaVinculo,
  obter,
  camposParaVinculo,
};
