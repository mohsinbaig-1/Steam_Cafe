import mongoose, { Types } from "mongoose";
import { authenticateRequest } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { connectToDatabase } from "@/lib/server/db";
import { refundPaymentIntent } from "@/lib/server/payments";
import {
  deleteCache,
  deleteCachePattern,
  getOrSetCache,
  publishOrderEvent,
  setCache
} from "@/lib/server/redis";
import { runWithTransactionFallback } from "@/lib/server/transactions";
import { InventoryModel } from "@/models/Inventory";
import { OrderModel } from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = ["Pending", "Preparing", "Ready", "Delivered", "Cancelled"] as const;

type OrderDoc = {
  _id: Types.ObjectId | string;
  userId: string;
  items: Array<{ productId: number; quantity: number }>;
  status: string;
  paymentMethod?: string;
  paymentStatus?: string;
  paymentIntentId?: string;
};

class OrderPatchError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OrderPatchError";
    this.status = status;
  }
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await authenticateRequest(request);
    if (!Types.ObjectId.isValid(params.id)) {
      return jsonError("Order ID is invalid.", 400);
    }

    const cacheKey = `cache:order:${params.id}`;
    const order = await getOrSetCache(
      cacheKey,
      async () => {
        await connectToDatabase();
        const filter =
          user.role === "staff" || user.role === "admin"
            ? { _id: params.id }
            : { _id: params.id, userId: user.id };
        return OrderModel.findOne(filter).lean();
      },
      60
    );

    if (!order) return jsonError("Order not found.", 404);

    if (
      user.role !== "staff" &&
      user.role !== "admin" &&
      (order as { userId?: string }).userId !== user.id
    ) {
      return jsonError("Order not found.", 404);
    }

    return Response.json(order);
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

    if (!Types.ObjectId.isValid(params.id)) {
      return jsonError("Order ID is invalid.", 400);
    }

    const body: unknown = await request.json();
    if (!isRecord(body) || typeof body.status !== "string") {
      return jsonError("Status is required and must be a string.", 400);
    }

    const nextStatus = body.status;
    if (!ALLOWED_STATUSES.includes(nextStatus as (typeof ALLOWED_STATUSES)[number])) {
      return jsonError(`Status must be one of: ${ALLOWED_STATUSES.join(", ")}`, 400);
    }

    const isStaff = user.role === "staff" || user.role === "admin";
    if (!isStaff && nextStatus !== "Cancelled") {
      return jsonError("Customers can only cancel their own pending orders.", 403);
    }

    await connectToDatabase();

    let restoredInventory = false;
    let updatedOrder: OrderDoc | null = null;

    if (nextStatus === "Cancelled") {
      updatedOrder = await runWithTransactionFallback(async (session?: mongoose.ClientSession) => {
        const opts = session ? { session } : {};

        const existing = await OrderModel.findById(params.id, null, opts).lean<OrderDoc | null>();
        if (!existing) {
          throw new OrderPatchError("Order not found.", 404);
        }

        if (!isStaff && existing.userId !== user.id) {
          throw new OrderPatchError("You are not authorized to cancel this order.", 403);
        }

        if (existing.status === "Cancelled") {
          throw new OrderPatchError("Order is already cancelled.", 409);
        }

        if (!isStaff && existing.status !== "Pending") {
          throw new OrderPatchError(
            "Only orders with Pending status can be cancelled by customers.",
            409
          );
        }

        const shouldRefund =
          existing.paymentMethod === "card" && existing.paymentStatus === "paid";

        // Atomic transition guard prevents concurrent double-restoration
        const filter: Record<string, unknown> = {
          _id: params.id,
          status: isStaff ? { $ne: "Cancelled" } : "Pending"
        };
        if (!isStaff) {
          filter.userId = user.id;
        }

        const updateFields: Record<string, unknown> = { status: "Cancelled" };
        if (shouldRefund) {
          await refundPaymentIntent(existing.paymentIntentId || "");
          updateFields.paymentStatus = "refunded";
        }

        const updated = await OrderModel.findOneAndUpdate(
          filter,
          { $set: updateFields },
          { new: true, ...opts }
        ).lean<OrderDoc | null>();

        if (!updated) {
          throw new OrderPatchError("Order could not be cancelled in its current state.", 409);
        }

        const sortedItems = (existing.items || [])
          .slice()
          .sort((a, b) => a.productId - b.productId);

        for (const item of sortedItems) {
          await InventoryModel.findOneAndUpdate(
            { productId: item.productId },
            { $inc: { availableQuantity: item.quantity } },
            { upsert: true, ...opts }
          );
        }

        restoredInventory = sortedItems.length > 0;
        return updated;
      });
    } else {
      const updated = await OrderModel.findByIdAndUpdate(
        params.id,
        { $set: { status: nextStatus } },
        { new: true }
      ).lean<OrderDoc | null>();

      if (!updated) {
        return jsonError("Order not found.", 404);
      }
      updatedOrder = updated;
    }

    const orderId = params.id;
    const invalidations: Promise<unknown>[] = [
      deleteCache(`cache:order:${orderId}`),
      deleteCache(`cache:orders:user:${updatedOrder.userId}`)
    ];

    if (restoredInventory) {
      invalidations.push(deleteCache("cache:inventory:all"));
      invalidations.push(deleteCachePattern("cache:products:*"));
      for (const item of updatedOrder.items || []) {
        invalidations.push(deleteCache(`cache:inventory:${item.productId}`));
        invalidations.push(deleteCache(`cache:product:${item.productId}`));
      }
    }

    await Promise.all(invalidations);
    await setCache(`cache:order:${orderId}`, updatedOrder, 60);

    await publishOrderEvent({
      type: "order.updated",
      order: updatedOrder as unknown as Record<string, unknown>,
      userId: updatedOrder.userId,
      timestamp: new Date().toISOString()
    });

    return Response.json(updatedOrder);
  } catch (error) {
    return handleApiError(error);
  }
}
