const { Plano } = require("../models");
const { MODULOS } = require("./permissoes");
const logger = require("../config/logger");

// Planos iniciais do KAMGEST. Só são criados quando a tabela está vazia:
// alterações feitas no painel de suporte nunca são substituídas no arranque.
const PLANOS_INICIAIS = [
  {
    nome: "Essencial",
    subtitulo: "Para a gráfica que quer sair das folhas de cálculo.",
    descricao: "",
    preco_mensal: 35000,
    duracao_dias: 30,
    max_utilizadores: 3,
    funcionalidades: [
      "3 utilizadores",
      "Orçamentos e encomendas",
      "Produção e stock",
      "Faturação e recibos",
      "Suporte por email",
    ],
    modulos: ["visao_geral", "comercial", "producao", "estoque", "compras", "faturacao", "configuracao", "utilizadores"],
    destaque: false,
    activo: true,
  },
  {
    nome: "Profissional",
    subtitulo: "Para quem já tem volume e precisa de controlo total.",
    descricao: "",
    preco_mensal: 75000,
    duracao_dias: 30,
    max_utilizadores: null,
    funcionalidades: [
      "Utilizadores ilimitados",
      "Tudo do Essencial",
      "Tesouraria e contas correntes",
      "Relatórios e indicadores",
      "Perfis e permissões por módulo",
      "Suporte prioritário",
    ],
    modulos: [...MODULOS],
    destaque: true,
    activo: true,
  },
  {
    nome: "Empresa",
    subtitulo: "Para grupos com várias unidades e requisitos próprios.",
    descricao: "",
    preco_mensal: 0,
    duracao_dias: 30,
    max_utilizadores: null,
    funcionalidades: [
      "Tudo do Profissional",
      "Várias unidades de negócio",
      "Formação da equipa",
      "Integrações à medida",
      "Acompanhamento dedicado",
    ],
    modulos: [...MODULOS],
    destaque: false,
    activo: true,
  },
];

async function garantirPlanosIniciais() {
  try {
    const total = await Plano.count();
    if (total > 0) return;
    await Plano.bulkCreate(PLANOS_INICIAIS);
    logger.info("Planos iniciais do KAMGEST criados", { total: PLANOS_INICIAIS.length });
  } catch (e) {
    // Nunca impede o arranque do servidor.
    logger.error("Erro ao criar planos iniciais", { erro: e });
  }
}

module.exports = { garantirPlanosIniciais, PLANOS_INICIAIS };
