const { Bem } = require("../models");
const sequelize = require("../config");
const sghr = require("../services/sghrColaboradores");

// Se o corpo traz `responsavel_sghr_id`, resolve o colaborador no SGHR e
// preenche `responsavel_guarda` com o nome oficial. Devolve mensagem de erro
// quando o id não existe na integração.
async function aplicarResponsavelSghr(organizacao_id, dados) {
  if (!Object.prototype.hasOwnProperty.call(dados, "responsavel_sghr_id")) return null;
  const bruto = dados.responsavel_sghr_id;
  if (bruto === null || bruto === undefined || String(bruto).trim() === "") {
    dados.responsavel_sghr_id = null;
    return null;
  }
  const row = await sghr.obterParaVinculo(organizacao_id, String(bruto).trim());
  if (!row) {
    return "Colaborador selecionado do RH não foi encontrado na integração SGHR.";
  }
  dados.responsavel_sghr_id = row.sghr_id;
  dados.responsavel_guarda = String(row.nome_completo || "").slice(0, 200);
  return null;
}

const PARAVRAS_IGNORADAS = new Set(["e", "de", "da", "do", "das", "dos", "para"]);
const PROPRIEDADES_VALIDAS = ["proprio", "terceiro", "estado"];
const POSSES_VALIDAS = ["empresa", "colaborador", "terceiro"];

// Normaliza a titularidade/posse do bem antes de gravar.
function validarClassificacao(dados) {
  if (dados.propriedade !== undefined) {
    const v = String(dados.propriedade || "").trim().toLowerCase();
    if (!PROPRIEDADES_VALIDAS.includes(v)) return "Propriedade inválida";
    dados.propriedade = v;
  }
  if (dados.posse !== undefined) {
    const v = String(dados.posse || "").trim().toLowerCase();
    if (!POSSES_VALIDAS.includes(v)) return "Posse inválida";
    dados.posse = v;
  }
  if (typeof dados.proprietario === "string") {
    dados.proprietario = dados.proprietario.trim() || null;
  }
  if (dados.propriedade === "proprio") dados.proprietario = null;
  return null;
}

// Extrai as iniciais da categoria para o código do bem (KPAT-MEI, KPAT-EI, KPAT-MEA, ...).
function iniciaisDaCategoria(categoria) {
  const palavras = String(categoria || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[\s/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const relevantes = palavras.filter((p) => !PARAVRAS_IGNORADAS.has(p.toLowerCase()));
  const base = (relevantes.length ? relevantes : palavras)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
  return base || "GEN";
}

async function gerarCodigoBem(organizacao_id, categoria) {
  const prefixo = `KPAT-${iniciaisDaCategoria(categoria)}`;
  const bens = await Bem.findAll({ where: { organizacao_id }, attributes: ["codigo"] });
  let maximo = 0;
  const re = new RegExp(`^${prefixo}-(\\d+)$`);
  bens.forEach((b) => {
    const m = re.exec(String(b.codigo || ""));
    if (m) maximo = Math.max(maximo, parseInt(m[1], 10));
  });
  return `${prefixo}-${String(maximo + 1).padStart(4, "0")}`;
}

exports.listar = async (req, res) => {
  try {
    const bens = await Bem.findAll({
      where: { organizacao_id: req.organizacao_id },
      order: [["nome", "ASC"]],
    });
    return res.json(bens);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao listar bens" });
  }
};

exports.buscarPorId = async (req, res) => {
  try {
    const bem = await Bem.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!bem) return res.status(404).json({ erro: "Bem não encontrado" });
    return res.json(bem);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao buscar bem" });
  }
};

exports.criar = async (req, res) => {
  try {
    const dados = { ...req.body, organizacao_id: req.organizacao_id };
    if (dados.categoria && typeof dados.categoria === "string") {
      dados.categoria = dados.categoria.trim().toUpperCase();
    }
    // Campos obrigatórios do cadastro do bem.
    if (!dados.nome || !String(dados.nome).trim()) {
      return res.status(400).json({ erro: "Descrição do bem é obrigatória" });
    }
    if (!dados.categoria || !String(dados.categoria).trim()) {
      return res.status(400).json({ erro: "Categoria é obrigatória" });
    }
    if (!dados.unidade_setor || !String(dados.unidade_setor).trim()) {
      return res.status(400).json({ erro: "Unidade/Setor é obrigatório" });
    }
    if (typeof dados.unidade_setor === "string") dados.unidade_setor = dados.unidade_setor.trim();
    if (typeof dados.localizacao === "string") dados.localizacao = dados.localizacao.trim();
    if (!dados.propriedade) dados.propriedade = "proprio";
    if (!dados.posse) dados.posse = "empresa";
    const erroClassificacao = validarClassificacao(dados);
    if (erroClassificacao) return res.status(400).json({ erro: erroClassificacao });
    const erroSghr = await aplicarResponsavelSghr(req.organizacao_id, dados);
    if (erroSghr) return res.status(422).json({ erro: erroSghr });
    if (!dados.codigo || !String(dados.codigo).trim()) {
      dados.codigo = await gerarCodigoBem(req.organizacao_id, dados.categoria);
    }
    const bem = await Bem.create(dados);
    return res.status(201).json(bem);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao criar bem" });
  }
};

exports.atualizar = async (req, res) => {
  try {
    const bem = await Bem.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!bem) return res.status(404).json({ erro: "Bem não encontrado" });
    const dados = { ...req.body };
    if (dados.categoria && typeof dados.categoria === "string") {
      dados.categoria = dados.categoria.trim().toUpperCase();
    }
    if (typeof dados.unidade_setor === "string") dados.unidade_setor = dados.unidade_setor.trim();
    if (typeof dados.localizacao === "string") dados.localizacao = dados.localizacao.trim();
    const erroClassificacao = validarClassificacao(dados);
    if (erroClassificacao) return res.status(400).json({ erro: erroClassificacao });
    if (Object.prototype.hasOwnProperty.call(dados, "unidade_setor") && !String(dados.unidade_setor || "").trim()) {
      return res.status(400).json({ erro: "Unidade/Setor é obrigatório" });
    }
    if (Object.prototype.hasOwnProperty.call(dados, "nome") && !String(dados.nome || "").trim()) {
      return res.status(400).json({ erro: "Descrição do bem é obrigatória" });
    }
    // Se o nome do responsável foi alterado manualmente (sem indicar id do
    // RH), o vínculo anterior deixa de ser válido.
    if (
      Object.prototype.hasOwnProperty.call(dados, "responsavel_guarda") &&
      !Object.prototype.hasOwnProperty.call(dados, "responsavel_sghr_id")
    ) {
      const novoNome = String(dados.responsavel_guarda || "").trim().slice(0, 200);
      if (novoNome !== String(bem.responsavel_guarda || "").trim()) {
        dados.responsavel_sghr_id = null;
      }
    }
    const erroSghr = await aplicarResponsavelSghr(req.organizacao_id, dados);
    if (erroSghr) return res.status(422).json({ erro: erroSghr });
    await bem.update(dados);
    return res.json(bem);
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao atualizar bem" });
  }
};

exports.remover = async (req, res) => {
  try {
    const bem = await Bem.findOne({
      where: { id: req.params.id, organizacao_id: req.organizacao_id },
    });
    if (!bem) return res.status(404).json({ erro: "Bem não encontrado" });
    await bem.update({ deleted: 1, deletedAt: new Date() });
    return res.json({ mensagem: "Bem removido com sucesso" });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao remover bem" });
  }
};

// Elimina uma categoria do património: todos os bens com essa categoria
// ficam sem categoria (a categoria é texto livre, "eliminar" = limpar).
exports.eliminarCategoria = async (req, res) => {
  try {
    const categoria = String(req.body?.categoria || "").trim();
    if (!categoria) return res.status(400).json({ erro: "Categoria é obrigatória" });
    const [alterados] = await Bem.update(
      { categoria: null },
      {
        where: {
          organizacao_id: req.organizacao_id,
          categoria: sequelize.where(
            sequelize.fn("LOWER", sequelize.col("categoria")),
            categoria.toLowerCase()
          ),
        },
      }
    );
    return res.json({ mensagem: "Categoria eliminada", bens_alterados: alterados });
  } catch (e) {
    return res.status(500).json({ erro: "Erro ao eliminar categoria" });
  }
};
