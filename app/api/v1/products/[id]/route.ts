import { authenticateRequest, requireRole } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { connectToDatabase } from "@/lib/server/db";
import { parseProductId } from "@/lib/server/orders";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set(["burgers", "pizza", "chicken", "fries", "drinks"]);

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    await connectToDatabase();
    const productId = parseProductId(params.id);
    const [product, inventory] = await Promise.all([
      ProductModel.findOne({ productId, available: true }).lean(),
      InventoryModel.findOne({ productId }).lean()
    ]);

    if (!product) {
      return Response.json({ error: "Product not found." }, { status: 404 });
    }

    return Response.json({
      ...product,
      id: product.productId,
      stock: inventory?.availableQuantity ?? 0
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await authenticateRequest(request);
    requireRole(user, "staff", "admin");
    const productId = parseProductId(params.id);

    const body: unknown = await request.json();
    if (!isRecord(body)) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim()) {
        return jsonError("Product name must be a non-empty string.", 400);
      }
      updates.name = body.name.trim();
    }
    if (body.category !== undefined) {
      if (typeof body.category !== "string" || !ALLOWED_CATEGORIES.has(body.category)) {
        return jsonError("Invalid product category.", 400);
      }
      updates.category = body.category;
    }
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0) {
        return jsonError("Price must be a non-negative number.", 400);
      }
      updates.price = price;
    }
    if (body.badge !== undefined) {
      updates.badge = typeof body.badge === "string" ? body.badge.trim() : "";
    }
    if (body.description !== undefined) {
      if (typeof body.description !== "string" || !body.description.trim()) {
        return jsonError("Description must be a non-empty string.", 400);
      }
      updates.description = body.description.trim();
    }
    if (body.available !== undefined) {
      if (typeof body.available !== "boolean") {
        return jsonError("available must be a boolean.", 400);
      }
      updates.available = body.available;
    }

    if (Object.keys(updates).length === 0) {
      return jsonError("No valid fields provided for update.", 400);
    }

    await connectToDatabase();
    const updated = await ProductModel.findOneAndUpdate(
      { productId },
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return jsonError("Product not found.", 404);
    }

    const inventory = await InventoryModel.findOne({ productId }).lean();
    return Response.json({
      ...updated,
      id: updated.productId,
      stock: inventory?.availableQuantity ?? 0
    });
  } catch (error) {
    return handleApiError(error);
  }
}
