const bcrypt = require("bcryptjs");
const { SuporteUsuario } = require("../models");
const logger = require("../config/logger");

// Conta inicial do painel de suporte.
//
// O painel não tem ecrã de criação de contas de suporte: a primeira conta tem
// de ser criada por SQL ou por aqui. Esta rotina corre no arranque do servidor
// e cria a conta apenas quando ainda não existe nenhuma com o mesmo email —
// nunca altera a senha de uma conta existente, para não repor credenciais a
// cada reinício.
//
// Variáveis opcionais:
//   SUPORTE_INICIAL_ATIVA=0        desliga a criação automática
//   SUPORTE_INICIAL_EMAIL=...      email da conta (por omissão o de baixo)
//   SUPORTE_INICIAL_NOME=...       nome apresentado na conta
//   SUPORTE_INICIAL_SENHA=...      senha em texto (sobrepõe a senha por omissão)
const EMAIL_PADRAO = "celestinomoniz@gmail.com";
const NOME_PADRAO = "Celestino Moniz";
// bcrypt (custo 10) de "admin123": a senha em texto não fica no repositório.
const SENHA_HASH_PADRAO = "$2b$10$ki3Slfvsg.EFMlgJo1VZnuLz2PDCZW8eIuTFiyLQjL9zsiSQdHutO";

async function garantirContaSuporteInicial() {
  if (String(process.env.SUPORTE_INICIAL_ATIVA || "1") === "0") return;
  const email = String(process.env.SUPORTE_INICIAL_EMAIL || EMAIL_PADRAO).trim().toLowerCase();
  if (!email) return;

  try {
    const existente = await SuporteUsuario.findOne({ where: { email } });
    if (existente) return;

    const nome = String(process.env.SUPORTE_INICIAL_NOME || NOME_PADRAO).trim() || "Suporte";
    const senha = process.env.SUPORTE_INICIAL_SENHA
      ? await bcrypt.hash(String(process.env.SUPORTE_INICIAL_SENHA), 10)
      : SENHA_HASH_PADRAO;

    await SuporteUsuario.create({
      nome,
      email,
      senha,
      ativo: true,
      token_version: 0,
    });
    logger.info("Conta inicial do painel de suporte criada", { email });
  } catch (e) {
    // Nunca impede o arranque do servidor.
    logger.error("Erro ao criar conta inicial do painel de suporte", { erro: e });
  }
}

module.exports = { garantirContaSuporteInicial };
