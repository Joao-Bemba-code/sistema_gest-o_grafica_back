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
  // encomendada -> em_transito -> em_desalfandegamento -> desalfandegado -> concluida
  estado: { type: DataTypes.STRING(30), defaultValue: "encomendada" },
  fatura_proforma: { type: DataTypes.STRING(100) },
  // Numero da Commercial Invoice quando difere da fatura proforma.
  fatura_comercial: { type: DataTypes.STRING(100) },
  incoterm: { type: DataTypes.STRING(50) },
  // Embarque: BL/AWB e, no transporte maritimo, o CNCA.
  bl_awb: { type: DataTypes.STRING(100) },
  cnca: { type: DataTypes.STRING(100) },
  data_envio: { type: DataTypes.DATEONLY },
  // Frete e seguro na moeda do processo (so entram no CIF quando o Incoterm e FOB).
  frete: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  seguro: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  // Valor da mercadoria (fatura proforma). O CIF e calculado a partir dele.
  valor_mercadoria_moeda: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  du_numero: { type: DataTypes.STRING(100) },
  moeda: { type: DataTypes.STRING(10), defaultValue: "EUR" },
  // Taxa de cambio do BNA usada no processo.
  cambio: { type: DataTypes.DECIMAL(12, 4), defaultValue: 1 },
  data_cambio_bna: { type: DataTypes.DATEONLY },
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
  // Data prevista de chegada da encomenda. O sistema avisa quando a data se
  // aproxima (um dia antes), no proprio dia e em atraso.
  data_prevista_chegada: { type: DataTypes.DATEONLY },
  // Data prevista para a qual o alerta de chegada ja foi enviado (evita repetir).
  alerta_chegada_em: { type: DataTypes.DATEONLY },
  // 1. Manifesto e chegada da carga.
  manifesto_numero: { type: DataTypes.STRING(100) },
  data_chegada: { type: DataTypes.DATEONLY },
  terminal: { type: DataTypes.STRING(150) },
  // 2/3. DU no ASYCUDA World e liquidação de encargos.
  du_registado_em: { type: DataTypes.DATEONLY },
  referencia_rupe: { type: DataTypes.STRING(100) },
  emolumentos: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  iva_importacao: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  impostos_especiais: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  total_encargos: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  // 4. Pagamento dos encargos aduaneiros.
  encargos_pagos: { type: DataTypes.BOOLEAN, defaultValue: false },
  data_pagamento_encargos: { type: DataTypes.DATEONLY },
  // 5. Canal de conferência: pendente, verde, azul, amarelo ou vermelho.
  canal_conferencia: { type: DataTypes.STRING(20), defaultValue: "pendente" },
  // 6. Nota de desalfandegamento.
  nota_desalfandegamento: { type: DataTypes.STRING(100) },
  data_desalfandegamento: { type: DataTypes.DATEONLY },
  // 7. Pagamento portuário/terminal e nota de saída.
  taxas_terminal: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  nota_saida: { type: DataTypes.STRING(100) },
  data_saida: { type: DataTypes.DATEONLY },
  // Conclusão: confirmação da receção física no armazém.
  rececao_confirmada: { type: DataTypes.BOOLEAN, defaultValue: false },
  data_rececao_fisica: { type: DataTypes.DATEONLY },
  recebido_por: { type: DataTypes.STRING(150) },
  armazem_entrada: { type: DataTypes.STRING(150) },
  // Conferencia de quantidades: por item e resultado da rececao.
  // [{ pedido_item_id, material_nome, quantidade_encomendada, quantidade_recebida }]
  conferencia_itens: { type: DataTypes.JSON },
  // pendente, conforme ou com_divergencia.
  estado_conferencia: { type: DataTypes.STRING(20), defaultValue: "pendente" },
  motivo_divergencia: { type: DataTypes.TEXT },
  // Registo do fecho: antes/depois do stock e rastreabilidade.
  // [{ material_id, material_nome, quantidade_anterior, custo_medio_anterior,
  //    quantidade_entrada, custo_unit_desembarcado, quantidade_nova, custo_medio_novo }]
  resumo_fecho: { type: DataTypes.JSON },
  documento_entrada: { type: DataTypes.STRING(50) },
  fechado_em: { type: DataTypes.DATE },
  fechado_por: { type: DataTypes.STRING(150) },
  // Marca que a entrada no stock já foi lançada (evita lançar duas vezes).
  estoque_lancado: { type: DataTypes.BOOLEAN, defaultValue: false },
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
