import { authenticateRequest, requireRole } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import {
  ensureCatalogAndInventory,
  getCatalogProductById,
  parseUpdateProductInput
} from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import { parseProductId } from "@/lib/server/orders";
import { deleteCache, deleteCachePattern, getOrSetCache } from "@/lib/server/redis";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const productId = parseProductId(params.id);
    const cacheKey = `cache:product:${productId}`;

    const product = await getOrSetCache(
      cacheKey,
      () => getCatalogProductById(productId),
      300
    );

    if (!product) {
      return jsonError("Product not found.", 404);
    }

    return Response.json(product);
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
      return jsonError("Request body must be a valid JSON object.", 400);
    }

    const updates = parseUpdateProductInput(body);

    await connectToDatabase();
    await ensureCatalogAndInventory();

    const updated = await ProductModel.findOneAndUpdate(
      { productId },
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updated) {
      return jsonError("Product not found.", 404);
    }

    await Promise.all([
      deleteCachePattern("cache:products:*"),
      deleteCache(`cache:product:${productId}`)
    ]);

    const merged = await getCatalogProductById(productId, { includeUnavailable: true });
    return Response.json(merged);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await authenticateRequest(request);
    requireRole(user, "staff", "admin");

    const productId = parseProductId(params.id);

    await connectToDatabase();
    await ensureCatalogAndInventory();

    const deleted = await ProductModel.findOneAndDelete({ productId }).lean();
    if (!deleted) {
      return jsonError("Product not found.", 404);
    }

    await InventoryModel.deleteOne({ productId });

    await Promise.all([
      deleteCachePattern("cache:products:*"),
      deleteCache(`cache:product:${productId}`),
      deleteCache("cache:inventory:all"),
      deleteCache(`cache:inventory:${productId}`)
    ]);

    return Response.json({ deleted: true, id: productId });
  } catch (error) {
    return handleApiError(error);
  }
}
