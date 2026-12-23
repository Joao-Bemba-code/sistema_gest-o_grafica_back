const router = require("express").Router();
const CategoriaController = require("../controllers/CategoriaController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");

router.use(auth);

// As categorias fazem parte do Stock: quem tem acesso a Stocks vê a lista.
// A página de Relatórios também usa as categorias.
const CATEGORIAS_LER = requirePermissao.requireQualquerPermissao([
  ["categorias", "ver"],
  ["estoque", "ver"],
  ["utilizadores", "ver"],
  ["compras", "ver"],
  ["relatorios", "ver"],
]);

// Criar/editar/eliminar pode vir do módulo Recursos (categorias) ou do Stock.
const CATEGORIAS_CRIAR = requirePermissao.requireQualquerPermissao([["categorias", "criar"], ["estoque", "criar"], ["utilizadores", "criar"]]);
const CATEGORIAS_EDITAR = requirePermissao.requireQualquerPermissao([["categorias", "editar"], ["estoque", "editar"], ["utilizadores", "editar"]]);
const CATEGORIAS_ELIMINAR = requirePermissao.requireQualquerPermissao([["categorias", "eliminar"], ["estoque", "eliminar"], ["utilizadores", "eliminar"]]);

router.get("/", CATEGORIAS_LER, CategoriaController.listar);
router.post("/", CATEGORIAS_CRIAR, CategoriaController.criar);
router.put("/:id", CATEGORIAS_EDITAR, CategoriaController.atualizar);
router.delete("/:id", CATEGORIAS_ELIMINAR, CategoriaController.remover);

module.exports = router;
