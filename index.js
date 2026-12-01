require("dotenv").config();

const { criarApp } = require("./app");
const { sequelize } = require("./models");

const app = criarApp();

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erro: "Erro interno no servidor" });
});

const PORTA = process.env.PORT || process.env.port || 8000;
// O frontend usa http://localhost:8000/api (IPv4). Sem HOST explícito o Node
// pode ficar apenas em :: e o browser não consegue chegar à API.
const HOST = process.env.HOST || "0.0.0.0";

(async () => {
  // Todas as migrações (SQL + alterações das models) num único ficheiro,
  // executadas no arranque, antes de aceitar pedidos.
  const { executarMigracoes } = require("./migration");
  await executarMigracoes(sequelize);

  const { inicializarSincronizacao } = require("./services/sincronizacao");
  await inicializarSincronizacao();
  const { iniciarPollingAGT } = require("./services/agtPolling");
  iniciarPollingAGT();
  app.listen(PORTA, HOST, () => {
    console.log(`Servidor rodando em http://${HOST}:${PORTA}`);
  });
})().catch((e) => {
  console.error("Erro ao arrancar o servidor:", e);
});
