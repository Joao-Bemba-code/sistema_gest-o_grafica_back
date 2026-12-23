// Estatísticas das publicações nas redes sociais.
// Usa as APIs oficiais: Meta Graph API (Facebook e Instagram) e TikTok Display API.
// As credenciais são as da organização (Configurações > Redes Sociais), guardadas
// cifradas na base de dados. Se a organização não tiver chaves, usa-se o .env
// como recurso de compatibilidade:
//   META_ACCESS_TOKEN  - token de acesso da Página de Facebook (com read_insights)
//   IG_USER_ID         - ID da conta profissional do Instagram ligada à Página
//   TIKTOK_ACCESS_TOKEN - token da conta do TikTok (escopo video.list)

const GRAPH = "https://graph.facebook.com/v21.0";
const GRAPH_FB = "https://graph.facebook.com/v27.0";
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
    // A Meta devolve o código 200 quando bloqueia a app ou a conta de developer.
    if (dados?.error?.code === 200 || /API access blocked|Cannot call API for app/i.test(msg)) {
      throw new Error(
        "A Meta bloqueou o acesso da app ao Facebook (erro 200). Entre em developers.facebook.com com a conta dona da app, resolva o bloqueio e gere um novo token. Enquanto isso, preencha as Visualizações e Visualizadores à mão na publicação."
      );
    }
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

// A Página dona do token (o token é um Page access token: /me devolve a Página).
// A cache é por token: cada organização tem a sua Página.
const paginasPorToken = new Map();
async function obterPagina(token) {
  if (paginasPorToken.has(token)) return paginasPorToken.get(token);
  const r = await pedirJSON(`${GRAPH}/me?fields=id,name&access_token=${encodeURIComponent(token)}`);
  if (!r.id) throw new Error("O token do Facebook não devolve a Página.");
  const pagina = { id: r.id, nome: r.name };
  paginasPorToken.set(token, pagina);
  return pagina;
}

function idPostDoLink(link) {
  const u = new URL(link);
  const story = u.searchParams.get("story_fbid");
  const idPagina = u.searchParams.get("id");
  if (story && idPagina) return { id: `${idPagina}_${story}`, postId: story };
  const m =
    /\/(?:posts|permalink|videos|reel)\/(\d+)/.exec(u.pathname) ||
    /\/photos\/[^/]+\/(\d+)/.exec(u.pathname);
  if (m) return { id: null, postId: m[1] };
  const fbid = u.searchParams.get("fbid") || u.searchParams.get("v");
  if (fbid && /^\d+$/.test(fbid)) return { id: null, postId: fbid };
  return { id: null, postId: null };
}

// O ID do Graph de um post da Página é {idPagina}_{idPost}. O link público
// pode mostrar outro número (perfil antigo), por isso confirma-se na lista de
// publicações da Página antes de usar o ID.
async function idDoPostFacebook(link, token) {
  const pagina = await obterPagina(token);
  const { id: direto, postId } = idPostDoLink(link);
  if (direto) {
    try {
      const x = await pedirJSON(`${GRAPH}/${encodeURIComponent(direto)}?fields=id&access_token=${encodeURIComponent(token)}`);
      if (x.id) return x.id;
    } catch {
      // tenta pela lista de publicações da Página
    }
  }
  if (postId) {
    const candidato = `${pagina.id}_${postId}`;
    try {
      const x = await pedirJSON(`${GRAPH}/${encodeURIComponent(candidato)}?fields=id&access_token=${encodeURIComponent(token)}`);
      if (x.id) return x.id;
    } catch {
      // continua
    }
  }
  // Procura na lista de publicações da Página (até 5 páginas de 100).
  const alvo = link.split(/[?#]/)[0].replace(/\/$/, "");
  let url = `${GRAPH}/${encodeURIComponent(pagina.id)}/posts?fields=id,permalink_url&limit=100&access_token=${encodeURIComponent(token)}`;
  for (let p = 0; p < 5 && url; p += 1) {
    const pag = await pedirJSON(url);
    for (const m of pag.data || []) {
      const perm = (m.permalink_url || "").split(/[?#]/)[0].replace(/\/$/, "");
      if (perm === alvo || (postId && (m.id === `${pagina.id}_${postId}` || perm.endsWith(`/posts/${postId}`)))) {
        return m.id;
      }
    }
    url = pag.paging?.next || null;
  }
  throw new Error("Publicação não encontrada na Página do Facebook ligada. Só é possível ler dados das publicações da própria Página.");
}

async function estatisticasFacebook(link, token) {
  if (!token) {
    throw new Error("Falta a chave do Facebook. Abra Configurações > Redes Sociais e insira o Page access token da sua Página.");
  }
  const id = await idDoPostFacebook(link, token);
  const r = { visualizacoes: null, visualizadores: null, gostos: null, comentarios: null, partilhas: null };

  // Dados básicos da publicação (sempre disponíveis na própria Página).
  try {
    const b = await pedirJSON(
      `${GRAPH_FB}/${encodeURIComponent(id)}?fields=message,created_time,permalink_url,shares&access_token=${encodeURIComponent(token)}`
    );
    if (b.shares && typeof b.shares.count === "number") r.partilhas = b.shares.count;
  } catch {
    // sem dados básicos: seguem as métricas
  }

  // Reações e comentários (podem exigir pages_read_user_content na app).
  try {
    const b = await pedirJSON(
      `${GRAPH_FB}/${encodeURIComponent(id)}?fields=reactions.summary(true),comments.summary(true)&access_token=${encodeURIComponent(token)}`
    );
    if (typeof b.reactions?.summary?.total_count === "number") r.gostos = b.reactions.summary.total_count;
    if (typeof b.comments?.summary?.total_count === "number") r.comentarios = b.comments.summary.total_count;
  } catch {
    // sem permissão: as métricas de insights abaixo podem preencher os gostos
  }

  // Insights: cada métrica é pedida à parte (uma métrica inválida não estraga as outras).
  // Em 2026 a Meta usa post_media_view / post_total_media_view_unique (as impressões foram retiradas).
  const metricas = ["post_media_view", "post_total_media_view_unique", "post_video_views", "post_reactions_by_type_total"];
  const valores = {};
  await Promise.all(
    metricas.map(async (nome) => {
      try {
        const x = await pedirJSON(
          `${GRAPH_FB}/${encodeURIComponent(id)}/insights?metric=${nome}&period=lifetime&access_token=${encodeURIComponent(token)}`
        );
        const v = x.data?.[0]?.values?.[0]?.value;
        if (v !== undefined && v !== null) valores[nome] = v;
      } catch {
        // métrica não disponível para este tipo de publicação
      }
    })
  );
  if (typeof valores.post_media_view === "number") r.visualizacoes = valores.post_media_view;
  else if (typeof valores.post_video_views === "number") r.visualizacoes = valores.post_video_views;
  if (typeof valores.post_total_media_view_unique === "number") r.visualizadores = valores.post_total_media_view_unique;
  if (r.gostos == null && valores.post_reactions_by_type_total && typeof valores.post_reactions_by_type_total === "object") {
    const total = Object.values(valores.post_reactions_by_type_total).reduce((s, n) => s + (Number(n) || 0), 0);
    if (total > 0 || Object.keys(valores.post_reactions_by_type_total).length > 0) r.gostos = total;
  }

  // Se a Meta não devolver nada, explica o que falta na app.
  const temDados = ["visualizacoes", "visualizadores", "gostos", "comentarios", "partilhas"].some((c) => r[c] != null);
  if (!temDados) {
    throw new Error(
      "A publicação foi encontrada na Página, mas a Meta não devolveu estatísticas. A app Kamatambu precisa das permissões read_insights e pages_read_user_content (use o token de um administrador da app ou aprove essas permissões no painel de developers)."
    );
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

async function estatisticasInstagram(link, token, igUser) {
  if (!token || !igUser) {
    throw new Error("Falta a chave do Instagram. Abra Configurações > Redes Sociais e insira o token da Meta e o ID da conta do Instagram.");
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

async function estatisticasTikTok(link, token) {
  if (!token) {
    throw new Error("Falta a chave do TikTok. Abra Configurações > Redes Sociais e insira o token da conta do TikTok (escopo video.list).");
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

// credenciais: { metaToken, igUser, tiktokToken } da organização. Sem chaves na
// organização, usa-se o .env (instalações antigas com uma só empresa).
async function obterEstatisticas(link, plataformaInformada, credenciais = {}) {
  const texto = String(link || "").trim();
  if (!texto) throw new Error("Preencha o link da publicação antes de atualizar as estatísticas.");
  if (!/^https?:\/\//i.test(texto)) throw new Error("O link deve começar por https://");
  const metaToken = credenciais.metaToken || process.env.META_ACCESS_TOKEN;
  const igUser = credenciais.igUser || process.env.IG_USER_ID;
  const tiktokToken = credenciais.tiktokToken || process.env.TIKTOK_ACCESS_TOKEN;
  const plataforma = detectarPlataforma(texto) || plataformaInformada;
  if (plataforma === "facebook") return estatisticasFacebook(texto, metaToken);
  if (plataforma === "instagram") return estatisticasInstagram(texto, metaToken, igUser);
  if (plataforma === "tiktok") return estatisticasTikTok(texto, tiktokToken);
  throw new Error("Actualização automática só disponível para links do Facebook, Instagram e TikTok.");
}

module.exports = { obterEstatisticas, detectarPlataforma };
