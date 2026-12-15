import mongoose from "mongoose";
import { calculateOrderPricing } from "@/lib/deals";
import { authenticateRequest } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { ensureCatalogAndInventory } from "@/lib/server/catalog";
import { connectToDatabase } from "@/lib/server/db";
import {
  DELIVERY_FEE,
  InventoryError,
  OrderInputError,
  parseOrderInput
} from "@/lib/server/orders";
import { PaymentError, verifyCardPaymentIntent } from "@/lib/server/payments";
import {
  acquireDistributedLock,
  checkRateLimit,
  deleteCache,
  deleteCachePattern,
  getCache,
  getOrSetCache,
  publishOrderEvent,
  releaseDistributedLock,
  setCache
} from "@/lib/server/redis";
import { runWithTransactionFallback } from "@/lib/server/transactions";
import { InventoryModel } from "@/models/Inventory";
import { OrderModel } from "@/models/Order";
import { ProductModel } from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readIdempotencyKey(request: Request) {
  const value = request.headers.get("idempotency-key")?.trim();
  if (!value || value.length > 255) {
    throw new OrderInputError("Idempotency-Key must be between 1 and 255 characters.");
  }
  return value;
}

export async function GET(request: Request) {
  try {
    const user = await authenticateRequest(request);

    if (user.role !== "staff" && user.role !== "admin") {
      const userOrders = await getOrSetCache(
        `cache:orders:user:${user.id}`,
        async () => {
          await connectToDatabase();
          return OrderModel.find({ userId: user.id }).sort({ createdAt: -1 }).lean();
        },
        30
      );
      return Response.json(userOrders);
    }

    await connectToDatabase();
    const orders = await OrderModel.find({}).sort({ createdAt: -1 }).lean();
    return Response.json(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  let lockKey: string | null = null;
  let lockAcquired = false;

  try {
    const user = await authenticateRequest(request);

    // 1. Rate Limiting Protection (max 10 checkout attempts per minute per user)
    const rateCheck = await checkRateLimit(`ratelimit:orders:${user.id}`, 10, 60);
    if (!rateCheck.allowed) {
      return jsonError("Too many order requests. Please try again shortly.", 429);
    }

    const idempotencyKey = readIdempotencyKey(request);
    const idempotencyCacheKey = `order:idempotency:${user.id}:${idempotencyKey}`;

    // 2. High-Speed Idempotency Cache Check via Redis
    const cachedOrder = await getCache(idempotencyCacheKey);
    if (cachedOrder) {
      return Response.json(cachedOrder, { status: 200 });
    }

    // 3. Distributed Lock to prevent duplicate concurrent submissions
    lockKey = `lock:order:${user.id}:${idempotencyKey}`;
    lockAcquired = await acquireDistributedLock(lockKey, 15);
    if (!lockAcquired) {
      return jsonError("Your order is currently being processed. Please wait a moment.", 409);
    }

    const body: unknown = await request.json();
    const input = parseOrderInput(body);

    await connectToDatabase();
    await OrderModel.init();
    await ensureCatalogAndInventory();

    // Secondary DB check for idempotency
    const existing = await OrderModel.findOne({
      userId: user.id,
      idempotencyKey
    }).lean();
    if (existing) {
      await setCache(idempotencyCacheKey, existing, 86400);
      return Response.json(existing, { status: 200 });
    }

    const processOrder = async (session?: mongoose.ClientSession) => {
      const opts = session ? { session } : {};
      const products = await ProductModel.find(
        {
          productId: { $in: input.items.map((item) => item.productId) },
          available: true
        },
        null,
        opts
      ).lean();

      if (products.length !== input.items.length) {
        throw new InventoryError("One or more products are unavailable.");
      }

      const productById = new Map(products.map((product) => [product.productId, product]));
      const orderItems = input.items.map((item) => {
        const product = productById.get(item.productId);
        if (!product) throw new InventoryError("One or more products are unavailable.");
        return {
          productId: product.productId,
          name: product.name,
          unitPrice: product.price,
          quantity: item.quantity,
          lineTotal: product.price * item.quantity
        };
      });

      const pricing = calculateOrderPricing(
        orderItems.map((item) => ({
          productId: item.productId,
          unitPrice: item.unitPrice,
          quantity: item.quantity
        })),
        input.fulfillment.type,
        DELIVERY_FEE,
        input.promoCode
      );

      if (input.promoCode && pricing.promoError) {
        throw new OrderInputError(pricing.promoError);
      }

      let paymentStatus: "unpaid" | "paid" = "unpaid";
      let cardLast4 = "";

      if (input.paymentMethod === "card") {
        const verification = await verifyCardPaymentIntent({
          paymentIntentId: input.paymentIntentId,
          userId: user.id,
          expectedAmount: pricing.total
        });
        if (!verification.verified) {
          throw new PaymentError("Card payment has not been confirmed yet.", 402);
        }
        paymentStatus = verification.status;
        cardLast4 = verification.cardLast4;
      }

      // Sort items by productId to prevent deadlocks across concurrent transactions
      for (const item of input.items.slice().sort((left, right) => left.productId - right.productId)) {
        const inventory = await InventoryModel.findOneAndUpdate(
          { productId: item.productId, availableQuantity: { $gte: item.quantity } },
          { $inc: { availableQuantity: -item.quantity } },
          { new: true, ...opts }
        );
        if (!inventory) {
          throw new InventoryError(`Product ${item.productId} is out of stock.`);
        }
      }

      const [order] = await OrderModel.create(
        [
          {
            userId: user.id,
            idempotencyKey,
            items: orderItems,
            subtotal: pricing.subtotal,
            bundleDiscount: pricing.bundleDiscount,
            promoDiscount: pricing.promoDiscount,
            discount: pricing.discount,
            promoCode: pricing.promoCode,
            deliveryFee: pricing.deliveryFee,
            total: pricing.total,
            fulfillment: input.fulfillment,
            paymentMethod: input.paymentMethod,
            paymentStatus,
            paymentIntentId: input.paymentIntentId,
            cardLast4,
            notes: input.notes,
            status: "Pending"
          }
        ],
        opts
      );
      return order;
    };

    let createdOrder: unknown = null;
    try {
      createdOrder = await runWithTransactionFallback(processOrder);
    } catch (transactionError) {
      if (isRecord(transactionError) && transactionError.code === 11000) {
        const existingOrder = await OrderModel.findOne({ userId: user.id, idempotencyKey }).lean();
        if (existingOrder) {
          await setCache(idempotencyCacheKey, existingOrder, 86400);
          return Response.json(existingOrder, { status: 200 });
        }
      }
      throw transactionError;
    }

    if (createdOrder) {
      const orderRecord = createdOrder as { toObject?: () => Record<string, unknown> };
      const orderData = orderRecord.toObject ? orderRecord.toObject() : (createdOrder as Record<string, unknown>);

      await setCache(idempotencyCacheKey, orderData, 86400);

      const invalidations: Promise<unknown>[] = [
        deleteCache(`cache:orders:user:${user.id}`),
        deleteCache("cache:inventory:all"),
        deleteCachePattern("cache:products:*")
      ];
      for (const item of input.items) {
        invalidations.push(deleteCache(`cache:inventory:${item.productId}`));
        invalidations.push(deleteCache(`cache:product:${item.productId}`));
      }
      await Promise.all(invalidations);

      await publishOrderEvent({
        type: "order.created",
        order: orderData,
        userId: user.id,
        timestamp: new Date().toISOString()
      });

      return Response.json(orderData, { status: 201 });
    }

    return jsonError("Failed to create order.", 500);
  } catch (error) {
    return handleApiError(error);
  } finally {
    if (lockKey && lockAcquired) {
      await releaseDistributedLock(lockKey);
    }
  }
}
