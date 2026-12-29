import { z } from 'zod';
import { GRN_STATUSES, INVOICE_STATUSES, MATCH_STATUSES, PAYMENT_MODES, PAYMENT_STATUSES, RETURN_STATUSES } from '../../../shared/types/receipts.js';
import { optionalDate, optionalText, pageFields, queryEnum, queryText, queryUuid, requiredDate } from '../../../shared/validation/fields.js';

const money = (label: string) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d{1,12}(\.\d{1,2})?$/.test(value), `${label}: enter an amount with up to 2 decimals.`);
const positiveMoney = (label: string) => money(label).refine((value) => Number(value) > 0, `${label} must be above 0.`);
const percent = z
  .string()
  .trim()
  .refine((value) => /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100, 'Enter a tax % between 0 and 100.');
/** Zero or more, up to 3 decimals. */
const quantity = (label: string) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d{1,10}(\.\d{1,3})?$/.test(value), `${label}: enter a quantity with up to 3 decimals.`);
const positiveQuantity = (label: string) => quantity(label).refine((value) => Number(value) > 0, `${label} must be above 0.`);

const remarksToReject = (value: { decision: string; remarks: string | null }) => value.decision === 'APPROVE' || value.remarks !== null;

// ---------- GRN ----------

export const grnSchema = z.object({
  poId: z.uuid(),
  receiptDate: requiredDate('Enter the date the material was received.'),
  deliveryNote: z.string().trim().min(1, 'Enter the supplier delivery note / challan number.').max(100),
  deliveryNoteDate: optionalDate,
  vehicleNo: optionalText(40),
  inspectionStatus: z.enum(['PENDING', 'PASSED', 'PARTIAL', 'FAILED']).default('PENDING'),
  remarks: optionalText(2000),
  lines: z
    .array(
      z.object({
        indentLineId: z.uuid(),
        challanQty: quantity('Delivery note quantity'),
        receivedQty: quantity('Received quantity'),
        acceptedQty: quantity('Accepted quantity'),
        rejectionReason: optionalText(500),
      }),
    )
    .min(1, 'Enter at least one line.')
    .max(200),
  submit: z.boolean().default(false),
});

export const grnUpdateSchema = grnSchema.omit({ poId: true });

export const grnDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'REJECT']), remarks: optionalText(2000) })
  .refine(remarksToReject, { message: 'Give a reason to reject.', path: ['remarks'] });

export const grnReturnSchema = z.object({
  returnStatus: z.enum(RETURN_STATUSES).refine((value) => value !== 'NONE', 'Choose a return status.'),
  remarks: z.string().trim().min(3, 'Add a note on the return or replacement.').max(2000),
});

export const grnListSchema = z.object({ q: queryText, status: queryEnum(GRN_STATUSES), projectId: queryUuid, poId: queryUuid, ...pageFields });

export const materialStatusSchema = z.object({ projectId: z.uuid() });

// ---------- invoices ----------

const invoiceBody = {
  invoiceNo: z.string().trim().min(1, 'Enter the supplier invoice number.').max(60),
  invoiceDate: requiredDate('Enter the invoice date.'),
  dueDate: optionalDate,
  vendorGstin: optionalText(20),
  freight: money('Freight').default('0'),
  otherCharges: money('Other charges').default('0'),
  remarks: optionalText(2000),
  lines: z
    .array(z.object({ grnLineId: z.uuid(), quantity: positiveQuantity('Billed quantity'), rate: positiveMoney('Rate'), taxPercent: percent }))
    .min(1, 'Bill at least one GRN line.')
    .max(200),
  submit: z.boolean().default(false),
};

export const invoiceSchema = z.object({ poId: z.uuid(), ...invoiceBody });
export const invoiceUpdateSchema = z.object(invoiceBody);

export const invoiceExceptionSchema = z
  .object({ decision: z.enum(['APPROVE', 'REJECT']), remarks: optionalText(2000) })
  .refine((value) => value.remarks !== null, { message: 'Remarks are required to approve or reject a match exception.', path: ['remarks'] });

export const invoiceVerifySchema = z.object({ accountCode: z.string().trim().min(1, 'Enter the account / cost code.').max(60), remarks: optionalText(2000) });

export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(2000) });

export const invoiceListSchema = z.object({
  q: queryText,
  status: queryEnum(INVOICE_STATUSES),
  matchStatus: queryEnum(MATCH_STATUSES),
  projectId: queryUuid,
  poId: queryUuid,
  vendorId: queryUuid,
  ...pageFields,
});

export const billableSchema = z.object({ poId: z.uuid() });

// ---------- payments ----------

export const paymentSchema = z.object({
  invoiceId: z.uuid(),
  amount: positiveMoney('Amount'),
  mode: z.enum(PAYMENT_MODES).default('NEFT'),
  plannedDate: requiredDate('Enter the planned payment date.'),
  bankAccount: optionalText(100),
  remarks: optionalText(2000),
});

export const paymentDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'REJECT']), remarks: optionalText(2000) })
  .refine(remarksToReject, { message: 'Give a reason to reject.', path: ['remarks'] });

export const paymentPaidSchema = z.object({
  paidDate: requiredDate('Enter the payment date.'),
  mode: z.enum(PAYMENT_MODES),
  reference: z.string().trim().min(2, 'Enter the UTR / cheque / transaction reference.').max(100),
  bankAccount: optionalText(100),
});

export const paymentListSchema = z.object({
  q: queryText,
  status: queryEnum(PAYMENT_STATUSES),
  projectId: queryUuid,
  vendorId: queryUuid,
  invoiceId: queryUuid,
  ...pageFields,
});

export type GrnInput = z.output<typeof grnSchema>;
export type GrnUpdateInput = z.output<typeof grnUpdateSchema>;
export type GrnDecisionInput = z.output<typeof grnDecisionSchema>;
export type GrnReturnInput = z.output<typeof grnReturnSchema>;
export type GrnListInput = z.output<typeof grnListSchema>;
export type InvoiceInput = z.output<typeof invoiceSchema>;
export type InvoiceUpdateInput = z.output<typeof invoiceUpdateSchema>;
export type InvoiceExceptionInput = z.output<typeof invoiceExceptionSchema>;
export type InvoiceVerifyInput = z.output<typeof invoiceVerifySchema>;
export type InvoiceListInput = z.output<typeof invoiceListSchema>;
export type PaymentInput = z.output<typeof paymentSchema>;
export type PaymentDecisionInput = z.output<typeof paymentDecisionSchema>;
export type PaymentPaidInput = z.output<typeof paymentPaidSchema>;
export type PaymentListInput = z.output<typeof paymentListSchema>;
