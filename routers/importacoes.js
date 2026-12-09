const router = require("express").Router();
const Controller = require("../controllers/ImportacaoController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

// A importação pertence ao módulo Compras: usa as permissões de compras.
router.get("/", requirePermissao("compras", "ver"), Controller.listar);
router.get("/:id", requirePermissao("compras", "ver"), Controller.buscar);
router.post("/", requirePermissao("compras", "criar"), Controller.criar);
router.put("/:id", requirePermissao("compras", "editar"), Controller.atualizar);
router.delete("/:id", requirePermissao("compras", "eliminar"), Controller.remover);

module.exports = router;
