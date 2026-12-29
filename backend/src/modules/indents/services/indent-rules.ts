import type { DataStore } from '../../../shared/types/data-store.js';
import { INDENT_SETTINGS } from '../../../shared/types/indents.js';

export type IndentRules = {
  /** Variance (%) above which Director/MD approval is added. */
  threshold: number;
  /** LINE: excess over each BOQ line quantity. PROJECT: indented value over total BOQ value. */
  basis: 'LINE' | 'PROJECT';
  /** Overall material increase (%) treated as a major exception. */
  major: number;
  /** ALWAYS: Project Head approves every indent. EXCEPTION_ONLY: only flagged indents. */
  headApproval: 'ALWAYS' | 'EXCEPTION_ONLY';
  /** SEQUENTIAL: Director then MD. EITHER: one of them is enough. */
  managementOrder: 'SEQUENTIAL' | 'EITHER';
};

export const DEFAULT_RULES: IndentRules = {
  threshold: 5,
  basis: 'LINE',
  major: 30,
  headApproval: 'ALWAYS',
  managementOrder: 'SEQUENTIAL',
};

function number(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000 ? parsed : fallback;
}

/** Reads the company's indent rules. Missing or invalid settings fall back to the defaults. */
export async function loadIndentRules(store: DataStore, tenantId: string): Promise<IndentRules> {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const basis = settings[INDENT_SETTINGS.basis];
  const head = settings[INDENT_SETTINGS.headApproval];
  const order = settings[INDENT_SETTINGS.managementOrder];
  return {
    threshold: number(settings[INDENT_SETTINGS.threshold], DEFAULT_RULES.threshold),
    basis: basis === 'PROJECT' || basis === 'LINE' ? basis : DEFAULT_RULES.basis,
    major: number(settings[INDENT_SETTINGS.major], DEFAULT_RULES.major),
    headApproval: head === 'EXCEPTION_ONLY' || head === 'ALWAYS' ? head : DEFAULT_RULES.headApproval,
    managementOrder: order === 'EITHER' || order === 'SEQUENTIAL' ? order : DEFAULT_RULES.managementOrder,
  };
}

export function describeRules(rules: IndentRules): string {
  return `basis=${rules.basis};threshold=${rules.threshold};major=${rules.major};ph=${rules.headApproval};mgmt=${rules.managementOrder}`;
}

export function parseRules(snapshot: string | null): IndentRules {
  if (!snapshot) {
    return DEFAULT_RULES;
  }
  const values = Object.fromEntries(snapshot.split(';').map((pair) => pair.split('=') as [string, string]));
  return {
    basis: values.basis === 'PROJECT' ? 'PROJECT' : 'LINE',
    threshold: Number(values.threshold ?? DEFAULT_RULES.threshold),
    major: Number(values.major ?? DEFAULT_RULES.major),
    headApproval: values.ph === 'EXCEPTION_ONLY' ? 'EXCEPTION_ONLY' : 'ALWAYS',
    managementOrder: values.mgmt === 'EITHER' ? 'EITHER' : 'SEQUENTIAL',
  };
}
