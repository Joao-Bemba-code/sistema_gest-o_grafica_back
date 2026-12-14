const router = require("express").Router();
const Controller = require("../controllers/ImportacaoController");
const auth = require("../protect/auth");
const requirePermissao = require("../protect/perm");
const { uploadAnexos } = require("../services/anexosUpload");

router.use(auth);

// Ficheiros do dossier. Ficam antes de "/:id" para não haver conflito.
router.get("/documentos/:docId", requirePermissao("compras", "ver"), Controller.abrirDocumento);
router.delete("/documentos/:docId", requirePermissao("compras", "editar"), Controller.removerDocumento);
router.get("/:id/documentos", requirePermissao("compras", "ver"), Controller.listarDocumentos);
router.post("/:id/documentos", requirePermissao("compras", "editar"), uploadAnexos, Controller.anexarDocumento);

// A importação pertence ao módulo Compras: usa as permissões de compras.
router.get("/", requirePermissao("compras", "ver"), Controller.listar);
router.get("/:id", requirePermissao("compras", "ver"), Controller.buscar);
router.post("/", requirePermissao("compras", "criar"), Controller.criar);
router.put("/:id", requirePermissao("compras", "editar"), Controller.atualizar);
router.delete("/:id", requirePermissao("compras", "eliminar"), Controller.remover);

module.exports = router;
