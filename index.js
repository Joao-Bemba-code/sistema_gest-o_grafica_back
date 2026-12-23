require("dotenv").config();

const { criarApp } = require("./app");
const { sequelize } = require("./models");
const logger = require("./config/logger");

const app = criarApp();

app.use((err, req, res, next) => {
  logger.error("Erro não tratado num pedido", {
    id: req.logId,
    metodo: req.method,
    rota: req.originalUrl,
    erro: err,
  });
  res.status(500).json({ erro: "Erro interno no servidor" });
});

process.on("unhandledRejection", (motivo) => {
  logger.error("Promise rejeitada sem tratamento", { erro: motivo });
});

const PORTA = Number(process.env.PORT) || Number(process.env.port) || 8000;
// O frontend usa http://localhost:8000/api (IPv4). Sem HOST explícito o Node
// pode ficar apenas em :: e o browser não consegue chegar à API.
const HOST = process.env.HOST || "0.0.0.0";

(async () => {
  // Todas as migrações (SQL + alterações das models) num único ficheiro,
  // executadas no arranque, antes de aceitar pedidos.
  const { executarMigracoes } = require("./migration");
  await executarMigracoes(sequelize);

  // Garante a conta inicial do painel de suporte (só cria se ainda não existir).
  const { garantirContaSuporteInicial } = require("./services/bootstrapSuporte");
  await garantirContaSuporteInicial();

  // Garante os planos comerciais iniciais (só quando ainda não existe nenhum).
  const { garantirPlanosIniciais } = require("./services/bootstrapPlanos");
  await garantirPlanosIniciais();

  const { inicializarSincronizacao } = require("./services/sincronizacao");
  await inicializarSincronizacao();
  const { iniciarPollingAGT } = require("./services/agtPolling");
  iniciarPollingAGT();
  // Avisa a chegada prevista das encomendas de importação.
  const { iniciarAlertasImportacao } = require("./services/alertasImportacao");
  iniciarAlertasImportacao();
  const servidor = app.listen(PORTA, HOST, () => {
    logger.info(`Servidor rodando em http://${HOST}:${PORTA}`, {
      ambiente: process.env.NODE_ENV || "development",
      commit: process.env.RENDER_GIT_COMMIT || undefined,
    });
  });
  // Porta ocupada nao pode ficar em silencio: diz o que se passa.
  servidor.on("error", (e) => {
    if (e && e.code === "EADDRINUSE") {
      logger.error(
        `Porta ${PORTA} ja esta em uso. Pare o outro processo ou defina outra PORT.`
      );
    } else {
      logger.error("Erro ao abrir o servidor", { erro: e });
    }
    process.exit(1);
  });
})().catch((e) => {
  logger.error("Erro ao arrancar o servidor", { erro: e });
});
