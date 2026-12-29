import type { LeadSource, LeadStatus, ProjectType } from './catalog.js';

export type LeadPerson = {
  id: string;
  name: string;
  email: string;
};

export type LeadDuplicateWarning = {
  id: string;
  code: string;
  companyName: string;
  projectName: string;
  email: string | null;
  mobile: string | null;
  status: LeadStatus;
  archived: boolean;
  matchedOn: Array<'companyName' | 'email' | 'mobile' | 'projectName'>;
};

export type LeadDocumentView = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: LeadPerson;
};

export type LeadView = {
  id: string;
  code: string;
  title: string;
  source: LeadSource;
  leadDate: string;
  owner: LeadPerson;
  status: LeadStatus;
  companyName: string;
  contactPerson: string;
  designation: string | null;
  email: string | null;
  mobile: string | null;
  alternateNumber: string | null;
  projectName: string;
  projectLocation: string | null;
  city: string | null;
  state: string | null;
  projectType: ProjectType;
  interiorScope: string | null;
  mepScope: string | null;
  hvacScope: string | null;
  expectedValue: string | null;
  scopeDescription: string | null;
  expectedClosureDate: string | null;
  nextFollowUpDate: string | null;
  remarks: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: LeadPerson;
  updatedBy: LeadPerson;
};

export type LeadListItem = {
  id: string;
  code: string;
  companyName: string;
  contactPerson: string;
  leadDate: string;
  projectName: string;
  location: string | null;
  source: LeadSource;
  owner: LeadPerson;
  expectedValue: string | null;
  status: LeadStatus;
  nextFollowUpDate: string | null;
  archivedAt: string | null;
};

export type LeadListResult = {
  leads: LeadListItem[];
  page: number;
  pageSize: number;
  total: number;
};

export type LeadSummary = {
  total: number;
  new: number;
  active: number;
  qualified: number;
  won: number;
  lost: number;
  byStatus: Partial<Record<LeadStatus, number>>;
  bySource: Partial<Record<LeadSource, number>>;
  followUpsToday: number;
};

export type LeadStatusEventView = {
  id: string;
  fromStatus: LeadStatus | null;
  toStatus: LeadStatus;
  remarks: string | null;
  changedAt: string;
  changedBy: LeadPerson;
};

export type LeadActivityView = {
  id: string;
  action: string;
  summary: string;
  createdAt: string;
  actor: LeadPerson | null;
};

export type LeadHistory = {
  statusHistory: LeadStatusEventView[];
  activity: LeadActivityView[];
};

export type LeadOwnerOption = {
  id: string;
  name: string;
  email: string;
};
