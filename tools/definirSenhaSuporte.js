// Cria ou atualiza a senha de uma conta do painel de suporte.
//
// Uso:
//   node tools/definirSenhaSuporte.js <email> <senha> [nome]
//
// A conta é criada se ainda não existir. Se existir, só a senha é trocada.
// As sessões abertas dessa conta são revogadas (token_version).
const bcrypt = require("bcryptjs");
const { sequelize, SuporteUsuario } = require("../models");

async function main() {
  const [email, senha, nome] = process.argv.slice(2);
  if (!email || !senha) {
    console.error("Uso: node tools/definirSenhaSuporte.js <email> <senha> [nome]");
    process.exitCode = 1;
    return;
  }
  if (String(senha).length < 8) {
    console.error("A senha deve ter pelo menos 8 caracteres.");
    process.exitCode = 1;
    return;
  }

  const emailLimpo = String(email).trim().toLowerCase();
  const hash = await bcrypt.hash(String(senha), 10);
  const existente = await SuporteUsuario.findOne({ where: { email: emailLimpo } });

  if (existente) {
    await existente.update({
      senha: hash,
      ativo: true,
      token_version: Number(existente.token_version || 0) + 1,
    });
    console.log(`Senha atualizada para ${emailLimpo} (conta de suporte).`);
  } else {
    await SuporteUsuario.create({
      nome: String(nome || "Suporte").trim() || "Suporte",
      email: emailLimpo,
      senha: hash,
      ativo: true,
      token_version: 0,
    });
    console.log(`Conta de suporte criada para ${emailLimpo}.`);
  }
}

main()
  .catch((e) => {
    console.error("Erro:", e?.message || e);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
