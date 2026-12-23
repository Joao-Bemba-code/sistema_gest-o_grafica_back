const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { Op, fn, col, literal } = require("sequelize");
const { sequelize, SuporteUsuario, Organizacao, Plano, Usuario, LoginLog, SuporteAuditoria, PedidoDemonstracao, Subscricao } = require("../models");
const { hojeISO, dataDaquiADias, garantirVagaUtilizador } = require("../services/subscricoes");
const loginLog = require("../services/loginLog");
const suporteAuditoria = require("../services/suporteAuditoria");
const { registarFalha, limparFalhas } = require("../protect/loginLimit");
const totp = require("../services/totp");
const { PERFIS } = require("../services/permissoes");
const { COOKIE_SESSAO, tokenDoPedido } = require("../protect/suporteAuth");
const { revogar } = require("../protect/tokenRevogados");

const SEM_SENHA = { exclude: ["senha", "totp_secret"] };

function sameSiteCookie() {
  const valor = String(process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  return ["lax", "strict", "none"].includes(valor) ? valor : "lax";
}

const COOKIE_OPTS = () => {
  const sameSite = sameSiteCookie();
  return {
    httpOnly: true,
    sameSite,
    secure: sameSite === "none" || process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000,
    path: "/",
  };
};

function perfilValido(perfil) {
  return typeof perfil === "string" && Object.prototype.hasOwnProperty.call(PERFIS, perfil);
}

const CARACTERES_SENHA = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%";

function gerarSenha(tamanho = 12) {
  const bytes = crypto.randomBytes(tamanho * 2);
  let senha = "";
  for (let i = 0; i < tamanho; i++) {
    senha += CARACTERES_SENHA[bytes[i] % CARACTERES_SENHA.length];
  }
  return senha;
}

function semSenha(instancia) {
  const { senha: _, totp_secret: __, ...dados } = instancia.toJSON();
  return dados;
}

function paginacao(query, limiteMax = 100) {
  const pagina = Math.max(1, parseInt(query.pagina, 10) || 1);
  const limite = Math.min(limiteMax, Math.max(1, parseInt(query.limite, 10) || 25));
  return { pagina, limite, offset: (pagina - 1) * limite };
}

function erroComStatus(mensagem, status) {
  const e = new Error(mensagem);
  e.status = status;
  return e;
}

async function criarUsuarioDeOrg(organizacaoId, dados, opcoes = {}) {
  const { nome, email, senha, perfil, funcao, permissoes } = dados;
  if (!nome || !String(nome).trim() || !email || !String(email).trim()) {
    throw erroComStatus("Nome e email do utilizador são obrigatórios", 422);
  }
  if (perfil !== undefined && !perfilValido(perfil)) {
    throw erroComStatus("Perfil inválido", 422);
  }
  const existe = await Usuario.findOne({ where: { email }, transaction: opcoes.transaction });
  if (existe) throw erroComStatus("Já existe um utilizador com este email", 409);
  await garantirVagaUtilizador(organizacaoId, { transaction: opcoes.transaction });
  const hash = await bcrypt.hash(senha, 10);
  return Usuario.create({
    organizacao_id: organizacaoId,
    nome,
    email,
    senha: hash,
    perfil: perfil || "producao",
    funcao: funcao || perfil || "operador",
    permissoes: permissoes || null,
  }, opcoes.transaction ? { transaction: opcoes.transaction } : undefined);
}

exports.login = async (req, res) => {
  try {
    const { email, senha, codigo } = req.body;
    if (!email || !senha) {
      return res.status(422).json({ erro: "Email e senha são obrigatórios" });
    }
    if (!process.env.SECRET_SUPORTE) {
      return res.status(500).json({ erro: "SECRET_SUPORTE não configurado no servidor" });
    }
    const usuario = await SuporteUsuario.findOne({ where: { email } });
    if (!usuario || !usuario.ativo || !(await bcrypt.compare(senha, usuario.senha))) {
      registarFalha(req);
      await loginLog.registrar({
        email,
        sucesso: false,
        ip: req.ip,
        user_agent: req.headers?.["user-agent"] || null,
      });
      await suporteAuditoria.registar(req, "suporte.login_falha", { tipo: "suporte_usuario", id: usuario?.id ?? null }, { email });
      return res.status(401).json({ erro: "Credenciais inválidas" });
    }

    // 2FA: contas com TOTP confirmado exigem código de 6 dígitos válido.
    if (usuario.totp_confirmado && usuario.totp_secret) {
      const segredo = totp.decifrarSegredo(usuario.totp_secret);
      if (!segredo || !totp.verificarCodigo(segredo, codigo)) {
        registarFalha(req);
        await loginLog.registrar({
          email,
          sucesso: false,
          ip: req.ip,
          user_agent: req.headers?.["user-agent"] || null,
        });
        await suporteAuditoria.registar(req, "suporte.login_falha_2fa", { tipo: "suporte_usuario", id: usuario.id }, { email });
        return res.status(401).json({ erro: "Código de verificação inválido. Confira o código da app de autenticação.", precisa_totp: true });
      }
    }

    limparFalhas(req);
    await loginLog.registrar({
      email,
      sucesso: true,
      ip: req.ip,
      user_agent: req.headers?.["user-agent"] || null,
    });
    await suporteAuditoria.registar(req, "suporte.login", { tipo: "suporte_usuario", id: usuario.id }, { nome: usuario.nome });
    const token = jwt.sign(
      {
        id: usuario.id,
        tipo: "suporte",
        tv: Number(usuario.token_version || 0),
        jti: crypto.randomUUID(),
      },
      process.env.SECRET_SUPORTE,
      { expiresIn: "8h" }
    );
    // Sessão principal via cookie HttpOnly; o token no corpo mantém-se apenas
    // como reserva para ambientes locais onde o browser não envia o cookie.
    res.cookie(COOKIE_SESSAO, token, COOKIE_OPTS());
    return res.json({ token, usuario: semSenha(usuario) });
  } catch (e) {
    console.error("Erro no login de suporte:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.logout = (req, res) => {
  try {
    const token = tokenDoPedido(req);
    if (token) {
      const decoded = jwt.verify(token, process.env.SECRET_SUPORTE);
      revogar(decoded.jti, decoded.exp);
    }
  } catch {
    // token já inválido/expirado: nada a revogar
  }
  res.clearCookie(COOKIE_SESSAO, { ...COOKIE_OPTS(), maxAge: undefined });
  return res.json({ mensagem: "Sessão terminada" });
};

exports.totpEstado = (req, res) => {
  return res.json({ activo: !!req.suporte.totp_confirmado });
};

exports.totpGerar = async (req, res) => {
  try {
    const segredo = totp.gerarSegredo();
    await req.suporte.update({ totp_secret: totp.cifrarSegredo(segredo), totp_confirmado: false });
    await suporteAuditoria.registar(req, "suporte.2fa_gerar", { tipo: "suporte_usuario", id: req.suporte.id }, { estado: "por_confirmar" });
    const nome = encodeURIComponent(`KAMGEST Suporte (${req.suporte.email})`);
    const uri = `otpauth://totp/${nome}?secret=${segredo}&issuer=KAMGEST`;
    return res.json({ segredo, uri });
  } catch (e) {
    console.error("Erro ao gerar 2FA:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.totpConfirmar = async (req, res) => {
  try {
    const { codigo } = req.body;
    const segredo = totp.decifrarSegredo(req.suporte.totp_secret);
    if (!segredo) {
      return res.status(400).json({ erro: "Gere primeiro um código QR na opção «Activar»." });
    }
    if (!totp.verificarCodigo(segredo, codigo)) {
      return res.status(400).json({ erro: "Código inválido. Confirme que o relógio do telefone está certo e tente de novo." });
    }
    await req.suporte.update({ totp_confirmado: true });
    await suporteAuditoria.registar(req, "suporte.2fa_activar", { tipo: "suporte_usuario", id: req.suporte.id }, { activo: true });
    return res.json({ mensagem: "Verificação em dois passos activada.", activo: true });
  } catch (e) {
    console.error("Erro ao confirmar 2FA:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.totpDesactivar = async (req, res) => {
  try {
    const { senha, codigo } = req.body;
    if (!senha || !(await bcrypt.compare(senha, req.suporte.senha))) {
      return res.status(401).json({ erro: "Senha incorrecta. Confirme a senha para desactivar o 2FA." });
    }
    // Exigir o código atual impede que uma sessão roubada desligue o 2FA.
    if (req.suporte.totp_confirmado) {
      const segredo = totp.decifrarSegredo(req.suporte.totp_secret);
      if (!segredo || !totp.verificarCodigo(segredo, codigo)) {
        return res.status(401).json({ erro: "Código de verificação inválido. Indique o código atual da app de autenticação." });
      }
    }
    await req.suporte.update({ totp_secret: null, totp_confirmado: false });
    await suporteAuditoria.registar(req, "suporte.2fa_desactivar", { tipo: "suporte_usuario", id: req.suporte.id }, { activo: false });
    return res.json({ mensagem: "Verificação em dois passos desactivada.", activo: false });
  } catch (e) {
    console.error("Erro ao desactivar 2FA:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.estado = (req, res) => {
  return res.json({ usuario: semSenha(req.suporte) });
};

exports.resumo = async (req, res) => {
  try {
    const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const desde30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [totalOrgs, orgsAtivas, totalUsuarios, usuariosAtivos, logins7d, falhas7d, orgsComAcesso, serieRows] =
      await Promise.all([
        Organizacao.count(),
        Organizacao.count({ where: { ativo: true } }),
        Usuario.count(),
        Usuario.count({ where: { ativo: true } }),
        LoginLog.count({ where: { createdAt: { [Op.gte]: desde }, sucesso: true } }),
        LoginLog.count({ where: { createdAt: { [Op.gte]: desde }, sucesso: false } }),
        LoginLog.findAll({
          attributes: [[fn("DISTINCT", col("organizacao_id")), "org"]],
          where: {
            createdAt: { [Op.gte]: desde },
            sucesso: true,
            organizacao_id: { [Op.ne]: null },
          },
          raw: true,
        }),
        LoginLog.findAll({
          attributes: [
            [fn("DATE", col("createdAt")), "dia"],
            [fn("SUM", literal("CASE WHEN sucesso = 1 THEN 1 ELSE 0 END")), "sucessos"],
            [fn("SUM", literal("CASE WHEN sucesso = 0 THEN 1 ELSE 0 END")), "falhas"],
          ],
          where: { createdAt: { [Op.gte]: desde30 } },
          group: [fn("DATE", col("createdAt"))],
          order: [[fn("DATE", col("createdAt")), "ASC"]],
          raw: true,
        }),
      ]);
    return res.json({
      organizacoes: {
        total: totalOrgs,
        ativas: orgsAtivas,
        inativas: totalOrgs - orgsAtivas,
        comAcesso7d: orgsComAcesso.length,
      },
      utilizadores: { total: totalUsuarios, ativos: usuariosAtivos },
      acessos7d: { sucesso: logins7d, falhas: falhas7d },
      serie: (serieRows || []).map((r) => ({
        dia: r.dia instanceof Date ? r.dia.toISOString().slice(0, 10) : String(r.dia).slice(0, 10),
        sucessos: Number(r.sucessos) || 0,
        falhas: Number(r.falhas) || 0,
      })),
    });
  } catch (e) {
    console.error("Erro no resumo de suporte:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.listarOrganizacoes = async (req, res) => {
  try {
    const { pagina, limite, offset } = paginacao(req.query);
    const where = {};
    const busca = String(req.query.busca || "").trim();
    if (busca) {
      where[Op.or] = [
        { nome: { [Op.like]: `%${busca}%` } },
        { sigla: { [Op.like]: `%${busca}%` } },
        { email: { [Op.like]: `%${busca}%` } },
        { nif: { [Op.like]: `%${busca}%` } },
      ];
    }
    if (req.query.ativo === "1" || req.query.ativo === "true") where.ativo = true;
    if (req.query.ativo === "0" || req.query.ativo === "false") where.ativo = false;

    const total = await Organizacao.count({ where });
    const orgs = await Organizacao.findAll({
      where,
      include: [{ model: Plano, as: "plano", attributes: ["id", "nome"] }],
      order: [["nome", "ASC"]],
      offset,
      limit: limite,
    });

    const ids = orgs.map((o) => o.id);
    let ultimos = [];
    let totais = [];
    if (ids.length) {
      const [l, t] = await Promise.all([
        LoginLog.findAll({
          attributes: ["organizacao_id", [fn("MAX", col("createdAt")), "ultimo"]],
          where: { organizacao_id: { [Op.in]: ids }, sucesso: true },
          group: ["organizacao_id"],
          raw: true,
        }),
        Usuario.findAll({
          attributes: ["organizacao_id", [fn("COUNT", col("id")), "total"]],
          where: { organizacao_id: { [Op.in]: ids } },
          group: ["organizacao_id"],
          raw: true,
        }),
      ]);
      ultimos = l;
      totais = t;
    }
    const mapaUltimos = Object.fromEntries(ultimos.map((r) => [r.organizacao_id, r.ultimo]));
    const mapaTotais = Object.fromEntries(totais.map((r) => [r.organizacao_id, Number(r.total)]));

    return res.json({
      itens: orgs.map((o) => ({
        ...o.toJSON(),
        plano_nome: o.plano?.nome || null,
        utilizadores: mapaTotais[o.id] || 0,
        ultimoAcesso: mapaUltimos[o.id] || null,
      })),
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    });
  } catch (e) {
    console.error("Erro ao listar organizações (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar organizações" });
  }
};

exports.criarOrganizacao = async (req, res) => {
  try {
    const { nome, sigla, nif, email, telefone, endereco, website, plano_id, admin } = req.body || {};
    if (!nome || !String(nome).trim()) {
      return res.status(422).json({ erro: "O nome da organização é obrigatório" });
    }
    let planoId = null;
    if (plano_id !== undefined && plano_id !== null && plano_id !== "") {
      planoId = parseInt(plano_id, 10);
      const plano = Number.isFinite(planoId) ? await Plano.findByPk(planoId) : null;
      if (!plano) return res.status(422).json({ erro: "Plano inválido." });
    }
    const org = await Organizacao.create({ nome, sigla, nif, email, telefone, endereco, website, plano_id: planoId });
    const resposta = { organizacao: org.toJSON() };
    if (admin && (admin.nome || admin.email)) {
      const senhaGerada = admin.senha || gerarSenha();
      await criarUsuarioDeOrg(org.id, { ...admin, senha: senhaGerada });
      resposta.credenciais = { email: admin.email, senha: senhaGerada, gerada: !admin.senha };
    }
    await suporteAuditoria.registar(req, "criar_organizacao", { tipo: "organizacao", id: org.id }, {
      nome: org.nome,
      admin_email: admin?.email || null,
      admin_senha_gerada: !admin?.senha,
    });
    return res.status(201).json(resposta);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    console.error("Erro ao criar organização (suporte):", e);
    return res.status(500).json({ erro: "Erro ao criar organização" });
  }
};

exports.obterOrganizacao = async (req, res) => {
  try {
    const org = await Organizacao.findByPk(req.params.id, {
      include: [{ model: Plano, as: "plano", attributes: ["id", "nome", "preco_mensal"] }],
    });
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    const [utilizadores, ultimoAcesso, totalAcessos] = await Promise.all([
      Usuario.count({ where: { organizacao_id: org.id } }),
      LoginLog.max("createdAt", { where: { organizacao_id: org.id, sucesso: true } }),
      LoginLog.count({ where: { organizacao_id: org.id, sucesso: true } }),
    ]);
    return res.json({ ...org.toJSON(), utilizadores, ultimoAcesso, totalAcessos });
  } catch (e) {
    console.error("Erro ao obter organização (suporte):", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.atualizarOrganizacao = async (req, res) => {
  try {
    const org = await Organizacao.findByPk(req.params.id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    const { nome, sigla, nif, email, telefone, endereco, website, ativo, plano_id } = req.body || {};
    const alterados = [];
    if (plano_id !== undefined) {
      if (plano_id === null || plano_id === "") {
        org.plano_id = null;
      } else {
        const planoId = parseInt(plano_id, 10);
        const plano = Number.isFinite(planoId) ? await Plano.findByPk(planoId) : null;
        if (!plano) return res.status(422).json({ erro: "Plano inválido." });
        org.plano_id = planoId;
      }
      alterados.push("plano_id");
    }
    if (nome !== undefined) { org.nome = nome; alterados.push("nome"); }
    if (sigla !== undefined) { org.sigla = sigla; alterados.push("sigla"); }
    if (nif !== undefined) { org.nif = nif; alterados.push("nif"); }
    if (email !== undefined) { org.email = email; alterados.push("email"); }
    if (telefone !== undefined) { org.telefone = telefone; alterados.push("telefone"); }
    if (endereco !== undefined) { org.endereco = endereco; alterados.push("endereco"); }
    if (website !== undefined) { org.website = website; alterados.push("website"); }
    if (ativo !== undefined) { org.ativo = !!ativo; alterados.push("ativo"); }
    await org.save();
    await suporteAuditoria.registar(req, "atualizar_organizacao", { tipo: "organizacao", id: org.id }, {
      campos: alterados,
      ativo: org.ativo,
    });
    return res.json(org.toJSON());
  } catch (e) {
    console.error("Erro ao atualizar organização (suporte):", e);
    return res.status(500).json({ erro: "Erro ao atualizar organização" });
  }
};

exports.listarUsuarios = async (req, res) => {
  try {
    const org = await Organizacao.findByPk(req.params.id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    const usuarios = await Usuario.findAll({
      where: { organizacao_id: org.id },
      attributes: SEM_SENHA,
      order: [["nome", "ASC"]],
    });
    const ids = usuarios.map((u) => u.id);
    let ultimos = [];
    if (ids.length) {
      ultimos = await LoginLog.findAll({
        attributes: ["usuario_id", [fn("MAX", col("createdAt")), "ultimo"]],
        where: { usuario_id: { [Op.in]: ids }, sucesso: true },
        group: ["usuario_id"],
        raw: true,
      });
    }
    const mapa = Object.fromEntries(ultimos.map((r) => [r.usuario_id, r.ultimo]));
    return res.json(
      usuarios.map((u) => ({ ...u.toJSON(), ultimoAcesso: mapa[u.id] || null }))
    );
  } catch (e) {
    console.error("Erro ao listar utilizadores (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar utilizadores" });
  }
};

exports.criarUsuario = async (req, res) => {
  try {
    const org = await Organizacao.findByPk(req.params.id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    const senhaGerada = req.body?.senha || gerarSenha();
    const novo = await criarUsuarioDeOrg(org.id, { ...req.body, senha: senhaGerada });
    await suporteAuditoria.registar(req, "criar_usuario", { tipo: "usuario", id: novo.id }, {
      organizacao_id: org.id,
      email: novo.email,
      perfil: novo.perfil,
      senha_gerada: !req.body?.senha,
    });
    return res.status(201).json({
      usuario: semSenha(novo),
      credenciais: { email: novo.email, senha: senhaGerada, gerada: !req.body?.senha },
    });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    console.error("Erro ao criar utilizador (suporte):", e);
    return res.status(500).json({ erro: "Erro ao criar utilizador" });
  }
};

exports.atualizarUsuario = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.params.id);
    if (!usuario) return res.status(404).json({ erro: "Utilizador não encontrado" });
    const { nome, email, perfil, funcao, permissoes, ativo, senha } = req.body || {};
    if (perfil !== undefined && !perfilValido(perfil)) {
      return res.status(422).json({ erro: "Perfil inválido" });
    }
    const senhaReposta = !!(senha && String(senha).trim());
    const alterados = [];
    let revogarSessoes = false;
    if (nome !== undefined) { usuario.nome = nome; alterados.push("nome"); }
    if (email !== undefined) { usuario.email = email; alterados.push("email"); revogarSessoes = true; }
    if (perfil !== undefined) { usuario.perfil = perfil; alterados.push("perfil"); revogarSessoes = true; }
    if (funcao !== undefined) { usuario.funcao = funcao; alterados.push("funcao"); }
    if (permissoes !== undefined) { usuario.permissoes = permissoes; alterados.push("permissoes"); revogarSessoes = true; }
    if (ativo !== undefined) { usuario.ativo = !!ativo; alterados.push("ativo"); revogarSessoes = true; }
    if (senhaReposta) {
      usuario.senha = await bcrypt.hash(senha, 10);
      alterados.push("senha");
      revogarSessoes = true;
    }
    // Mudanças de identidade/permissões invalidam imediatamente as sessões
    // antigas desse utilizador (o token deixa de bater com token_version).
    if (revogarSessoes) {
      usuario.token_version = Number(usuario.token_version || 0) + 1;
      alterados.push("sessoes_revogadas");
    }
    await usuario.save();
    await suporteAuditoria.registar(
      req,
      senhaReposta ? "repor_senha" : "atualizar_usuario",
      { tipo: "usuario", id: usuario.id },
      { organizacao_id: usuario.organizacao_id, email: usuario.email, campos: alterados }
    );
    return res.json(semSenha(usuario));
  } catch (e) {
    console.error("Erro ao atualizar utilizador (suporte):", e);
    return res.status(500).json({ erro: "Erro ao atualizar utilizador" });
  }
};

exports.listarAuditoria = async (req, res) => {
  try {
    const { pagina, limite, offset } = paginacao(req.query);
    const where = {};
    if (req.query.acao) where.acao = String(req.query.acao).slice(0, 50);
    const busca = String(req.query.busca || "").trim();
    if (busca) {
      where[Op.or] = [
        { acao: { [Op.like]: `%${busca}%` } },
        { detalhe: { [Op.like]: `%${busca}%` } },
      ];
    }
    const total = await SuporteAuditoria.count({ where });
    const logs = await SuporteAuditoria.findAll({
      where,
      include: [{ model: SuporteUsuario, attributes: ["id", "nome", "email"] }],
      order: [["id", "DESC"]],
      offset,
      limit: limite,
    });
    return res.json({
      itens: logs.map((l) => ({
        id: l.id,
        acao: l.acao,
        alvo_tipo: l.alvo_tipo,
        alvo_id: l.alvo_id,
        detalhe: l.detalhe,
        ip: l.ip,
        criado_em: l.createdAt ?? null,
        suporte: l.SuporteUsuario
          ? { id: l.SuporteUsuario.id, nome: l.SuporteUsuario.nome, email: l.SuporteUsuario.email }
          : null,
      })),
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    });
  } catch (e) {
    console.error("Erro ao listar auditoria (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar auditoria" });
  }
};

exports.listarPedidosDemonstracao = async (req, res) => {
  try {
    const { pagina, limite, offset } = paginacao(req.query);
    const where = {};
    const busca = String(req.query.busca || "").trim();
    if (busca) {
      where[Op.or] = [
        { nome: { [Op.like]: `%${busca}%` } },
        { empresa: { [Op.like]: `%${busca}%` } },
        { email: { [Op.like]: `%${busca}%` } },
      ];
    }

    const total = await PedidoDemonstracao.count({ where });
    const pedidos = await PedidoDemonstracao.findAll({
      where,
      order: [["id", "DESC"]],
      offset,
      limit: limite,
    });
    return res.json({
      itens: pedidos.map((p) => ({
        id: p.id,
        nome: p.nome,
        empresa: p.empresa,
        email: p.email,
        telefone: p.telefone,
        mensagem: p.mensagem,
        consentimento: p.consentimento,
        estado: p.estado,
        origem: p.origem,
        organizacao_id: p.organizacao_id ?? null,
        criado_em: p.createdAt ?? null,
      })),
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    });
  } catch (e) {
    console.error("Erro ao listar pedidos de demonstração (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar pedidos de demonstração" });
  }
};

// POST /api/suporte/pedidos-demonstracao/:id/converter
// Cria a organização e o administrador a partir de um pedido de demonstração.
// A senha é gerada automaticamente e devolvida uma única vez nesta resposta
// (não há envio de email configurado; o suporte entrega-a ao cliente).
exports.converterPedidoDemonstracao = async (req, res) => {
  let t = null;
  try {
    const body = req.body || {};
    t = await sequelize.transaction();

    const pedido = await PedidoDemonstracao.findByPk(req.params.id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!pedido) {
      await t.rollback();
      t = null;
      return res.status(404).json({ erro: "Pedido não encontrado" });
    }
    const estado = String(pedido.estado || "").toLowerCase();
    if (estado === "convertido" || pedido.organizacao_id) {
      await t.rollback();
      t = null;
      return res.status(409).json({ erro: "Este pedido já foi convertido em conta." });
    }
    if (estado === "fechado") {
      await t.rollback();
      t = null;
      return res.status(400).json({ erro: "Este pedido está fechado. Reabra-o antes de criar a conta." });
    }

    let planoId = null;
    let plano = null;
    if (body.plano_id !== undefined && body.plano_id !== null && body.plano_id !== "") {
      planoId = parseInt(body.plano_id, 10);
      plano = Number.isFinite(planoId)
        ? await Plano.findOne({ where: { id: planoId, activo: true }, transaction: t })
        : null;
      if (!plano) {
        await t.rollback();
        t = null;
        return res.status(422).json({ erro: "Plano inválido ou indisponível." });
      }
    } else {
      plano = await Plano.findOne({
        where: { nome: "Teste (7 dias)", activo: true },
        transaction: t,
      });
      planoId = plano ? plano.id : null;
    }

    // Conta criada a partir de demonstração tem sempre um período de teste
    // (7 dias por omissão, ajustável pelo suporte).
    let dias = parseInt(body.dias, 10);
    if (!Number.isFinite(dias) || dias <= 0) dias = plano?.duracao_dias || 7;
    dias = Math.max(1, Math.min(dias, 365));
    const dataInicio = hojeISO();
    const dataFim = dataDaquiADias(dias);

    const nomeOrganizacao = String(body.nome_organizacao || pedido.empresa || "").trim().slice(0, 200);
    if (nomeOrganizacao.length < 2) {
      await t.rollback();
      t = null;
      return res.status(422).json({ erro: "Indique o nome da organização." });
    }
    const emailAdmin = String(body.email_admin || pedido.email || "").trim().toLowerCase().slice(0, 100);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailAdmin)) {
      await t.rollback();
      t = null;
      return res.status(422).json({ erro: "Indique um e-mail válido para o administrador." });
    }
    const nomeAdmin = String(body.nome_admin || pedido.nome || "Administrador").trim().slice(0, 150) || "Administrador";

    if (await Usuario.findOne({ where: { email: emailAdmin }, transaction: t })) {
      await t.rollback();
      t = null;
      return res.status(409).json({ erro: "Já existe uma conta com este e-mail." });
    }
    if (await Organizacao.findOne({ where: { nome: nomeOrganizacao }, transaction: t })) {
      await t.rollback();
      t = null;
      return res.status(409).json({ erro: "Já existe uma organização com este nome." });
    }

    const senha = gerarSenha(12);
    const org = await Organizacao.create({
      nome: nomeOrganizacao,
      email: emailAdmin,
      telefone: String(pedido.telefone || "").trim().slice(0, 20) || null,
      plano_id: planoId,
      ativo: true,
    }, { transaction: t });

    const admin = await criarUsuarioDeOrg(org.id, {
      nome: nomeAdmin,
      email: emailAdmin,
      senha,
      perfil: "admin",
      funcao: "admin",
    }, { transaction: t });

    const subscricao = await Subscricao.create({
      organizacao_id: org.id,
      plano_id: planoId,
      pedido_demonstracao_id: pedido.id,
      tipo: "Teste",
      data_inicio: dataInicio,
      data_fim: dataFim,
      estado: "Activa",
      observacoes: "Conta criada a partir de pedido de demonstração.",
    }, { transaction: t });

    await pedido.update({ estado: "convertido", organizacao_id: org.id }, { transaction: t });
    await t.commit();
    t = null;

    await suporteAuditoria.registar(
      req,
      "converter_pedido_demonstracao",
      { tipo: "pedido_demonstracao", id: pedido.id },
      {
        organizacao_id: org.id,
        organizacao: org.nome,
        plano_id: planoId,
        plano: plano?.nome || null,
        admin_email: admin.email,
        senha_gerada: true,
        dias,
        data_fim: dataFim,
      }
    );

    return res.status(201).json({
      mensagem: "Conta criada com sucesso.",
      pedido_id: pedido.id,
      organizacao: { id: org.id, nome: org.nome, plano_id: org.plano_id },
      administrador: { id: admin.id, nome: admin.nome, email: admin.email },
      subscricao: {
        id: subscricao.id,
        tipo: subscricao.tipo,
        data_inicio: subscricao.data_inicio,
        data_fim: subscricao.data_fim,
        estado: subscricao.estado,
        dias,
      },
      credenciais: { email: admin.email, senha, gerada: true },
    });
  } catch (e) {
    if (t) await t.rollback().catch(() => {});
    if (e.status) return res.status(e.status).json({ erro: e.message });
    if (e.name === "SequelizeUniqueConstraintError") {
      return res.status(409).json({ erro: "Já existe uma conta ou organização com estes dados." });
    }
    console.error("Erro ao converter pedido de demonstração:", e);
    return res.status(500).json({ erro: "Erro ao criar a conta do cliente" });
  }
};

exports.listarAcessos = async (req, res) => {
  try {
    const { pagina, limite, offset } = paginacao(req.query);
    const where = {};
    if (req.query.org_id) where.organizacao_id = Number(req.query.org_id);
    if (req.query.so_sucessos === "1" || req.query.so_sucessos === "true") where.sucesso = true;
    if (req.query.so_sucessos === "0" || req.query.so_sucessos === "false") where.sucesso = false;
    const busca = String(req.query.busca || "").trim();
    if (busca) where.email = { [Op.like]: `%${busca}%` };

    const total = await LoginLog.count({ where });
    const logs = await LoginLog.findAll({
      where,
      include: [{ model: Usuario, attributes: ["id", "nome"] }],
      order: [["createdAt", "DESC"]],
      offset,
      limit: limite,
    });
    return res.json({
      itens: logs.map((l) => ({
        ...l.toJSON(),
        usuario_nome: l.Usuario?.nome || null,
      })),
      total,
      pagina,
      limite,
      totalPaginas: Math.max(1, Math.ceil(total / limite)),
    });
  } catch (e) {
    console.error("Erro ao listar acessos (suporte):", e);
    return res.status(500).json({ erro: "Erro ao listar acessos" });
  }
};
