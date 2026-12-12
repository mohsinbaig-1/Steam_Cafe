import { calculateOrderPricing } from "@/lib/deals";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { ensureCatalogAndInventory } from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import { DELIVERY_FEE, OrderInputError } from "@/lib/server/orders";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!isRecord(body) || !Array.isArray(body.items) || body.items.length === 0) {
      throw new OrderInputError("Cart items are required to validate a promo code.");
    }

    const fulfillmentType = body.fulfillmentType === "pickup" ? "pickup" : "delivery";
    const promoCode = typeof body.promoCode === "string" ? body.promoCode.trim() : "";

    const rawItems = body.items.map((item) => {
      if (
        !isRecord(item) ||
        typeof item.productId !== "number" ||
        !Number.isInteger(item.productId) ||
        typeof item.quantity !== "number" ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1
      ) {
        throw new OrderInputError("Each item must have a valid productId and positive quantity.");
      }
      return { productId: item.productId, quantity: item.quantity };
    });

    await connectToDatabase();
    await ensureCatalogAndInventory();

    const products = await ProductModel.find({
      productId: { $in: rawItems.map((i) => i.productId) },
      available: true
    }).lean<Array<{ productId: number; price: number }>>();

    const priceById = new Map(products.map((p) => [p.productId, p.price]));
    const pricedItems = rawItems
      .filter((i) => priceById.has(i.productId))
      .map((i) => ({
        productId: i.productId,
        unitPrice: priceById.get(i.productId) ?? 0,
        quantity: i.quantity
      }));

    if (pricedItems.length !== rawItems.length) {
      return jsonError("One or more items in your cart are unavailable.", 400);
    }

    const pricing = calculateOrderPricing(
      pricedItems,
      fulfillmentType,
      DELIVERY_FEE,
      promoCode
    );

    if (promoCode && pricing.promoError) {
      return jsonError(pricing.promoError, 400);
    }

    return Response.json(pricing);
  } catch (error) {
    return handleApiError(error);
  }
}
