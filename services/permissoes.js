// ===== Definições de papéis (perfis) e permissões =====
// Módulos disponíveis no sistema
const MODULOS = [
  "visao_geral", // painel executivo, aprovações, travas e ritual semanal
  "marketing",   // campanhas, redes sociais e eventos
  "comercial",   // orçamentos, clientes
  "faturacao",   // facturação
  "tesouraria",  // tesouraria / contas bancárias
  "dividas",     // dívidas a receber de clientes
  "producao",    // ordens de produção, processos
  "estoque",     // provisionamento / materiais
  "compras",     // compras / encomendas a fornecedores
  "financeiro",  // análise financeira
  "patrimonio",  // bens e equipamentos
  "maquinas",    // maquinária
  "categorias",  // recursos / categorias
  "relatorios",  // relatórios
  "configuracao",// configurações da organização
  "utilizadores",// gestão de utilizadores e permissões
];

const ACOES = ["ver", "criar", "editar", "eliminar", "aprovar", "rejeitar", "cancelar"];

function perfilAdmin() {
  const obj = {};
  MODULOS.forEach((m) => {
    obj[m] = {};
    ACOES.forEach((a) => { obj[m][a] = true; });
  });
  return obj;
}

// Constrói as permissões de um perfil: todos os módulos começam negados e
// depois aplicam-se os acessos indicados no mapa.
function perfilCom(acessos) {
  const obj = {};
  MODULOS.forEach((m) => {
    obj[m] = {};
    ACOES.forEach((a) => { obj[m][a] = false; });
  });
  Object.entries(acessos).forEach(([modulo, acoes]) => {
    if (!obj[modulo]) return;
    ACOES.forEach((a) => { obj[modulo][a] = acoes.includes(a); });
  });
  return obj;
}

// Perfis predefinidos. Quando `permissoes` no utilizador é null,
// usa-se o perfil por defeito através destas definições.
const PERFIS = {
  admin: { label: "Administrador", permissoes: perfilAdmin() },
  gestao: {
    label: "Gestão",
    permissoes: {
      visao_geral: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      marketing: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      comercial: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      faturacao: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      tesouraria: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      dividas: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      estoque: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      compras: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      financeiro: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      patrimonio: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      maquinas: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      categorias: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true, rejeitar: true, cancelar: true },
      producao: { ver: true, criar: false, editar: true, eliminar: false, aprovar: true, rejeitar: false, cancelar: false },
      relatorios: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      configuracao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      utilizadores: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
    },
  },
  producao: {
    label: "Produção",
    permissoes: perfilCom({
      visao_geral: ["ver", "criar", "editar"],
      marketing: ["ver"],
      producao: ["ver", "criar", "editar"],
      comercial: ["ver"],
      estoque: ["ver"],
      compras: ["ver", "criar"],
      patrimonio: ["ver"],
      maquinas: ["ver", "editar"],
    }),
  },
  marketing: {
    label: "Técnico de Marketing",
    permissoes: perfilCom({
      visao_geral: ["ver"],
      marketing: ["ver", "criar", "editar", "eliminar"],
      comercial: ["ver"],
      relatorios: ["ver"],
    }),
  },
  financeiro: {
    label: "Financeiro",
    permissoes: perfilCom({
      visao_geral: ["ver"],
      comercial: ["ver"],
      faturacao: ["ver", "criar", "editar", "aprovar", "cancelar"],
      tesouraria: ["ver", "criar", "editar", "aprovar", "cancelar"],
      dividas: ["ver", "criar", "editar"],
      financeiro: ["ver", "criar", "editar", "aprovar"],
      relatorios: ["ver"],
    }),
  },
  leitura: {
    label: "Consulta",
    permissoes: perfilCom({
      visao_geral: ["ver"],
      marketing: ["ver"],
      comercial: ["ver"],
      faturacao: ["ver"],
      tesouraria: ["ver"],
      dividas: ["ver"],
      producao: ["ver"],
      estoque: ["ver"],
      compras: ["ver"],
      financeiro: ["ver"],
      patrimonio: ["ver"],
      maquinas: ["ver"],
      categorias: ["ver"],
      relatorios: ["ver"],
      configuracao: ["ver"],
      utilizadores: ["ver"],
    }),
  },
};

// Resolve as permissões efetivas de um utilizador.
// Prioridade: campo `permissoes` (se definido) > perfil por defeito.
function permissoesDoUsuario(usuario) {
  if (!usuario) return {};
  if (usuario.perfil === "admin") return perfilAdmin();
  const perfil = (PERFIS[usuario.perfil] || PERFIS.producao).permissoes;
  if (!usuario.permissoes) return perfil;
  // Normaliza as permissões personalizadas: preenche módulos/ações em falta
  // (dados antigos ou gravados incompletos) com os valores do perfil, para que
  // uma permissão parcial não bloqueie silenciosamente outros módulos.
  const efetivas = {};
  let algumModuloVisivel = false;
  MODULOS.forEach((m) => {
    efetivas[m] = {};
    ACOES.forEach((a) => {
      const valor = usuario.permissoes[m] && usuario.permissoes[m][a];
      efetivas[m][a] = typeof valor === "boolean" ? valor : !!(perfil[m] && perfil[m][a]);
    });
    if (efetivas[m].ver) algumModuloVisivel = true;
  });
  // Quem pode criar/editar/eliminar num módulo tem de poder consultar o que
  // registou: permissões personalizadas antigas com `ver: false` e `criar: true`
  // faziam a listagem devolver 403 e o ecrã ficar vazio sem aviso.
  MODULOS.forEach((m) => {
    if (["criar", "editar", "eliminar"].some((a) => efetivas[m][a])) efetivas[m].ver = true;
  });
  // Permissões personalizadas que não dão acesso a nenhum módulo (objeto vazio
  // ou dados antigos gravados todos a false) são ignoradas: volta ao perfil.
  return algumModuloVisivel ? efetivas : perfil;
}

// Normaliza a lista de módulos de um plano. `null`/inválido significa que o
// plano não restringe módulos (todas as permissões do utilizador valem).
function modulosDoPlano(valor) {
  if (valor === null || valor === undefined) return null;
  let lista = valor;
  if (typeof lista === "string") {
    try { lista = JSON.parse(lista); } catch { return null; }
  }
  if (!Array.isArray(lista)) return null;
  return lista.filter((m) => typeof m === "string" && MODULOS.includes(m));
}

// Módulos permitidos ao utilizador (do plano da organização, quando definido).
function planoPermite(usuario, modulo) {
  if (!usuario) return false;
  const modulos = usuario.modulos_plano;
  if (modulos === null || modulos === undefined) return true;
  if (!Array.isArray(modulos)) return true;
  return modulos.includes(modulo);
}

// Verifica se o utilizador tem uma ação num módulo.
function pode(usuario, modulo, acao) {
  if (!usuario) return false;
  if (!planoPermite(usuario, modulo)) return false;
  if (usuario.perfil === "admin") return true;
  const permissoes = permissoesDoUsuario(usuario);
  return !!(permissoes && permissoes[modulo] && permissoes[modulo][acao]);
}

module.exports = { MODULOS, ACOES, PERFIS, permissoesDoUsuario, modulosDoPlano, pode };
