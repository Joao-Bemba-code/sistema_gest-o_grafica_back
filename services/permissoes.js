// ===== DefiniÃ§Ãµes de papÃ©is (perfis) e permissÃµes =====
// MÃ³dulos disponÃ­veis no sistema
const MODULOS = [
  "visao_geral", // painel executivo, aprovaÃ§Ãµes, travas e ritual semanal
  "marketing",   // campanhas, redes sociais e eventos
  "comercial",   // orÃ§amentos, clientes
  "faturacao",   // faturaÃ§Ã£o
  "tesouraria",  // tesouraria / contas bancÃ¡rias
  "dividas",     // dÃ­vidas a receber de clientes
  "producao",    // ordens de produÃ§Ã£o, processos
  "estoque",     // provisionamento / materiais
  "compras",     // compras / encomendas a fornecedores
  "financeiro",  // anÃ¡lise financeira
  "patrimonio",  // bens e equipamentos
  "maquinas",    // maquinÃ¡ria
  "categorias",  // recursos / categorias
  "relatorios",  // relatÃ³rios
  "configuracao",// configuraÃ§Ãµes da organizaÃ§Ã£o
  "utilizadores",// gestÃ£o de utilizadores e permissÃµes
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

// Perfis predefinidos. Quando `permissoes` no utilizador Ã© null,
// usa-se o perfil por defeito atravÃ©s destas definiÃ§Ãµes.
const PERFIS = {
  admin: { label: "Administrador", permissoes: perfilAdmin() },
  gestao: {
    label: "GestÃ£o",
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
    label: "ProduÃ§Ã£o",
    permissoes: {
      visao_geral: { ver: true, criar: true, editar: true, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      marketing: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      producao: { ver: true, criar: true, editar: true, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      comercial: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      maquinas: { ver: true, criar: false, editar: true, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      faturacao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      tesouraria: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      dividas: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      estoque: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      compras: { ver: true, criar: true, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      financeiro: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      patrimonio: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      categorias: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      relatorios: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      configuracao: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      utilizadores: { ver: false, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
    },
  },
  leitura: {
    label: "Consulta",
    permissoes: {
      visao_geral: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      marketing: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      comercial: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      faturacao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      tesouraria: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      dividas: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      producao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      estoque: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      compras: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      financeiro: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      patrimonio: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      maquinas: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      categorias: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      relatorios: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      configuracao: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
      utilizadores: { ver: true, criar: false, editar: false, eliminar: false, aprovar: false, rejeitar: false, cancelar: false },
    },
  },
};

// Resolve as permissÃµes efetivas de um utilizador.
// Prioridade: campo `permissoes` (se definido) > perfil por defeito.
function permissoesDoUsuario(usuario) {
  if (!usuario) return {};
  if (usuario.perfil === "admin") return perfilAdmin();
  const perfil = (PERFIS[usuario.perfil] || PERFIS.producao).permissoes;
  if (!usuario.permissoes) return perfil;
  // Normaliza as permissÃµes personalizadas: preenche mÃ³dulos/aÃ§Ãµes em falta
  // (dados antigos ou gravados incompletos) com os valores do perfil, para que
  // uma permissÃ£o parcial nÃ£o bloqueie silenciosamente outros mÃ³dulos.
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
  // PermissÃµes personalizadas que nÃ£o dÃ£o acesso a nenhum mÃ³dulo (objeto vazio
  // ou dados antigos gravados todos a false) sÃ£o ignoradas: volta ao perfil.
  return algumModuloVisivel ? efetivas : perfil;
}

// Verifica se o utilizador tem uma aÃ§Ã£o num mÃ³dulo.
function pode(usuario, modulo, acao) {
  if (!usuario) return false;
  if (usuario.perfil === "admin") return true;
  const permissoes = permissoesDoUsuario(usuario);
  return !!(permissoes && permissoes[modulo] && permissoes[modulo][acao]);
}

module.exports = { MODULOS, ACOES, PERFIS, permissoesDoUsuario, pode };
