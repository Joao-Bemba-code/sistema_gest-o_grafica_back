const router = require("express").Router();
const FornecedorController = require("../controllers/FornecedorController");
const auth = require("../protect/auth");
const { requireQualquerPermissao } = require("../protect/perm");

router.use(auth);

// Cadastro de fornecedores é partilhado entre Stock e Compras.
router.get("/", requireQualquerPermissao([["estoque", "ver"], ["compras", "ver"]]), FornecedorController.listar);
router.post("/", requireQualquerPermissao([["estoque", "criar"], ["compras", "criar"]]), FornecedorController.criar);
router.delete("/:id", requireQualquerPermissao([["estoque", "eliminar"], ["compras", "eliminar"]]), FornecedorController.remover);

module.exports = router;