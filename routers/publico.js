const router = require("express").Router();
const { limitar } = require("../protect/rateLimit");
const PublicoController = require("../controllers/PublicoController");

// Limite para o formulário público da landing page.
const limiteDemonstracao = limitar({
  prefixo: "publico_demonstracao",
  limite: 10,
  janelaMs: 15 * 60 * 1000,
});

router.get("/planos", PublicoController.listarPlanos);
router.post("/demonstracao", limiteDemonstracao, PublicoController.criarPedidoDemonstracao);

module.exports = router;
