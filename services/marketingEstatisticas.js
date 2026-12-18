// Estatísticas das publicações nas redes sociais.
// Usa as APIs oficiais: Meta Graph API (Facebook e Instagram) e TikTok Display API.
// As credenciais ficam em backend_sg_grafica/.env:
//   META_ACCESS_TOKEN  - token de acesso da Página de Facebook (com read_insights)
//   IG_USER_ID         - ID da conta profissional do Instagram ligada à Página
//   TIKTOK_ACCESS_TOKEN - token da conta do TikTok (escopo video.list)

const GRAPH = "https://graph.facebook.com/v21.0";
const TIKTOK = "https://open.tiktokapis.com/v2";
const TIMEOUT_MS = 20000;

async function pedirJSON(url, opcoes = {}) {
  const resp = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(TIMEOUT_MS) });
  let dados = null;
  try {
    dados = await resp.json();
  } catch {
    dados = null;
  }
  if (!resp.ok) {
    const msg = (dados && (dados.error?.message || dados.error_description)) || `HTTP ${resp.status}`;
    throw new Error(msg);
  }
  return dados || {};
}

function detectarPlataforma(link) {
  try {
    const host = new URL(link).hostname.replace(/^www\.|^m\./, "").toLowerCase();
    if (host.includes("facebook.") || host === "fb.com" || host === "fb.watch") return "facebook";
    if (host.includes("instagram.") || host === "instagr.am") return "instagram";
    if (host.includes("tiktok.")) return "tiktok";
  } catch {
    return null;
  }
  return null;
}

/* ── Facebook ────────────────────────────────────────────────────── */

async function idDoPostFacebook(link, token) {
  const u = new URL(link);
  const story = u.searchParams.get("story_fbid");
  const idPagina = u.searchParams.get("id");
  if (story && idPagina) return `${idPagina}_${story}`;
  const r = await pedirJSON(`${GRAPH}/?id=${encodeURIComponent(link)}&access_token=${encodeURIComponent(token)}`);
  if (r.id) return r.id;
  throw new Error("Não foi possível identificar a publicação do Facebook a partir deste link.");
}

async function estatisticasFacebook(link) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Falta configurar META_ACCESS_TOKEN no ficheiro backend_sg_grafica/.env (token da Página de Facebook com read_insights).");
  }
  const id = await idDoPostFacebook(link, token);
  const base = `${GRAPH}/${encodeURIComponent(id)}?access_token=${encodeURIComponent(token)}`;
  const r = { visualizacoes: null, visualizadores: null, gostos: null, comentarios: null, partilhas: null };

  // Gostos, comentários e partilhas.
  try {
    const b = await pedirJSON(`${base}&fields=likes.summary(true),comments.summary(true),shares`);
    r.gostos = b.likes?.summary?.total ?? null;
    r.comentarios = b.comments?.summary?.total ?? null;
    r.partilhas = b.shares?.count ?? 0;
  } catch {
    // sem permissão para estas métricas: ficam vazias
  }

  // Insights: cada métrica é pedida à parte (uma métrica inválida não estraga as outras).
  const metricas = ["post_impressions_unique", "post_video_views_unique", "post_video_views", "post_impressions"];
  const valores = {};
  await Promise.all(
    metricas.map(async (nome) => {
      try {
        const x = await pedirJSON(`${base}&fields=insights.metric(${nome}).period(lifetime)`);
        const v = x.insights?.data?.[0]?.values?.[0]?.value;
        if (typeof v === "number") valores[nome] = v;
      } catch {
        // métrica não disponível para este tipo de publicação
      }
    })
  );
  r.visualizadores = valores.post_impressions_unique ?? valores.post_video_views_unique ?? null;
  r.visualizacoes = valores.post_video_views ?? valores.post_impressions ?? null;

  if (r.visualizacoes == null && r.visualizadores == null && r.gostos == null) {
    throw new Error("A Meta não devolveu dados deste link. Confirme que é uma publicação pública da Página e que o token tem pages_read_engagement, pages_read_user_content e read_insights.");
  }
  return r;
}

/* ── Instagram ───────────────────────────────────────────────────── */

function shortcodeInstagram(link) {
  try {
    const m = /\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(new URL(link).pathname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function estatisticasInstagram(link) {
  const token = process.env.META_ACCESS_TOKEN;
  const igUser = process.env.IG_USER_ID;
  if (!token || !igUser) {
    throw new Error("Falta configurar META_ACCESS_TOKEN e IG_USER_ID no ficheiro backend_sg_grafica/.env.");
  }
  const shortcode = shortcodeInstagram(link);
  if (!shortcode) throw new Error("O link não parece ser de uma publicação do Instagram.");

  // Procura a publicação na conta profissional ligada (até 5 páginas de 100).
  let mediaId = null;
  let url = `${GRAPH}/${encodeURIComponent(igUser)}/media?fields=id,permalink,shortcode&limit=100&access_token=${encodeURIComponent(token)}`;
  for (let p = 0; p < 5 && url && !mediaId; p += 1) {
    const pag = await pedirJSON(url);
    for (const m of pag.data || []) {
      if (m.shortcode === shortcode || (m.permalink && m.permalink.includes(`/${shortcode}`))) {
        mediaId = m.id;
        break;
      }
    }
    url = pag.paging?.next || null;
  }
  if (!mediaId) {
    throw new Error("Publicação não encontrada na conta profissional do Instagram ligada. Só é possível ler estatísticas das publicações da própria conta.");
  }

  const r = { visualizacoes: null, visualizadores: null, gostos: null, comentarios: null, partilhas: null };
  const metricas = { views: "visualizacoes", reach: "visualizadores", likes: "gostos", comments: "comentarios", shares: "partilhas" };
  await Promise.all(
    Object.entries(metricas).map(async ([metrica, campo]) => {
      try {
        const x = await pedirJSON(`${GRAPH}/${encodeURIComponent(mediaId)}/insights?metric=${metrica}&access_token=${encodeURIComponent(token)}`);
        const v = x.data?.[0]?.values?.[0]?.value;
        if (typeof v === "number") r[campo] = v;
      } catch {
        // métrica não disponível para este tipo de publicação (ex.: views numa imagem)
      }
    })
  );
  return r;
}

/* ── TikTok ──────────────────────────────────────────────────────── */

async function idVideoTikTok(link) {
  const direto = /\/video\/(\d+)/.exec(link);
  if (direto) return direto[1];
  // Links curtos (vm.tiktok.com/..., tiktok.com/t/...): segue o redirecionamento.
  try {
    const resp = await fetch(link, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    const final = resp.url || "";
    try {
      if (resp.body) await resp.body.cancel();
    } catch {
      // ignora
    }
    const m = /\/video\/(\d+)/.exec(final);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function estatisticasTikTok(link) {
  const token = process.env.TIKTOK_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Falta configurar TIKTOK_ACCESS_TOKEN no ficheiro backend_sg_grafica/.env (token da conta do TikTok com o escopo video.list).");
  }
  const id = await idVideoTikTok(link);
  if (!id) throw new Error("Não foi possível obter o ID do vídeo a partir deste link do TikTok.");
  const dados = await pedirJSON(`${TIKTOK}/video/query/?fields=id,view_count,like_count,comment_count,share_count`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ filters: { video_ids: [id] } }),
  });
  if (dados.error && dados.error.code && dados.error.code !== "ok") {
    throw new Error(dados.error.message || "Erro da API do TikTok.");
  }
  const v = (dados.data?.videos || [])[0];
  if (!v) {
    throw new Error("Vídeo não encontrado na conta do TikTok ligada. A API só devolve vídeos da própria conta.");
  }
  return {
    visualizacoes: v.view_count ?? null,
    visualizadores: null, // o TikTok não fornece visualizadores únicos
    gostos: v.like_count ?? null,
    comentarios: v.comment_count ?? null,
    partilhas: v.share_count ?? null,
  };
}

/* ── Entrada principal ───────────────────────────────────────────── */

async function obterEstatisticas(link, plataformaInformada) {
  const texto = String(link || "").trim();
  if (!texto) throw new Error("Preencha o link da publicação antes de atualizar as estatísticas.");
  if (!/^https?:\/\//i.test(texto)) throw new Error("O link deve começar por https://");
  const plataforma = detectarPlataforma(texto) || plataformaInformada;
  if (plataforma === "facebook") return estatisticasFacebook(texto);
  if (plataforma === "instagram") return estatisticasInstagram(texto);
  if (plataforma === "tiktok") return estatisticasTikTok(texto);
  throw new Error("Actualização automática só disponível para links do Facebook, Instagram e TikTok.");
}

module.exports = { obterEstatisticas, detectarPlataforma };
