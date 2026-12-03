// ===== Definições de papéis (perfis) e permissões =====
// Módulos disponíveis no sistema
const MODULOS = [
  "visao_geral", // painel executivo, aprovações, travas e ritual semanal
  "marketing",   // campanhas, redes sociais e eventos
  "comercial",   // orçamentos, clientes
  "faturacao",   // faturação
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

const ACOES = ["ver", "criar", "editar", "eliminar", "aprovar"];

function perfilAdmin() {
  const obj = {};
  MODULOS.forEach((m) => {
    obj[m] = {};
    ACOES.forEach((a) => { obj[m][a] = true; });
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
      visao_geral: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      marketing: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      comercial: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      faturacao: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      tesouraria: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      dividas: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      estoque: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      compras: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      financeiro: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      patrimonio: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      maquinas: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      categorias: { ver: true, criar: true, editar: true, eliminar: true, aprovar: true },
      producao: { ver: true, criar: false, editar: true, eliminar: false, aprovar: true },
      relatorios: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      configuracao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      utilizadores: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
    },
  },
  producao: {
    label: "Produção",
    permissoes: {
      visao_geral: { ver: true, criar: true, editar: true, eliminar: false, aprovar: false },
      marketing: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      producao: { ver: true, criar: true, editar: true, eliminar: false, aprovar: false },
      comercial: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      maquinas: { ver: true, criar: false, editar: true, eliminar: false, aprovar: false },
      faturacao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      tesouraria: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      dividas: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      estoque: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      compras: { ver: true, criar: true, editar: false, eliminar: false, aprovar: false },
      financeiro: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      patrimonio: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      categorias: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      relatorios: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      configuracao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
      utilizadores: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false },
    },
  },
  leitura: {
    label: "Consulta",
    permissoes: {
      visao_geral: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      marketing: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      comercial: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      faturacao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      tesouraria: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      dividas: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      producao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      estoque: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      compras: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      financeiro: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      patrimonio: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      maquinas: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      categorias: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      relatorios: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      configuracao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
      utilizadores: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false },
    },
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
  // Permissões personalizadas que não dão acesso a nenhum módulo (objeto vazio
  // ou dados antigos gravados todos a false) são ignoradas: volta ao perfil.
  return algumModuloVisivel ? efetivas : perfil;
}

// Verifica se o utilizador tem uma ação num módulo.
function pode(usuario, modulo, acao) {
  if (!usuario) return false;
  if (usuario.perfil === "admin") return true;
  const permissoes = permissoesDoUsuario(usuario);
  return !!(permissoes && permissoes[modulo] && permissoes[modulo][acao]);
}

module.exports = { MODULOS, ACOES, PERFIS, permissoesDoUsuario, pode };
