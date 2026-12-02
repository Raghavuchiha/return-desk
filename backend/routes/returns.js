const express = require("express");

const {
  validateId,
  validateDetails,
  validateListQuery,
  validateTransition,
  validateNote,
} = require("../validators/returnsValidation");

const {
  getReturnPhoto,
  saveReturnPhoto,
  listReturns,
  createReturn,
  getReturn,
  updateReturn,
  transitionReturn,
  addNote,
  removeReturn,
} = require("../services/returnsService");

const { requireStaff, requireAgent, checkRole } = require("../middleware/auth");

const { ApiError } = require("../middleware/errors");
const photoSignatures = {
  "image/jpeg": (bytes) => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  "image/png": (bytes) => bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  "image/webp": (bytes) => bytes.toString("ascii", 0, 4) === "RIFF"
    && bytes.toString("ascii", 8, 12) === "WEBP",
};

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

router.get("/:id/photo", async (request, response) => {
  const photo = await getReturnPhoto(validateId(request.params.id));
  response.set("X-Content-Type-Options", "nosniff");
  response.type(photo.content_type).send(Buffer.from(photo.image_bytes));
});

router.put("/:id/photo",
  express.raw({ type: Object.keys(photoSignatures), limit: "2mb", inflate: false }),
  async (request, response) => {
    const id = validateId(request.params.id);
    const contentType = request.is(Object.keys(photoSignatures));
    if (!contentType || !Buffer.isBuffer(request.body) || !photoSignatures[contentType](request.body)) {
      throw new ApiError(415, "INVALID_PHOTO", "Upload a JPG, PNG, or WebP image.");
    }
    await saveReturnPhoto(id, contentType, request.body);
    response.status(204).end();
  },
);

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