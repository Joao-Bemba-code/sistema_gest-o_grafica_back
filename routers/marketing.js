const router = require("express").Router();
const MarketingController = require("../controllers/MarketingController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

const ver = requirePermissao("marketing", "ver");
const criar = requirePermissao("marketing", "criar");
const editar = requirePermissao("marketing", "editar");

// Leads & Triagem
router.get("/leads", ver, MarketingController.listarLeads);
router.get("/leads/:id", ver, MarketingController.buscarLead);
router.post("/leads", criar, MarketingController.criarLead);
router.put("/leads/:id", editar, MarketingController.atualizarLead);
router.post("/leads/:id/anular", editar, MarketingController.anularLead);

// Campanhas & Divulgação
router.get("/campanhas", ver, MarketingController.listarCampanhas);
router.get("/campanhas/:id", ver, MarketingController.buscarCampanha);
router.post("/campanhas", criar, MarketingController.criarCampanha);
router.put("/campanhas/:id", editar, MarketingController.atualizarCampanha);
router.post("/campanhas/:id/anular", editar, MarketingController.anularCampanha);

// Catálogos & Portefólio B2
router.get("/catalogos", ver, MarketingController.listarCatalogos);
router.get("/catalogos/:id", ver, MarketingController.buscarCatalogo);
router.post("/catalogos", criar, MarketingController.criarCatalogo);
router.put("/catalogos/:id", editar, MarketingController.atualizarCatalogo);
router.post("/catalogos/:id/anular", editar, MarketingController.anularCatalogo);

// Redes Sociais
router.get("/publicacoes", ver, MarketingController.listarPublicacoes);
router.get("/publicacoes/:id", ver, MarketingController.buscarPublicacao);
router.post("/publicacoes", criar, MarketingController.criarPublicacao);
router.put("/publicacoes/:id", editar, MarketingController.atualizarPublicacao);
router.post("/publicacoes/:id/anular", editar, MarketingController.anularPublicacao);
router.post("/publicacoes/:id/estatisticas", editar, MarketingController.sincronizarEstatisticasPublicacao);

// Chaves de acesso às redes sociais da própria organização.
router.get("/configuracoes", ver, MarketingController.buscarConfiguracaoMarketing);
router.put("/configuracoes", editar, MarketingController.guardarConfiguracaoMarketing);

module.exports = router;