async function aplicarMigracoesMysql(sequelize) {
  const adicionar = async (tabela, coluna, definicao) => {
    const existentes = await sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tabela}'`,
      { type: sequelize.QueryTypes.SELECT }
    );
    if (!existentes.some((c) => c.COLUMN_NAME === coluna)) {
      await sequelize.query(
        `ALTER TABLE \`${tabela}\` ADD COLUMN \`${coluna}\` ${definicao}`
      );
      console.log(`MIGRAÃ‡ÃƒO: ${tabela}.${coluna} adicionada`);
    }
  };

  await adicionar("categoria", "familia", "VARCHAR(100) NULL");
  await adicionar("categoria", "subfamilia", "VARCHAR(100) NULL");
  await adicionar("categoria", "tipo", "VARCHAR(100) NULL");
  await adicionar("categoria", "campos_especificacao", "JSON NULL");
  await adicionar("categoria", "validade_dias", "INT NULL");
  await adicionar("categoria", "data_validade", "DATE NULL");
  await adicionar("material", "especificacoes", "JSON NULL");
  await adicionar("material", "localizacao", "VARCHAR(100) NULL");
  await adicionar("material", "lucro", "DECIMAL(5,2) NULL DEFAULT 0");
  await adicionar("material", "mover_estoque", "TINYINT(1) NOT NULL DEFAULT 1");

  // Dados bancÃ¡rios da organizaÃ§Ã£o impressos nos PDFs (orÃ§amentos e faturas).
  await adicionar("organizacao", "banco_nome", "VARCHAR(150) NULL");
  await adicionar("organizacao", "banco_iban", "VARCHAR(50) NULL");
  await adicionar("organizacao", "banco_conta", "VARCHAR(50) NULL");

  // Pessoa de contacto do cliente (responsÃ¡vel directo pelos assuntos).
  await adicionar("cliente", "pessoa_contacto", "VARCHAR(150) NULL");
  await adicionar("cliente", "pessoa_funcao", "VARCHAR(100) NULL");
  await adicionar("cliente", "pessoa_telefone", "VARCHAR(30) NULL");
  await adicionar("cliente", "pessoa_email", "VARCHAR(150) NULL");

  // Ficha de registro de clientes (COM-CLI-01): identidade & unidade de negÃ³cio.
  await adicionar("cliente", "tipo_cliente", "VARCHAR(50) NULL");
  await adicionar("cliente", "nome_comercial", "VARCHAR(200) NULL");
  await adicionar("cliente", "segmento", "VARCHAR(100) NULL");
  await adicionar("cliente", "unidade_negocio", "VARCHAR(100) NULL");
  await adicionar("cliente", "unidades_secundarias", "JSON NULL");
  // Contactos principais & endereÃ§o.
  await adicionar("cliente", "pais", "VARCHAR(100) NULL");
  await adicionar("cliente", "provincia", "VARCHAR(100) NULL");
  await adicionar("cliente", "municipio", "VARCHAR(100) NULL");
  await adicionar("cliente", "bairro", "VARCHAR(100) NULL");
  await adicionar("cliente", "rua", "VARCHAR(200) NULL");
  await adicionar("cliente", "numero_porta", "VARCHAR(20) NULL");
  // ClassificaÃ§Ã£o comercial.
  await adicionar("cliente", "categoria", "VARCHAR(100) NULL");
  await adicionar("cliente", "setor_atividade", "VARCHAR(100) NULL");
  await adicionar("cliente", "fonte_origem", "VARCHAR(100) NULL");
  await adicionar("cliente", "referencia_interna", "VARCHAR(200) NULL");
  // ResponsÃ¡vel comercial interno pelo cliente (ficha COM-CLI-01).
  await adicionar("cliente", "responsavel_comercial", "VARCHAR(150) NULL");

  // Limite de crédito próprio de cada cliente (0 = usa o limite global).
  await adicionar("cliente", "limite_credito", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  // Pedido de desbloqueio: o Comercial pede com motivo, a Administração decide.
  await adicionar("cliente", "credito_pedido_estado", "ENUM('pendente','aprovado','rejeitado') NULL");
  await adicionar("cliente", "credito_pedido_motivo", "TEXT NULL");
  await adicionar("cliente", "credito_pedido_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "credito_pedido_em", "DATETIME NULL");
  await adicionar("cliente", "credito_pedido_decidido_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "credito_pedido_decidido_em", "DATETIME NULL");

  // Desbloqueio de crÃ©dito pela AdministraÃ§Ã£o (cliente pode orÃ§ar acima do
  // limite sem pagar as dÃ­vidas).
  await adicionar("cliente", "credito_desbloqueado", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("cliente", "credito_desbloqueado_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "credito_desbloqueado_em", "DATETIME NULL");

  // HistÃ³rico de mudanÃ§as de estado das mÃ¡quinas (JSON: [{estado,data,motivo}])
  await adicionar("maquina", "historico_estados", "JSON NULL");

  // ClassificaÃ§Ã£o patrimonial dos bens: famÃ­lia, subfamÃ­lia, grupo e tipo.
  await adicionar("bem", "familia", "VARCHAR(100) NULL");
  await adicionar("bem", "subfamilia", "VARCHAR(100) NULL");
  await adicionar("bem", "grupo", "VARCHAR(100) NULL");
  await adicionar("bem", "tipo", "VARCHAR(100) NULL");

  // Estado do bem: acrescenta 'avariado' ao ENUM.
  const bemEstRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bem' AND COLUMN_NAME = 'estado'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (bemEstRef.length && !bemEstRef[0].COLUMN_TYPE.includes("avariado")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query(
        "ALTER TABLE `bem` MODIFY `estado` ENUM('ativo','manutencao','abate','avariado') DEFAULT 'ativo'"
      );
      console.log("MIGRAÃ‡ÃƒO: bem.estado inclui 'avariado'");
    } catch (e) {
      if (e.code === "WARN_DATA_TRUNCATED" || e.parent?.code === "WARN_DATA_TRUNCATED") {
        console.log("MIGRAÃ‡ÃƒO: bem.estado actualizado");
      } else throw e;
    }
  }

  // Equipamentos por defeito nÃ£o movimentam estoque (permanecem como registo/mÃ¡quina).
  await sequelize.query(
    `UPDATE material m
     JOIN categoria c ON c.id = m.categoria_id
     SET m.mover_estoque = 0
     WHERE c.familia = 'equipamentos' OR c.tipo = 'equipamentos'`
  );
  console.log("MIGRAÃ‡ÃƒO: equipamentos passaram a nÃ£o mover estoque");
  await adicionar("orcamento", "desconto", "DECIMAL(12,2) NULL DEFAULT 0");
  await adicionar("orcamento", "especificacao_json", "JSON NULL");
  await adicionar("orcamento_item", "composto", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("orcamento_item", "margem", "DECIMAL(12,2) NOT NULL DEFAULT 0");

  // Tombstones (soft-delete) para a sincronizaÃ§Ã£o de eliminaÃ§Ãµes entre
  // computadores: as tabelas reais sincronizÃ¡veis ganham deleted/deletedAt.
  const tabelasTomb = [
    "cliente",
    "fornecedor",
    "categoria",
    "material",
    "movimento_estoque",
    "orcamento",
    "orcamento_item",
    "orcamento_material",
    "orcamento_servico",
    "ordem_producao",
    "pre_impressao",
    "impressao",
    "acabamento",
    "qualidade",
    "reserva_estoque",
    "faturacao",
    "pedido",
    "pedido_item",
  ];
  for (const t of tabelasTomb) {
    await adicionar(t, "deleted", "TINYINT(1) NOT NULL DEFAULT 0");
    await adicionar(t, "deletedAt", "DATETIME NULL");
  }

  // MÃ¡quina usada, erros e perdas registados no processo de acabamento.
  await adicionar("acabamento", "maquina", "VARCHAR(100) NULL");
  await adicionar("acabamento", "erros", "INT NOT NULL DEFAULT 0");
  await adicionar("acabamento", "perdas", "INT NOT NULL DEFAULT 0");
  await adicionar("acabamento", "tempo_estimado", "VARCHAR(20) NULL");
  await adicionar("impressao", "tempo_estimado", "VARCHAR(20) NULL");

  // Controlo de acesso: perfil (papel) e permissÃµes por utilizador.
  await adicionar("usuario", "perfil", "VARCHAR(50) NULL");
  await adicionar("usuario", "permissoes", "JSON NULL");

  // PIN eletrÃ³nico das decisÃµes da VisÃ£o Geral (hash bcrypt, nunca texto puro).
  await adicionar("usuario", "pin_hash", "VARCHAR(255) NULL");
  await adicionar("usuario", "pin_atualizado_em", "DATETIME NULL");

  // RevogaÃ§Ã£o de sessÃµes: token_version Ã© incrementado quando a senha, o email
  // ou as permissÃµes mudam.
  await adicionar("usuario", "token_version", "INT NOT NULL DEFAULT 0");

  // O painel de suporte tambÃ©m revoga sessÃµes ao alterar credenciais.
  await adicionar("suporte_usuario", "token_version", "INT NOT NULL DEFAULT 0");

  // NÃƒO promover automaticamente utilizadores sem perfil a administrador:
  // era uma escalada de privilÃ©gios silenciosa. Apenas avisamos para revisÃ£o.
  const semPerfil = await sequelize.query(
    `SELECT COUNT(*) AS total FROM usuario WHERE perfil IS NULL OR perfil = ''`,
    { type: sequelize.QueryTypes.SELECT }
  );
  const totalSemPerfil = Number(semPerfil?.[0]?.total || 0);
  if (totalSemPerfil > 0) {
    console.warn(
      `[seguranÃ§a] ${totalSemPerfil} utilizador(es) sem perfil definido. ` +
        "Atribua um perfil explicitamente; atÃ© lÃ¡ aplica-se o perfil 'producao'."
    );
  }

  // Auditoria de acessos: registo de tentativas de login (sucesso/falha) e dados
  // do dispositivo/IP de onde foi feito o acesso. A tabela Ã© criada pela sync().
  await adicionar("login_log", "user_agent", "VARCHAR(500) NULL");

  // HistÃ³rico de processos/operaÃ§Ãµes registados por ordem de produÃ§Ã£o.
  await adicionar("ordem_producao", "historico_processos", "JSON NULL");

  const refs = await sequelize.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimento_estoque' AND COLUMN_NAME = 'referencia_tipo'`,
    { type: sequelize.QueryTypes.SELECT }
  );
  if (refs.length && !refs[0].COLUMN_TYPE.includes("requisicao_material")) {
    await sequelize.query(
      `ALTER TABLE \`movimento_estoque\` MODIFY \`referencia_tipo\`
       ENUM('manual','op','ajuste','nf_e','reserva','devolucao','pedido','requisicao_material') NOT NULL DEFAULT 'manual'`
    );
    console.log("MIGRAÃ‡ÃƒO: movimento_estoque.referencia_tipo inclui 'requisicao_material'");
  }

  // RequisiÃ§Ã£o de material acabado / consumo interno nÃ£o tem cliente.
  // A coluna passou a aceitar NULL.
  const reqCliRef = await sequelize.query(
    `SELECT IS_NULLABLE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'requisicao_material' AND COLUMN_NAME = 'cliente_id'`,
    { type: sequelize.QueryTypes.SELECT }
  );
  if (reqCliRef.length && reqCliRef[0].IS_NULLABLE === "NO") {
    await sequelize.query(
      "ALTER TABLE `requisicao_material` MODIFY `cliente_id` INT NULL"
    );
    console.log("MIGRAÃ‡ÃƒO: requisicao_material.cliente_id aceita NULL");
  }

  // A requisiÃ§Ã£o pode estar ligada a uma OP ou ser avulsa (sem OP). Registos
  // antigos ficam sem OP (NULL) atÃ© serem associados manualmente.
  await adicionar("requisicao_material", "ordem_producao_id", "INT NULL");

  // Dois tipos de requisiÃ§Ã£o: 'ordem_producao' e 'sem_ordem'. Classifica o
  // histÃ³rico pela presenÃ§a da OP para nÃ£o alterar o comportamento antigo.
  await adicionar("requisicao_material", "tipo", "VARCHAR(20) NOT NULL DEFAULT 'ordem_producao'");
  await sequelize.query(
    "UPDATE `requisicao_material` SET `tipo` = 'sem_ordem' WHERE `ordem_producao_id` IS NULL"
  );
  await sequelize.query(
    "UPDATE `requisicao_material` SET `tipo` = 'ordem_producao' WHERE `ordem_producao_id` IS NOT NULL AND (`tipo` IS NULL OR `tipo` = '')"
  );
  console.log("MIGRAÃ‡ÃƒO: requisicao_material.tipo classificado (com OP / sem OP)");

  // AprovaÃ§Ã£o passa a registar quem preparou, quem entregou e a data/hora da saÃ­da.
  await adicionar("requisicao_material", "preparado_por", "VARCHAR(200) NULL");
  await adicionar("requisicao_material", "entregue_por", "VARCHAR(200) NULL");
  await adicionar("requisicao_material", "recebido_por", "VARCHAR(200) NULL");
  await adicionar("requisicao_material", "entregue_em", "DATETIME NULL");

  await adicionar("orcamento_servico", "servico_id", "INT NULL");

  // CobranÃ§a proporcional de folha por encaixe no orÃ§amento (ex.: usar A7 numa A4).
  await adicionar("orcamento_material", "usar_parcial", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "formato_final", "VARCHAR(50) NULL");
  await adicionar("orcamento_material", "largura_final", "DECIMAL(8,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "altura_final", "DECIMAL(8,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "pecas_por_folha", "INT NOT NULL DEFAULT 1");
  await adicionar("orcamento_material", "preco_folha", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "formato", "VARCHAR(50) NULL");
  await adicionar("orcamento_material", "largura_mm", "DECIMAL(8,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "altura_mm", "DECIMAL(8,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "quantidade_folhas", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "quantidade_pecas", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await adicionar("orcamento_material", "tipo_material", "VARCHAR(20) NOT NULL DEFAULT 'material'");

  // ImpressÃ£o / toner: nÂº de folhas a imprimir e o material de toner usado.
  await adicionar("orcamento_item", "folhas_impressao", "INT NOT NULL DEFAULT 0");
  await adicionar("orcamento_item", "toner_material_id", "INT NULL");
  await adicionar("orcamento_item", "toner_custo_unit", "DECIMAL(8,4) NOT NULL DEFAULT 0");

  // Limite global de dÃ­vida por cliente. 0 (por omissÃ£o) = sem bloqueio.
  await adicionar("sistema", "limite_divida_cliente", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  // Prazo global, juro por atraso e desconto por pagamento antecipado.
  await adicionar("sistema", "prazo_divida_dias", "INT NOT NULL DEFAULT 30");
  await adicionar("sistema", "juro_divida_percentual", "DECIMAL(5,2) NOT NULL DEFAULT 0");
  await adicionar("sistema", "desconto_divida_percentual", "DECIMAL(5,2) NOT NULL DEFAULT 0");
  await adicionar("sistema", "desconto_prazo_dias", "INT NOT NULL DEFAULT 0");

  // Compras: crÃ©dito do fornecedor e pagamento registado na prÃ³pria encomenda.
  await adicionar("pedido", "forma_pagamento", "VARCHAR(20) NOT NULL DEFAULT 'a_vista'");
  await adicionar("pedido", "data_vencimento", "DATE NULL");
  await adicionar("pedido", "valor_pago", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("pedido", "data_pagamento", "DATE NULL");
  await adicionar("pedido", "metodo_pagamento", "VARCHAR(50) NULL");
  await adicionar("pedido", "conta_bancaria_id", "INT NULL");
  await adicionar("pedido", "compra_direta", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("pedido", "cotacao_id", "INT NULL");

  // AlÃ§adas de compras, cotaÃ§Ãµes e anti-fracionamento (manual GK-CP-MCP-001/2026).
  await adicionar("sistema", "compras_exige_aprovacao", "TINYINT(1) NOT NULL DEFAULT 1");
  await adicionar("sistema", "compras_alcada_valor", "DECIMAL(14,2) NOT NULL DEFAULT 200000");
  await adicionar("sistema", "compras_alcada_valor_superior", "DECIMAL(14,2) NOT NULL DEFAULT 200000");
  await adicionar("sistema", "compras_min_cotacoes", "INT NOT NULL DEFAULT 3");
  await adicionar("sistema", "compras_cotacoes_acima", "DECIMAL(14,2) NOT NULL DEFAULT 50000");
  await adicionar("pedido", "aprovacao_nivel", "VARCHAR(20) NULL");
  await adicionar("pedido", "fracionamento_suspeito", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("sequencia", "ultimo_numero_cotacao", "INT NOT NULL DEFAULT 0");
  await adicionar("sequencia", "ultimo_ano_cotacao", "INT NOT NULL DEFAULT 0");
  await adicionar("cotacao", "material_id", "INT NULL");
  await adicionar("cotacao", "material_nome", "VARCHAR(200) NULL");

  await sequelize.query(
    "UPDATE `sistema` SET `compras_exige_aprovacao` = 1 WHERE `compras_exige_aprovacao` IS NULL"
  );
  await sequelize.query(
    "UPDATE `sistema` SET `compras_alcada_valor` = 200000 WHERE `compras_alcada_valor` IS NULL OR `compras_alcada_valor` = 0"
  );
  await sequelize.query(
    "UPDATE `sistema` SET `compras_alcada_valor_superior` = 200000 WHERE `compras_alcada_valor_superior` IS NULL OR `compras_alcada_valor_superior` = 0"
  );
  await sequelize.query(
    "UPDATE `sistema` SET `compras_min_cotacoes` = 3 WHERE `compras_min_cotacoes` IS NULL OR `compras_min_cotacoes` = 0"
  );
  await sequelize.query(
    "UPDATE `sistema` SET `compras_cotacoes_acima` = 50000 WHERE `compras_cotacoes_acima` IS NULL OR `compras_cotacoes_acima` = 0"
  );

  // Campo FamÃ­lia do Novo Recurso passou a ser editÃ¡vel (permite criar novas
  // famÃ­lias em texto livre). Deixa de ser ENUM de valores fixos para aceitar
  // qualquer famÃ­lia nova escrita pelo utilizador em produÃ§Ã£o. Nunca re-criar
  // o ENUM: isso bloqueia criar categorias com famÃ­lias novas (erro
  // "Data truncated for column 'familia'").
  const catFamEnum = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categoria' AND COLUMN_NAME = 'familia'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (catFamEnum.length) {
    console.log("MIGRAÃ‡ÃƒO: categoria.familia Ã© actualmente:", catFamEnum[0].COLUMN_TYPE);
  }
  if (catFamEnum.length && catFamEnum[0].COLUMN_TYPE.includes("ENUM")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query("ALTER TABLE `categoria` MODIFY `familia` VARCHAR(50) NOT NULL DEFAULT 'papeis'");
      console.log("MIGRAÃ‡ÃƒO: categoria.familia alterado de ENUM para VARCHAR(50)");
    } catch (e) {
      console.error("MIGRAÃ‡ÃƒO: erro ao alterar categoria.familia", e.message);
    }
  } else {
    console.log("MIGRAÃ‡ÃƒO: categoria.familia jÃ¡ Ã© VARCHAR (nada a fazer)");
  }

  await adicionar("movimento_estoque", "material_destino_id", "INT NULL");

  const catTipoRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categoria' AND COLUMN_NAME = 'tipo'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (catTipoRef.length && catTipoRef[0].COLUMN_TYPE.includes("ENUM")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query("ALTER TABLE `categoria` MODIFY `tipo` VARCHAR(50) NOT NULL DEFAULT 'materia_prima'");
      console.log("MIGRAÃ‡ÃƒO: categoria.tipo alterado de ENUM para VARCHAR(50)");
    } catch (e) {
      console.error("MIGRAÃ‡ÃƒO: erro ao alterar categoria.tipo", e.message);
    }
  }

  const movTipoRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimento_estoque' AND COLUMN_NAME = 'tipo'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (movTipoRef.length && !movTipoRef[0].COLUMN_TYPE.includes("transferencia")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query(
        "ALTER TABLE `movimento_estoque` MODIFY `tipo` ENUM('entrada','saida','transferencia','perda','desperdicio') NOT NULL DEFAULT 'entrada'"
      );
      console.log("MIGRAÃ‡ÃƒO: movimento_estoque.tipo inclui transferencia, perda, desperdicio");
    } catch (e) {
      if (e.code === "WARN_DATA_TRUNCATED" || e.parent?.code === "WARN_DATA_TRUNCATED") {
        console.log("MIGRAÃ‡ÃƒO: movimento_estoque.tipo actualizado");
      } else throw e;
    }
  }

  // RequisiÃ§Ã£o de materiais em duas fases: produÃ§Ã£o submete (requisitada) e
  // a gestÃ£o/admin aprova (libertada). Adiciona o estado 'requisitada' ao ENUM.
  const reqEstRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ordem_producao' AND COLUMN_NAME = 'requisicao_estado'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (reqEstRef.length && !reqEstRef[0].COLUMN_TYPE.includes("requisitada")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query(
        "ALTER TABLE `ordem_producao` MODIFY `requisicao_estado` ENUM('pendente','requisitada','libertada') NOT NULL DEFAULT 'pendente'"
      );
      console.log("MIGRAÃ‡ÃƒO: ordem_producao.requisicao_estado inclui 'requisitada'");
    } catch (e) {
      if (e.code === "WARN_DATA_TRUNCATED" || e.parent?.code === "WARN_DATA_TRUNCATED") {
        console.log("MIGRAÃ‡ÃƒO: ordem_producao.requisicao_estado actualizado");
      } else throw e;
    }
  }

  // Dados da requisiÃ§Ã£o de materiais retidos na ordem de produÃ§Ã£o.
  await adicionar("ordem_producao", "solicitado_por", "VARCHAR(200) NULL");
  await adicionar("ordem_producao", "permitido_por", "VARCHAR(200) NULL");
  await adicionar("ordem_producao", "observacoes_requisicao", "TEXT NULL");

  // ============================================================
  // TESOURARIA + CONTAS BANCÃRIAS
  // As tabelas (conta_bancaria, tesouraria_movimento) sÃ£o criadas pelo
  // sequelize.sync() no arranque; aqui garantimos colunas/fks extra se faltarem.
  // ============================================================

  // Conta bancÃ¡ria associada Ã  fatura (onde o pagamento foi recebido).
  await adicionar("faturacao", "conta_bancaria_id", "INT NULL");

  // Fatura nasce "em_analise" no Comercial e Ã© validada na Tesouraria:
  // registo de quem aprovou/validou e datas correspondentes.
  await adicionar("faturacao", "aprovado_por", "VARCHAR(200) NULL");
  await adicionar("faturacao", "data_aprovacao", "DATETIME NULL");
  await adicionar("faturacao", "validado_por", "VARCHAR(200) NULL");
  await adicionar("faturacao", "data_validacao", "DATETIME NULL");

  // ENUM do estado da fatura passa a incluir 'em_analise'.
  const fatEstRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'faturacao' AND COLUMN_NAME = 'estado'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (fatEstRef.length && fatEstRef[0].COLUMN_TYPE.includes("ENUM") && !fatEstRef[0].COLUMN_TYPE.includes("em_analise")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query(
        "ALTER TABLE `faturacao` MODIFY `estado` ENUM('em_analise','emitida','paga','parcial','vencida','cancelada') NOT NULL DEFAULT 'em_analise'"
      );
      console.log("MIGRAÃ‡ÃƒO: faturacao.estado inclui 'em_analise'");
    } catch (e) {
      if (e.code === "WARN_DATA_TRUNCATED" || e.parent?.code === "WARN_DATA_TRUNCATED") {
        console.log("MIGRAÃ‡ÃƒO: faturacao.estado actualizado");
      } else throw e;
    }
  }

  // OrÃ§amento: desconto e aumento aplicados em percentagem.
  await adicionar("orcamento", "desconto_percentual", "DECIMAL(5,2) NULL DEFAULT 0");
  await adicionar("orcamento", "aumento_percentual", "DECIMAL(5,2) NULL DEFAULT 0");

  // 2FA TOTP das contas do painel de suporte (segredo cifrado na aplicaÃ§Ã£o).
  await adicionar("suporte_usuario", "totp_secret", "TEXT NULL");
  await adicionar("suporte_usuario", "totp_confirmado", "TINYINT(1) NOT NULL DEFAULT 0");

  // A categoria da tesouraria passou a ser texto livre. Converte ENUM para VARCHAR.
  const tesCategoriaRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tesouraria_movimento' AND COLUMN_NAME = 'categoria'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (tesCategoriaRef.length && tesCategoriaRef[0].COLUMN_TYPE.includes("ENUM")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query("ALTER TABLE `tesouraria_movimento` MODIFY `categoria` VARCHAR(100) NULL");
      console.log("MIGRAÃ‡ÃƒO: tesouraria_movimento.categoria alterada de ENUM para VARCHAR(100)");
    } catch (e) {
      console.error("MIGRAÃ‡ÃƒO: erro ao alterar tesouraria_movimento.categoria", e.message);
    }
  }

  // Colunas de conveniÃªncia da tesouraria (evitam depender sÃ³ do sync).
  const addContaColumnIfMissing = async (tab, col, def) => {
    const cols = await sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tab}' AND COLUMN_NAME = '${col}'`,
      { type: sequelize.QueryTypes.SELECT }
    );
    if (!cols.length) {
      try {
        await sequelize.query(`ALTER TABLE \`${tab}\` ADD COLUMN \`${col}\` ${def}`);
        console.log(`MIGRAÃ‡ÃƒO: ${tab}.${col} adicionada (tesouraria)`);
      } catch (e) {
        console.log(`MIGRAÃ‡ÃƒO: ${tab}.${col} â€” ${e.message}`);
      }
    }
  };
  await addContaColumnIfMissing("tesouraria_movimento", "metodo_pagamento", "VARCHAR(50) NULL");
  const tesCr = await sequelize.query(
    "SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('conta_bancaria','tesouraria_movimento')",
    { type: sequelize.QueryTypes.SELECT }
  );
  console.log(
    `MIGRAÃ‡ÃƒO: tabelas tesouraria presentes: ${tesCr[0]?.c ?? 0}/2` +
      (tesCr[0]?.c === 2 ? " (prontas)" : " (criadas automaticamente pelo sync)")
  );

  // CÃ³digos de artigos de stock passam todos a K + iniciais da categoria (KPO-0001).
  // Idempotente: sÃ³ muda cÃ³digos fora da regra; conformes ficam intactos.
  try {
    const { recodificarMateriaisK } = require("./services/codigoArtigo");
    await recodificarMateriaisK(sequelize);
  } catch (e) {
    console.log(`MIGRAÃ‡ÃƒO: recodificaÃ§Ã£o de artigos â€” ${e.message}`);
  }

  // AnulaÃ§Ã£o em vez de eliminaÃ§Ã£o (Comercial): clientes, propostas e
  // orÃ§amentos nunca sÃ£o apagados â€” ficam anulados com motivo obrigatÃ³rio.
  await adicionar("cliente", "anulado", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("cliente", "motivo_anulacao", "TEXT NULL");
  await adicionar("cliente", "anulado_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "data_anulacao", "DATETIME NULL");
  await adicionar("proposta", "anulado", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("proposta", "motivo_anulacao", "TEXT NULL");
  await adicionar("proposta", "anulado_por", "VARCHAR(200) NULL");
  await adicionar("proposta", "data_anulacao", "DATETIME NULL");

  // Proposta comercial (COM-PRO-01): emissÃ£o, validade, condiÃ§Ãµes e responsÃ¡vel.
  await adicionar("proposta", "data_emissao", "DATE NULL");
  await adicionar("proposta", "validade_data", "DATE NULL");
  await adicionar("proposta", "valor", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("proposta", "condicoes_pagamento", "VARCHAR(200) NULL");
  await adicionar("proposta", "prazo_entrega", "VARCHAR(100) NULL");
  await adicionar("proposta", "responsavel_comercial", "VARCHAR(150) NULL");

  // Proposta comercial expandida (COM-PRO-02): identificaÃ§Ã£o, especificaÃ§Ã£o,
  // condiÃ§Ãµes de entrega e documentos & acessos.
  await adicionar("proposta", "versao", "VARCHAR(20) NULL");
  await adicionar("proposta", "tipo", "VARCHAR(100) NULL");
  await adicionar("proposta", "origem", "VARCHAR(100) NULL");
  await adicionar("proposta", "familia", "VARCHAR(100) NULL");
  await adicionar("proposta", "produto", "VARCHAR(150) NULL");
  await adicionar("proposta", "formato", "VARCHAR(100) NULL");
  await adicionar("proposta", "quantidade", "VARCHAR(100) NULL");
  await adicionar("proposta", "suporte", "VARCHAR(100) NULL");
  await adicionar("proposta", "cores", "VARCHAR(100) NULL");
  await adicionar("proposta", "acabamento", "VARCHAR(150) NULL");
  await adicionar("proposta", "produtos", "JSON NULL");
  await adicionar("proposta", "local_entrega", "VARCHAR(200) NULL");
  await adicionar("proposta", "condicoes_entrega", "VARCHAR(200) NULL");
  await adicionar("proposta", "observacoes", "TEXT NULL");
  await adicionar("proposta", "estado_documental", "VARCHAR(50) NULL");
  await adicionar("proposta", "modelo_documental", "VARCHAR(100) NULL");
  await adicionar("orcamento", "anulado", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("orcamento", "motivo_anulacao", "TEXT NULL");
  await adicionar("orcamento", "anulado_por", "VARCHAR(200) NULL");
  await adicionar("orcamento", "data_anulacao", "DATETIME NULL");
  // Entrega manual de encomendas que nÃ£o passam por produÃ§Ã£o.
  await adicionar("orcamento", "entrega_ok", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("orcamento", "data_entrega", "DATE NULL");

  // Estado 'anulado' no ENUM dos orÃ§amentos.
  const orcEstRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orcamento' AND COLUMN_NAME = 'estado'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (orcEstRef.length && orcEstRef[0].COLUMN_TYPE.includes("ENUM") && !orcEstRef[0].COLUMN_TYPE.includes("anulado")) {
    try {
      await sequelize.query("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
      await sequelize.query(
        "ALTER TABLE `orcamento` MODIFY `estado` ENUM('pendente','aprovado','cancelado','rejeitado','anulado') NOT NULL DEFAULT 'pendente'"
      );
      console.log("MIGRAÃ‡ÃƒO: orcamento.estado inclui 'anulado'");
    } catch (e) {
      if (e.code === "WARN_DATA_TRUNCATED" || e.parent?.code === "WARN_DATA_TRUNCATED") {
        console.log("MIGRAÃ‡ÃƒO: orcamento.estado actualizado");
      } else throw e;
    }
  }

  // Todos os cÃ³digos/referÃªncias passam a comeÃ§ar com K (inclui registos antigos).
  // Idempotente: cÃ³digos jÃ¡ conformes nunca sÃ£o alterados.
  try {
    const { recodificarCodigosK } = require("./services/recodificarCodigosK");
    await recodificarCodigosK(sequelize);
  } catch (e) {
    console.log(`MIGRAÃ‡ÃƒO: recodificaÃ§Ã£o K dos cÃ³digos â€” ${e.message}`);
  }
}


// CorreÃ§Ãµes de esquema que PRECISAM de correr ANTES do sync({ alter: true }).
// O sync cria as chaves estrangeiras a partir dos modelos; se a tabela antiga
// ainda tiver cliente_id NOT NULL, o MySQL recusa a FK com ON DELETE SET NULL
// (errno 150) e o arranque trava antes de as migraÃ§Ãµes normais poderem correr.
// Idempotente: em instalaÃ§Ã£o nova o sync cria a tabela jÃ¡ com a coluna NULL.
async function prepararSchemaAntesSync(sequelize) {
  const tabelas = await sequelize.query(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'requisicao_material'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (!tabelas.length) return; // instalaÃ§Ã£o nova: nada a corrigir

  const col = await sequelize.query(
    "SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'requisicao_material' AND COLUMN_NAME = 'cliente_id'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (col.length && col[0].IS_NULLABLE === "NO") {
    await sequelize.query(
      "ALTER TABLE `requisicao_material` MODIFY `cliente_id` INT NULL"
    );
    console.log("PRÃ‰-SYNC: requisicao_material.cliente_id passou a aceitar NULL");
  }
}

// Antes do sync({alter:true}): trata referÃªncias a registos pais apagados.
// O alter tenta criar as chaves estrangeiras dos modelos e falha (errno 1452)
// se alguma linha ainda apontar para um registo que jÃ¡ nÃ£o existe â€” comum
// depois de sincronizaÃ§Ãµes entre computadores ou restauro de cÃ³pias.
// Colunas que aceitam NULL: a referÃªncia Ã© anulada (nada se apaga).
// Colunas NOT NULL: apagam-se as linhas Ã³rfÃ£s, tal como a FK ON DELETE
// CASCADE faria quando o registo pai foi apagado.
async function limparOrfaosFk(sequelize) {
  for (const nome of Object.keys(sequelize.models)) {
    const modelo = sequelize.models[nome];
    for (const assoc of Object.values(modelo.associations || {})) {
      if (assoc.associationType !== "BelongsTo") continue;
      const tabela = assoc.source.tableName;
      const coluna = assoc.foreignKey;
      const pai = assoc.target.tableName;
      const col = await sequelize
        .query(
          `SELECT IS_NULLABLE FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tabela}'
             AND COLUMN_NAME = '${coluna}'`,
          { type: sequelize.QueryTypes.SELECT }
        )
        .catch(() => []);
      if (!col.length) continue;
      try {
        if (col[0].IS_NULLABLE === "YES") {
          const [res] = await sequelize.query(
            `UPDATE \`${tabela}\` SET \`${coluna}\` = NULL
             WHERE \`${coluna}\` IS NOT NULL
               AND \`${coluna}\` NOT IN (SELECT id FROM \`${pai}\`)`
          );
          if (res && res.affectedRows > 0) {
            console.log(`Limpeza: ${tabela}.${coluna} Ã³rfÃ£os anulados (${res.affectedRows})`);
          }
        } else {
          const [res] = await sequelize.query(
            `DELETE FROM \`${tabela}\`
             WHERE \`${coluna}\` IS NOT NULL
               AND \`${coluna}\` NOT IN (SELECT id FROM \`${pai}\`)`
          );
          if (res && res.affectedRows > 0) {
            console.log(`Limpeza: ${tabela} Ã³rfÃ£os removidos (${res.affectedRows})`);
          }
        }
      } catch (e) {
        console.log(`Limpeza ${tabela}.${coluna} ignorada:`, e.message);
      }
    }
  }
}

module.exports = { aplicarMigracoesMysql, prepararSchemaAntesSync, limparOrfaosFk };
