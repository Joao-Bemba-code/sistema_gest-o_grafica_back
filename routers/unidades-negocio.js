const router = require("express").Router();
const UnidadeNegocioController = require("../controllers/UnidadeNegocioController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

router.get("/", requirePermissao("categorias", "ver"), UnidadeNegocioController.listar);
router.post("/", requirePermissao("categorias", "criar"), UnidadeNegocioController.criar);
router.put("/:id", requirePermissao("categorias", "editar"), UnidadeNegocioController.atualizar);
router.delete("/:id", requirePermissao("categorias", "eliminar"), UnidadeNegocioController.remover);

module.exports = router;