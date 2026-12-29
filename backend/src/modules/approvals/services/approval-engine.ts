import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { ApprovalStage, ApprovalStepRecord } from '../../../shared/types/indents.js';

/**
 * A small, document-agnostic approval engine.
 * A route is a list of stages built at submission time. Exactly one step is PENDING at a time;
 * later steps WAIT. Approving moves to the next step; sending back or rejecting closes the round.
 */

export type RouteStage = { stage: ApprovalStage; reason: string };

export type Decision = 'APPROVE' | 'SEND_BACK' | 'REJECT';
export type Outcome = 'NEXT' | 'APPROVED' | 'SENT_BACK' | 'REJECTED';

export async function startRoute(
  transaction: DataStore,
  input: { tenantId: string; entityType: string; entityId: string; round: number; stages: readonly RouteStage[] },
): Promise<void> {
  if (input.stages.length === 0) {
    throw new AppError(500, 'ROUTE_EMPTY', 'An approval route needs at least one stage.');
  }
  await transaction.approvals.insertMany(
    input.stages.map((item, index) => ({
      tenantId: input.tenantId,
      entityType: input.entityType,
      entityId: input.entityId,
      round: input.round,
      sequence: index + 1,
      stage: item.stage,
      status: index === 0 ? ('PENDING' as const) : ('WAITING' as const),
      reason: item.reason,
      decidedById: null,
      decidedAt: null,
      remarks: null,
    })),
  );
}

export function pendingStep(steps: readonly ApprovalStepRecord[], round: number): ApprovalStepRecord | undefined {
  return steps.find((step) => step.round === round && step.status === 'PENDING');
}

export async function decideStep(
  transaction: DataStore,
  input: {
    tenantId: string;
    steps: readonly ApprovalStepRecord[];
    step: ApprovalStepRecord;
    decision: Decision;
    actorUserId: string;
    remarks: string | null;
  },
): Promise<Outcome> {
  const now = new Date();
  const status = input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'SEND_BACK' ? 'SENT_BACK' : 'REJECTED';
  await transaction.approvals.update(input.tenantId, input.step.id, {
    status,
    decidedById: input.actorUserId,
    decidedAt: now,
    remarks: input.remarks,
  });
  const later = input.steps.filter((step) => step.round === input.step.round && step.sequence > input.step.sequence);
  if (input.decision === 'APPROVE') {
    const next = later.find((step) => step.status === 'WAITING');
    if (next) {
      await transaction.approvals.update(input.tenantId, next.id, { status: 'PENDING' });
      return 'NEXT';
    }
    return 'APPROVED';
  }
  for (const step of later) {
    await transaction.approvals.update(input.tenantId, step.id, { status: 'CANCELLED' });
  }
  return input.decision === 'SEND_BACK' ? 'SENT_BACK' : 'REJECTED';
}

/** Closes any open steps of a round, used when the document is cancelled. */
export async function cancelRoute(transaction: DataStore, tenantId: string, steps: readonly ApprovalStepRecord[], round: number): Promise<void> {
  for (const step of steps.filter((item) => item.round === round && (item.status === 'PENDING' || item.status === 'WAITING'))) {
    await transaction.approvals.update(tenantId, step.id, { status: 'CANCELLED' });
  }
}
