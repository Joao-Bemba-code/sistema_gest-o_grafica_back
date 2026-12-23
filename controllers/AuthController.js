const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { Usuario, Organizacao, Plano } = require("../models");
const { modulosDoPlano } = require("../services/permissoes");
const { obterAcessoOrganizacao } = require("../services/subscricoes");
const { registarFalha, limparFalhas } = require("../protect/loginLimit");
const loginLog = require("../services/loginLog");
const { COOKIE_SESSAO, tokenDoPedido } = require("../protect/auth");
const { revogar } = require("../protect/tokenRevogados");

function sameSiteCookie() {
  const valor = String(process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  return ["lax", "strict", "none"].includes(valor) ? valor : "lax";
}

const COOKIE_OPTS = () => {
  const sameSite = sameSiteCookie();
  return {
    httpOnly: true,
    sameSite,
    // SameSite=None exige Secure em todos os browsers.
    secure: sameSite === "none" || process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000,
    path: "/",
  };
};

function emitirToken(usuario) {
  return jwt.sign(
    {
      id: usuario.id,
      organizacao_id: usuario.organizacao_id,
      funcao: usuario.funcao,
      perfil: usuario.perfil,
      tv: Number(usuario.token_version || 0),
      tipo: "app",
      jti: crypto.randomUUID(),
    },
    process.env.SECRET,
    { expiresIn: "8h" }
  );
}

function semSenha(usuario) {
  const { senha: _, pin_hash: __, ...dados } = usuario.toJSON ? usuario.toJSON() : usuario;
  return dados;
}

// Inclui na resposta os módulos permitidos pelo plano da organização.
function comModulosDoPlano(usuario, plano) {
  return {
    ...semSenha(usuario),
    modulos_plano: modulosDoPlano(plano ? plano.modulos : null),
  };
}

const INCLUDE_ORGANIZACAO_PLANO = {
  model: Organizacao,
  include: [{ model: Plano, as: "plano", attributes: ["id", "nome", "modulos"] }],
};

function emailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""));
}

exports.login = async (req, res) => {
  try {
    const { email, senha } = req.body;
    if (!email || !senha) {
      return res.status(422).json({ erro: "Email e senha são obrigatórios" });
    }
    const ip = req.ip;
    const userAgent = req.headers?.["user-agent"] || null;
    const usuario = await Usuario.findOne({ where: { email }, include: [INCLUDE_ORGANIZACAO_PLANO] });

    // Resposta igual para conta inexistente, inativa ou senha errada: não se
    // revela quais emails existem no sistema (enumeração de contas).
    const credenciaisInvalidas = async (alvo, mensagem) => {
      registarFalha(req);
      await loginLog.registrar({
        organizacao_id: alvo?.organizacao_id,
        usuario_id: alvo?.id,
        email,
        sucesso: false,
        ip,
        user_agent: userAgent,
      });
      return res.status(401).json({ erro: mensagem });
    };

    if (!usuario) {
      return credenciaisInvalidas(null, "Credenciais inválidas");
    }
    if (!usuario.ativo || usuario.Organizacao?.ativo === false) {
      return credenciaisInvalidas(usuario, "Credenciais inválidas");
    }
    const senhaOk = await bcrypt.compare(senha, usuario.senha);
    if (!senhaOk) {
      return credenciaisInvalidas(usuario, "Credenciais inválidas");
    }
    const acesso = await obterAcessoOrganizacao(usuario.organizacao_id);
    if (acesso.expirado) {
      await loginLog.registrar({
        organizacao_id: usuario.organizacao_id,
        usuario_id: usuario.id,
        email,
        sucesso: false,
        ip,
        user_agent: userAgent,
      });
      return res.status(403).json({
        erro: "O período de teste terminou. Contacte o suporte para reactivar a conta.",
        teste_expirado: true,
      });
    }
    limparFalhas(req);
    await loginLog.registrar({
      organizacao_id: usuario.organizacao_id,
      usuario_id: usuario.id,
      email,
      sucesso: true,
      ip,
      user_agent: userAgent,
    });
    const token = emitirToken(usuario);
    // Sessão principal via cookie HttpOnly; o token no corpo mantém-se apenas
    // como reserva para ambientes locais onde o browser não envia o cookie.
    res.cookie(COOKIE_SESSAO, token, COOKIE_OPTS());
    return res.json({ token, usuario: comModulosDoPlano(usuario, acesso.plano) });
  } catch (e) {
    // Sem o erro nos logs do servidor (Render) um 500 no login era impossível
    // de diagnosticar: ficava só "Erro interno no servidor".
    console.error("Erro no login:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.logout = (req, res) => {
  // Invalida o token imediatamente (não basta apagar o cookie: um token
  // roubado continuaria válido até expirar).
  try {
    const token = tokenDoPedido(req);
    if (token) {
      const decoded = jwt.verify(token, process.env.SECRET);
      revogar(decoded.jti, decoded.exp);
    }
  } catch {
    // token já inválido/expirado: nada a revogar
  }
  res.clearCookie(COOKIE_SESSAO, { ...COOKIE_OPTS(), maxAge: undefined });
  return res.json({ mensagem: "Sessão terminada" });
};

exports.perfil = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.usuario.id, {
      attributes: { exclude: ["senha", "pin_hash"] },
      include: [INCLUDE_ORGANIZACAO_PLANO],
    });
    const acesso = await obterAcessoOrganizacao(usuario.organizacao_id);
    if (acesso.expirado) {
      return res.status(403).json({
        erro: "O período de teste terminou. Contacte o suporte para reactivar a conta.",
        teste_expirado: true,
      });
    }
    return res.json(comModulosDoPlano(usuario, acesso.plano));
  } catch (e) {
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};

exports.registrar = async (req, res) => {
  try {
    // Registo público fechado por omissão em qualquer ambiente. As contas são
    // criadas no painel de suporte; só abre com SIGRAF_REGISTRO_PUBLICO=true
    // quando houver um onboarding controlado explícito.
    const registoPublico = process.env.SIGRAF_REGISTRO_PUBLICO === "true";
    if (!registoPublico) {
      return res.status(403).json({
        erro: "O registo público está desativado. Contacte o suporte para criar a sua conta.",
      });
    }
    const { nome, senha, organizacao_nome } = req.body;
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!nome || !email || !senha || !organizacao_nome) {
      return res.status(422).json({ erro: "Nome, email, senha e organização são obrigatórios" });
    }
    if (!emailValido(email)) {
      return res.status(422).json({ erro: "Email inválido" });
    }
    if (String(senha).length < 8) {
      return res.status(422).json({ erro: "A senha deve ter pelo menos 8 caracteres" });
    }
    if (String(organizacao_nome).trim().length < 2) {
      return res.status(422).json({ erro: "Nome da organização inválido" });
    }
    const existe = await Usuario.findOne({ where: { email } });
    if (existe) return res.status(409).json({ erro: "Email já cadastrado" });
    const organizacao = await Organizacao.create({ nome: String(organizacao_nome).trim() });
    const hash = await bcrypt.hash(senha, 10);
    const usuario = await Usuario.create({
      organizacao_id: organizacao.id,
      nome: String(nome).trim().slice(0, 150),
      email,
      senha: hash,
      funcao: "admin",
      perfil: "admin",
    });
    await loginLog.registrar({
      organizacao_id: organizacao.id,
      usuario_id: usuario.id,
      email,
      sucesso: true,
      ip: req.ip,
      user_agent: req.headers?.["user-agent"] || null,
    });
    const token = emitirToken(usuario);
    res.cookie(COOKIE_SESSAO, token, COOKIE_OPTS());
    return res.status(201).json({
      mensagem: "Conta criada com sucesso",
      token,
      usuario: semSenha(usuario),
    });
  } catch (e) {
    console.error("Erro no registo:", e);
    return res.status(500).json({ erro: "Erro interno no servidor" });
  }
};
