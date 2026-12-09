import { authenticateRequest, requireRole } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import {
  ensureCatalogAndInventory,
  getCatalogProducts,
  parseCreateProductInput
} from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import { deleteCache, deleteCachePattern, getOrSetCache } from "@/lib/server/redis";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const rawCategory = searchParams.get("category")?.trim();
    const category = rawCategory && rawCategory !== "all" ? rawCategory : null;
    const includeUnavailableParam = searchParams.get("includeUnavailable") === "1";

    if (includeUnavailableParam) {
      const user = await authenticateRequest(request);
      requireRole(user, "staff", "admin");
      const products = await getCatalogProducts(category, { includeUnavailable: true });
      return Response.json(products);
    }

    const cacheKey = `cache:products:${category ?? "all"}`;
    const products = await getOrSetCache(
      cacheKey,
      () => getCatalogProducts(category),
      300
    );

    return Response.json(products, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120"
      }
    });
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
      return jsonError("Request body must be a valid JSON object.", 400);
    }

    const input = parseCreateProductInput(body);

    await connectToDatabase();
    await ensureCatalogAndInventory();

    const latest = await ProductModel.findOne()
      .sort({ productId: -1 })
      .select("productId")
      .lean<{ productId: number } | null>();
    const nextProductId = (latest?.productId ?? 0) + 1;

    await ProductModel.create({
      productId: nextProductId,
      name: input.name,
      category: input.category,
      price: input.price,
      rating: input.rating,
      badge: input.badge,
      emoji: input.emoji,
      description: input.description,
      available: input.available
    });

    await InventoryModel.findOneAndUpdate(
      { productId: nextProductId },
      { $set: { availableQuantity: input.availableQuantity } },
      { upsert: true, new: true }
    );

    await Promise.all([
      deleteCachePattern("cache:products:*"),
      deleteCache("cache:inventory:all"),
      deleteCache(`cache:inventory:${nextProductId}`)
    ]);

    return Response.json(
      {
        id: nextProductId,
        name: input.name,
        category: input.category,
        price: input.price,
        rating: input.rating,
        badge: input.badge,
        emoji: input.emoji,
        description: input.description,
        available: input.available,
        availableQuantity: input.availableQuantity,
        inStock: input.available && input.availableQuantity > 0
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
