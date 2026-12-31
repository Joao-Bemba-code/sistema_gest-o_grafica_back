// Cliente HTTP da API de integração do SGHR (sistema de Recursos Humanos).
// Documentação: DOCUMENTACAO_API_INTEGRACAO.md (sistema_recursos_humanos_back).
// A chave é configurada por organização em Configurações -> Recursos Humanos
// (guardada cifrada na BD) ou, em alternativa, no servidor (SGHR_API_KEY).
// Nunca é devolvida ao frontend.

const { spawn } = require("child_process");
const { obterConfiguracaoSghr } = require("./sghrConfig");

class ErroSghr extends Error {
  constructor(mensagem, { status = 502, codigo = "SGHR_ERRO", detalhe } = {}) {
    super(mensagem);
    this.name = "ErroSghr";
    this.status = status;
    this.codigo = codigo;
    this.detalhe = detalhe;
  }
}

function configuracao(organizacaoId) {
  return obterConfiguracaoSghr(organizacaoId);
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escaparConfigCurl(valor) {
  return String(valor)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, "");
}

// Alternativa ao fetch quando o processo Node não consegue abrir ligações de
// rede (ex.: firewall do Windows a bloquear node.exe): usa o curl do sistema.
// A chave segue por stdin (config do curl), nunca na linha de comandos.
function pedirComCurl(cfg, url) {
  return new Promise((resolve, reject) => {
    const comando = process.platform === "win32" ? "curl.exe" : "curl";
    const maxSegundos = Math.max(1, Math.ceil(cfg.timeoutMs / 1000));
    const config =
      [
        "silent",
        "show-error",
        `max-time = ${maxSegundos}`,
        `url = "${escaparConfigCurl(url)}"`,
        'header = "Accept: application/json"',
        `header = "X-API-Key: ${escaparConfigCurl(cfg.apiKey)}"`,
      ].join("\n") + "\n";

    let child;
    try {
      child = spawn(comando, ["-K", "-", "-D", "-"], {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (e) {
      reject(e);
      return;
    }

    let saida = "";
    let erro = "";
    let terminado = false;
    const temporizador = setTimeout(() => {
      if (terminado) return;
      terminado = true;
      try {
        child.kill();
      } catch {
        // ignora
      }
      const e = new Error("Tempo limite excedido no pedido ao SGHR");
      e.name = "AbortError";
      reject(e);
    }, cfg.timeoutMs + 2000);

    child.on("error", (e) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(temporizador);
      reject(e);
    });
    child.stdout.on("data", (d) => {
      saida += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      erro += d.toString("utf8");
    });
    child.on("close", (codigo) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(temporizador);
      if (codigo !== 0) {
        const e = new Error(erro.trim() || `curl terminou com código ${codigo}`);
        if (codigo === 28) e.name = "AbortError";
        reject(e);
        return;
      }
      let indiceSep = saida.indexOf("\r\n\r\n");
      let tamanhoSep = 4;
      if (indiceSep === -1) {
        indiceSep = saida.indexOf("\n\n");
        tamanhoSep = 2;
      }
      const cabecalhosTexto = indiceSep === -1 ? "" : saida.slice(0, indiceSep);
      const corpo = indiceSep === -1 ? saida : saida.slice(indiceSep + tamanhoSep);
      const linhas = cabecalhosTexto.split(/\r?\n/);
      const statusLinha =
        linhas.find((l) => /^HTTP\/\d(?:\.\d)?\s+\d{3}/.test(l)) || "";
      const status = Number((statusLinha.match(/\s(\d{3})/) || [])[1]) || 0;
      const mapa = {};
      for (const linha of linhas) {
        const i = linha.indexOf(":");
        if (i > 0) {
          mapa[linha.slice(0, i).trim().toLowerCase()] = linha.slice(i + 1).trim();
        }
      }
      resolve({
        ok: status >= 200 && status < 300,
        status,
        texto: corpo,
        headers: { get: (nome) => mapa[String(nome).toLowerCase()] || null },
      });
    });

    child.stdin.on("error", () => {});
    child.stdin.end(config);
  });
}

async function pedidoHttp(cfg, url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  try {
    const resposta = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-API-Key": cfg.apiKey,
      },
      signal: ctrl.signal,
    });
    const texto = await resposta.text();
    return {
      ok: resposta.ok,
      status: resposta.status,
      headers: resposta.headers,
      texto,
    };
  } catch (erroFetch) {
    try {
      return await pedirComCurl(cfg, url);
    } catch {
      throw erroFetch;
    }
  } finally {
    clearTimeout(timer);
  }
}

async function pedir(organizacaoId, caminho, params = {}) {
  const cfg = await obterConfiguracaoSghr(organizacaoId);
  if (!cfg.apiKey) {
    throw new ErroSghr(
      "Integração com o SGHR não configurada: indique a chave da API em Configurações -> Recursos Humanos (SGHR).",
      { status: 422, codigo: "SGHR_NAO_CONFIGURADO" }
    );
  }

  const url = new URL(`${cfg.baseUrl}/api/integracoes/v1${caminho}`);
  Object.entries(params || {}).forEach(([chave, valor]) => {
    if (valor !== undefined && valor !== null && valor !== "") {
      url.searchParams.set(chave, String(valor));
    }
  });

  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= cfg.maxTentativas; tentativa += 1) {
    try {
      const resposta = await pedidoHttp(cfg, url);
      const texto = resposta.texto;
      let corpo = null;
      try {
        corpo = texto ? JSON.parse(texto) : null;
      } catch {
        corpo = null;
      }

      if (resposta.ok) return corpo;

      if (resposta.status === 429 && tentativa < cfg.maxTentativas) {
        const retryAfter = Number(resposta.headers.get("retry-after"));
        const esperaMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 120000)
            : cfg.espera429Ms;
        await esperar(esperaMs);
        continue;
      }

      const detalhe =
        (corpo && (corpo.erro || corpo.mensagem || corpo.message)) || String(texto || "").slice(0, 300);
      if (resposta.status === 401) {
        throw new ErroSghr(
          "O SGHR recusou a chave de API (401). Confirme a chave em Configurações -> Recursos Humanos (SGHR) e se não foi revogada.",
          { status: 502, codigo: "SGHR_NAO_AUTORIZADO", detalhe }
        );
      }
      if (resposta.status === 403) {
        throw new ErroSghr(
          "A chave de API do SGHR não tem o scope colaboradores:ler (403).",
          { status: 502, codigo: "SGHR_SEM_SCOPE", detalhe }
        );
      }
      if (resposta.status === 404) {
        throw new ErroSghr("Colaborador não encontrado no SGHR.", {
          status: 404,
          codigo: "SGHR_NAO_ENCONTRADO",
          detalhe,
        });
      }
      if (resposta.status === 429) {
        throw new ErroSghr(
          "Limite de pedidos ao SGHR excedido (429). Tente novamente dentro de alguns instantes.",
          { status: 503, codigo: "SGHR_LIMITE", detalhe }
        );
      }
      throw new ErroSghr(`SGHR respondeu ${resposta.status}${detalhe ? `: ${detalhe}` : ""}`, {
        status: 502,
        codigo: "SGHR_ERRO",
        detalhe,
      });
    } catch (e) {
      if (e instanceof ErroSghr) throw e;
      if (e?.name === "AbortError") {
        ultimoErro = new ErroSghr("O SGHR não respondeu dentro do tempo limite.", {
          status: 504,
          codigo: "SGHR_TIMEOUT",
        });
      } else {
        ultimoErro = new ErroSghr(
          `Não foi possível contactar o SGHR: ${e?.message || "erro de rede"}`,
          { status: 502, codigo: "SGHR_REDE" }
        );
      }
      if (tentativa >= cfg.maxTentativas) throw ultimoErro;
      await esperar(800);
    }
  }
  throw ultimoErro || new ErroSghr("Falha ao contactar o SGHR");
}

async function listarColaboradores(
  organizacaoId,
  { pagina = 1, limite = 200, estado, atualizado_desde } = {}
) {
  return pedir(organizacaoId, "/colaboradores", { pagina, limite, estado, atualizado_desde });
}

async function obterColaborador(organizacaoId, id) {
  return pedir(
    organizacaoId,
    `/colaboradores/${encodeURIComponent(String(id || "").trim())}`
  );
}

module.exports = {
  ErroSghr,
  configuracao,
  listarColaboradores,
  obterColaborador,
};
