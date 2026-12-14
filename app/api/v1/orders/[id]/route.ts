import { Types } from "mongoose";
import { authenticateRequest, requireRole } from "@/lib/server/auth";
import { handleApiError, isRecord, jsonError } from "@/lib/server/api";
import { connectToDatabase } from "@/lib/server/db";
import { InventoryModel } from "@/models/Inventory";
import { OrderModel } from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await authenticateRequest(request);
    if (!Types.ObjectId.isValid(params.id)) {
      return jsonError("Order ID is invalid.", 400);
    }

    await connectToDatabase();
    const filter = user.role === "staff" || user.role === "admin"
      ? { _id: params.id }
      : { _id: params.id, userId: user.id };
    const order = await OrderModel.findOne(filter).lean();
    if (!order) return jsonError("Order not found.", 404);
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
    requireRole(user, "staff", "admin");

    if (!Types.ObjectId.isValid(params.id)) {
      return jsonError("Order ID is invalid.", 400);
    }

    const body: unknown = await request.json();
    if (!isRecord(body) || typeof body.status !== "string") {
      return jsonError("Status is required and must be a string.", 400);
    }

    const allowedStatuses = ["Pending", "Preparing", "Ready", "Delivered", "Cancelled"];
    if (!allowedStatuses.includes(body.status)) {
      return jsonError(`Status must be one of: ${allowedStatuses.join(", ")}`, 400);
    }

    await connectToDatabase();
    const existing = await OrderModel.findById(params.id).lean();
    if (!existing) {
      return jsonError("Order not found.", 404);
    }

    const updated = await OrderModel.findByIdAndUpdate(
      params.id,
      { $set: { status: body.status } },
      { new: true }
    ).lean();

    // Restore stock when transitioning from an active order to Cancelled
    if (existing.status !== "Cancelled" && body.status === "Cancelled" && Array.isArray(existing.items)) {
      for (const item of existing.items) {
        if (typeof item.productId === "number" && typeof item.quantity === "number" && item.quantity > 0) {
          await InventoryModel.updateOne(
            { productId: item.productId },
            { $inc: { availableQuantity: item.quantity } }
          );
        }
      }
    }

    return Response.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
