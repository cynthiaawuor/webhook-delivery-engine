interface WebhookEvent {
  id: string;
  type: string;
  payload: unknown;
  endpoint: string;
  attemptCount: number;
  status: "delivered" | "failed";
}

const timeDelays = [0, 1, 5, 30, 120];

export const deliveryService = async (event: WebhookEvent) => {
  const { payload, endpoint, id } = event;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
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
  const attemptTime = Date.now() + delay;
  return Math.floor(attemptTime / 1000);
};
