const express = require("express");
const router = express.Router();
const itineraryController = require("../controllers/itineraryController");
const auth = require("../middlewares/auth");

router.post("/generate", auth, itineraryController.generate);
router.get("/", auth, itineraryController.getAll);
router.get("/:id", auth, itineraryController.getById);
router.post("/:id/share", auth, itineraryController.share);
router.delete("/:id/share", auth, itineraryController.disableShare);
router.delete("/:id", auth, itineraryController.remove);

module.exports = router;
