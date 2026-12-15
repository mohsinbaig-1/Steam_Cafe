import { handleApiError, jsonError } from "@/lib/server/api";
import { connectToDatabase } from "@/lib/server/db";
import { verifyStripeWebhookSignature } from "@/lib/server/payments";
import { deleteCache, publishOrderEvent, setCache } from "@/lib/server/redis";
import { OrderModel } from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      return jsonError("Stripe webhook secret is not configured.", 501);
    }

    const rawBody = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
      return jsonError("Invalid Stripe webhook signature.", 400);
    }

    const event = JSON.parse(rawBody) as {
      type?: string;
      data?: { object?: { id?: string; payment_intent?: string } };
    };

    const paymentIntentId =
      event.data?.object?.payment_intent || event.data?.object?.id || "";
    if (!paymentIntentId) {
      return Response.json({ received: true });
    }

    let nextPaymentStatus: "paid" | "unpaid" | "refunded" | null = null;
    if (event.type === "payment_intent.succeeded") {
      nextPaymentStatus = "paid";
    } else if (event.type === "payment_intent.payment_failed") {
      nextPaymentStatus = "unpaid";
    } else if (event.type === "charge.refunded") {
      nextPaymentStatus = "refunded";
    }

    if (nextPaymentStatus) {
      await connectToDatabase();
      const updated = await OrderModel.findOneAndUpdate(
        { paymentIntentId },
        { $set: { paymentStatus: nextPaymentStatus } },
        { new: true }
      ).lean<{ _id?: unknown; userId?: string } | null>();

      if (updated && updated._id) {
        const orderId = String(updated._id);
        await Promise.all([
          deleteCache(`cache:order:${orderId}`),
          updated.userId ? deleteCache(`cache:orders:user:${updated.userId}`) : Promise.resolve()
        ]);
        await setCache(`cache:order:${orderId}`, updated, 60);
        await publishOrderEvent({
          type: "order.updated",
          order: updated as Record<string, unknown>,
          userId: updated.userId || "",
          timestamp: new Date().toISOString()
        });
      }
    }

    return Response.json({ received: true });
  } catch (error) {
    return handleApiError(error);
  }
}
