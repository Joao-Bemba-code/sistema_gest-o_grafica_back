const { Subscricao, Plano, Organizacao, Usuario } = require("../models");

function hojeISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function dataDaquiADias(dias) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + Number(dias || 0));
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const ATRIBUTOS_PLANO = ["id", "nome", "modulos", "max_utilizadores"];

// Resolve o plano eficaz de uma organização e se o acesso expirou.
// - Com subscrição activa: vale o plano da subscrição (e data_fim tem de estar
//   no futuro; caso contrário passa a Expirada e o acesso é bloqueado).
// - Organização com subscrições mas nenhuma activa: teste/período terminado.
// - Sem subscrições (contas criadas directamente no suporte): vale o
//   organizacao.plano_id, como antes.
async function obterAcessoOrganizacao(organizacao_id, opcoes = {}) {
  if (!organizacao_id) return { expirado: false, plano: null };
  const transaction = opcoes.transaction;
  try {
    const sub = await Subscricao.findOne({
      where: { organizacao_id, estado: "Activa" },
      order: [["data_fim", "DESC"]],
      include: [{ model: Plano, as: "plano", attributes: ATRIBUTOS_PLANO }],
      transaction,
    });
    if (sub) {
      if (sub.data_fim && String(sub.data_fim).slice(0, 10) < hojeISO()) {
        await sub.update({ estado: "Expirada" }, transaction ? { transaction } : undefined).catch(() => {});
        return { expirado: true, plano: null };
      }
      return { expirado: false, plano: sub.plano || null };
    }
    const totalSubs = await Subscricao.count({ where: { organizacao_id }, transaction });
    if (totalSubs > 0) return { expirado: true, plano: null };
    const org = await Organizacao.findByPk(organizacao_id, {
      include: [{ model: Plano, as: "plano", attributes: ATRIBUTOS_PLANO }],
      transaction,
    });
    return { expirado: false, plano: org?.plano || null };
  } catch (e) {
    // Tabela ainda inexistente (bases antigas): não bloquear o acesso.
    return { expirado: false, plano: null };
  }
}

// Limite de utilizadores do plano em vigor. null = sem limite.
async function limiteUtilizadoresOrganizacao(organizacao_id, opcoes = {}) {
  const acesso = await obterAcessoOrganizacao(organizacao_id, opcoes);
  const max = acesso.plano ? acesso.plano.max_utilizadores : null;
  if (max === null || max === undefined || max === "") return null;
  const n = parseInt(max, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Impede criar mais utilizadores do que o plano permite.
// Lança um erro com status 403 quando o limite já foi atingido.
async function garantirVagaUtilizador(organizacao_id, opcoes = {}) {
  const limite = await limiteUtilizadoresOrganizacao(organizacao_id, opcoes);
  if (limite === null) return;
  const total = await Usuario.count({
    where: { organizacao_id },
    transaction: opcoes.transaction,
  });
  if (total >= limite) {
    const e = new Error(
      `Limite de ${limite} utilizador${limite === 1 ? "" : "es"} do plano atingido. `
      + "Desactive utilizadores ou mude de plano para criar mais."
    );
    e.status = 403;
    e.codigo = "LIMITE_UTILIZADORES";
    throw e;
  }
}

module.exports = {
  obterAcessoOrganizacao,
  limiteUtilizadoresOrganizacao,
  garantirVagaUtilizador,
  hojeISO,
  dataDaquiADias,
};
