require("dotenv").config();

const mysql = require("mysql2/promise");

// ============================================================
// MigraÃ§Ãµes SQL (antes em migrations/*.sql), incorporadas aqui para
// que todo o esquema seja aplicado a partir de um Ãºnico ficheiro.
// ============================================================
const MIGRACOES_SQL = [
    ["20260904_01_criar_contas_bancarias.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de Contas BancÃ¡rias\n-- Data: 2026-09-04\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `contas_bancarias` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `banco_nome` VARCHAR(150) NOT NULL,\n  `banco_codigo` VARCHAR(20) DEFAULT NULL,\n  `agencia` VARCHAR(50) DEFAULT NULL,\n  `numero_conta` VARCHAR(50) DEFAULT NULL,\n  `iban` VARCHAR(50) DEFAULT NULL,\n  `moeda` VARCHAR(10) DEFAULT 'AOA',\n  `tipo_conta` ENUM('corrente','poupanca','caixa','investimento') DEFAULT 'corrente',\n  `saldo_inicial` DECIMAL(12,2) DEFAULT 0.00,\n  `saldo_atual` DECIMAL(12,2) DEFAULT 0.00,\n  `titular` VARCHAR(200) DEFAULT NULL,\n  `observacoes` TEXT DEFAULT NULL,\n  `favorita` TINYINT(1) DEFAULT 0,\n  `ativo` TINYINT(1) DEFAULT 1,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_conta_bancaria_organizacao` (`organizacao_id`),\n  INDEX `idx_conta_bancaria_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20260904_02_criar_tesouraria_movimentos.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de Movimentos de Tesouraria\n-- Data: 2026-09-04\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `tesouraria_movimentos` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `conta_bancaria_id` INT DEFAULT NULL,\n  `tipo` ENUM('entrada','saida','transferencia') NOT NULL,\n  `categoria` ENUM(\n    'venda','servico','devolucao',\n    'compra','despesa','salario','imposto','aluguel','utilidades',\n    'transferencia_interna','deposito','levantamento'\n  ) DEFAULT 'venda',\n  `descricao` VARCHAR(300) NOT NULL,\n  `valor` DECIMAL(12,2) NOT NULL,\n  `data_movimento` DATE DEFAULT (CURRENT_DATE),\n  `hora_movimento` TIME DEFAULT NULL,\n  `referencia` VARCHAR(100) DEFAULT NULL,\n  `referencia_tipo` ENUM('fatura','orcamento','recibo','ordem_saida','deposito','outro') DEFAULT NULL,\n  `referencia_id` INT DEFAULT NULL,\n  `cliente_id` INT DEFAULT NULL,\n  `fatura_id` INT DEFAULT NULL,\n  `conta_destino_id` INT DEFAULT NULL,\n  `metodo_pagamento` ENUM('dinheiro','transferencia','deposito','ordem_saida','multicaixa','referencia','cheque') DEFAULT NULL,\n  `comprovativo` VARCHAR(500) DEFAULT NULL,\n  `estado` ENUM('pendente','confirmado','cancelado') DEFAULT 'confirmado',\n  `aprovado_por` INT DEFAULT NULL,\n  `observacoes` TEXT DEFAULT NULL,\n  `usuario_id` INT NOT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_tesouraria_organizacao` (`organizacao_id`),\n  INDEX `idx_tesouraria_conta` (`conta_bancaria_id`),\n  INDEX `idx_tesouraria_tipo` (`tipo`),\n  INDEX `idx_tesouraria_data` (`data_movimento`),\n  INDEX `idx_tesouraria_estado` (`estado`),\n  INDEX `idx_tesouraria_deleted` (`deleted`),\n  CONSTRAINT `fk_tesouraria_conta` FOREIGN KEY (`conta_bancaria_id`) REFERENCES `contas_bancarias` (`id`) ON DELETE SET NULL\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20260904_03_adicionar_conta_bancaria_faturacao.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Adicionar conta_bancaria_id Ã  tabela faturacao\n-- Data: 2026-09-04\n-- ============================================================\n\n-- Verificar se a coluna jÃ¡ existe antes de adicionar\nSET @exists = (\n  SELECT COUNT(*)\n  FROM INFORMATION_SCHEMA.COLUMNS\n  WHERE TABLE_SCHEMA = DATABASE()\n    AND TABLE_NAME = 'faturacao'\n    AND COLUMN_NAME = 'conta_bancaria_id'\n);\n\nSET @sql = IF(@exists = 0,\n  'ALTER TABLE `faturacao` ADD COLUMN `conta_bancaria_id` INT DEFAULT NULL AFTER `metodo_pagamento`',\n  'SELECT \"Coluna conta_bancaria_id jÃ¡ existe na tabela faturacao\"'\n);\n\nPREPARE stmt FROM @sql;\nEXECUTE stmt;\nDEALLOCATE PREPARE stmt;\n\n-- Adicionar Ã­ndice se nÃ£o existir\nSET @idxExists = (\n  SELECT COUNT(*)\n  FROM INFORMATION_SCHEMA.STATISTICS\n  WHERE TABLE_SCHEMA = DATABASE()\n    AND TABLE_NAME = 'faturacao'\n    AND INDEX_NAME = 'idx_faturacao_conta_bancaria'\n);\n\nSET @idxSql = IF(@idxExists = 0,\n  'ALTER TABLE `faturacao` ADD INDEX `idx_faturacao_conta_bancaria` (`conta_bancaria_id`)',\n  'SELECT \"Ãndice jÃ¡ existe\"'\n);\n\nPREPARE stmt2 FROM @idxSql;\nEXECUTE stmt2;\nDEALLOCATE PREPARE stmt2;\n"],
  ["20261202_01_criar_marketing_campanhas.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de Campanhas de Marketing\n-- Data: 2026-12-02\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `marketing_campanha` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `nome` VARCHAR(200) NOT NULL,\n  `tipo` ENUM('campanha','rede_social','evento') DEFAULT 'campanha',\n  `canal` VARCHAR(100) DEFAULT NULL,\n  `objetivo` TEXT DEFAULT NULL,\n  `orcamento` DECIMAL(12,2) DEFAULT 0.00,\n  `data_inicio` DATE DEFAULT NULL,\n  `data_fim` DATE DEFAULT NULL,\n  `estado` ENUM('planeada','activa','concluida','cancelada') DEFAULT 'planeada',\n  `responsavel` VARCHAR(150) DEFAULT NULL,\n  `observacoes` TEXT DEFAULT NULL,\n  `anulado` TINYINT(1) DEFAULT 0,\n  `motivo_anulacao` TEXT DEFAULT NULL,\n  `anulado_por` VARCHAR(200) DEFAULT NULL,\n  `data_anulacao` DATETIME DEFAULT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_marketing_organizacao` (`organizacao_id`),\n  INDEX `idx_marketing_tipo` (`tipo`),\n  INDEX `idx_marketing_estado` (`estado`),\n  INDEX `idx_marketing_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20261202_02_criar_marketing_leads.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de Leads de Marketing\n-- Data: 2026-12-02\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `marketing_lead` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `nome` VARCHAR(200) NOT NULL,\n  `empresa` VARCHAR(200) DEFAULT NULL,\n  `email` VARCHAR(150) DEFAULT NULL,\n  `telefone` VARCHAR(30) DEFAULT NULL,\n  `origem` VARCHAR(100) DEFAULT NULL,\n  `interesse` VARCHAR(200) DEFAULT NULL,\n  `estado` ENUM('novo','contactado','qualificado','convertido','perdido') DEFAULT 'novo',\n  `responsavel` VARCHAR(150) DEFAULT NULL,\n  `data_registo` DATE NOT NULL,\n  `prazo_sla` DATETIME NOT NULL,\n  `data_contacto` DATETIME DEFAULT NULL,\n  `notas` TEXT DEFAULT NULL,\n  `anulado` TINYINT(1) DEFAULT 0,\n  `motivo_anulacao` TEXT DEFAULT NULL,\n  `anulado_por` VARCHAR(200) DEFAULT NULL,\n  `data_anulacao` DATETIME DEFAULT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_marketing_lead_organizacao` (`organizacao_id`),\n  INDEX `idx_marketing_lead_estado` (`estado`),\n  INDEX `idx_marketing_lead_sla` (`prazo_sla`),\n  INDEX `idx_marketing_lead_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20261202_03_criar_marketing_catalogos.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de CatÃ¡logos de Marketing\n-- Data: 2026-12-02\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `marketing_catalogo` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `nome` VARCHAR(200) NOT NULL,\n  `categoria` VARCHAR(100) DEFAULT NULL,\n  `descricao` TEXT DEFAULT NULL,\n  `preco` DECIMAL(12,2) DEFAULT 0.00,\n  `unidade` VARCHAR(50) DEFAULT NULL,\n  `destaque_b2` TINYINT(1) DEFAULT 0,\n  `estado` ENUM('activo','inactivo') DEFAULT 'activo',\n  `responsavel` VARCHAR(150) DEFAULT NULL,\n  `observacoes` TEXT DEFAULT NULL,\n  `anulado` TINYINT(1) DEFAULT 0,\n  `motivo_anulacao` TEXT DEFAULT NULL,\n  `anulado_por` VARCHAR(200) DEFAULT NULL,\n  `data_anulacao` DATETIME DEFAULT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_marketing_catalogo_organizacao` (`organizacao_id`),\n  INDEX `idx_marketing_catalogo_categoria` (`categoria`),\n  INDEX `idx_marketing_catalogo_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20261203_01_criar_unidades_negocio.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de Unidades de NegÃ³cio\n-- Data: 2026-12-03\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `unidade_negocio` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `nome` VARCHAR(100) NOT NULL,\n  `descricao` TEXT DEFAULT NULL,\n  `ativo` TINYINT(1) DEFAULT 1,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_unidade_negocio_organizacao` (`organizacao_id`),\n  INDEX `idx_unidade_negocio_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20261202_04_criar_marketing_publicacoes.sql", "-- ============================================================\n-- MigraÃ§Ã£o: Criar tabela de PublicaÃ§Ãµes de Redes Sociais\n-- Data: 2026-12-02\n-- ============================================================\n\nCREATE TABLE IF NOT EXISTS `marketing_publicacao` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `plataforma` ENUM('facebook','instagram','linkedin','tiktok','x','outro') DEFAULT 'instagram',\n  `data_publicacao` DATE NOT NULL,\n  `hora_publicacao` VARCHAR(10) DEFAULT NULL,\n  `conteudo` TEXT NOT NULL,\n  `estado` ENUM('agendada','publicada','cancelada') DEFAULT 'agendada',\n  `responsavel` VARCHAR(150) DEFAULT NULL,\n  `observacoes` TEXT DEFAULT NULL,\n  `anulado` TINYINT(1) DEFAULT 0,\n  `motivo_anulacao` TEXT DEFAULT NULL,\n  `anulado_por` VARCHAR(200) DEFAULT NULL,\n  `data_anulacao` DATETIME DEFAULT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`),\n  INDEX `idx_marketing_publicacao_organizacao` (`organizacao_id`),\n  INDEX `idx_marketing_publicacao_plataforma` (`plataforma`),\n  INDEX `idx_marketing_publicacao_data` (`data_publicacao`),\n  INDEX `idx_marketing_publicacao_deleted` (`deleted`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"],
  ["20261204_02_criar_cotacoes.sql", "CREATE TABLE IF NOT EXISTS `cotacao` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `numero` VARCHAR(20) NOT NULL,\n  `pedido_id` INT DEFAULT NULL,\n  `fornecedor_id` INT DEFAULT NULL,\n  `fornecedor_nome` VARCHAR(200) NOT NULL,\n  `descricao` VARCHAR(400) DEFAULT NULL,\n  `valor_total` DECIMAL(14,2) DEFAULT 0.00,\n  `prazo_entrega` VARCHAR(100) DEFAULT NULL,\n  `validade` DATE DEFAULT NULL,\n  `data_cotacao` DATE DEFAULT NULL,\n  `estado` VARCHAR(20) DEFAULT 'pendente',\n  `observacoes` TEXT DEFAULT NULL,\n  `usuario_id` INT DEFAULT NULL,\n  `deleted` TINYINT(1) DEFAULT 0,\n  `deletedAt` DATETIME DEFAULT NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\nCREATE TABLE IF NOT EXISTS `cotacao_anexo` (\n  `id` INT NOT NULL AUTO_INCREMENT,\n  `organizacao_id` INT NOT NULL,\n  `cotacao_id` INT NOT NULL,\n  `nome_original` VARCHAR(255) NOT NULL,\n  `mime` VARCHAR(100) NOT NULL,\n  `tamanho` INT DEFAULT 0,\n  `conteudo` LONGBLOB NULL,\n  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n"]
];

// ============================================================
// MigraÃ§Ãµes JS: colunas/valores acrescentados Ã s models ao longo
// do tempo, correÃ§Ãµes de ENUM e limpeza de dados antigos.
// ============================================================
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

  // Requisição de compra de importação (fornecedor internacional/transitário):
  // sem preço na encomenda — o valor entra no processo de importação.
  await adicionar("pedido", "importacao", "TINYINT(1) NOT NULL DEFAULT 0");

  // Plano comercial da organização e ligação do pedido de demonstração à conta criada.
  await adicionar("organizacao", "plano_id", "INT NULL");
  await adicionar("pedido_demonstracao", "organizacao_id", "INT NULL");
  await adicionar("plano", "modulos", "JSON NULL");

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
  // Ambito do fornecedor: nacional ou internacional (importacao).
  await adicionar("cliente", "ambito", "VARCHAR(20) NOT NULL DEFAULT 'nacional'");
  // Perfil aduaneiro: 0 = fornecedor normal, 1 = despachante aduaneiro.
  await adicionar("cliente", "despachante_aduaneiro", "TINYINT(1) NOT NULL DEFAULT 0");
  // Fornecedor (do cadastro) ligado ao processo de importacao.
  await adicionar("importacoes", "fornecedor_id", "INT NULL");
  // Honorarios do despachante repartidos: reembolsos e honorarios do servico.
  await adicionar("importacoes", "despesas_aduancias", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  // Desalfandegamento: manifesto, DU/ASYCUDA, encargos, canal, libertação e saída.
  // Data prevista de chegada da encomenda e controlo do alerta enviado.
  await adicionar("importacoes", "data_prevista_chegada", "DATE NULL");
  await adicionar("importacoes", "alerta_chegada_em", "DATE NULL");
  await adicionar("importacoes", "manifesto_numero", "VARCHAR(100) NULL");
  await adicionar("importacoes", "data_chegada", "DATE NULL");
  await adicionar("importacoes", "terminal", "VARCHAR(150) NULL");
  await adicionar("importacoes", "du_registado_em", "DATE NULL");
  await adicionar("importacoes", "referencia_rupe", "VARCHAR(100) NULL");
  await adicionar("importacoes", "emolumentos", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "iva_importacao", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "impostos_especiais", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "total_encargos", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "encargos_pagos", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "data_pagamento_encargos", "DATE NULL");
  await adicionar("importacoes", "canal_conferencia", "VARCHAR(20) NOT NULL DEFAULT 'pendente'");
  await adicionar("importacoes", "nota_desalfandegamento", "VARCHAR(100) NULL");
  await adicionar("importacoes", "data_desalfandegamento", "DATE NULL");
  await adicionar("importacoes", "taxas_terminal", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "nota_saida", "VARCHAR(100) NULL");
  await adicionar("importacoes", "data_saida", "DATE NULL");
  await adicionar("importacoes", "estoque_lancado", "TINYINT(1) NOT NULL DEFAULT 0");
  // Encomenda: Commercial Invoice, valor da mercadoria e incoterm.
  await adicionar("importacoes", "fatura_comercial", "VARCHAR(100) NULL");
  await adicionar("importacoes", "valor_mercadoria_moeda", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  // Em transito: CNCA, frete, seguro e data de envio.
  await adicionar("importacoes", "cnca", "VARCHAR(100) NULL");
  await adicionar("importacoes", "frete", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "seguro", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "data_envio", "DATE NULL");
  // Desalfandegamento: data da taxa de cambio do BNA.
  await adicionar("importacoes", "data_cambio_bna", "DATE NULL");
  // Conclusao: confirmacao da rececao fisica no armazem.
  await adicionar("importacoes", "rececao_confirmada", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("importacoes", "data_rececao_fisica", "DATE NULL");
  await adicionar("importacoes", "recebido_por", "VARCHAR(150) NULL");
  await adicionar("importacoes", "armazem_entrada", "VARCHAR(150) NULL");
  // Conferencia de quantidades e divergencias na recepcao.
  await adicionar("importacoes", "conferencia_itens", "JSON NULL");
  await adicionar("importacoes", "estado_conferencia", "VARCHAR(20) NOT NULL DEFAULT 'pendente'");
  await adicionar("importacoes", "motivo_divergencia", "TEXT NULL");
  // Registo do fecho (stock antes/depois) e rastreabilidade.
  await adicionar("importacoes", "resumo_fecho", "JSON NULL");
  await adicionar("importacoes", "documento_entrada", "VARCHAR(50) NULL");
  await adicionar("importacoes", "fechado_em", "DATETIME NULL");
  await adicionar("importacoes", "fechado_por", "VARCHAR(150) NULL");
  // Estados novos do processo: o antigo 'recebido' passa a 'concluida'.
  await sequelize.query(
    "UPDATE `importacoes` SET `estado` = 'concluida' WHERE `estado` = 'recebido'"
  );
  await sequelize.query(
    "UPDATE `importacoes` SET `estado` = 'encomendada' WHERE `estado` IS NULL OR `estado` = ''"
  );

  // HistÃ³rico de mudanÃ§as de estado das mÃ¡quinas (JSON: [{estado,data,motivo}])
  await adicionar("maquina", "historico_estados", "JSON NULL");

  // ClassificaÃ§Ã£o patrimonial dos bens: famÃ­lia, subfamÃ­lia, grupo e tipo.
  await adicionar("bem", "familia", "VARCHAR(100) NULL");
  await adicionar("bem", "subfamilia", "VARCHAR(100) NULL");
  await adicionar("bem", "grupo", "VARCHAR(100) NULL");
  await adicionar("bem", "tipo", "VARCHAR(100) NULL");

  // IdentificaÃ§Ã£o tÃ©cnica e documental do bem (PAT-FIC-001) e guarda (PAT-TER-001).
  await adicionar("bem", "marca", "VARCHAR(100) NULL");
  await adicionar("bem", "modelo", "VARCHAR(100) NULL");
  await adicionar("bem", "ano_fabrico", "INT NULL");
  await adicionar("bem", "numero_serie", "VARCHAR(100) NULL");
  await adicionar("bem", "fornecedor", "VARCHAR(200) NULL");
  await adicionar("bem", "referencia_oc", "VARCHAR(30) NULL");
  await adicionar("bem", "garantia_ate", "DATE NULL");
  await adicionar("bem", "responsavel_guarda", "VARCHAR(200) NULL");
  await adicionar("bem", "unidade_setor", "VARCHAR(100) NULL");

  // Ligação ao SGHR (Recursos Humanos): id estável do colaborador nos
  // registos que referenciam uma pessoa (guarda de bens, produção).
  await adicionar("termo_guarda", "colaborador_sghr_id", "VARCHAR(36) NULL");
  await adicionar("bem", "responsavel_sghr_id", "VARCHAR(36) NULL");
  await adicionar("impressao", "operador_sghr_id", "VARCHAR(36) NULL");
  await adicionar("acabamento", "operador_sghr_id", "VARCHAR(36) NULL");
  await adicionar("pre_impressao", "responsavel_sghr_id", "VARCHAR(36) NULL");

  // Titularidade e posse do bem: distingue bens próprios de bens de terceiros
  // e regista onde/com quem o bem está (empresa, colaborador ou terceiro).
  await adicionar("bem", "propriedade", "ENUM('proprio','terceiro','estado') NOT NULL DEFAULT 'proprio'");
  await adicionar("bem", "proprietario", "VARCHAR(200) NULL");
  await adicionar("bem", "posse", "ENUM('empresa','colaborador','terceiro') NOT NULL DEFAULT 'empresa'");
  const bemPropRef = await sequelize.query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bem' AND COLUMN_NAME = 'propriedade'",
    { type: sequelize.QueryTypes.SELECT }
  );
  if (bemPropRef.length && !bemPropRef[0].COLUMN_TYPE.includes("estado")) {
    await sequelize.query(
      "ALTER TABLE `bem` MODIFY `propriedade` ENUM('proprio','terceiro','estado') NOT NULL DEFAULT 'proprio'"
    );
    console.log("MIGRAÇÃO: bem.propriedade inclui 'estado'");
  }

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
  if (refs.length && !refs[0].COLUMN_TYPE.includes("importacao")) {
    await sequelize.query(
      `ALTER TABLE \`movimento_estoque\` MODIFY \`referencia_tipo\`
       ENUM('manual','op','ajuste','nf_e','reserva','devolucao','pedido','requisicao_material','importacao') NOT NULL DEFAULT 'manual'`
    );
    console.log("MIGRAÃ‡ÃƒO: movimento_estoque.referencia_tipo inclui 'importacao'");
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
  // Limite de crédito próprio de cada cliente (0 = usa o limite global).
  await adicionar("cliente", "limite_credito", "DECIMAL(14,2) NOT NULL DEFAULT 0");
  // Pedido de desbloqueio: o Comercial pede com motivo, a Administração decide.
  await adicionar("cliente", "credito_pedido_estado", "ENUM('pendente','aprovado','rejeitado') NULL");
  await adicionar("cliente", "credito_pedido_motivo", "TEXT NULL");
  await adicionar("cliente", "credito_pedido_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "credito_pedido_em", "DATETIME NULL");
  await adicionar("cliente", "credito_pedido_decidido_por", "VARCHAR(200) NULL");
  await adicionar("cliente", "credito_pedido_decidido_em", "DATETIME NULL");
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
  await adicionar("pedido", "moeda", "VARCHAR(5) NOT NULL DEFAULT 'AOA'");
  await adicionar("pedido", "cambio", "DECIMAL(14,4) NOT NULL DEFAULT 1");

  // Ficha de Requisição Interna de Compra (CMP-REQ-001): setor, prioridade,
  // justificativa, quadro de cotações e dados de stock por item.
  await adicionar("pedido", "setor_solicitante", "VARCHAR(150) NULL");
  await adicionar("pedido", "prioridade", "VARCHAR(20) NOT NULL DEFAULT 'normal'");
  await adicionar("pedido", "justificativa", "TEXT NULL");
  await adicionar("pedido", "cotacoes", "JSON NULL");
  await adicionar("pedido_item", "stock_atual", "DECIMAL(12,2) NOT NULL DEFAULT 0");
  await adicionar("pedido_item", "data_necessaria", "DATE NULL");

  // AlÃ§adas de compras, cotaÃ§Ãµes e anti-fracionamento (manual GK-CP-MCP-001/2026).
  await adicionar("sistema", "compras_exige_aprovacao", "TINYINT(1) NOT NULL DEFAULT 1");
  await adicionar("sistema", "compras_alcada_valor", "DECIMAL(14,2) NOT NULL DEFAULT 200000");
  await adicionar("sistema", "compras_alcada_valor_superior", "DECIMAL(14,2) NOT NULL DEFAULT 200000");
  await adicionar("sistema", "compras_min_cotacoes", "INT NOT NULL DEFAULT 3");
  await adicionar("sistema", "compras_cotacoes_acima", "DECIMAL(14,2) NOT NULL DEFAULT 50000");
  await adicionar("pedido", "aprovacao_nivel", "VARCHAR(20) NULL");
  await adicionar("pedido", "fracionamento_suspeito", "TINYINT(1) NOT NULL DEFAULT 0");

  // Cotações de compras (manual GK-CP-MCP-001/2026).
  await adicionar("sequencia", "ultimo_numero_cotacao", "INT NOT NULL DEFAULT 0");
  await adicionar("sequencia", "ultimo_ano_cotacao", "INT NOT NULL DEFAULT 0");
  await adicionar("cotacao", "material_id", "INT NULL");
  await adicionar("cotacao", "material_nome", "VARCHAR(200) NULL");

  // RegularizaÃ§Ã£o: instalaÃ§Ãµes antigas tinham as alÃ§adas a 0; passam a usar os
  // valores do manual (200.000 Kz). 0 deixa de ser um valor vÃ¡lido.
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

  // Recebimento por Ordem de Saque: OS, recibo de pagamento e imposto retido.
  await adicionar("faturacao", "os_numero", "VARCHAR(60) NULL");
  await adicionar("faturacao", "os_data_emissao", "DATE NULL");
  await adicionar("faturacao", "recibo_numero", "VARCHAR(60) NULL");
  await adicionar("faturacao", "recibo_data_emissao", "DATE NULL");
  await adicionar("faturacao", "imposto_valor", "DECIMAL(12,2) NULL DEFAULT 0");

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

  // Redes sociais: alcance (meta e alcanÃ§ado) por publicaÃ§Ã£o e publicaÃ§Ã£o de origem do lead.
  await adicionar("marketing_publicacao", "alcance_meta", "INT NULL");
  await adicionar("marketing_publicacao", "alcance", "INT NULL");
  await adicionar("marketing_lead", "publicacao_id", "INT NULL");
  await adicionar("marketing_lead", "cliente_id", "INT NULL");

  // Fichas de cadastro de Marketing (KAMGEST 1.0): campos das 4 fichas.
  await adicionar("marketing_lead", "codigo", "VARCHAR(30) NULL");
  await adicionar("marketing_lead", "canal", "VARCHAR(60) NULL");
  await adicionar("marketing_lead", "hora_entrada", "VARCHAR(5) NULL");
  await adicionar("marketing_lead", "data_transferencia", "DATETIME NULL");
  await adicionar("marketing_lead", "nif", "VARCHAR(20) NULL");
  await adicionar("marketing_lead", "tipo_cliente", "VARCHAR(60) NULL");
  await adicionar("marketing_lead", "ponto_focal", "VARCHAR(150) NULL");
  await adicionar("marketing_lead", "cargo", "VARCHAR(120) NULL");
  await adicionar("marketing_lead", "departamento", "VARCHAR(120) NULL");
  await adicionar("marketing_lead", "valor_estimado", "DECIMAL(14,2) NULL");
  await adicionar("marketing_lead", "consulta_credito", "ENUM('regular','alerta','bloqueado') NULL DEFAULT 'regular'");
  await adicionar("marketing_lead", "descricao_pedido", "TEXT NULL");
  await adicionar("marketing_lead", "amostra_solicitada", "TINYINT(1) NOT NULL DEFAULT 0");
  await adicionar("marketing_lead", "modalidade_pagamento", "VARCHAR(60) NULL");
  await adicionar("marketing_lead", "resultado_triagem", "ENUM('qualificado','nutricao','descartado') NULL");
  await adicionar("marketing_lead", "gestor_comercial", "VARCHAR(150) NULL");
  await adicionar("marketing_lead", "codigo_gerado", "VARCHAR(60) NULL");

  await adicionar("marketing_campanha", "codigo", "VARCHAR(30) NULL");
  await adicionar("marketing_campanha", "unidade_beneficiaria", "VARCHAR(120) NULL");
  await adicionar("marketing_campanha", "publico_alvo", "TEXT NULL");
  await adicionar("marketing_campanha", "meta_alcance", "INT NULL");
  await adicionar("marketing_campanha", "meta_leads", "INT NULL");
  await adicionar("marketing_campanha", "meta_amostras", "INT NULL");
  await adicionar("marketing_campanha", "meta_encomendas", "INT NULL");

  await adicionar("marketing_catalogo", "codigo", "VARCHAR(40) NULL");
  await adicionar("marketing_catalogo", "versao_editorial", "VARCHAR(40) NULL");
  await adicionar("marketing_catalogo", "unidade_portfolio", "VARCHAR(120) NULL");
  await adicionar("marketing_catalogo", "setor", "VARCHAR(80) NULL");
  await adicionar("marketing_catalogo", "especificacoes", "TEXT NULL");
  await adicionar("marketing_catalogo", "tiragem_minima", "INT NULL");
  await adicionar("marketing_catalogo", "prazo_entrega", "VARCHAR(60) NULL");
  await adicionar("marketing_catalogo", "amostra_previa", "TINYINT(1) NOT NULL DEFAULT 1");
  await adicionar("marketing_catalogo", "regra_adjudicacao", "TEXT NULL");
  await adicionar("marketing_catalogo", "checklist", "TEXT NULL");

  await adicionar("marketing_publicacao", "codigo", "VARCHAR(30) NULL");
  await adicionar("marketing_publicacao", "campanha_id", "INT NULL");
  await adicionar("marketing_publicacao", "cta", "VARCHAR(200) NULL");
  await adicionar("marketing_publicacao", "verba_paga", "DECIMAL(12,2) NULL DEFAULT 0");
  await adicionar("marketing_publicacao", "ordem_pagamento", "VARCHAR(60) NULL");
  await adicionar("marketing_publicacao", "aprovado_por", "VARCHAR(150) NULL");
  await adicionar("marketing_publicacao", "checklist", "TEXT NULL");
  await adicionar("marketing_publicacao", "imagem", "LONGTEXT NULL");
  await adicionar("marketing_publicacao", "link", "VARCHAR(500) NULL");
  await adicionar("marketing_publicacao", "visualizacoes", "INT NULL");
  await adicionar("marketing_publicacao", "visualizadores", "INT NULL");
  await adicionar("marketing_publicacao", "gostos", "INT NULL");
  await adicionar("marketing_publicacao", "comentarios", "INT NULL");
  await adicionar("marketing_publicacao", "partilhas", "INT NULL");
  await adicionar("marketing_publicacao", "estatisticas_em", "DATETIME NULL");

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

// Aplica os ficheiros SQL em uma Ãºnica ligaÃ§Ã£o: usam variÃ¡veis de sessÃ£o
// (@sql) e PREPARE/EXECUTE, que se perderiam entre queries do pool.
async function aplicarMigracoesSql(sequelize) {
  if (sequelize.getDialect() !== "mysql") return;

  const cfg = sequelize.config;
  const conexao = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.username,
    password: cfg.password,
    database: cfg.database,
    multipleStatements: true,
    ...(cfg.dialectOptions || {}),
  });

  try {
    for (const [nome, sql] of MIGRACOES_SQL) {
      console.log(`MIGRAÃ‡ÃƒO SQL: ${nome}`);
      try {
        await conexao.query(sql);
        console.log("  OK");
      } catch (e) {
        if (/already exists|duplicate (column|key|entry)/i.test(e.message || "")) {
          console.log("  JÃ¡ aplicada, ignorando.");
        } else {
          throw e;
        }
      }
    }
  } finally {
    await conexao.end();
  }
}

/**
 * Ponto Ãºnico de entrada das migraÃ§Ãµes. Chamado pelo index.js no arranque,
 * antes de o servidor aceitar pedidos. Idempotente: pode correr sempre.
 */
// O sync de produção corre sem alter (NODE_ENV=production), por isso colunas
// novas acrescentadas às models nunca chegam sozinhas à base de dados. Basta
// uma coluna em falta para qualquer SELECT dessa tabela falhar com
// "Unknown column" e o login/gravação devolver 500. Esta rotina repõe APENAS
// colunas em falta: nunca remove nem altera as existentes. Tabelas em falta
// ficam a cargo do sync.
async function adicionarColunasEmFalta(sequelize) {
  if (sequelize.getDialect() !== "mysql") return;
  const qi = sequelize.getQueryInterface();
  let adicionadas = 0;

  for (const model of Object.values(sequelize.models || {})) {
    let tabela;
    try {
      tabela = model.getTableName();
      if (tabela && typeof tabela !== "string") tabela = tabela.tableName;
    } catch (e) {
      continue;
    }
    if (!tabela) continue;

    let existentes;
    try {
      existentes = await sequelize.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tabela}'`,
        { type: sequelize.QueryTypes.SELECT }
      );
    } catch (e) {
      continue;
    }
    // Tabela inexistente: o sync cria-a com todas as colunas.
    if (!existentes.length) continue;

    const colunas = new Set(existentes.map((c) => c.COLUMN_NAME));
    for (const [atributo, def] of Object.entries(model.rawAttributes || {})) {
      const coluna = def.field || atributo;
      if (colunas.has(coluna) || def.primaryKey) continue;
      const tipo = def.type;
      if (!tipo || tipo.key === "VIRTUAL") continue;

      const opcoes = { type: tipo, allowNull: def.allowNull !== false };
      if (def.defaultValue !== undefined) opcoes.defaultValue = def.defaultValue;

      try {
        await qi.addColumn(tabela, coluna, opcoes);
        adicionadas++;
        console.log(`MIGRACAO: ${tabela}.${coluna} reposta`);
      } catch (e) {
        // Coluna NOT NULL sem valor por omissão não pode ser criada numa
        // tabela com registos: entra como opcional para desbloquear o acesso.
        try {
          await qi.addColumn(tabela, coluna, { type: tipo, allowNull: true });
          adicionadas++;
          console.log(`MIGRACAO: ${tabela}.${coluna} reposta (opcional)`);
        } catch (e2) {
          console.error(`MIGRACAO: falhou repor ${tabela}.${coluna}: ${e2.message}`);
        }
      }
    }
  }

  if (adicionadas) console.log(`MIGRACOES: ${adicionadas} coluna(s) reposta(s).`);
}

async function executarMigracoes(sequelize) {
  const usaMysql = sequelize.getDialect() === "mysql";
  // Arranque silencioso confunde: avisar ja que a preparacao comecou.
  console.log("MIGRACOES: a preparar a base de dados (pode demorar ~1 minuto)...");

  if (usaMysql) {
    // Cria a base de dados no MySQL local se ainda não existir.
    try {
      const { garantirBaseDados } = require("./config/criarBaseDados");
      await garantirBaseDados();
    } catch (e) {
      console.warn("MIGRACOES: não foi possível criar a base de dados automaticamente:", e.message);
    }
    try {
      await prepararSchemaAntesSync(sequelize);
      // Limpar Ã³rfÃ£os antes do sync para evitar falha na criaÃ§Ã£o de FKs.
      await sequelize.query(
        `DELETE FROM orcamento_material
         WHERE orcamento_item_id IS NOT NULL
           AND orcamento_item_id NOT IN (SELECT id FROM orcamento_item)`
      );
      await sequelize.query(
        `DELETE FROM orcamento_servico
         WHERE orcamento_id IS NOT NULL
           AND orcamento_id NOT IN (SELECT id FROM orcamento)`
      ).catch(() => {});
      await limparOrfaosFk(sequelize);
    } catch (e) {
      console.error("Erro na preparaÃ§Ã£o prÃ©-sync:", e.message);
    }
  }

  // alter: true em cada arranque pode alterar/apagar colunas em produÃ§Ã£o.
  // Fica ligado apenas em desenvolvimento, salvo DB_SYNC_ALTER=true.
  const syncAlter =
    process.env.DB_SYNC_ALTER === "true" ||
    (process.env.DB_SYNC_ALTER !== "false" && process.env.NODE_ENV !== "production");
  try {
    console.log(`MIGRACOES: a sincronizar tabelas (alter=${syncAlter})...`);
    await sequelize.sync(syncAlter ? { alter: true } : {});
    console.log(`Base de dados sincronizada (alter=${syncAlter})`);
  } catch (e) {
    console.error("Erro no sync da base de dados:", e.message);
    await sequelize.sync();
  }

  if (usaMysql) {
    // Antes das migrações que já conhecem colunas específicas: repõe tudo o
    // que estiver em falta nas models (ex.: instalações antigas).
    await adicionarColunasEmFalta(sequelize);
    await aplicarMigracoesSql(sequelize);
    await aplicarMigracoesMysql(sequelize);
  }

  // NormalizaÃ§Ã£o das alÃ§adas de compras tambÃ©m fora do MySQL (ex.: SQLite em
  // desenvolvimento): instalaÃ§Ãµes antigas tinham 0, que nÃ£o Ã© um valor vÃ¡lido
  // para o manual GK-CP-MCP-001/2026.
  try {
    await sequelize.query(
      "UPDATE sistema SET compras_exige_aprovacao = 1 WHERE compras_exige_aprovacao IS NULL"
    );
    await sequelize.query(
      "UPDATE sistema SET compras_alcada_valor = 200000 WHERE compras_alcada_valor IS NULL OR compras_alcada_valor = 0"
    );
    await sequelize.query(
      "UPDATE sistema SET compras_alcada_valor_superior = 200000 WHERE compras_alcada_valor_superior IS NULL OR compras_alcada_valor_superior = 0"
    );
    await sequelize.query(
      "UPDATE sistema SET compras_min_cotacoes = 3 WHERE compras_min_cotacoes IS NULL OR compras_min_cotacoes = 0"
    );
    await sequelize.query(
      "UPDATE sistema SET compras_cotacoes_acima = 50000 WHERE compras_cotacoes_acima IS NULL OR compras_cotacoes_acima = 0"
    );
  } catch (e) {
    console.error("Erro ao normalizar alÃ§adas de compras:", e.message);
  }

  console.log("MIGRAÃ‡Ã•ES: concluÃ­das.");
}

module.exports = {
  executarMigracoes,
  adicionarColunasEmFalta,
  aplicarMigracoesMysql,
  prepararSchemaAntesSync,
  limparOrfaosFk,
};

if (require.main === module) {
  const { sequelize } = require("./models");
  executarMigracoes(sequelize)
    .then(async () => {
      console.log("=== MigraÃ§Ãµes concluÃ­das com sucesso ===");
      await sequelize.close();
    })
    .catch((e) => {
      console.error("ERRO NAS MIGRAÃ‡Ã•ES:", e);
      process.exit(1);
    });
}
