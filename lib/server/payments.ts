import crypto from "crypto";

export class PaymentError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "PaymentError";
    this.status = status;
  }
}

export interface CardDetailsInput {
  cardNumber: string;
  expiry: string;
  cvc: string;
  holderName?: string;
}

export interface PaymentIntentResult {
  paymentIntentId: string;
  clientSecret: string;
  mode: "stripe" | "sandbox";
  amount: number;
  currency: "pkr";
  status: "succeeded" | "requires_confirmation";
  cardLast4: string;
}

function getSigningSecret(): string {
  return process.env.JWT_SECRET || "steam-cafe-dev-payment-secret";
}

export function isValidLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function validateCardDetails(input: CardDetailsInput): { cardLast4: string } {
  const digits = input.cardNumber.replace(/\D/g, "");
  if (!isValidLuhn(digits)) {
    throw new PaymentError("Please enter a valid card number.");
  }

  const expiryMatch = /^(\d{2})\/(\d{2,4})$/.exec(input.expiry.trim());
  if (!expiryMatch) {
    throw new PaymentError("Card expiry must be in MM/YY format.");
  }

  const month = Number(expiryMatch[1]);
  const rawYear = Number(expiryMatch[2]);
  const year = expiryMatch[2].length === 2 ? 2000 + rawYear : rawYear;
  if (month < 1 || month > 12) {
    throw new PaymentError("Card expiry month is invalid.");
  }

  const now = new Date();
  const expiryEnd = new Date(year, month, 0, 23, 59, 59);
  if (expiryEnd < now) {
    throw new PaymentError("This card has expired.");
  }

  const cvc = input.cvc.trim();
  if (!/^\d{3,4}$/.test(cvc)) {
    throw new PaymentError("Card CVC must be 3 or 4 digits.");
  }

  return { cardLast4: digits.slice(-4) };
}

function signSandboxToken(payload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("hex")
    .slice(0, 24);
}

/**
 * Creates a Stripe PaymentIntent when STRIPE_SECRET_KEY is configured,
 * or a signed sandbox PaymentIntent for local testing without Stripe keys.
 */
export async function createCardPaymentIntent(params: {
  userId: string;
  amount: number;
  card?: CardDetailsInput;
}): Promise<PaymentIntentResult> {
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new PaymentError("Payment amount must be greater than zero.");
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (stripeSecret) {
    const form = new URLSearchParams({
      amount: String(Math.round(params.amount * 100)),
      currency: "pkr",
      "metadata[userId]": params.userId,
      "automatic_payment_methods[enabled]": "true"
    });

    const response = await fetch("https://api.stripe.com/v1/payment_intents", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form.toString()
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      client_secret?: string;
      status?: string;
      error?: { message?: string };
    };

    if (!response.ok || !data.id || !data.client_secret) {
      throw new PaymentError(
        data.error?.message || "Failed to initialize Stripe payment intent.",
        502
      );
    }

    return {
      paymentIntentId: data.id,
      clientSecret: data.client_secret,
      mode: "stripe",
      amount: params.amount,
      currency: "pkr",
      status: data.status === "succeeded" ? "succeeded" : "requires_confirmation",
      cardLast4: params.card ? params.card.cardNumber.replace(/\D/g, "").slice(-4) : ""
    };
  }

  if (!params.card) {
    throw new PaymentError("Card details are required for card payment.");
  }

  const { cardLast4 } = validateCardDetails(params.card);
  const nonce = crypto.randomBytes(6).toString("hex");
  const roundedAmount = Math.round(params.amount);
  const rawPayload = `${params.userId}:${roundedAmount}:${cardLast4}:${nonce}`;
  const sig = signSandboxToken(rawPayload);
  const paymentIntentId = `pi_sandbox_${roundedAmount}_${cardLast4}_${nonce}_${sig}`;

  return {
    paymentIntentId,
    clientSecret: `cs_sandbox_${sig}`,
    mode: "sandbox",
    amount: roundedAmount,
    currency: "pkr",
    status: "succeeded",
    cardLast4
  };
}

/**
 * Verifies a paymentIntentId before creating a paid card order.
 * Prevents clients from forging paid status or tampering with totals.
 */
export async function verifyCardPaymentIntent(params: {
  paymentIntentId: string;
  userId: string;
  expectedAmount: number;
}): Promise<{ verified: boolean; status: "paid" | "unpaid"; cardLast4: string }> {
  const id = params.paymentIntentId.trim();
  if (!id) {
    throw new PaymentError("A valid paymentIntentId is required for card payments.");
  }

  if (id.startsWith("pi_sandbox_")) {
    const parts = id.split("_");
    // Format: pi_sandbox_<amount>_<last4>_<nonce>_<sig>
    if (parts.length !== 6) {
      throw new PaymentError("Invalid card payment token.");
    }
    const [, , amountStr, cardLast4, nonce, sig] = parts;
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount !== Math.round(params.expectedAmount)) {
      throw new PaymentError("Card payment amount does not match the order total.");
    }

    const expectedSig = signSandboxToken(`${params.userId}:${amount}:${cardLast4}:${nonce}`);
    if (sig !== expectedSig) {
      throw new PaymentError("Card payment signature verification failed.");
    }

    return { verified: true, status: "paid", cardLast4 };
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    throw new PaymentError("Stripe is not configured on this server.");
  }

  const response = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${stripeSecret}` }
  });

  const data = (await response.json().catch(() => ({}))) as {
    status?: string;
    amount?: number;
    metadata?: { userId?: string };
    charges?: { data?: Array<{ payment_method_details?: { card?: { last4?: string } } }> };
  };

  if (!response.ok) {
    throw new PaymentError("Unable to verify Stripe payment intent.");
  }

  if (data.metadata?.userId && data.metadata.userId !== params.userId) {
    throw new PaymentError("Payment intent does not belong to the authenticated user.", 403);
  }

  if (data.amount !== Math.round(params.expectedAmount * 100)) {
    throw new PaymentError("Stripe payment amount does not match the order total.");
  }

  const last4 = data.charges?.data?.[0]?.payment_method_details?.card?.last4 || "";
  return {
    verified: data.status === "succeeded",
    status: data.status === "succeeded" ? "paid" : "unpaid",
    cardLast4: last4
  };
}

/**
 * Verifies Stripe webhook signature header (`t=...,v1=...`).
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): boolean {
  if (!signatureHeader) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((entry) => {
      const [k, v] = entry.split("=");
      return [k?.trim(), v?.trim()];
    })
  );

  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) return false;

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

/**
 * Triggers a Stripe refund when applicable; sandbox orders refund cleanly locally.
 */
export async function refundPaymentIntent(paymentIntentId: string): Promise<boolean> {
  if (!paymentIntentId || paymentIntentId.startsWith("pi_sandbox_")) {
    return true;
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) return false;

  const response = await fetch("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecret}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ payment_intent: paymentIntentId }).toString()
  });

  return response.ok;
}
