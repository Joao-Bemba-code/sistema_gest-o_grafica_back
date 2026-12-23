const { Subscricao, Plano, Organizacao } = require("../models");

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

// Resolve o plano eficaz de uma organização e se o acesso expirou.
// - Com subscrição activa: vale o plano da subscrição (e data_fim tem de estar
//   no futuro; caso contrário passa a Expirada e o acesso é bloqueado).
// - Organização com subscrições mas nenhuma activa: teste/período terminado.
// - Sem subscrições (contas criadas directamente no suporte): vale o
//   organizacao.plano_id, como antes.
async function obterAcessoOrganizacao(organizacao_id) {
  if (!organizacao_id) return { expirado: false, plano: null };
  try {
    const sub = await Subscricao.findOne({
      where: { organizacao_id, estado: "Activa" },
      order: [["data_fim", "DESC"]],
      include: [{ model: Plano, as: "plano", attributes: ["id", "nome", "modulos"] }],
    });
    if (sub) {
      if (sub.data_fim && String(sub.data_fim).slice(0, 10) < hojeISO()) {
        await sub.update({ estado: "Expirada" }).catch(() => {});
        return { expirado: true, plano: null };
      }
      return { expirado: false, plano: sub.plano || null };
    }
    const totalSubs = await Subscricao.count({ where: { organizacao_id } });
    if (totalSubs > 0) return { expirado: true, plano: null };
    const org = await Organizacao.findByPk(organizacao_id, {
      include: [{ model: Plano, as: "plano", attributes: ["id", "nome", "modulos"] }],
    });
    return { expirado: false, plano: org?.plano || null };
  } catch (e) {
    // Tabela ainda inexistente (bases antigas): não bloquear o acesso.
    return { expirado: false, plano: null };
  }
}

module.exports = { obterAcessoOrganizacao, hojeISO, dataDaquiADias };
