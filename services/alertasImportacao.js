const { Op } = require("sequelize");
const { Importacao } = require("../models");
const { criar } = require("./notificacoes");

// Processos em que a encomenda ainda não chegou ao armazém.
const ESTADOS_ATIVOS = ["encomendada", "em_transito", "em_desalfandegamento"];
const INTERVALO_MS = 6 * 60 * 60 * 1000;

function isoData(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function diaMais(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoData(d);
}

function dataBR(v) {
  const s = String(v).slice(0, 10);
  const [a, m, d] = s.split("-");
  return d ? `${d}/${m}/${a}` : s;
}

// Cria a notificação de chegada da encomenda quando a data prevista está a um
// dia, é hoje ou já passou. Guarda alerta_chegada_em para não repetir.
async function verificarChegadas() {
  try {
    const hoje = isoData(new Date());
    const limite = diaMais(1);
    const processos = await Importacao.findAll({
      where: {
        estado: { [Op.in]: ESTADOS_ATIVOS },
        data_prevista_chegada: { [Op.ne]: null, [Op.lte]: limite },
      },
    });
    for (const item of processos) {
      const prevista = String(item.data_prevista_chegada).slice(0, 10);
      if (item.alerta_chegada_em && String(item.alerta_chegada_em).slice(0, 10) === prevista) continue;
      const atrasada = prevista < hoje;
      const chegaHoje = prevista === hoje;
      const titulo = atrasada
        ? `Chegada atrasada: encomenda ${item.numero}`
        : chegaHoje
          ? `Chegada prevista hoje: encomenda ${item.numero}`
          : `Chegada prevista amanhã: encomenda ${item.numero}`;
      await criar({
        organizacaoId: item.organizacao_id,
        tipo: "sistema",
        nivel: atrasada ? "error" : chegaHoje ? "warning" : "info",
        icone: "local_shipping",
        titulo,
        descricao: `${item.fornecedor_internacional || "Fornecedor"} — previsão ${dataBR(prevista)}. Prepare o desalfandegamento.`,
        link: "/compras?tab=importacao",
      });
      await item.update({ alerta_chegada_em: prevista });
    }
  } catch (e) {
    console.error("Importações: erro no alerta de chegada", e.message);
  }
}

function iniciarAlertasImportacao() {
  verificarChegadas();
  const intervalo = setInterval(verificarChegadas, INTERVALO_MS);
  if (intervalo.unref) intervalo.unref();
  return () => clearInterval(intervalo);
}

module.exports = { verificarChegadas, iniciarAlertasImportacao };
