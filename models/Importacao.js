const { DataTypes } = require("sequelize");
const sequelize = require("../config");

// Processo de importação e despacho aduaneiro (ficha KSCP-CMP-F06).
// Fica ligado à ordem de compra (pedido) e guarda a estrutura de custos
// (landed cost) e o checklist de documentos obrigatórios.
const Importacao = sequelize.define("importacao", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  organizacao_id: { type: DataTypes.INTEGER, allowNull: false },
  numero: { type: DataTypes.STRING(20), allowNull: false },
  pedido_id: { type: DataTypes.INTEGER },
  // Fornecedor do cadastro (nacional ou internacional). O nome fica copiado
  // para fornecedor_internacional para os registos antigos continuarem válidos.
  fornecedor_id: { type: DataTypes.INTEGER },
  fornecedor_internacional: { type: DataTypes.STRING(200), allowNull: false },
  transitario: { type: DataTypes.STRING(200) },
  estado: { type: DataTypes.STRING(30), defaultValue: "em_transito" },
  fatura_proforma: { type: DataTypes.STRING(100) },
  incoterm: { type: DataTypes.STRING(50) },
  bl_awb: { type: DataTypes.STRING(100) },
  du_numero: { type: DataTypes.STRING(100) },
  moeda: { type: DataTypes.STRING(10), defaultValue: "EUR" },
  cambio: { type: DataTypes.DECIMAL(12, 4), defaultValue: 1 },
  valor_cif_moeda: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  valor_cif_kz: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  direitos_aduaneiros: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  // Pagamento ao despachante repartido em duas partes:
  // despesas_aduancias = reembolsos (despesas que ele pagou por nos);
  // honorarios_despachante = pagamento pelo servico dele.
  despesas_aduancias: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  honorarios_despachante: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  armazenagem_transporte: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  custo_total: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  // { fatura_comercial_packing, certificado_origem, bl_original,
  //   nota_liquidacao_agt, guia_entrega_armazem }
  documentos: { type: DataTypes.JSON },
  observacoes: { type: DataTypes.TEXT },
  data_processo: { type: DataTypes.DATEONLY },
  usuario_id: { type: DataTypes.INTEGER },
  deleted: { type: DataTypes.BOOLEAN, defaultValue: false },
  deletedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "importacoes",
  defaultScope: { where: { deleted: false } },
});

module.exports = Importacao;
