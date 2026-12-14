import { authenticateRequest, requireRole } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { ensureCatalogAndInventory } from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set(["burgers", "pizza", "chicken", "fries", "drinks"]);

export async function GET(request: Request) {
  try {
    await connectToDatabase();
    await ensureCatalogAndInventory();

    const url = new URL(request.url);
    const category = url.searchParams.get("category");
    const wantUnavailable = url.searchParams.get("includeUnavailable") === "true";

    let allowUnavailable = false;
    if (wantUnavailable) {
      try {
        const user = await authenticateRequest(request);
        requireRole(user, "staff", "admin");
        allowUnavailable = true;
      } catch {
        allowUnavailable = false;
      }
    }

    const filter: Record<string, unknown> = allowUnavailable ? {} : { available: true };
    if (category) {
      filter.category = category;
    }

    const [products, inventory] = await Promise.all([
      ProductModel.find(filter).sort({ productId: 1 }).lean(),
      InventoryModel.find().lean()
    ]);

    const stockByProduct = new Map(inventory.map((inv) => [inv.productId, inv.availableQuantity]));

    return Response.json(
      products.map((product) => ({
        ...product,
        id: product.productId,
        stock: stockByProduct.get(product.productId) ?? 0
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await authenticateRequest(request);
    requireRole(user, "staff", "admin");

    const body: unknown = await request.json();
    if (!isRecord(body)) {
      return jsonError("Request body must be a JSON object.", 400);
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const price = typeof body.price === "number" ? body.price : Number(body.price);
    const rating = body.rating !== undefined ? Number(body.rating) : 4.7;
    const badge = typeof body.badge === "string" ? body.badge.trim() : "";
    const emoji = typeof body.emoji === "string" && body.emoji.trim() ? body.emoji.trim() : "🍔";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const available = body.available === undefined ? true : Boolean(body.available);
    const stockInput = body.stock !== undefined ? Number(body.stock) : 100;

    if (!name || name.length > 120) {
      return jsonError("Product name is required (max 120 chars).", 400);
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return jsonError("Category must be one of: burgers, pizza, chicken, fries, drinks.", 400);
    }
    if (!Number.isFinite(price) || price < 0) {
      return jsonError("Price must be a non-negative number.", 400);
    }
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      return jsonError("Rating must be between 0 and 5.", 400);
    }
    if (!description || description.length > 500) {
      return jsonError("Description is required (max 500 chars).", 400);
    }
    if (!Number.isInteger(stockInput) || stockInput < 0) {
      return jsonError("Initial stock must be a non-negative integer.", 400);
    }

    await connectToDatabase();
    await ensureCatalogAndInventory();

    const latest = await ProductModel.findOne().sort({ productId: -1 }).lean();
    const nextId = (latest?.productId ?? 0) + 1;

    const created = await ProductModel.create({
      productId: nextId,
      name,
      category,
      price,
      rating,
      badge,
      emoji,
      description,
      available
    });

    await InventoryModel.findOneAndUpdate(
      { productId: nextId },
      { $set: { availableQuantity: stockInput } },
      { upsert: true, new: true }
    );

    return Response.json(
      { ...created.toObject(), id: created.productId, stock: stockInput },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
