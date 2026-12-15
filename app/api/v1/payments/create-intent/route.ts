import { calculateOrderPricing } from "@/lib/deals";
import { authenticateRequest } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { ensureCatalogAndInventory } from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import { DELIVERY_FEE, OrderInputError } from "@/lib/server/orders";
import { createCardPaymentIntent } from "@/lib/server/payments";
import { checkRateLimit } from "@/lib/server/redis";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await authenticateRequest(request);

    const rateCheck = await checkRateLimit(`ratelimit:payments:${user.id}`, 12, 60);
    if (!rateCheck.allowed) {
      return jsonError("Too many payment attempts. Please wait a minute.", 429);
    }

    const body: unknown = await request.json();
    if (!isRecord(body) || !Array.isArray(body.items) || body.items.length === 0) {
      throw new OrderInputError("Order items are required to initialize payment.");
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
    if (priceById.size !== new Set(rawItems.map((i) => i.productId)).size) {
      return jsonError("One or more products in your cart are unavailable.", 409);
    }

    const pricedItems = rawItems.map((i) => ({
      productId: i.productId,
      unitPrice: priceById.get(i.productId) ?? 0,
      quantity: i.quantity
    }));

    const pricing = calculateOrderPricing(
      pricedItems,
      fulfillmentType,
      DELIVERY_FEE,
      promoCode
    );

    if (promoCode && pricing.promoError) {
      throw new OrderInputError(pricing.promoError);
    }

    const card = isRecord(body.card)
      ? {
          cardNumber: typeof body.card.cardNumber === "string" ? body.card.cardNumber : "",
          expiry: typeof body.card.expiry === "string" ? body.card.expiry : "",
          cvc: typeof body.card.cvc === "string" ? body.card.cvc : "",
          holderName: typeof body.card.holderName === "string" ? body.card.holderName : ""
        }
      : undefined;

    const intent = await createCardPaymentIntent({
      userId: user.id,
      amount: pricing.total,
      card
    });

    return Response.json(intent, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
