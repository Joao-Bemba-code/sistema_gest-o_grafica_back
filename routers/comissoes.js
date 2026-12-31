const router = require("express").Router();
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");
const Controller = require("../controllers/ComissoesController");

router.use(auth);

router.get("/", requirePermissao("tesouraria", "ver"), Controller.listar);
router.post("/", requirePermissao("tesouraria", "criar"), Controller.criar);
router.delete("/:id", requirePermissao("tesouraria", "eliminar"), Controller.remover);

module.exports = router;
