// Pub/sub backing GET /api/apps/:appId/stream. One process, one event bus --
// fine for a hackathon server with a single instance.

import { EventEmitter } from 'node:events';
import type { Value } from '@vbe/ir';

export interface SubmissionPayload {
  id: number;
  channel: 'web' | 'phone' | 'kiosk';
  data: Record<string, Value>;
  createdAt: string;
}

const bus = new EventEmitter();

export function publishSubmission(appId: string, submission: SubmissionPayload): void {
  bus.emit(appId, submission);
}

export function subscribeSubmissions(appId: string, onSubmission: (s: SubmissionPayload) => void): () => void {
  bus.on(appId, onSubmission);
  return () => bus.off(appId, onSubmission);
}
