export interface Destination {
  id: string;
  url: string;
  secret: string;
}

export interface WebhookEvent {
  id: string;
  type: string;
  payload: unknown;
  destinationId: string;
  createdAt: string;
}

export type DeliveryStatus =
  | "pending"
  | "in_progress"
  | "delivered"
  | "dead_letter";

export interface DeliveryRecord {
  eventId: string;
  destinationId: string;
  status: DeliveryStatus;
  attemptCount: number;
  nextAttemptAt: string;
  lastError: string | null;
  lastResponseStatus: number | null;
}

export interface DeliveryAttempt {
  eventId: string;
  attemptNumber: number;
  timestamp: string;
  outcome: AttemptOutcome;
  responseStatus: number | null;
  error: string | null;
}

export type AttemptOutcome = "success" | "failure";
