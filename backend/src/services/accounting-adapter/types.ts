/**
 * The only shape the Accounts module knows about. An adapter turns these into what one
 * accounting system understands, so another system can be added without touching Accounts (BRD 9).
 */
export type AccountingVendor = { id: string; code: string; name: string; gstin: string | null; state: string | null };

export type PurchaseVoucher = {
  id: string;
  code: string;
  invoiceNo: string;
  date: string;
  vendor: AccountingVendor;
  subtotal: string;
  tax: string;
  freight: string;
  otherCharges: string;
  total: string;
  accountCode: string | null;
  narration: string;
};

export type PaymentVoucher = {
  id: string;
  code: string;
  date: string;
  vendor: AccountingVendor;
  amount: string;
  cash: boolean;
  bank: string | null;
  reference: string | null;
  /** Supplier invoice the payment settles. */
  invoiceNo: string;
  narration: string;
};

export type AccountingBatch = { id: string; vendors: AccountingVendor[]; purchases: PurchaseVoucher[]; payments: PaymentVoucher[] };
export type PostResult = { id: string; ok: boolean; message: string | null };

export type AccountingAdapter = {
  key: string;
  label: string;
  /** True when a server connection is configured; otherwise only files are made. */
  canPost: boolean;
  toFile(batch: AccountingBatch): { fileName: string; mimeType: string; content: string };
  post(batch: AccountingBatch): Promise<PostResult[]>;
};
