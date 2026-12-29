import { ArrowLeftOutlined, SaveOutlined, SendOutlined } from '@ant-design/icons';
import { INSPECTION_LABELS, INSPECTION_STATUSES, type GrnDetail, type InspectionStatus, type PoReceipts } from '@sipl/shared';
import { Alert, Button, Card, Form, Input, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { todayIso } from '@/modules/leads/format';
import { createGrn, fetchGrn, fetchPoReceipts, updateGrn } from '@/modules/receipts/services/receipts-api';

const QTY = /^\d{1,10}(\.\d{1,3})?$/;
const qty = (value: string) => Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const trim = (value: string) => String(Number(value));
type Row = { challanQty: string; receivedQty: string; acceptedQty: string; rejectionReason: string };
type Header = { receiptDate: string; deliveryNote: string; deliveryNoteDate?: string; vehicleNo?: string; inspectionStatus: InspectionStatus; remarks?: string };

/** Record a delivery against a released PO (new), or edit a draft GRN. */
export function GrnFormPage() {
  const navigate = useNavigate();
  const { grnId } = useParams();
  const [params] = useSearchParams();
  const [receipts, setReceipts] = useState<PoReceipts | null>(null);
  const [existing, setExisting] = useState<GrnDetail | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'draft' | 'submit' | null>(null);
  const [form] = Form.useForm<Header>();

  useEffect(() => {
    const load = async () => {
      const grn = grnId ? await fetchGrn(grnId) : null;
      const poId = grn?.po?.id ?? params.get('poId');
      if (!poId) throw new Error('Choose a purchase order to receive against.');
      const po = await fetchPoReceipts(poId);
      setExisting(grn);
      setReceipts(po);
      const entered = new Map((grn?.lines ?? []).map((line) => [line.indentLineId, line]));
      setRows(
        Object.fromEntries(
          po.lines.map((line) => {
            const mine = entered.get(line.indentLineId);
            return [
              line.indentLineId,
              mine
                ? { challanQty: trim(mine.challanQty), receivedQty: trim(mine.receivedQty), acceptedQty: trim(mine.acceptedQty), rejectionReason: mine.rejectionReason ?? '' }
                : { challanQty: '', receivedQty: '', acceptedQty: '', rejectionReason: '' },
            ];
          }),
        ),
      );
      form.setFieldsValue(
        grn
          ? {
              receiptDate: grn.grn.receiptDate,
              deliveryNote: grn.grn.deliveryNote,
              deliveryNoteDate: grn.grn.deliveryNoteDate ?? '',
              vehicleNo: grn.grn.vehicleNo ?? '',
              inspectionStatus: grn.grn.inspectionStatus,
              remarks: grn.grn.remarks ?? '',
            }
          : { receiptDate: todayIso(), inspectionStatus: 'PENDING' },
      );
    };
    load().catch((reason: unknown) => setError(readApiError(reason, reason instanceof Error ? reason.message : 'Unable to load the purchase order.')));
  }, [grnId, params, form]);

  if (error) return <Alert type="error" showIcon title={error} />;
  if (!receipts) return null;

  const set = (id: string, patch: Partial<Row>) =>
    setRows((current) => {
      const next = { ...current[id]!, ...patch };
      // Received follows the delivery note and accepted follows received until the user changes them.
      if (patch.challanQty !== undefined && current[id]!.receivedQty === current[id]!.challanQty) next.receivedQty = patch.challanQty;
      if ((patch.challanQty !== undefined || patch.receivedQty !== undefined) && current[id]!.acceptedQty === current[id]!.receivedQty) next.acceptedQty = next.receivedQty;
      return { ...current, [id]: next };
    });

  const save = (submit: boolean) => {
    void form.validateFields().then(async (values) => {
      const lines = receipts.lines
        .map((line) => ({ line, row: rows[line.indentLineId]! }))
        .filter(({ row }) => row.challanQty !== '' || row.receivedQty !== '');
      for (const { line, row } of lines) {
        const fields = [row.challanQty || '0', row.receivedQty || '0', row.acceptedQty || '0'];
        if (!fields.every((value) => QTY.test(value))) {
          void message.warning(`${line.description}: quantities must be numbers with up to 3 decimals.`);
          return;
        }
        if (Number(row.acceptedQty || 0) > Number(row.receivedQty || 0)) {
          void message.warning(`${line.description}: accepted cannot be more than received.`);
          return;
        }
        if (Number(row.receivedQty || 0) > Number(row.acceptedQty || 0) && !row.rejectionReason.trim()) {
          void message.warning(`${line.description}: give a reason for the rejected quantity.`);
          return;
        }
      }
      if (lines.length === 0) {
        void message.warning('Enter the quantity received for at least one line.');
        return;
      }
      const body = {
        receiptDate: values.receiptDate,
        deliveryNote: values.deliveryNote,
        deliveryNoteDate: values.deliveryNoteDate || null,
        vehicleNo: values.vehicleNo?.trim() || null,
        inspectionStatus: values.inspectionStatus,
        remarks: values.remarks?.trim() || null,
        lines: lines.map(({ line, row }) => ({
          indentLineId: line.indentLineId,
          challanQty: row.challanQty || '0',
          receivedQty: row.receivedQty || '0',
          acceptedQty: row.acceptedQty || '0',
          rejectionReason: row.rejectionReason.trim() || null,
        })),
        submit,
      };
      setSaving(submit ? 'submit' : 'draft');
      try {
        const result = existing ? await updateGrn(existing.grn.id, body) : await createGrn({ poId: receipts.po.id, ...body });
        void message.success(
          submit ? (result.grn.status === 'APPROVED' ? `${result.grn.code} accepted.` : `${result.grn.code} sent for discrepancy review.`) : `${result.grn.code} saved as draft.`,
        );
        navigate(`/stores/grns/${result.grn.id}`);
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save the GRN.'));
      } finally {
        setSaving(null);
      }
    });
  };

  const fillBalance = () =>
    receipts.lines.forEach((line) => {
      const left = trim(String(Math.max(0, Number(line.balanceQty) - Number(line.pendingQty))));
      if (Number(left) > 0) set(line.indentLineId, { challanQty: left, receivedQty: left, acceptedQty: left });
    });

  return (
    <div className="space-y-4">
      <PageTitle
        title={existing ? `Edit ${existing.grn.code}` : 'Record delivery'}
        subtitle={`Against ${receipts.po.displayCode}. Enter the delivery note quantity, what arrived, and what passed inspection.`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(existing ? `/stores/grns/${existing.grn.id}` : '/stores')}>
              Back
            </Button>
            <Button icon={<SaveOutlined />} loading={saving === 'draft'} onClick={() => save(false)}>
              Save draft
            </Button>
            <Button type="primary" icon={<SendOutlined />} loading={saving === 'submit'} onClick={() => save(true)}>
              Save and submit
            </Button>
          </>
        }
      />
      {receipts.po.status !== 'RELEASED' ? <Alert type="warning" showIcon title="This purchase order is not released (it may be under revision). You can save a draft but not submit." /> : null}
      <div className="detail-grid">
        <Card
          title="Quantities"
          extra={
            <Button size="small" onClick={fillBalance}>
              Fill all that is left
            </Button>
          }
        >
          <Table
            rowKey="indentLineId"
            size="small"
            pagination={false}
            dataSource={receipts.lines}
            className="pt-tight"
            scroll={{ x: 610 }}
            columns={[
              {
                title: 'Item',
                key: 'item',
                render: (_v, line) => (
                  <span className="client-text">
                    <strong>{line.description}</strong>
                    <span>
                      Ordered {qty(line.orderedQty)} · accepted so far {qty(line.acceptedQty)}
                      {Number(line.pendingQty) > 0 ? ` (+${qty(line.pendingQty)} in review)` : ''} · balance <strong>{qty(line.balanceQty)}</strong> {line.uom}
                    </span>
                  </span>
                ),
              },
              {
                title: 'Delivery note',
                key: 'challan',
                width: 100,
                render: (_v, line) => (
                  <Input size="small" inputMode="decimal" suffix={line.uom} value={rows[line.indentLineId]?.challanQty} onChange={(event) => set(line.indentLineId, { challanQty: event.target.value })} />
                ),
              },
              {
                title: 'Received',
                key: 'received',
                width: 80,
                render: (_v, line) => (
                  <Input size="small" inputMode="decimal" value={rows[line.indentLineId]?.receivedQty} onChange={(event) => set(line.indentLineId, { receivedQty: event.target.value })} />
                ),
              },
              {
                title: 'Accepted',
                key: 'accepted',
                width: 80,
                render: (_v, line) => (
                  <Input size="small" inputMode="decimal" value={rows[line.indentLineId]?.acceptedQty} onChange={(event) => set(line.indentLineId, { acceptedQty: event.target.value })} />
                ),
              },
              {
                title: 'Rejection reason',
                key: 'reason',
                width: 140,
                render: (_v, line) => {
                  const row = rows[line.indentLineId];
                  const rejected = row ? Number(row.receivedQty || 0) - Number(row.acceptedQty || 0) : 0;
                  return rejected > 0 ? (
                    <Input
                      size="small"
                      status={row?.rejectionReason.trim() ? '' : 'warning'}
                      placeholder={`${rejected.toLocaleString('en-IN')} rejected: why?`}
                      value={row?.rejectionReason}
                      onChange={(event) => set(line.indentLineId, { rejectionReason: event.target.value })}
                    />
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  );
                },
              },
            ]}
          />
          <p className="mt-2 text-xs text-slate-500">Leave a line blank if it was not in this delivery. Rejected = received − accepted.</p>
        </Card>
        <Card title="Delivery">
          <Form form={form} layout="vertical" requiredMark="optional">
            <Form.Item name="deliveryNote" label="Supplier delivery note / challan no." rules={[{ required: true, message: 'Enter the delivery note number.' }]}>
              <Input maxLength={100} />
            </Form.Item>
            <div className="grid grid-cols-2 gap-x-3">
              <Form.Item name="receiptDate" label="Received on" rules={[{ required: true }]}>
                <Input type="date" max={todayIso()} />
              </Form.Item>
              <Form.Item name="deliveryNoteDate" label="Delivery note date">
                <Input type="date" max={todayIso()} />
              </Form.Item>
            </div>
            <Form.Item name="vehicleNo" label="Vehicle no.">
              <Input maxLength={40} />
            </Form.Item>
            <Form.Item name="inspectionStatus" label="Inspection" extra="Required before submitting.">
              <Select options={INSPECTION_STATUSES.map((value) => ({ value, label: INSPECTION_LABELS[value] }))} />
            </Form.Item>
            <Form.Item name="remarks" label="Remarks">
              <Input.TextArea rows={3} maxLength={2000} />
            </Form.Item>
          </Form>
        </Card>
      </div>
    </div>
  );
}
