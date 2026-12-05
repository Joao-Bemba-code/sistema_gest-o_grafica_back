const router = require("express").Router();
const CotacaoController = require("../controllers/CotacaoController");
const auth = require("../protect/auth");
const { requireQualquerPermissao } = require("../protect/perm");
const { uploadAnexos } = require("../services/anexosUpload");

router.use(auth);

const VER = [["compras", "ver"], ["estoque", "ver"]];
const CRIAR = [["compras", "criar"], ["estoque", "criar"]];
const EDITAR = [["compras", "editar"], ["estoque", "editar"]];
const APROVAR = [["compras", "aprovar"], ["estoque", "aprovar"]];
const ELIMINAR = [["compras", "eliminar"], ["estoque", "eliminar"]];

router.get("/", requireQualquerPermissao(VER), CotacaoController.listar);
router.post("/", requireQualquerPermissao(CRIAR), CotacaoController.criar);
router.patch("/:id", requireQualquerPermissao(EDITAR), CotacaoController.atualizar);
router.patch("/:id/estado", requireQualquerPermissao(APROVAR), CotacaoController.atualizarEstado);
router.delete("/:id", requireQualquerPermissao(ELIMINAR), CotacaoController.remover);

router.post("/:id/anexos", requireQualquerPermissao(EDITAR), uploadAnexos, CotacaoController.anexarFicheiros);
router.get("/anexos/:anexoId", requireQualquerPermissao(VER), CotacaoController.downloadAnexo);
router.delete("/anexos/:anexoId", requireQualquerPermissao(EDITAR), CotacaoController.removerAnexo);

module.exports = router;
