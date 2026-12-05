const router = require("express").Router();
const TermoGuardaController = require("../controllers/TermoGuardaController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

router.get("/", requirePermissao("patrimonio", "ver"), TermoGuardaController.listar);
router.get("/:id", requirePermissao("patrimonio", "ver"), TermoGuardaController.buscarPorId);
router.post("/", requirePermissao("patrimonio", "criar"), TermoGuardaController.criar);
router.post("/:id/devolver", requirePermissao("patrimonio", "editar"), TermoGuardaController.devolver);

module.exports = router;
