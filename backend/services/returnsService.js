const pool = require("../db");
const { ApiError, returnNotFound } = require("../middleware/errors");

const allowedTransitions = {
  Open: ["In Review"],
  "In Review": ["Approved", "Rejected"],
  Approved: ["Completed"],
  Rejected: [],
  Completed: [],
};

const editableStatuses = ["Open", "In Review"];
const removableStatuses = ["Open", "Rejected"];

async function withTransaction(action) {
  const client = await pool.connect();
  let releaseError;

  try {
    await client.query("BEGIN");

    const value = await action(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError;
    }

    throw error;
  } finally {
    client.release(releaseError);
  }
}

function withLockedReturn(id, action) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT *
       FROM public.return_requests
       WHERE id = $1 AND removed_at IS NULL
       FOR UPDATE`,
      [id],
    );

    if (!rows[0]) {
      throw returnNotFound();
    }

    return action(client, rows[0]);
  });
}

async function recordActivity(client, requestId, actorId, action, previousStatus = null, newStatus = null) {
  await client.query(
    `INSERT INTO public.return_activity
       (request_id, actor_id, action, previous_status, new_status)
     VALUES ($1, $2, $3, $4, $5)`,
    [requestId, actorId, action, previousStatus, newStatus],
  );
}

async function listReturns({ search, status, reason, sort, page, pageSize }) {
  const conditions = ["removed_at IS NULL"];
  const values = [];

  if (search) {
    const escaped = search.replace(/[\\%_]/g, (character) => "\\" + character);
    values.push(`%${escaped}%`);
    const parameter = `$${values.length}`;

    conditions.push(`(
      customer_name ILIKE ${parameter}
      OR customer_email ILIKE ${parameter}
      OR order_id ILIKE ${parameter}
      OR reference ILIKE ${parameter}
    )`);
  }

  if (status) {
    values.push(status);
    conditions.push(`status = $${values.length}`);
  }

  if (reason) {
    values.push(reason);
    conditions.push(`reason = $${values.length}`);
  }

  const direction = sort === "oldest" ? "ASC" : "DESC";
  const orderBy = `created_at ${direction}, id ${direction}`;
  const limit = `$${values.length + 1}`;
  const offset = `$${values.length + 2}`;

  const { rows } = await pool.query(
    `WITH matching_returns AS (
       SELECT id, reference, customer_name, order_id, item_id,
              quantity, reason, status, created_at
       FROM public.return_requests
       WHERE ${conditions.join(" AND ")}
     ),
     page_rows AS (
       SELECT *
       FROM matching_returns
       ORDER BY ${orderBy}
       LIMIT ${limit} OFFSET ${offset}
     )
     SELECT
       (SELECT COUNT(*) FROM matching_returns) AS total,
       COALESCE(json_agg(page_rows ORDER BY ${orderBy}), '[]'::json) AS data
     FROM page_rows`,
    [...values, pageSize, (page - 1) * pageSize],
  );

  const total = Number(rows[0].total);

  return {
    data: rows[0].data,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

async function createReturn(details, actorId) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO public.return_requests
         (customer_name, customer_email, order_id, item_id, quantity, reason)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        details.customer_name,
        details.customer_email,
        details.order_id,
        details.item_id,
        details.quantity,
        details.reason,
      ],
    );

    await recordActivity(client, rows[0].id, actorId, "created");
    return rows[0];
  });
}

async function getReturn(id) {
  const { rows } = await pool.query(
    `SELECT r.*,
       COALESCE(
         (SELECT json_agg(n ORDER BY n.created_at, n.id)
          FROM public.request_notes n
          WHERE n.request_id = r.id),
         '[]'::json
       ) AS notes,
       COALESCE(
         (SELECT json_agg(a ORDER BY a.created_at, a.id)
          FROM (
            SELECT event.id, event.actor_id, actor.email AS actor_email, event.action,
                   event.previous_status, event.new_status, event.created_at
            FROM public.return_activity event
            LEFT JOIN auth.users actor ON actor.id = event.actor_id
            WHERE event.request_id = r.id
          ) a),
         '[]'::json
       ) AS activity
     FROM public.return_requests r
     WHERE r.id = $1 AND r.removed_at IS NULL`,
    [id],
  );

  if (!rows[0]) {
    throw returnNotFound();
  }

  return rows[0];
}

async function updateReturn(id, changes, actorId) {
  return withLockedReturn(id, async (client, current) => {
    if (!editableStatuses.includes(current.status)) {
      throw new ApiError(409, "RETURN_LOCKED", "This return has already been decided.");
    }

    // validateDetails allows only the six known field names.
    const fields = Object.keys(changes);
    const assignments = fields.map((field, index) => `${field} = $${index + 2}`);

    const { rows } = await client.query(
      `UPDATE public.return_requests
       SET ${assignments.join(", ")}
       WHERE id = $1
       RETURNING *`,
      [id, ...fields.map((field) => changes[field])],
    );

    await recordActivity(client, id, actorId, "edited");
    return rows[0];
  });
}

async function transitionReturn(id, { status, resolution, refundAmount, rejectionReason }, actorId) {
  return withLockedReturn(id, async (client, current) => {
    if (!allowedTransitions[current.status].includes(status)) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        `Cannot move a return from ${current.status} to ${status}.`,
      );
    }

    const approving = status === "Approved";

    const { rows } = await client.query(
      `UPDATE public.return_requests
       SET status = $2, resolution = $3, refund_amount = $4, rejection_reason = $5
       WHERE id = $1
       RETURNING *`,
      [
        id,
        status,
        approving ? resolution : current.resolution,
        approving ? refundAmount : current.refund_amount,
        rejectionReason ?? null,
      ],
    );

    await recordActivity(client, id, actorId, "status_changed", current.status, status);
    return rows[0];
  });
}

async function addNote(id, body, actorId) {
  return withLockedReturn(id, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO public.request_notes (request_id, body)
       VALUES ($1, $2)
       RETURNING *`,
      [id, body],
    );

    await recordActivity(client, id, actorId, "note_added");
    return rows[0];
  });
}

async function removeReturn(id, actorId) {
  await withLockedReturn(id, async (client, current) => {
    if (!removableStatuses.includes(current.status)) {
      throw new ApiError(409, "REMOVAL_NOT_ALLOWED", "Only Open or Rejected returns can be removed.");
    }

    await client.query(
      `UPDATE public.return_requests
       SET removed_at = NOW()
       WHERE id = $1`,
      [id],
    );
    await recordActivity(client, id, actorId, "removed");
  });
}

async function getReturnPhoto(id) {
  const { rows } = await pool.query(
    `SELECT p.content_type, p.image_bytes
     FROM public.return_photos p
     JOIN public.return_requests r ON r.id = p.request_id
     WHERE r.id = $1 AND r.removed_at IS NULL`,
    [id],
  );
  if (!rows[0]) throw new ApiError(404, "PHOTO_NOT_FOUND", "No product photo found.");
  return rows[0];
}

async function saveReturnPhoto(id, contentType, bytes) {
  await withLockedReturn(id, async (client, current) => {
    if (current.status !== "In Review") {
      throw new ApiError(409, "PHOTO_LOCKED", "Product photos can only be changed during review.");
    }
    await client.query(
      `INSERT INTO public.return_photos (request_id, content_type, image_bytes)
       VALUES ($1, $2, $3)
       ON CONFLICT (request_id) DO UPDATE
       SET content_type = EXCLUDED.content_type, image_bytes = EXCLUDED.image_bytes`,
      [id, contentType, bytes],
    );
  });
}

module.exports = {
  getReturnPhoto,
  saveReturnPhoto,
  listReturns,
  createReturn,
  getReturn,
  updateReturn,
  transitionReturn,
  addNote,
  removeReturn,
};