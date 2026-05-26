const express = require("express");
const router = express.Router();
const documentController = require("../controllers/documentController");
const auth = require("../middlewares/auth");
const upload = require("../middlewares/upload");

router.post("/upload", auth, upload.single("document"), documentController.upload);
router.get("/", auth, documentController.getAll);
router.get("/:id", auth, documentController.getById);
router.delete("/:id", auth, documentController.remove);

module.exports = router;
