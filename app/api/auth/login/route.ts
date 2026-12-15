import { connectToDatabase } from "@/lib/server/db";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { comparePassword, hashPassword } from "@/lib/server/passwords";
import { signUserToken } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/redis";
import { isValidEmail } from "@/lib/validation";
import { UserModel } from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

async function ensureConfiguredAdminUser() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminPhone = process.env.ADMIN_PHONE?.trim() || "03288848480";
  if (!adminEmail || !adminPassword) {
    return;
  }

  const existing = await UserModel.findOne({ email: adminEmail });
  if (!existing) {
    const passwordHash = await hashPassword(adminPassword);
    await UserModel.create({
      fullName: "Steam Cafe Admin",
      email: adminEmail,
      phone: adminPhone,
      passwordHash,
      role: "admin"
    });
  } else if (!existing.passwordHash || existing.role !== "admin" || !existing.phone || existing.phone === "03000000000") {
    const passwordHash = existing.passwordHash || (await hashPassword(adminPassword));
    await UserModel.updateOne(
      { _id: existing._id },
      {
        $set: {
          role: "admin",
          passwordHash,
          ...(!existing.phone || existing.phone === "03000000000" ? { phone: adminPhone } : {})
        }
      }
    );
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const ipLimit = await checkRateLimit(`ratelimit:auth:login:ip:${clientIp}`, 15, 60);
    if (!ipLimit.allowed) {
      return jsonError("Too many login attempts. Please try again in a minute.", 429);
    }

    const body: unknown = await request.json();
    if (!isRecord(body)) {
      return jsonError("Request body must be a valid JSON object.", 400);
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    const errors: Record<string, string> = {};
    if (!email || !isValidEmail(email)) errors.email = "A valid email address is required.";
    if (!password) errors.password = "Password is required.";

    if (Object.keys(errors).length > 0) {
      return jsonError("Validation failed.", 400, errors);
    }

    const emailLimit = await checkRateLimit(`ratelimit:auth:login:email:${email}`, 10, 60);
    if (!emailLimit.allowed) {
      return jsonError("Too many login attempts for this account. Please wait a minute.", 429);
    }

    await connectToDatabase();
    await UserModel.init();
    await ensureConfiguredAdminUser();

    const user = await UserModel.findOne({ email });
    if (!user) {
      return Response.json(
        { error: "Invalid email or password.", code: "INVALID_CREDENTIALS" },
        { status: 401 }
      );
    }

    const passwordMatches = await comparePassword(password, user.passwordHash);
    if (!passwordMatches) {
      return Response.json(
        { error: "Invalid email or password.", code: "INVALID_CREDENTIALS" },
        { status: 401 }
      );
    }

    const token = await signUserToken({
      id: user._id.toString(),
      email: user.email,
      role: user.role
    });

    return Response.json(
      {
        token,
        user: {
          id: user._id.toString(),
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role || "customer"
        }
      },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
