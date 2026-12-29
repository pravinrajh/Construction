import { randomUUID } from 'node:crypto';
import { accountingAdapter } from '../../../services/accounting-adapter/index.js';
import type { AccountingBatch, AccountingVendor, PostResult } from '../../../services/accounting-adapter/types.js';
import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { AccountingEntryRecord, AccountingSource } from '../../../shared/types/office.js';
import type { InvoiceRecord, PaymentRecord } from '../../../shared/types/receipts.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { sumMoney } from '../../../shared/utils/decimal.js';
import { loadPeople, personOf } from '../../../shared/utils/people.js';
import { loadAll } from '../../receipts/services/receipts-shared.js';

const LIMIT = 200;

async function adapterOf(store: DataStore, tenantId: string) {
  return accountingAdapter((await store.tenants.findById(tenantId))?.settings ?? {});
}

async function requireAdapter(store: DataStore, tenantId: string) {
  const adapter = await adapterOf(store, tenantId);
  if (!adapter) {
    throw new AppError(409, 'ACCOUNTING_OFF', 'Accounting export is switched off in Settings.');
  }
  return adapter;
}

const settled = (entry: AccountingEntryRecord) => entry.status !== 'FAILED';

/** Verified invoices, paid payments, and the vendors they need, that have not gone across yet. */
async function waitingFor(store: DataStore, tenantId: string, adapter: string) {
  const [entries, invoices, payments] = await Promise.all([
    store.office.accountingEntries.list(tenantId, { where: { adapter } }),
    loadAll((page, pageSize) => store.invoices.list(tenantId, { q: null, status: 'VERIFIED', matchStatus: null, projectId: null, poId: null, vendorId: null, page, pageSize })),
    loadAll((page, pageSize) => store.payments.list(tenantId, { q: null, status: 'PAID', projectId: null, vendorId: null, invoiceId: null, page, pageSize })),
  ]);
  const done = new Set(entries.filter(settled).map((entry) => `${entry.sourceType}:${entry.sourceId}`));
  const openInvoices = invoices.filter((item) => !done.has(`INVOICE:${item.id}`)).sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  const openPayments = payments.filter((item) => !done.has(`PAYMENT:${item.id}`)).sort((a, b) => (a.paidDate ?? '').localeCompare(b.paidDate ?? ''));
  const vendorIds = [...new Set([...openInvoices, ...openPayments].map((item) => item.vendorId))].filter((id) => !done.has(`VENDOR:${id}`));
  return { entries, invoices: openInvoices, payments: openPayments, vendorIds };
}

export async function accountingOverview(store: DataStore, tenantId: string, canExport: boolean) {
  const adapter = await adapterOf(store, tenantId);
  if (!adapter) {
    return { adapter: null, waiting: null, invoices: [], payments: [], batches: [], can: { export: false } };
  }
  const { entries, invoices, payments, vendorIds } = await waitingFor(store, tenantId, adapter.key);
  const vendors = new Map((await vendorsOf(store, tenantId, [...invoices, ...payments].map((item) => item.vendorId))).map((vendor) => [vendor.id, vendor.name]));
  const people = await loadPeople(store, entries.map((entry) => entry.exportedById));
  const failure = new Map(entries.filter((entry) => entry.status === 'FAILED').map((entry) => [entry.sourceId, entry.message]));
  const batches = new Map<string, AccountingEntryRecord[]>();
  for (const entry of entries) {
    batches.set(entry.batchId, [...(batches.get(entry.batchId) ?? []), entry]);
  }
  return {
    adapter: { key: adapter.key, label: adapter.label, canPost: adapter.canPost },
    waiting: { vendors: vendorIds.length, invoices: invoices.length, invoiceValue: sumMoney(invoices.map((item) => item.total)), payments: payments.length, paymentValue: sumMoney(payments.map((item) => item.amount)) },
    invoices: invoices.slice(0, LIMIT).map((item) => ({ id: item.id, code: item.code, reference: item.invoiceNo, vendor: vendors.get(item.vendorId) ?? '', date: item.invoiceDate, amount: item.total, error: failure.get(item.id) ?? null })),
    payments: payments.slice(0, LIMIT).map((item) => ({ id: item.id, invoiceId: item.invoiceId, code: item.code, reference: item.reference ?? '', vendor: vendors.get(item.vendorId) ?? '', date: item.paidDate ?? '', amount: item.amount, error: failure.get(item.id) ?? null })),
    batches: [...batches.values()]
      .map((items) => ({
        id: items[0]!.batchId,
        exportedAt: items[0]!.exportedAt.toISOString(),
        exportedBy: personOf(people, items[0]!.exportedById),
        vendors: items.filter((item) => item.sourceType === 'VENDOR').length,
        invoices: items.filter((item) => item.sourceType === 'INVOICE').length,
        payments: items.filter((item) => item.sourceType === 'PAYMENT').length,
        posted: items.some((item) => item.status !== 'EXPORTED'),
        failed: items.filter((item) => item.status === 'FAILED').length,
      }))
      .sort((a, b) => b.exportedAt.localeCompare(a.exportedAt))
      .slice(0, 50),
    can: { export: canExport },
  };
}

async function vendorsOf(store: DataStore, tenantId: string, ids: readonly string[]): Promise<AccountingVendor[]> {
  const vendors = await Promise.all([...new Set(ids)].map((id) => store.vendors.findById(tenantId, id)));
  return vendors.flatMap((vendor) => (vendor ? [{ id: vendor.id, code: vendor.code, name: vendor.legalName, gstin: vendor.gstin, state: vendor.state }] : []));
}

/** Turns our records into the neutral vouchers an adapter understands. */
async function buildBatch(store: DataStore, tenantId: string, id: string, vendorIds: readonly string[], invoices: readonly InvoiceRecord[], payments: readonly PaymentRecord[]): Promise<AccountingBatch> {
  const vendors = new Map((await vendorsOf(store, tenantId, [...vendorIds, ...[...invoices, ...payments].map((item) => item.vendorId)])).map((vendor) => [vendor.id, vendor]));
  const projects = new Map((await store.projects.findManyByIds(tenantId, [...new Set([...invoices, ...payments].map((item) => item.projectId))])).map((project) => [project.id, project]));
  const paidInvoices = new Map((await store.invoices.findManyByIds(tenantId, [...new Set(payments.map((item) => item.invoiceId))])).map((invoice) => [invoice.id, invoice]));
  const project = (projectId: string) => projects.get(projectId)?.code ?? '';
  return {
    id,
    vendors: vendorIds.flatMap((vendorId) => vendors.get(vendorId) ?? []),
    purchases: invoices.map((item) => ({
      id: item.id, code: item.code, invoiceNo: item.invoiceNo, date: item.invoiceDate, vendor: vendors.get(item.vendorId)!, subtotal: item.subtotal, tax: item.taxAmount, freight: item.freight,
      otherCharges: item.otherCharges, total: item.total, accountCode: item.accountCode, narration: `${item.code} · supplier invoice ${item.invoiceNo} · project ${project(item.projectId)}`,
    })),
    payments: payments.map((item) => ({
      id: item.id, code: item.code, date: item.paidDate!, vendor: vendors.get(item.vendorId)!, amount: item.amount, cash: item.mode === 'CASH', bank: item.bankAccount, reference: item.reference,
      invoiceNo: paidInvoices.get(item.invoiceId)?.invoiceNo ?? '', narration: `${item.code} · ${item.mode} ${item.reference ?? ''} · project ${project(item.projectId)}`,
    })),
  };
}

export type ExportInput = { mode: 'FILE' | 'POST'; upTo: string | null };

export async function exportVouchers(store: DataStore, tenantId: string, actorUserId: string, input: ExportInput, meta: RequestMeta) {
  const adapter = await requireAdapter(store, tenantId);
  if (input.mode === 'POST' && !adapter.canPost) {
    throw new AppError(409, 'NOT_CONNECTED', `No ${adapter.label} connection is configured on the server. Download the file instead.`);
  }
  const waiting = await waitingFor(store, tenantId, adapter.key);
  const until = (date: string | null) => input.upTo === null || (date !== null && date <= input.upTo);
  const invoices = waiting.invoices.filter((item) => until(item.invoiceDate)).slice(0, LIMIT);
  const payments = waiting.payments.filter((item) => until(item.paidDate)).slice(0, LIMIT);
  if (invoices.length === 0 && payments.length === 0) {
    throw new AppError(409, 'NOTHING_TO_EXPORT', 'There is nothing new to export.');
  }
  const needed = new Set([...invoices, ...payments].map((item) => item.vendorId));
  const batch = await buildBatch(store, tenantId, randomUUID(), waiting.vendorIds.filter((id) => needed.has(id)), invoices, payments);
  const results = new Map<string, PostResult>(input.mode === 'POST' ? (await adapter.post(batch)).map((result) => [result.id, result]) : []);
  const sources: { type: AccountingSource; id: string; code: string }[] = [
    ...batch.vendors.map((item) => ({ type: 'VENDOR' as const, id: item.id, code: item.code })),
    ...batch.purchases.map((item) => ({ type: 'INVOICE' as const, id: item.id, code: item.code })),
    ...batch.payments.map((item) => ({ type: 'PAYMENT' as const, id: item.id, code: item.code })),
  ];
  const failed = [...results.values()].filter((result) => !result.ok).length;
  await store.transaction(async (transaction) => {
    const earlier = new Map(waiting.entries.map((entry) => [`${entry.sourceType}:${entry.sourceId}`, entry]));
    for (const source of sources) {
      const result = results.get(source.id);
      const values = {
        batchId: batch.id, status: result ? (result.ok ? ('POSTED' as const) : ('FAILED' as const)) : ('EXPORTED' as const), message: result?.message ?? null, exportedById: actorUserId, exportedAt: new Date(),
      };
      const before = earlier.get(`${source.type}:${source.id}`);
      if (before) {
        await transaction.office.accountingEntries.update(tenantId, before.id, values);
      } else {
        await transaction.office.accountingEntries.insert({ tenantId, adapter: adapter.key, sourceType: source.type, sourceId: source.id, code: source.code, ...values });
      }
    }
    await transaction.audit.write({
      tenantId, actorUserId, action: 'accounting.exported', entityType: 'accounting', entityId: batch.id,
      metadata: { adapter: adapter.key, mode: input.mode, vendors: String(batch.vendors.length), invoices: String(invoices.length), payments: String(payments.length), failed: String(failed) }, meta,
    });
  });
  return { batchId: batch.id, failed, ...(await accountingOverview(store, tenantId, true)) };
}

/** The file of an earlier export, made again from the same records. */
export async function batchFile(store: DataStore, tenantId: string, batchId: string) {
  const adapter = await requireAdapter(store, tenantId);
  const entries = await store.office.accountingEntries.list(tenantId, { where: { batchId, adapter: adapter.key } });
  if (entries.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'That export was not found.');
  }
  const ids = (type: AccountingSource) => entries.filter((entry) => entry.sourceType === type).map((entry) => entry.sourceId);
  const invoices = await store.invoices.findManyByIds(tenantId, ids('INVOICE'));
  const payments = (await Promise.all(ids('PAYMENT').map((id) => store.payments.findById(tenantId, id)))).filter((item) => item !== null);
  const file = adapter.toFile(await buildBatch(store, tenantId, batchId, ids('VENDOR'), invoices, payments));
  return { fileName: file.fileName, mimeType: file.mimeType, bytes: file.content };
}
