interface WebhookEvent {
  id: string;
  type: string;
  payload: unknown;
  endpoint: string;
  attempts: number;
  status: "delivered" | "failed";
}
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

const timeDelays = [0, 1, 5, 30, 120];
export const nextAttempt = (event: WebhookEvent) => {
  event.attempts += 1;
  if (event.attempts >= 5) {
    event.status = "failed";
    return;
  }
  const delay = timeDelays[event.attempts - 1]! * 1000;
  return Date.now() + delay;
};
