const { PedidoDemonstracao } = require("../models");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function texto(valor, max) {
  if (typeof valor !== "string") return "";
  return valor.trim().slice(0, max);
}

// POST /api/publico/demonstracao
// Recebe o formulário da landing page. Rota pública (sem sessão), protegida
// por limite de pedidos no router.
exports.criarPedidoDemonstracao = async (req, res) => {
  try {
    const body = req.body || {};

    // Honeypot anti-spam: se vier preenchido, responde como sucesso sem gravar.
    if (texto(body.website, 200)) {
      return res.status(201).json({ ok: true });
    }

    const nome = texto(body.nome, 200);
    const empresa = texto(body.empresa, 200);
    const email = texto(body.email, 200).toLowerCase();
    const telefone = texto(body.telefone, 50);
    const mensagem = texto(body.mensagem, 4000);
    const origem = texto(body.origem, 100) || "landing";

    if (nome.length < 2) {
      return res.status(400).json({ erro: "Indique o seu nome completo." });
    }
    if (empresa.length < 2) {
      return res.status(400).json({ erro: "Indique o nome da empresa." });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ erro: "Indique um e-mail válido." });
    }
    if (mensagem.length < 8) {
      return res.status(400).json({ erro: "Descreva brevemente o que precisa." });
    }
    if (body.consentimento !== true) {
      return res.status(400).json({ erro: "É necessário autorizar o contacto para enviar o pedido." });
    }

    const pedido = await PedidoDemonstracao.create({
      nome,
      empresa,
      email,
      telefone: telefone || null,
      mensagem,
      consentimento: true,
      estado: "novo",
      origem,
    });

    return res.status(201).json({ ok: true, id: pedido.id });
  } catch (e) {
    console.error("Erro ao registar pedido de demonstração:", e);
    return res.status(500).json({ erro: "Não foi possível enviar o pedido. Tente novamente." });
  }
};
