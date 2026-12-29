import {
  LEAD_STATUS_LABELS,
  type LeadDuplicateWarning,
  type LeadFormInput,
  type LeadFormValues,
  type LeadStatus,
  type LeadView,
} from '@sipl/shared';
import { Modal, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppSelector } from '@/app/store/hooks';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useLeadAccess } from '@/modules/leads/access';
import { LeadForm } from '@/modules/leads/components/LeadForm';
import { todayIso } from '@/modules/leads/format';
import {
  checkLeadDuplicates,
  createLead,
  fetchLead,
  fetchLeadOwners,
  updateLead,
  updateLeadStatus,
  uploadLeadDocument,
} from '@/modules/leads/services/lead-api';
import type { LeadOwnerOption } from '@sipl/shared';

function blankForm(ownerUserId: string): LeadFormInput {
  return {
    title: '',
    source: 'REFERRAL',
    leadDate: todayIso(),
    ownerUserId,
    companyName: '',
    contactPerson: '',
    designation: '',
    email: '',
    mobile: '',
    alternateNumber: '',
    projectName: '',
    projectLocation: '',
    city: '',
    state: '',
    projectType: 'COMMERCIAL',
    interiorScope: '',
    mepScope: '',
    hvacScope: '',
    expectedValue: '',
    scopeDescription: '',
    expectedClosureDate: '',
    nextFollowUpDate: '',
    remarks: '',
  };
}

function formFromLead(lead: LeadView): LeadFormInput {
  return {
    title: lead.title,
    source: lead.source,
    leadDate: lead.leadDate,
    ownerUserId: lead.owner.id,
    companyName: lead.companyName,
    contactPerson: lead.contactPerson,
    designation: lead.designation ?? '',
    email: lead.email ?? '',
    mobile: lead.mobile ?? '',
    alternateNumber: lead.alternateNumber ?? '',
    projectName: lead.projectName,
    projectLocation: lead.projectLocation ?? '',
    city: lead.city ?? '',
    state: lead.state ?? '',
    projectType: lead.projectType,
    interiorScope: lead.interiorScope ?? '',
    mepScope: lead.mepScope ?? '',
    hvacScope: lead.hvacScope ?? '',
    expectedValue: lead.expectedValue ?? '',
    scopeDescription: lead.scopeDescription ?? '',
    expectedClosureDate: lead.expectedClosureDate ?? '',
    nextFollowUpDate: lead.nextFollowUpDate ?? '',
    remarks: lead.remarks ?? '',
  };
}

function confirmDuplicates(warnings: LeadDuplicateWarning[]): Promise<boolean> {
  if (warnings.length === 0) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    Modal.confirm({
      title: 'Possible duplicate leads',
      width: 560,
      content: (
        <div className="space-y-2">
          <p>A saved lead already matches this company, email, mobile number, or project. Nothing will be merged.</p>
          <ul className="list-disc pl-5">
            {warnings.map((warning) => (
              <li key={warning.id}>
                {warning.code} · {warning.companyName} · {warning.projectName}
                {warning.archived ? ' (archived)' : ''}
              </li>
            ))}
          </ul>
        </div>
      ),
      okText: 'Save anyway',
      cancelText: 'Go back',
      onOk: () => {
        resolve(true);
      },
      onCancel: () => {
        resolve(false);
      },
    });
  });
}

export function LeadFormPage() {
  const navigate = useNavigate();
  const params = useParams();
  const leadId = params.leadId;
  const userId = useAppSelector((state) => state.auth.user?.id ?? '');
  const access = useLeadAccess();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [defaults, setDefaults] = useState<LeadFormInput | null>(leadId ? null : blankForm(userId));
  const [status, setStatus] = useState<LeadStatus>('NEW');
  const [submitting, setSubmitting] = useState(false);
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchLeadOwners()
      .then(async (rows) => {
        if (!active) {
          return;
        }
        if (!leadId) {
          setOwners(rows);
          setDefaults(blankForm(userId));
          return;
        }
        const detail = await fetchLead(leadId);
        const ownerMissing = rows.some((owner) => owner.id === detail.lead.owner.id)
          ? rows
          : [...rows, detail.lead.owner];
        if (!active) {
          return;
        }
        setOwners(ownerMissing);
        setDefaults(formFromLead(detail.lead));
        setStatus(detail.lead.status);
        setArchived(Boolean(detail.lead.archivedAt));
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(readApiError(reason, 'Unable to open this lead.'));
        }
      });
    return () => {
      active = false;
    };
  }, [leadId, userId]);

  async function save(values: LeadFormValues, nextStatus: LeadStatus, files: File[]) {
    setSubmitting(true);
    setError(null);
    try {
      const warnings = await checkLeadDuplicates({
        companyName: values.companyName,
        email: values.email,
        mobile: values.mobile,
        projectName: values.projectName,
        ...(leadId ? { excludeLeadId: leadId } : {}),
      });
      const proceed = await confirmDuplicates(warnings);
      if (!proceed) {
        setSubmitting(false);
        return;
      }
      const saved = leadId ? await updateLead(leadId, values) : await createLead(values);
      if (leadId && access.status && nextStatus !== status) {
        await updateLeadStatus(leadId, nextStatus, null);
      }
      for (const file of files) {
        await uploadLeadDocument(saved.lead.id, file);
      }
      navigate(`/bd/leads/${saved.lead.id}`);
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save the lead.'));
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Typography.Title level={3} className="!mb-0">
          {leadId ? 'Edit lead' : 'Create lead'}
        </Typography.Title>
        <Typography.Text type="secondary">
          {leadId
            ? 'The lead code stays the same. Status changes are recorded in history.'
            : `New leads start as ${LEAD_STATUS_LABELS.NEW}. The lead code is generated when you save.`}
        </Typography.Text>
      </div>
      {archived ? (
        <Typography.Paragraph>This lead is archived and cannot be edited. Open the lead to review its history.</Typography.Paragraph>
      ) : defaults ? (
        <LeadForm
          mode={leadId ? 'edit' : 'create'}
          owners={owners}
          defaultValues={defaults}
          currentStatus={status}
          canChangeStatus={Boolean(leadId) && access.status}
          submitting={submitting}
          error={error}
          onSubmit={save}
        />
      ) : (
        <Typography.Text>{error ?? 'Loading lead...'}</Typography.Text>
      )}
    </div>
  );
}
