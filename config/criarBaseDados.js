const mysql = require("mysql2/promise");

// Cria a base de dados MySQL se ainda não existir.
// O sequelize.sync() cria as tabelas, mas não cria a base de dados em si.
async function garantirBaseDados() {
  const dialect = (process.env.Lang || "mysql").toLowerCase();
  if (dialect === "sqlite") return;

  const nome = process.env.Database_Name || "sgg";
  if (!/^[A-Za-z0-9_]+$/.test(nome)) {
    throw new Error(`Nome de base de dados inválido: ${nome}`);
  }

  const ligacao = await mysql.createConnection({
    host: process.env.DB_HOST || process.env.Host || "localhost",
    port: parseInt(process.env.Database_Port, 10) || 3306,
    user: process.env.Database_User || "root",
    password: process.env.Database_Pass || "1234",
  });

  try {
    await ligacao.query(
      `CREATE DATABASE IF NOT EXISTS \`${nome}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await ligacao.end();
  }
}

module.exports = { garantirBaseDados };
