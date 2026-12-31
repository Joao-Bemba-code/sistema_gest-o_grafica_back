const { Organizacao, Sistema, Seguranca, Usuario, AgtConfiguracao } = require("../models");
const auditoria = require("../services/auditoria");
const { obterConfigAGT, agtPronto, configSoftwareAGT } = require("../services/agtConfig");
const { cifrar } = require("../services/agtSegredos");
const { sanitizarHtml } = require("../services/htmlSeguro");
const { estadoConfigSghr, guardarConfigSghr } = require("../services/sghrConfig");
const sghrColaboradores = require("../services/sghrColaboradores");

exports.buscarOrganizacao = async (req, res) => {
  try {
    let org = await Organizacao.findByPk(req.organizacao_id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    return res.json(org);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar organização" });
  }
};

exports.guardarOrganizacao = async (req, res) => {
  try {
    const { nome, nif, email, telefone, endereco, website, sigla, template_contrato, banco_nome, banco_iban, banco_conta, valor_hora_servicos } = req.body;
    const org = await Organizacao.findByPk(req.organizacao_id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    await org.update({ nome, nif, email, telefone, endereco, website, sigla, template_contrato: sanitizarHtml(template_contrato), banco_nome, banco_iban, banco_conta, valor_hora_servicos: valor_hora_servicos !== undefined ? Number(valor_hora_servicos) || 0 : org.valor_hora_servicos });
    return res.json(org);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao guardar organização" });
  }
};

exports.buscarSistema = async (req, res) => {
  try {
    let sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    if (!sistema) {
      sistema = await Sistema.create({ organizacao_id: req.organizacao_id });
    }
    return res.json(sistema);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar parâmetros do sistema" });
  }
};

exports.guardarSistema = async (req, res) => {
  try {
    const {
      idioma, formato_data, moeda, fuso_horario, dias_aviso_ferias, limite_ficheiros,
      compras_exige_aprovacao, compras_alcada_valor, compras_alcada_valor_superior,
      compras_min_cotacoes, compras_cotacoes_acima,
      limite_divida_cliente, prazo_divida_dias, juro_divida_percentual,
      desconto_divida_percentual, desconto_prazo_dias,
    } = req.body;
    let sistema = await Sistema.findOne({ where: { organizacao_id: req.organizacao_id } });
    if (!sistema) {
      sistema = await Sistema.create({ organizacao_id: req.organizacao_id });
    }

    // Alçadas de compras (manual GK-CP-MCP-001/2026): a alçada autónoma tem de
    // ser positiva e a alçada da Direção não pode ficar abaixo dela.
    const alcada = compras_alcada_valor !== undefined
      ? Number(compras_alcada_valor) || 0
      : Number(sistema.compras_alcada_valor) || 0;
    const alcadaSuperior = compras_alcada_valor_superior !== undefined
      ? Number(compras_alcada_valor_superior) || 0
      : Number(sistema.compras_alcada_valor_superior) || 0;
    const minCotacoes = compras_min_cotacoes !== undefined
      ? Math.floor(Number(compras_min_cotacoes)) || 0
      : Number(sistema.compras_min_cotacoes) || 0;
    const cotacoesAcima = compras_cotacoes_acima !== undefined
      ? Number(compras_cotacoes_acima) || 0
      : Number(sistema.compras_cotacoes_acima) || 0;

    if (!(alcada > 0)) {
      return res.status(422).json({ erro: "A alçada do Responsável de Compras deve ser maior que zero. Para desactivar o controlo use o interruptor de aprovação." });
    }
    if (alcadaSuperior < alcada) {
      return res.status(422).json({ erro: "A alçada da Direção não pode ser inferior à alçada do Responsável de Compras." });
    }
    if (minCotacoes < 1) {
      return res.status(422).json({ erro: "O número mínimo de cotações deve ser pelo menos 1." });
    }
    if (cotacoesAcima < 0) {
      return res.status(422).json({ erro: "O valor a partir do qual se exigem cotações não pode ser negativo." });
    }

    const antes = {
      compras_exige_aprovacao: !!sistema.compras_exige_aprovacao,
      compras_alcada_valor: Number(sistema.compras_alcada_valor) || 0,
      compras_alcada_valor_superior: Number(sistema.compras_alcada_valor_superior) || 0,
      compras_min_cotacoes: Number(sistema.compras_min_cotacoes) || 0,
      compras_cotacoes_acima: Number(sistema.compras_cotacoes_acima) || 0,
    };

    await sistema.update({
      idioma, formato_data, moeda, fuso_horario, dias_aviso_ferias, limite_ficheiros,
      compras_exige_aprovacao: compras_exige_aprovacao !== undefined ? !!compras_exige_aprovacao : sistema.compras_exige_aprovacao,
      compras_alcada_valor: alcada,
      compras_alcada_valor_superior: alcadaSuperior,
      compras_min_cotacoes: minCotacoes,
      compras_cotacoes_acima: cotacoesAcima,
      limite_divida_cliente: limite_divida_cliente !== undefined
        ? Math.max(0, Number(limite_divida_cliente) || 0)
        : sistema.limite_divida_cliente,
      prazo_divida_dias: prazo_divida_dias !== undefined
        ? Math.max(0, Math.floor(Number(prazo_divida_dias) || 0))
        : sistema.prazo_divida_dias,
      juro_divida_percentual: juro_divida_percentual !== undefined
        ? Math.min(100, Math.max(0, Number(juro_divida_percentual) || 0))
        : sistema.juro_divida_percentual,
      desconto_divida_percentual: desconto_divida_percentual !== undefined
        ? Math.min(100, Math.max(0, Number(desconto_divida_percentual) || 0))
        : sistema.desconto_divida_percentual,
      desconto_prazo_dias: desconto_prazo_dias !== undefined
        ? Math.max(0, Math.floor(Number(desconto_prazo_dias) || 0))
        : sistema.desconto_prazo_dias,
    });

    const depois = {
      compras_exige_aprovacao: !!sistema.compras_exige_aprovacao,
      compras_alcada_valor: Number(sistema.compras_alcada_valor) || 0,
      compras_alcada_valor_superior: Number(sistema.compras_alcada_valor_superior) || 0,
      compras_min_cotacoes: Number(sistema.compras_min_cotacoes) || 0,
      compras_cotacoes_acima: Number(sistema.compras_cotacoes_acima) || 0,
    };
    if (JSON.stringify(antes) !== JSON.stringify(depois)) {
      await auditoria.registrar({
        req,
        acao: "configuracao.compras",
        alvoTipo: "organizacao",
        alvoId: req.organizacao_id,
        detalhe: { antes, depois },
      });
    }
    return res.json(sistema);
  } catch (e) {
    console.error("Erro ao guardar parâmetros do sistema:", e);
    return res.status(500).json({ erro: "Erro ao guardar parâmetros do sistema" });
  }
};

exports.buscarSeguranca = async (req, res) => {
  try {
    let seguranca = await Seguranca.findOne({ where: { organizacao_id: req.organizacao_id } });
    if (!seguranca) {
      seguranca = await Seguranca.create({ organizacao_id: req.organizacao_id });
    }
    return res.json(seguranca);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar configurações de segurança" });
  }
};

exports.guardarSeguranca = async (req, res) => {
  try {
    const { tfa_ativo, forcar_senha, bloqueio_bruta, sessao_inativa } = req.body;
    let seguranca = await Seguranca.findOne({ where: { organizacao_id: req.organizacao_id } });
    if (!seguranca) {
      seguranca = await Seguranca.create({ organizacao_id: req.organizacao_id });
    }
    await seguranca.update({ tfa_ativo, forcar_senha, bloqueio_bruta, sessao_inativa });
    return res.json(seguranca);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao guardar configurações de segurança" });
  }
};

exports.uploadLogo = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ erro: "Nenhum ficheiro enviado" });
    const org = await Organizacao.findByPk(req.organizacao_id);
    if (!org) return res.status(404).json({ erro: "Organização não encontrada" });
    const logo_url = `/uploads/${req.file.filename}`;
    await org.update({ logo_url });
    return res.json({ logo_url });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao fazer upload do logo" });
  }
};

exports.buscarUtilizadorAtual = async (req, res) => {
  try {
    const user = await Usuario.findByPk(req.usuario.id, {
      attributes: { exclude: ["senha"] },
    });
    if (!user) return res.status(404).json({ erro: "Utilizador não encontrado" });
    return res.json(user);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar utilizador" });
  }
};

exports.buscarAgt = async (req, res) => {
  try {
    const cfg = await obterConfigAGT(req.organizacao_id);
    const linha = await AgtConfiguracao.findOne({ where: { organizacao_id: req.organizacao_id } });
    const software = configSoftwareAGT();
    return res.json({
      definida: !!linha,
      ativo: cfg.ativo,
      ambiente: cfg.ambiente,
      baseUrl: cfg.baseUrl,
      username: cfg.username,
      nif: cfg.nif,
      establishment: cfg.establishment,
      eacCode: cfg.eacCode,
      iva: cfg.ivaDefault,
      pronto: agtPronto(cfg),
      // Nunca devolver os segredos: só se estão definidos ou não.
      segredos: {
        senhaDefinida: !!cfg.password,
        taxpayerKeyDefinida: !!cfg.taxpayerKey,
      },
      software: {
        productId: software.productId,
        productVersion: software.productVersion,
        softwareValidationNumber: software.softwareValidationNumber,
        softwareKeyDefinida: !!software.softwareKey,
      },
    });
  } catch (e) {
    console.error("Erro ao buscar configuração AGT:", e);
    return res.status(500).json({ erro: "Erro ao buscar configuração AGT" });
  }
};

exports.guardarAgt = async (req, res) => {
  try {
    const b = req.body || {};
    let linha = await AgtConfiguracao.findOne({ where: { organizacao_id: req.organizacao_id } });
    const dados = {};
    if (b.ativo !== undefined) dados.ativo = !!b.ativo;
    if (b.ambiente !== undefined) {
      const amb = String(b.ambiente).toLowerCase();
      if (!["homologacao", "producao"].includes(amb)) {
        return res.status(422).json({ erro: "Ambiente inválido (use homologacao ou producao)" });
      }
      dados.ambiente = amb;
    }
    if (b.username !== undefined) dados.username = String(b.username || "").trim().slice(0, 120);
    if (b.senha !== undefined && b.senha !== "") dados.senha_cifrada = cifrar(b.senha);
    if (b.nif !== undefined) dados.nif = String(b.nif || "").trim().slice(0, 30);
    if (b.establishment !== undefined) dados.establishment = String(b.establishment || "SEDE").slice(0, 200);
    if (b.eac_code !== undefined) dados.eac_code = String(b.eac_code || "").trim().slice(0, 30);
    if (b.taxpayer_key !== undefined && b.taxpayer_key !== "") dados.taxpayer_key_cifrada = cifrar(b.taxpayer_key);
    if (b.iva !== undefined) dados.iva_default = Number(b.iva) || 0;

    if (linha) {
      await linha.update(dados);
    } else {
      linha = await AgtConfiguracao.create({ organizacao_id: req.organizacao_id, ...dados });
    }
    auditoria.registrar({
      req,
      acao: "configuracao.agt",
      alvoTipo: "organizacao",
      alvoId: req.organizacao_id,
      detalhe: { campos: Object.keys(dados).map((c) => (c.endsWith("_cifrada") ? "segredo" : c)) },
    });
    const cfg = await obterConfigAGT(req.organizacao_id);
    return res.json({ mensagem: "Configuração AGT guardada", definida: true, pronto: agtPronto(cfg) });
  } catch (e) {
    console.error("Erro ao guardar configuração AGT:", e);
    return res.status(500).json({ erro: "Erro ao guardar configuração AGT" });
  }
};

// Configuração da integração SGHR (Recursos Humanos) da própria empresa.
// A chave da API fica cifrada na BD e nunca é devolvida ao frontend.
exports.buscarSghr = async (req, res) => {
  try {
    const estado = await estadoConfigSghr(req.organizacao_id);
    const integracao = await sghrColaboradores.estadoIntegracao(req.organizacao_id);
    return res.json({ ...estado, integracao });
  } catch (e) {
    console.error("Erro ao ler configuração SGHR:", e);
    return res.status(500).json({ erro: "Erro ao ler configuração do SGHR" });
  }
};

exports.guardarSghr = async (req, res) => {
  try {
    const estado = await guardarConfigSghr(req.organizacao_id, req.body || {});
    auditoria.registrar({
      req,
      acao: "configuracao.sghr",
      alvoTipo: "organizacao",
      alvoId: req.organizacao_id,
      detalhe: {
        chave_definida: estado.api_key_definida,
        base_url: estado.base_url,
      },
    });
    const integracao = await sghrColaboradores.estadoIntegracao(req.organizacao_id);
    return res.json({ mensagem: "Configuração do SGHR guardada", ...estado, integracao });
  } catch (e) {
    if (e && e.status) return res.status(e.status).json({ erro: e.message });
    console.error("Erro ao guardar configuração SGHR:", e);
    return res.status(500).json({ erro: "Erro ao guardar configuração do SGHR" });
  }
};

exports.alterarEmail = async (req, res) => {
  try {
    const { novo_email, senha_atual } = req.body;
    const bcrypt = require("bcryptjs");
    const user = await Usuario.findByPk(req.usuario.id);
    if (!user) return res.status(404).json({ erro: "Utilizador não encontrado" });
    const valida = await bcrypt.compare(senha_atual, user.senha);
    if (!valida) return res.status(400).json({ erro: "Senha atual incorreta" });
    const email = String(novo_email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(422).json({ erro: "Email inválido" });
    }
    await user.update({
      email,
      token_version: Number(user.token_version || 0) + 1,
    });
    auditoria.registrar({
      req,
      acao: "configuracao.alterar_email",
      alvoTipo: "usuario",
      alvoId: user.id,
      detalhe: { novo_email: email },
    });
    return res.json({ mensagem: "Email alterado com sucesso" });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao alterar email" });
  }
};

exports.alterarSenha = async (req, res) => {
  try {
    const { senha_atual, nova_senha, confirmar_senha } = req.body;
    const bcrypt = require("bcryptjs");
    const user = await Usuario.findByPk(req.usuario.id);
    if (!user) return res.status(404).json({ erro: "Utilizador não encontrado" });
    const valida = await bcrypt.compare(senha_atual, user.senha);
    if (!valida) return res.status(400).json({ erro: "Senha atual incorreta" });
    if (!nova_senha || String(nova_senha).length < 8) {
      return res.status(422).json({ erro: "A nova senha deve ter pelo menos 8 caracteres" });
    }
    if (confirmar_senha !== undefined && String(confirmar_senha) !== String(nova_senha)) {
      return res.status(422).json({ erro: "A confirmação da senha não coincide" });
    }
    const hash = await bcrypt.hash(nova_senha, 10);
    await user.update({
      senha: hash,
      token_version: Number(user.token_version || 0) + 1,
    });
    auditoria.registrar({
      req,
      acao: "configuracao.alterar_senha",
      alvoTipo: "usuario",
      alvoId: user.id,
    });
    return res.json({ mensagem: "Senha alterada com sucesso" });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao alterar senha" });
  }
};
