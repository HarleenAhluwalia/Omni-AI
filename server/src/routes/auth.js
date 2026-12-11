const express = require("express");
const { register, login, oauthLogin, me } = require("../controllers/authController");
const { requireAuth } = require("../middleware/auth");
const { freezeAccount, deleteAccount } = require("../controllers/accountController");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/oauth", oauthLogin);
router.get("/me", requireAuth, me);
router.post("/account/freeze", requireAuth, freezeAccount);
router.delete("/account", requireAuth, deleteAccount);

module.exports = router;
