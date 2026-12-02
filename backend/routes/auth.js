const express = require("express");
const { requireStaff } = require("../middleware/auth");

const router = express.Router();
router.get("/me", requireStaff, (request, response) => {
  response.json({ data: request.staff });
});

module.exports = router;
