import crypto from "crypto";

//DELIVERY SERVICE/WORKER
interface WebhookEvent {
  id: string;
  type: string;
  payload: unknown;
  secret: string;
  endpoint: string;
  attemptCount: number;
  status: "delivered" | "failed";
}

const timeDelays = [0, 1, 5, 30, 120];

//SIGNING WEBHOOK PAYLOADS
export const signPayload = (payload: string, secret: string): string => {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
};

export const deliveryService = async (event: WebhookEvent) => {
  const { payload, endpoint, id, secret } = event;
  const signature = signPayload(JSON.stringify(payload), secret);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Webhook-Signature": signature,
        "x-Webhook-ID": id,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      event.status = "delivered";
    } else {
      nextAttempt(event);
    }
  } catch (error) {
    console.error(
      `Error deliverying webhook event ${id} to endpoint ${endpoint}:`,
      error,
    );
  }
};

export const nextAttempt = (event: WebhookEvent) => {
  const nextAttemptCount = event.attemptCount++;
  if (nextAttemptCount >= 5) {
    event.status = "failed";
    return;
  }
  const delay = timeDelays[nextAttemptCount]! * 60000;
  Date.now() + delay;
};
