const router = require("express").Router();
const Controller = require("../controllers/IntegracaoSghrController");
const auth = require("../protect/auth");
const { requireQualquerPermissao } = require("../protect/perm");

router.use(auth);

// Consulta de colaboradores do SGHR (Recursos Humanos) usada nos seletores
// de colaborador (património, produção e configurações).
const podeConsultarSghr = requireQualquerPermissao([
  ["patrimonio", "ver"],
  ["producao", "ver"],
  ["configuracao", "ver"],
]);

router.get("/sghr/estado", podeConsultarSghr, Controller.estado);
router.get("/sghr/colaboradores", podeConsultarSghr, Controller.listarColaboradores);
router.get("/sghr/colaboradores/:id", podeConsultarSghr, Controller.obterColaborador);
router.post("/sghr/sincronizar", podeConsultarSghr, Controller.sincronizar);

module.exports = router;
