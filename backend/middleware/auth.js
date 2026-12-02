const pool = require("../db");
const { ApiError } = require("./errors");

async function requireStaff(request, response, next) {
  response.set("Cache-Control", "no-store");
  const token = request.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");

  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is unavailable.");
  }

  let verification;
  try {
    verification = await fetch(new URL("/auth/v1/user", SUPABASE_URL), {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
  }

  if ([400, 401, 403].includes(verification.status)) {
    throw new ApiError(401, "INVALID_SESSION", "Sign in again to continue.");
  }
  if (!verification.ok) {
    throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
  }

  const user = await verification.json();
  const { rows } = await pool.query(
    "SELECT role FROM public.staff_roles WHERE user_id = $1",
    [user.id],
  );
  if (!rows[0]) throw new ApiError(403, "STAFF_REQUIRED", "This account has no ReturnDesk role.");

  request.staff = { id: user.id, email: user.email, role: rows[0].role };
  next();
}

function checkRole(request, role) {
  if (request.staff.role !== role) {
    throw new ApiError(403, "ROLE_REQUIRED", "This action requires a " + role + " account.");
  }
}

function requireAgent(request, response, next) {
  checkRole(request, "agent");
  next();
}

module.exports = { requireStaff, requireAgent, checkRole };
