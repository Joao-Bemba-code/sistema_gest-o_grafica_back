// Compatibilidade: as migrações MySQL vivem todas em migration.js.
// Este módulo mantém os exports usados pelos scripts antigos (migrate.js,
// executar_migracoes.js e migra_tmp.js) sem duplicar uma cópia desatualizada
// das migrações (o que fazia faltar colunas como bem.propriedade/posse).
const {
  aplicarMigracoesMysql,
  prepararSchemaAntesSync,
  limparOrfaosFk,
} = require("./migration");

module.exports = {
  aplicarMigracoesMysql,
  prepararSchemaAntesSync,
  limparOrfaosFk,
};
