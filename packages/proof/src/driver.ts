import type { Driver, DriverKind, Evidence, Step, StepObservation } from '@qa/core';
import { AT_START, type Fault } from './model';

/**
 * What a driver must be able to do to the page in its own test browser. Nothing here can send
 * anything: a press is swallowed before the app hears of it, or a page is covered.
 */
export interface FaultSite {
  /** From now until `heed`, the page does not hear of presses and typing, but shows that something stirred. */
  ignore(): Promise<void>;
  /** Ends `ignore`. True when at least one press or change was really swallowed. */
  heed(): Promise<boolean>;
  /** The page shows only an error message from now on, whatever the app draws. */
  failPage(): Promise<void>;
  /** Takes the error away again. */
  mendPage(): Promise<void>;
  /** Is the error still all there is to see? A page that loaded itself again has shaken it off. */
  pageFailed(): Promise<boolean>;
}

/** Runs a test with one fault in place. A new attempt starts from a clean page, and the fault is put there again. */
export class FaultDriver implements Driver {
  readonly kind: DriverKind;
  private attempts = 0;
  private took = 0;
  private covered = false;
  private lost = false;

  constructor(
    private readonly inner: Driver & FaultSite,
    private readonly fault: Fault,
  ) {
    this.kind = inner.kind;
  }

  /** Did the fault take hold in every attempt, and stay until its checks were asked? */
  get placed(): boolean {
    return this.attempts > 0 && this.took === this.attempts && !this.lost;
  }

  async reset(startPath: string): Promise<void> {
    this.attempts++;
    this.covered = false;
    await this.inner.reset(startPath);
    if (this.fault.stepId === AT_START) await this.cover();
  }

  private async cover(): Promise<void> {
    await this.inner.failPage();
    this.covered = true;
    this.took++;
  }

  async perform(step: Step): Promise<StepObservation> {
    if (step.id === this.fault.stepId) return this.broken(step);
    // Another page is opened after the checks of this fault: that one is well.
    if (step.kind === 'open' && this.covered) {
      this.covered = false;
      await this.inner.mendPage();
    }
    const seen = await this.inner.perform(step);
    if (this.covered && this.fault.checks.includes(step.id) && !(await this.inner.pageFailed())) this.lost = true;
    return seen;
  }

  private async broken(step: Step): Promise<StepObservation> {
    if (this.fault.kind === 'stayed') {
      this.took++;
      return { status: 'ok', note: { code: 'opened', params: { path: step.kind === 'open' ? step.path : '' } } };
    }
    if (this.fault.kind === 'error-page') {
      const seen = await this.inner.perform(step);
      if (seen.status === 'ok') await this.cover();
      return seen;
    }
    await this.inner.ignore();
    try {
      return await this.inner.perform(step);
    } finally {
      if (await this.inner.heed()) this.took++;
    }
  }

  capture(): Promise<Evidence> {
    return this.inner.capture();
  }

  protect(values: readonly string[]): void {
    this.inner.protect?.(values);
  }

  showed(evidence: Evidence, value: string): boolean {
    return this.inner.showed?.(evidence, value) ?? true;
  }
}
