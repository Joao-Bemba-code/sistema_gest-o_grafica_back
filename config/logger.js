// Logger central do backend.
//
// Objectivo: substituir os console.log/console.error dispersos por um registo
// único, com níveis e timestamp, que sai para a consola e para um ficheiro
// diário (logs/app-AAAA-MM-DD.log). Não adiciona dependências e nunca lança
// erros: uma falha ao escrever o log não pode derrubar o pedido.
//
// Variáveis de ambiente:
//   LOG_LEVEL          error | warn | info | http | debug  (por omissão: info;
//                      em desenvolvimento: debug)
//   LOG_DIR            pasta dos ficheiros (por omissão: <backend>/logs)
//   LOG_TO_FILE        "false" desliga a escrita em ficheiro
//   LOG_RETENCAO_DIAS  dias de ficheiros a manter (por omissão: 14)
//   LOG_MAX_BYTES      tamanho máximo por ficheiro antes de rodar (10 MB)
//   LOG_HTTP_IGNORAR   rotas sem log de pedido (por omissão: "/,/api/health")

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const NIVEIS = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };

const nivelConfigurado = String(
  process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug")
).toLowerCase();
const LIMITE = Object.prototype.hasOwnProperty.call(NIVEIS, nivelConfigurado)
  ? NIVEIS[nivelConfigurado]
  : NIVEIS.info;

const DIR = process.env.LOG_DIR || path.join(__dirname, "..", "logs");
const ESCREVER_FICHEIRO = String(process.env.LOG_TO_FILE || "true").toLowerCase() !== "false";
const RETENCAO_DIAS = Math.max(1, Number(process.env.LOG_RETENCAO_DIAS) || 14);
const MAX_BYTES = Math.max(1024 * 1024, Number(process.env.LOG_MAX_BYTES) || 10 * 1024 * 1024);

const IGNORAR_HTTP = new Set(
  String(process.env.LOG_HTTP_IGNORAR || "/,/api/health")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean)
);

// Chaves cujo valor nunca deve aparecer num log (segredos, tokens, senhas).
const CHAVES_SENSIVEIS = /^(password|pass|senha|secret|token|authorization|api[_-]?key|otp|codigo|code|cookie)$/i;

let stream = null;
let diaStream = null;

function doisDigitos(n) {
  return String(n).padStart(2, "0");
}

// Nome do ficheiro com base na data LOCAL (mais fácil de encontrar do que UTC).
function diaAtual(data = new Date()) {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

function normalizarMeta(meta) {
  if (meta === undefined || meta === null) return {};
  if (meta instanceof Error) {
    return { erro: meta.message, nome: meta.name, stack: meta.stack };
  }
  if (typeof meta !== "object") return { detalhe: String(meta) };

  const saida = {};
  for (const [chave, valor] of Object.entries(meta)) {
    if (CHAVES_SENSIVEIS.test(chave)) {
      saida[chave] = "[redigido]";
    } else if (valor instanceof Error) {
      saida[chave] = { erro: valor.message, nome: valor.name, stack: valor.stack };
    } else if (typeof valor === "bigint") {
      saida[chave] = valor.toString();
    } else if (typeof valor === "function" || typeof valor === "symbol") {
      saida[chave] = String(valor);
    } else {
      saida[chave] = valor;
    }
  }
  return saida;
}

function serializar(entrada) {
  try {
    // JSON.stringify trata quebras de linha e aspas, evitando logs "partidos".
    return JSON.stringify(entrada);
  } catch {
    return JSON.stringify({
      hora: new Date().toISOString(),
      nivel: entrada.nivel || "error",
      mensagem: "log nao serializavel",
    });
  }
}

function abrirStream(dia) {
  if (!ESCREVER_FICHEIRO) return null;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    let ficheiro = path.join(DIR, `app-${dia}.log`);
    try {
      if (fs.statSync(ficheiro).size >= MAX_BYTES) {
        const marca = new Date().toISOString().replace(/[:.]/g, "-");
        fs.renameSync(ficheiro, path.join(DIR, `app-${dia}-${marca}.log`));
      }
    } catch {
      // ficheiro ainda não existe: nada a rodar
    }
    const s = fs.createWriteStream(ficheiro, { flags: "a" });
    s.on("error", () => {}); // nunca deixar um erro de I/O propagar
    return s;
  } catch {
    return null;
  }
}

function obterStream() {
  const dia = diaAtual();
  if (!stream || dia !== diaStream) {
    if (stream) {
      try { stream.end(); } catch {}
    }
    stream = abrirStream(dia);
    diaStream = dia;
  }
  return stream;
}

function escrever(nivel, mensagem, meta) {
  if (NIVEIS[nivel] > LIMITE) return;

  const entrada = {
    hora: new Date().toISOString(),
    nivel,
    mensagem: String(mensagem),
    ...normalizarMeta(meta),
  };

  // Consola: legível por humanos (o ficheiro fica em JSON Lines).
  const extra = Object.keys(entrada).length > 3
    ? " " + serializar(Object.fromEntries(
        Object.entries(entrada).filter(([k]) => !["hora", "nivel", "mensagem"].includes(k))
      ))
    : "";
  const linhaConsola = `${entrada.hora} [${nivel.toUpperCase()}] ${entrada.mensagem}${extra}`;
  if (nivel === "error") console.error(linhaConsola);
  else if (nivel === "warn") console.warn(linhaConsola);
  else console.log(linhaConsola);

  const s = obterStream();
  if (!s) return;
  try {
    s.write(serializar(entrada) + "\n");
  } catch {
    // falha de escrita é silenciosa de propósito
  }
}

// Elimina ficheiros de log mais antigos do que LOG_RETENCAO_DIAS.
function limparAntigos() {
  if (!ESCREVER_FICHEIRO) return;
  try {
    const limite = Date.now() - RETENCAO_DIAS * 24 * 60 * 60 * 1000;
    for (const nome of fs.readdirSync(DIR)) {
      if (!/^app-.*\.log$/.test(nome)) continue;
      const caminho = path.join(DIR, nome);
      try {
        if (fs.statSync(caminho).mtimeMs < limite) fs.unlinkSync(caminho);
      } catch {}
    }
  } catch {}
}

limparAntigos();
// Limpeza periódica sem impedir o processo de terminar.
const temporizadorLimpeza = setInterval(limparAntigos, 24 * 60 * 60 * 1000);
if (typeof temporizadorLimpeza.unref === "function") temporizadorLimpeza.unref();

function idPedido() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

// Middleware Express: um registo por pedido concluído (método, rota, estado,
// duração, IP e utilizador). Não regista corpo nem cabeçalhos sensíveis.
function middlewarePedidos(req, res, next) {
  const inicio = process.hrtime.bigint();
  const id = idPedido();
  req.logId = id;
  try { res.setHeader("X-Request-Id", id); } catch {}

  res.on("finish", () => {
    const rota = String(req.originalUrl || req.url || "").split("?")[0];
    if (IGNORAR_HTTP.has(rota)) return;
    const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6;
    escrever("http", `${req.method} ${rota} ${res.statusCode}`, {
      id,
      metodo: req.method,
      rota,
      estado: res.statusCode,
      duracao_ms: Math.round(duracaoMs * 10) / 10,
      ip: req.ip,
      bytes: res.getHeader("content-length") || undefined,
      usuario_id: req.usuario?.id || undefined,
      organizacao_id:
        req.organizacao_id || req.usuario?.organizacao_id || undefined,
    });
  });

  next();
}

module.exports = {
  error: (mensagem, meta) => escrever("error", mensagem, meta),
  warn: (mensagem, meta) => escrever("warn", mensagem, meta),
  info: (mensagem, meta) => escrever("info", mensagem, meta),
  http: (mensagem, meta) => escrever("http", mensagem, meta),
  debug: (mensagem, meta) => escrever("debug", mensagem, meta),
  middlewarePedidos,
};
