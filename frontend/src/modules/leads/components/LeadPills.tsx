import {
  CloseCircleFilled,
  CloseOutlined,
  InboxOutlined,
  MessageOutlined,
  PauseCircleOutlined,
  PhoneOutlined,
  StarFilled,
  ThunderboltOutlined,
  TrophyFilled,
  UserAddOutlined,
} from '@ant-design/icons';
import { LEAD_STATUS_LABELS, type LeadStatus } from '@sipl/shared';
import type { ReactNode } from 'react';

const STATUS_STYLE: Record<LeadStatus, { color: string; bg: string; icon: ReactNode }> = {
  NEW: { color: '#1a56c4', bg: '#e6f0fd', icon: <StarFilled /> },
  ASSIGNED: { color: '#0e7c8c', bg: '#e0f6f8', icon: <UserAddOutlined /> },
  CONTACTED: { color: '#7a3fd1', bg: '#f1e9fd', icon: <PhoneOutlined /> },
  QUALIFIED: { color: '#1f7ad0', bg: '#e4f1fc', icon: <ThunderboltOutlined /> },
  UNQUALIFIED: { color: '#5f7485', bg: '#eef2f5', icon: <CloseOutlined /> },
  ON_HOLD: { color: '#c46a00', bg: '#fff1dc', icon: <PauseCircleOutlined /> },
  CONVERTED: { color: '#8e3fb8', bg: '#f6e8fc', icon: <MessageOutlined /> },
  WON: { color: '#1f8a36', bg: '#e3f6e5', icon: <TrophyFilled /> },
  LOST: { color: '#d1343a', bg: '#fde6e7', icon: <CloseCircleFilled /> },
};

const AVATAR_TONES = [
  { color: '#1a56c4', bg: '#e3edfb' },
  { color: '#7a3fd1', bg: '#efe6fc' },
  { color: '#1f8a36', bg: '#e3f4e4' },
  { color: '#8e3fb8', bg: '#f4e6fb' },
  { color: '#c46a00', bg: '#fff0da' },
];

export function initialsOf(value: string): string {
  const parts = value.split(/\s+/).filter((part) => /[a-z0-9]/i.test(part));
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase() || '?';
}

export function toneOf(value: string) {
  let hash = 0;
  for (const char of value) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0]!;
}

export function LeadStatusPill({ status, archived }: { status: LeadStatus; archived: boolean }) {
  const style = STATUS_STYLE[status];
  return (
    <span className="flex flex-wrap gap-1">
      <span className="status-pill" style={{ color: style.color, background: style.bg }}>
        {style.icon}
        {LEAD_STATUS_LABELS[status]}
      </span>
      {archived ? (
        <span className="status-pill" style={{ color: '#5f7485', background: '#eef2f5' }}>
          <InboxOutlined />
          Archived
        </span>
      ) : null}
    </span>
  );
}
