import { randomBytes } from 'node:crypto';
import type { RunResult } from '@qa/core';
import type { Ran } from './desk';

/**
 * What a run asked for over MCP leaves behind: the steps in words and what was seen, in a file of its own.
 * The answer to the assistant names it; the assistant reads only the part it needs. It holds no picture and no
 * copy of the page, and nothing in it can be changed over MCP.
 */
export interface StoredEvidence {
  id: string;
  at: number;
  testId: string;
  lines: string[];
  run: RunResult;
}

export const EVIDENCE_KEPT = 200;
export const isEvidenceId = (id: string): boolean => /^ev-[0-9a-z]{6,12}-[0-9a-f]{8}$/.test(id);
export const evidenceId = (at: number): string => `ev-${at.toString(36)}-${randomBytes(4).toString('hex')}`;

/** The run without its pictures and page copies: they are large, and an assistant asks for words. */
export function evidenceOf(ran: Ran, at: number): StoredEvidence {
  const attempts = ran.run.attempts.map((attempt) => ({ ...attempt, steps: attempt.steps.map((step) => ({ ...step, evidence: { takenAt: step.evidence.takenAt, url: step.evidence.url, title: step.evidence.title, visibleText: step.evidence.visibleText } })) }));
  return { id: evidenceId(at), at, testId: ran.test.id, lines: ran.lines, run: { ...ran.run, attempts } };
}
