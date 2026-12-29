import { z } from 'zod';
import { OPPORTUNITY_STAGES } from '../../../shared/types/bd.js';
import { optionalDate, optionalMoney, optionalText, optionalUuid, pageFields, queryEnum, queryText, queryUuid } from '../../../shared/validation/fields.js';

const probability = z.coerce.number().int().min(0).max(100);

const detailFields = {
  title: optionalText(200),
  estimatedValue: optionalMoney,
  probability: probability.default(25),
  expectedClosureDate: optionalDate,
  competition: optionalText(1000),
  notes: optionalText(5000),
  ownerUserId: optionalUuid,
};

export const opportunityCreateSchema = z.object({
  leadId: z.uuid(),
  ...detailFields,
});

export const opportunityUpdateSchema = z.object({
  ...detailFields,
  title: z.string().trim().min(2).max(200),
  ownerUserId: z.uuid(),
});

export const opportunityStageSchema = z
  .object({
    stage: z.enum(OPPORTUNITY_STAGES),
    lossReason: optionalText(500),
    closureNotes: optionalText(5000),
  })
  .refine((value) => value.stage !== 'LOST' || (value.lossReason !== null && value.closureNotes !== null), {
    message: 'A loss reason and closure notes are required.',
    path: ['lossReason'],
  });

export const opportunityListSchema = z.object({
  q: queryText,
  stage: queryEnum(OPPORTUNITY_STAGES),
  ownerUserId: queryUuid,
  leadId: queryUuid,
  ...pageFields,
});

export type OpportunityCreateInput = z.output<typeof opportunityCreateSchema>;
export type OpportunityUpdateInput = z.output<typeof opportunityUpdateSchema>;
export type OpportunityStageInput = z.output<typeof opportunityStageSchema>;
export type OpportunityListInput = z.output<typeof opportunityListSchema>;
