const express = require("express");

const {
  validateId,
  validateDetails,
  validateListQuery,
  validateTransition,
  validateNote,
} = require("../validators/returnsValidation");

const {
  listReturns,
  createReturn,
  getReturn,
  updateReturn,
  transitionReturn,
  addNote,
  removeReturn,
} = require("../services/returnsService");

const { requireStaff, requireAgent, checkRole } = require("../middleware/auth");

const router = express.Router();
router.use(requireStaff);
router.use(express.json({ limit: "32kb" }));

router.get("/", async (request, response) => {
  const filters = validateListQuery(request.query);
  response.json(await listReturns(filters));
});

router.post("/", requireAgent, async (request, response) => {
  const details = validateDetails(request.body);
  const created = await createReturn(details, request.staff.id);
  response.location(`/api/returns/${created.id}`).status(201).json({ data: created });
});

router.get("/:id", async (request, response) => {
  const id = validateId(request.params.id);
  response.json({ data: await getReturn(id) });
});

router.patch("/:id", requireAgent, async (request, response) => {
  const id = validateId(request.params.id);
  const changes = validateDetails(request.body, true);
  response.json({ data: await updateReturn(id, changes, request.staff.id) });
});

router.post("/:id/transitions", async (request, response) => {
  const id = validateId(request.params.id);
  const target = request.body?.status;
  if (target === "Approved" || target === "Rejected") checkRole(request, "reviewer");
  if (target === "In Review" || target === "Completed") checkRole(request, "agent");
  const transition = validateTransition(request.body);
  response.json({ data: await transitionReturn(id, transition, request.staff.id) });
});

router.post("/:id/notes", async (request, response) => {
  const id = validateId(request.params.id);
  const body = validateNote(request.body);
  response.status(201).json({ data: await addNote(id, body, request.staff.id) });
});

router.delete("/:id", requireAgent, async (request, response) => {
  const id = validateId(request.params.id);
  await removeReturn(id, request.staff.id);
  response.status(204).end();
});

module.exports = router;