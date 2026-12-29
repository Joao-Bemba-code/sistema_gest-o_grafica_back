const router = require("express").Router();
const PedidoController = require("../controllers/PedidoController");
const auth = require("../protect/auth");
const { requireQualquerPermissao } = require("../protect/perm");

router.use(auth);

// Encomendas a fornecedores servem o módulo de Estoque e o módulo de Compras.
const PEDIDOS_VER = [["estoque", "ver"], ["compras", "ver"]];
const PEDIDOS_CRIAR = [["estoque", "criar"], ["compras", "criar"]];
const PEDIDOS_EDITAR = [["estoque", "editar"], ["compras", "editar"]];
// Ações sensíveis têm permissões próprias: o admin decide quem aprova, quem
// rejeita e quem cancela, sem ter de dar edição total das encomendas.
const PEDIDOS_APROVAR = [["compras", "aprovar"], ["estoque", "aprovar"]];
const PEDIDOS_REJEITAR = [["compras", "rejeitar"], ["estoque", "rejeitar"]];
// Anular uma compra registada com dados errados também é permitido a quem
// cria/edita compras, além de quem tem a ação específica de cancelar.
const PEDIDOS_CANCELAR = [["compras", "cancelar"], ["estoque", "cancelar"], ["compras", "criar"], ["compras", "editar"]];

router.get("/", requireQualquerPermissao(PEDIDOS_VER), PedidoController.listar);
router.get("/parametros", requireQualquerPermissao(PEDIDOS_VER), PedidoController.parametros);
router.post("/", requireQualquerPermissao(PEDIDOS_CRIAR), PedidoController.criar);
router.get("/:id", requireQualquerPermissao(PEDIDOS_VER), PedidoController.buscarPorId);
router.post("/:id/cancelar", requireQualquerPermissao(PEDIDOS_CANCELAR), PedidoController.cancelar);
router.post("/:id/aprovar", requireQualquerPermissao(PEDIDOS_APROVAR), PedidoController.aprovar);
router.post("/:id/rejeitar", requireQualquerPermissao(PEDIDOS_REJEITAR), PedidoController.rejeitar);
router.post("/:id/enviar", requireQualquerPermissao(PEDIDOS_EDITAR), PedidoController.enviar);
router.post("/:id/receber", requireQualquerPermissao(PEDIDOS_EDITAR), PedidoController.receber);
// O pagamento de encomendas é do Financeiro (Tesouraria): não basta editar compras.
const PEDIDOS_PAGAR = [
  ["tesouraria", "criar"],
  ["tesouraria", "editar"],
  ["tesouraria", "aprovar"],
  ["financeiro", "criar"],
  ["financeiro", "editar"],
];
router.post("/:id/pagar", requireQualquerPermissao(PEDIDOS_PAGAR), PedidoController.pagar);
router.post("/:id/estornar-pagamento", requireQualquerPermissao(PEDIDOS_PAGAR), PedidoController.estornarPagamento);

module.exports = router;
