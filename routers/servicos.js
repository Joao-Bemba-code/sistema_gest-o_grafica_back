const router = require("express").Router();
const ServicoController = require("../controllers/ServicoController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

// O catálogo também alimenta o registo de serviços do módulo Recursos
// Humanos, por isso quem gere pessoas precisa de o ler.
const SERVICOS_LENDER = requirePermissao.requireQualquerPermissao([
  ["categorias", "ver"],
  ["estoque", "ver"],
  ["utilizadores", "ver"],
]);

// Tal como as categorias, os serviços podem ser geridos pelo Stock.
const SERVICOS_CRIAR = requirePermissao.requireQualquerPermissao([["categorias", "criar"], ["estoque", "criar"], ["utilizadores", "criar"]]);
const SERVICOS_EDITAR = requirePermissao.requireQualquerPermissao([["categorias", "editar"], ["estoque", "editar"], ["utilizadores", "editar"]]);
const SERVICOS_ELIMINAR = requirePermissao.requireQualquerPermissao([["categorias", "eliminar"], ["estoque", "eliminar"], ["utilizadores", "eliminar"]]);

router.get("/", SERVICOS_LENDER, ServicoController.listar);
router.post("/", SERVICOS_CRIAR, ServicoController.criar);
router.put("/:id", SERVICOS_EDITAR, ServicoController.atualizar);
router.delete("/:id", SERVICOS_ELIMINAR, ServicoController.remover);

module.exports = router;
