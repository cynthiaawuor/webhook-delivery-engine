import crypto from "crypto";
import { computeNextAttemptTime, isMaxAttemptExhausted } from "./retry.js";
import {
  getDestinationById,
  getEvent,
  incrementAttemptCount,
  markDelivered,
  markInProgress,
  moveToDeadLetter,
  recordAttempt,
  scheduleRetry,
} from "../db/sqlite.js";

/**
 * Makes exactly one delivery attempt for the given event, logs the outcome,
 * and decides what happens next: success stops all further retries;
 * failure either schedules the next attempt per the backoff schedule or,
 * once attempt 5 has failed, moves the event to the dead-letter queue.
 */

//SIGNING WEBHOOK PAYLOADS
export const signPayload = (payload: string, secret: string): string => {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
};

export const deliveryService = async (eventId: string) => {
  // const { payload, endpoint, id, secret } = event;

  const event = getEvent(eventId);
  if (!event) {
    // throw new Error(`Event with ID ${eventId} not found`);
    return;
  }
  const { id, payload, destinationId } = event;
  const destination = getDestinationById(destinationId);
  if (!destination) {
    throw new Error(`Destination with ID ${destinationId} not found`);
  }
  markInProgress(eventId);

  const signature = signPayload(JSON.stringify(payload), destination.secret);
  const attemptNumber = incrementAttemptCount(eventId);
  const timestamp = new Date().toISOString();
  try {
    const response = await fetch(destination.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Webhook-Signature": signature,
        "x-Webhook-ID": String(id),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      recordAttempt({
        eventId,
        attemptNumber,
        timestamp,
        outcome: "success",
        responseStatus: response.status,
        error: null,
      });
      markDelivered(eventId);
      return;
    }
    recordAttempt({
      eventId,
      attemptNumber,
      timestamp,
      outcome: "failure",
      responseStatus: response.status,
      error: "Failed delivery",
    });
    handleFailedDelivery(
      eventId,
      attemptNumber,
      response.status,
      "failed delivery",
    );
  } catch (error: any) {
    const message = error instanceof Error ? error.message : error;
    recordAttempt({
      eventId,
      attemptNumber,
      timestamp,
      outcome: "failure",
      responseStatus: null,
      error: message,
    });
    handleFailedDelivery(eventId, attemptNumber, 500, message);
  }
};

const handleFailedDelivery = (
  eventId: string,
  attemptNumber: number,
  responseStatus: number,
  error: string,
) => {
  if (isMaxAttemptExhausted(attemptNumber)) {
    moveToDeadLetter(eventId, responseStatus, error);
  } else {
    scheduleRetry(
      eventId,
      computeNextAttemptTime(attemptNumber),
      responseStatus,
      error,
    );
  }
};
