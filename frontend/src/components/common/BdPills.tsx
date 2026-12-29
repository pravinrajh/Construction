import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  EditOutlined,
  FileSearchOutlined,
  MessageOutlined,
  SendOutlined,
  ThunderboltOutlined,
  TrophyFilled,
} from '@ant-design/icons';
import {
  OPPORTUNITY_STAGE_LABELS,
  TENDER_STATUS_LABELS,
  WORK_PACKAGE_LABELS,
  type OpportunityStage,
  type QuotationStatus,
  type TenderStatus,
  type WorkPackage,
} from '@sipl/shared';
import type { ReactNode } from 'react';

type Tone = { color: string; bg: string; icon: ReactNode };

const STAGE_TONES: Record<OpportunityStage, Tone> = {
  QUALIFICATION: { color: '#1a56c4', bg: '#e6f0fd', icon: <FileSearchOutlined /> },
  NEEDS_ANALYSIS: { color: '#0e7c8c', bg: '#e0f6f8', icon: <ThunderboltOutlined /> },
  PROPOSAL: { color: '#7a3fd1', bg: '#f1e9fd', icon: <SendOutlined /> },
  NEGOTIATION: { color: '#c46a00', bg: '#fff1dc', icon: <MessageOutlined /> },
  WON: { color: '#1f8a36', bg: '#e3f6e5', icon: <TrophyFilled /> },
  LOST: { color: '#d1343a', bg: '#fde6e7', icon: <CloseCircleFilled /> },
};

const TENDER_TONES: Record<TenderStatus, Tone> = {
  DRAFT: { color: '#5f7485', bg: '#eef2f5', icon: <EditOutlined /> },
  SUBMITTED: { color: '#7a3fd1', bg: '#f1e9fd', icon: <SendOutlined /> },
  CLARIFICATION: { color: '#0e7c8c', bg: '#e0f6f8', icon: <MessageOutlined /> },
  NEGOTIATION: { color: '#c46a00', bg: '#fff1dc', icon: <MessageOutlined /> },
  WON: { color: '#1f8a36', bg: '#e3f6e5', icon: <TrophyFilled /> },
  LOST: { color: '#d1343a', bg: '#fde6e7', icon: <CloseCircleFilled /> },
};

const PACKAGE_TONES: Record<WorkPackage, { color: string; bg: string }> = {
  INTERIOR: { color: '#0d4f86', bg: '#e3edfb' },
  MEP: { color: '#0e7c8c', bg: '#e0f6f8' },
  HVAC: { color: '#c46a00', bg: '#fff0da' },
};

function Pill({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className="status-pill" style={{ color: tone.color, background: tone.bg }}>
      {tone.icon}
      {label}
    </span>
  );
}

export function StagePill({ stage }: { stage: OpportunityStage }) {
  return <Pill tone={STAGE_TONES[stage]} label={OPPORTUNITY_STAGE_LABELS[stage]} />;
}

export function TenderStatusPill({ status }: { status: TenderStatus }) {
  return <Pill tone={TENDER_TONES[status]} label={TENDER_STATUS_LABELS[status]} />;
}

export function QuotationStatusPill({ status }: { status: QuotationStatus }) {
  return status === 'SUBMITTED' ? (
    <Pill tone={{ color: '#1f8a36', bg: '#e3f6e5', icon: <CheckCircleFilled /> }} label="Submitted" />
  ) : (
    <Pill tone={{ color: '#c46a00', bg: '#fff1dc', icon: <ClockCircleOutlined /> }} label="Draft" />
  );
}

export function PackageTag({ value }: { value: WorkPackage }) {
  const tone = PACKAGE_TONES[value];
  return (
    <span className="package-tag" style={{ color: tone.color, background: tone.bg }}>
      {WORK_PACKAGE_LABELS[value]}
    </span>
  );
}

export function PageTitle({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="bd-page-head">
      <div className="bd-hero-text">
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
