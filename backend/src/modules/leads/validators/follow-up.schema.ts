import { z } from 'zod';
import { FOLLOW_UP_METHODS } from '../../../shared/types/bd.js';
import { optionalDate, optionalText, optionalUuid, queryUuid } from '../../../shared/validation/fields.js';

export const followUpBodySchema = z
  .object({
    followUpAt: z.iso.datetime({ offset: true, message: 'Enter the date and time of the follow-up.' }),
    method: z.enum(FOLLOW_UP_METHODS),
    summary: z.string().trim().min(3, 'Write a short discussion summary.').max(5000),
    nextAction: optionalText(500),
    nextFollowUpDate: optionalDate,
    opportunityId: optionalUuid,
    ownerUserId: optionalUuid,
  })
  .refine((value) => value.nextFollowUpDate === null || value.nextFollowUpDate >= value.followUpAt.slice(0, 10), {
    message: 'The next follow-up cannot be before this follow-up.',
    path: ['nextFollowUpDate'],
  });

export const followUpQueueSchema = z.object({
  scope: z.enum(['all', 'overdue', 'today', 'upcoming']).default('all'),
  ownerUserId: queryUuid,
});

export type FollowUpBody = z.output<typeof followUpBodySchema>;
export type FollowUpQueueInput = z.output<typeof followUpQueueSchema>;
