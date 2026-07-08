import { DatabaseSync } from "node:sqlite";
import type {
  DeliveryAttempt,
  DeliveryRecord,
  DeliveryStatus,
  Destination,
  WebhookEvent,
} from "../types/types.js";

const db = new DatabaseSync(process.env.DB_PATH || "./webhooks.db");
/*
multiple processes read and write at the same time.
*/
db.exec("PRAGMA journal_mode = WAL");
db.exec(
  `
  CREATE TABLE IF NOT EXISTS destinations (
     id TEXT PRIMARY KEY,
     url TEXT NOT NULL,
     secret TEXT NOT NULL
    );
  
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    destination_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS deliveries (
    event_id TEXT NOT NULL,
    destination_id TEXT NOT NULL,
    PRIMARY KEY (event_id, destination_id)
    status TEXT NOT NULL DEFAULT 'pending',
    FOREIGN KEY (event_id) REFERENCE events(id) ON DELETE CASCADE,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    next_attempt_at DATETIME,
    last_error TEXT,
    last_response_status INTEGER,
    );

    CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL,
    attempt_number INTEGER NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    outcome TEXT NOT NULL,
    response_status INTEGER,
    error TEXT
    );
    `,
);

export const saveDestination = (destination: Destination) => {
  db.prepare(
    `INSERT INTO destinations (id, url, secret) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET url=excluded.url, secret=excluded.secret`,
  ).run(destination.id, destination.url, destination.secret);
};
export const getDestinationById = (id: string): Destination | undefined => {
  return db.prepare(`SELECT * FROM destinations WHERE id = ?`).get(id) as
    | Destination
    | undefined;
};

export const insertEventAndDelivery = (event: WebhookEvent) => {
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO events (id, type, payload, destination_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      event.id,
      event.type,
      JSON.stringify(event.payload),
      event.destinationId,
      event.createdAt,
    );

    db.prepare(
      `INSERT INTO deliveries (event_id, destination_id, status, attempt_count, next_attempt_at)
       VALUES (?, ?, 'pending', 0, ?)`,
    ).run(event.id, event.destinationId, new Date().toISOString());

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
};

export const getEvent = (id: string) => {
  const event = db.prepare(`SELECT * FROM events WHERE id = ?`).get(id);
  if (!event) return undefined;
  return {
    id: event.id,
    type: event.type,
    payload: JSON.parse(event.payload as string),
    destinationId: event.destination_id,
    createdAt: event.created_at,
  };
};

const toDeliveryRecord = (r: {
  event_id: string;
  destination_id: string;
  status: DeliveryStatus;
  attempt_count: number;
  next_attempt_at: string;
  last_error: string | null;
  last_response_status: number | null;
}): DeliveryRecord => {
  return {
    eventId: r.event_id,
    destinationId: r.destination_id,
    status: r.status,
    attemptCount: r.attempt_count,
    nextAttemptAt: r.next_attempt_at,
    lastError: r.last_error,
    lastResponseStatus: r.last_response_status,
  };
};

export function getDelivery(eventId: string): DeliveryRecord | undefined {
  const row = db
    .prepare(`SELECT * FROM deliveries WHERE event_id = ?`)
    .get(eventId) as Parameters<typeof toDeliveryRecord>[0] | undefined;
  return row ? toDeliveryRecord(row) : undefined;
}

/** Deliveries that are due right now: pending and next_attempt_at has passed. */
export function getDueDeliveries(now: Date = new Date()): DeliveryRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM deliveries WHERE status = 'pending' AND next_attempt_at <= ?`,
    )
    .all(now.toISOString()) as Array<Parameters<typeof toDeliveryRecord>[0]>;
  return rows.map(toDeliveryRecord);
}

export function getDeadLetters(): DeliveryRecord[] {
  const rows = db
    .prepare(`SELECT * FROM deliveries WHERE status = 'dead_letter'`)
    .all() as Array<Parameters<typeof toDeliveryRecord>[0]>;
  return rows.map(toDeliveryRecord);
}

/** Bumps attempt_count and returns the new count. */
export function incrementAttemptCount(eventId: string): number {
  db.prepare(
    `UPDATE deliveries SET attempt_count = attempt_count + 1 WHERE event_id = ?`,
  ).run(eventId);
  const row = db
    .prepare(`SELECT attempt_count FROM deliveries WHERE event_id = ?`)
    .get(eventId) as { attempt_count: number };
  return row.attempt_count;
}

export function markInProgress(eventId: string): void {
  db.prepare(
    `UPDATE deliveries SET status = 'in_progress' WHERE event_id = ?`,
  ).run(eventId);
}

export function markDelivered(eventId: string): void {
  db.prepare(
    `UPDATE deliveries SET status = 'delivered' WHERE event_id = ?`,
  ).run(eventId);
}

export function scheduleRetry(
  eventId: string,
  nextAttemptAt: string,
  lastResponseStatus: number | null,
  lastError: string | null,
): void {
  db.prepare(
    `UPDATE deliveries
     SET status = 'pending', next_attempt_at = ?, last_response_status = ?, last_error = ?
     WHERE event_id = ?`,
  ).run(nextAttemptAt, lastResponseStatus, lastError, eventId);
}

export function moveToDeadLetter(
  eventId: string,
  lastResponseStatus: number | null,
  lastError: string | null,
): void {
  db.prepare(
    `UPDATE deliveries
     SET status = 'dead_letter', last_response_status = ?, last_error = ?
     WHERE event_id = ?`,
  ).run(lastResponseStatus, lastError, eventId);
}

/** Re-queues a dead-lettered (or otherwise failed) event for one immediate
 *  re-attempt, without touching its id or its recorded attempt history. */
export function replayDelivery(eventId: string): boolean {
  const result = db
    .prepare(
      `UPDATE deliveries SET status = 'pending', next_attempt_at = ? WHERE event_id = ?`,
    )
    .run(new Date().toISOString(), eventId);
  return result.changes > 0;
}

// ---- attempt log --------------------------------------------------------

export function recordAttempt(attempt: DeliveryAttempt): void {
  db.prepare(
    `INSERT INTO attempts (event_id, attempt_number, timestamp, outcome, response_status, error)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    attempt.eventId,
    attempt.attemptNumber,
    attempt.timestamp,
    attempt.outcome,
    attempt.responseStatus,
    attempt.error,
  );
}

export function getAttempts(eventId: string): DeliveryAttempt[] {
  const rows = db
    .prepare(
      `SELECT * FROM attempts WHERE event_id = ? ORDER BY attempt_number`,
    )
    .all(eventId) as Array<{
    event_id: string;
    attempt_number: number;
    timestamp: string;
    outcome: "success" | "failure";
    response_status: number | null;
    error: string | null;
  }>;
  return rows.map((r) => ({
    eventId: r.event_id,
    attemptNumber: r.attempt_number,
    timestamp: r.timestamp,
    outcome: r.outcome,
    responseStatus: r.response_status,
    error: r.error,
  }));
}
