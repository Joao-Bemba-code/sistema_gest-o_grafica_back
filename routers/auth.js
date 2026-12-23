const router = require("express").Router();
const AuthController = require("../controllers/AuthController");
const auth = require("../protect/auth");
const loginLimit = require("../protect/loginLimit");

router.post("/login", loginLimit.bloquear, AuthController.login);

// O registo público foi removido: as organizações e contas de utilizador são
// criadas apenas no painel de suporte (/api/suporte/organizacoes), com token
// de suporte válido.

router.get("/perfil", auth, AuthController.perfil);
router.post("/logout", AuthController.logout);

module.exports = router;
