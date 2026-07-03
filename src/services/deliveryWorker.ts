interface WebhookEvent {
  id: string;
  type: string;
  payload: unknown;
  endpoint: string;
  status: "delivered" | "failed";
}
export const deliveryService = async (event: WebhookEvent) => {
  const { payload } = event;
  try {
    const response = await fetch(event.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (response.ok) {
      event.status = "delivered";
    } else {
      event.status = "failed";
    }
  } catch (error) {
    console.error(
      `Error deliverying webhook event ${event.id} to endpoint ${event.endpoint}:`,
      error,
    );
  }
};
