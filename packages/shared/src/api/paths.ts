export const API_PREFIX = '/api/v1';

export const authPaths = {
  register: `${API_PREFIX}/auth/register`,
  login: `${API_PREFIX}/auth/login`,
  refresh: `${API_PREFIX}/auth/refresh`,
  logout: `${API_PREFIX}/auth/logout`,
  me: `${API_PREFIX}/auth/me`,
  forgotPassword: `${API_PREFIX}/auth/forgot-password`,
  resetPassword: `${API_PREFIX}/auth/reset-password`,
} as const;

export const tenantPaths = {
  collection: `${API_PREFIX}/tenants`,
  myCompanies: `${API_PREFIX}/tenants/my-companies`,
  switch: `${API_PREFIX}/tenants/switch`,
  byId: (id: string) => `${API_PREFIX}/tenants/${id}`,
  invitations: (tenantId: string) => `${API_PREFIX}/tenants/${tenantId}/invitations`,
} as const;

export const invitationPaths = {
  byToken: (token: string) => `${API_PREFIX}/invitations/${token}`,
  accept: `${API_PREFIX}/invitations/accept`,
  reject: `${API_PREFIX}/invitations/reject`,
} as const;

export const saasAdminPaths = {
  tenants: `${API_PREFIX}/saas-admin/tenants`,
  tenantStatus: (id: string) => `${API_PREFIX}/saas-admin/tenants/${id}/status`,
  users: `${API_PREFIX}/saas-admin/users`,
  plans: `${API_PREFIX}/saas-admin/subscription-plans`,
  plan: (id: string) => `${API_PREFIX}/saas-admin/subscription-plans/${id}`,
} as const;

export const leadPaths = {
  collection: `${API_PREFIX}/leads`,
  summary: `${API_PREFIX}/leads/summary`,
  duplicateCheck: `${API_PREFIX}/leads/duplicate-check`,
  owners: `${API_PREFIX}/leads/owners`,
  byId: (id: string) => `${API_PREFIX}/leads/${id}`,
  status: (id: string) => `${API_PREFIX}/leads/${id}/status`,
  archive: (id: string) => `${API_PREFIX}/leads/${id}/archive`,
  history: (id: string) => `${API_PREFIX}/leads/${id}/history`,
  documents: (id: string) => `${API_PREFIX}/leads/${id}/documents`,
  document: (leadId: string, documentId: string) => `${API_PREFIX}/leads/${leadId}/documents/${documentId}`,
} as const;

export const followUpPaths = {
  queue: `${API_PREFIX}/follow-ups`,
  forLead: (leadId: string) => `${API_PREFIX}/leads/${leadId}/follow-ups`,
} as const;

export const opportunityPaths = {
  collection: `${API_PREFIX}/opportunities`,
  summary: `${API_PREFIX}/opportunities/summary`,
  byId: (id: string) => `${API_PREFIX}/opportunities/${id}`,
  stage: (id: string) => `${API_PREFIX}/opportunities/${id}/stage`,
} as const;

export const tenderPaths = {
  collection: `${API_PREFIX}/tenders`,
  summary: `${API_PREFIX}/tenders/summary`,
  byId: (id: string) => `${API_PREFIX}/tenders/${id}`,
  outcome: (id: string) => `${API_PREFIX}/tenders/${id}/outcome`,
  quotations: (id: string) => `${API_PREFIX}/tenders/${id}/quotations`,
  quotation: (id: string, quotationId: string) => `${API_PREFIX}/tenders/${id}/quotations/${quotationId}`,
  submitQuotation: (id: string, quotationId: string) => `${API_PREFIX}/tenders/${id}/quotations/${quotationId}/submit`,
} as const;

export const projectPaths = {
  collection: `${API_PREFIX}/projects`,
  summary: `${API_PREFIX}/projects/summary`,
  approvals: `${API_PREFIX}/projects/approvals`,
  people: `${API_PREFIX}/projects/people`,
  byTender: (tenderId: string) => `${API_PREFIX}/projects/by-tender/${tenderId}`,
  byId: (id: string) => `${API_PREFIX}/projects/${id}`,
  team: (id: string) => `${API_PREFIX}/projects/${id}/team`,
  endMember: (id: string, memberId: string) => `${API_PREFIX}/projects/${id}/team/${memberId}/end`,
  submit: (id: string) => `${API_PREFIX}/projects/${id}/submit`,
  decision: (id: string) => `${API_PREFIX}/projects/${id}/decision`,
  status: (id: string) => `${API_PREFIX}/projects/${id}/status`,
  milestones: (id: string) => `${API_PREFIX}/projects/${id}/milestones`,
  milestone: (id: string, milestoneId: string) => `${API_PREFIX}/projects/${id}/milestones/${milestoneId}`,
  milestoneProgress: (id: string, milestoneId: string) => `${API_PREFIX}/projects/${id}/milestones/${milestoneId}/progress`,
  risks: (id: string) => `${API_PREFIX}/projects/${id}/risks`,
  risk: (id: string, riskId: string) => `${API_PREFIX}/projects/${id}/risks/${riskId}`,
} as const;

export const materialPaths = {
  collection: `${API_PREFIX}/materials`,
  categories: `${API_PREFIX}/materials/categories`,
  byId: (id: string) => `${API_PREFIX}/materials/${id}`,
} as const;

export const vendorPaths = {
  collection: `${API_PREFIX}/vendors`,
  summary: `${API_PREFIX}/vendors/summary`,
  byId: (id: string) => `${API_PREFIX}/vendors/${id}`,
  submit: (id: string) => `${API_PREFIX}/vendors/${id}/submit`,
  decision: (id: string) => `${API_PREFIX}/vendors/${id}/decision`,
  block: (id: string) => `${API_PREFIX}/vendors/${id}/block`,
  unblock: (id: string) => `${API_PREFIX}/vendors/${id}/unblock`,
  documents: (id: string) => `${API_PREFIX}/vendors/${id}/documents`,
  document: (id: string, documentId: string) => `${API_PREFIX}/vendors/${id}/documents/${documentId}`,
} as const;

export const boqPaths = {
  overview: (projectId: string) => `${API_PREFIX}/projects/${projectId}/boq`,
  sourceLines: (projectId: string) => `${API_PREFIX}/projects/${projectId}/boq/source-lines`,
  versions: (projectId: string) => `${API_PREFIX}/projects/${projectId}/boq/versions`,
  version: (projectId: string, versionId: string) => `${API_PREFIX}/projects/${projectId}/boq/versions/${versionId}`,
  lines: (projectId: string, versionId: string) => `${API_PREFIX}/projects/${projectId}/boq/versions/${versionId}/lines`,
  line: (projectId: string, versionId: string, itemId: string) =>
    `${API_PREFIX}/projects/${projectId}/boq/versions/${versionId}/lines/${itemId}`,
  submit: (projectId: string, versionId: string) => `${API_PREFIX}/projects/${projectId}/boq/versions/${versionId}/submit`,
  decision: (projectId: string, versionId: string) => `${API_PREFIX}/projects/${projectId}/boq/versions/${versionId}/decision`,
} as const;

export const indentPaths = {
  collection: `${API_PREFIX}/indents`,
  summary: `${API_PREFIX}/indents/summary`,
  approvals: `${API_PREFIX}/indents/approvals`,
  options: `${API_PREFIX}/indents/options`,
  byId: (id: string) => `${API_PREFIX}/indents/${id}`,
  submit: (id: string) => `${API_PREFIX}/indents/${id}/submit`,
  decision: (id: string) => `${API_PREFIX}/indents/${id}/decision`,
  cancel: (id: string) => `${API_PREFIX}/indents/${id}/cancel`,
} as const;

const P = `${API_PREFIX}/procurement`;
export const procurementPaths = {
  summary: `${P}/summary`,
  review: `${P}/review`,
  reviewIndent: (id: string) => `${P}/review/${id}`,
  openLines: `${P}/open-lines`,
  rfqs: `${P}/rfqs`,
  rfq: (id: string) => `${P}/rfqs/${id}`,
  rfqQuote: (id: string, rowId: string) => `${P}/rfqs/${id}/vendors/${rowId}/quote`,
  rfqAward: (id: string) => `${P}/rfqs/${id}/award`,
  rfqCancel: (id: string) => `${P}/rfqs/${id}/cancel`,
  pos: `${P}/purchase-orders`,
  poTemplates: `${P}/po-templates`,
  poTemplate: (id: string) => `${P}/po-templates/${id}`,
  poApprovals: `${P}/purchase-orders/approvals`,
  po: (id: string) => `${P}/purchase-orders/${id}`,
  poAction: (id: string, action: 'submit' | 'decision' | 'release' | 'revise' | 'cancel') => `${P}/purchase-orders/${id}/${action}`,
} as const;

const ST = `${API_PREFIX}/stores`;
export const storesPaths = {
  summary: `${ST}/summary`,
  expected: `${ST}/expected-deliveries`,
  poTracker: `${ST}/po-tracker`,
  materialStatus: `${ST}/material-status`,
  poReceipts: (id: string) => `${ST}/purchase-orders/${id}`,
  grns: `${ST}/grns`,
  grn: (id: string) => `${ST}/grns/${id}`,
  grnAction: (id: string, action: 'submit' | 'decision' | 'return' | 'cancel') => `${ST}/grns/${id}/${action}`,
} as const;

const AC = `${API_PREFIX}/accounts`;
export const accountsPaths = {
  summary: `${AC}/summary`,
  projectCosts: `${AC}/project-costs`,
  billable: `${AC}/billable`,
  pendingInvoices: `${AC}/pending-invoices`,
  invoices: `${AC}/invoices`,
  invoice: (id: string) => `${AC}/invoices/${id}`,
  invoiceAction: (id: string, action: 'submit' | 'exception' | 'hold' | 'release-hold' | 'verify' | 'reject' | 'cancel') => `${AC}/invoices/${id}/${action}`,
  payments: `${AC}/payments`,
  paymentAction: (id: string, action: 'decision' | 'paid' | 'cancel') => `${AC}/payments/${id}/${action}`,
} as const;

const HR = `${API_PREFIX}/hr`;
export const hrPaths = {
  me: `${HR}/me`,
  myAttendance: `${HR}/me/attendance`,
  punch: `${HR}/me/punch`,
  myRegularisations: `${HR}/me/regularisations`,
  cancelMyRegularisation: (id: string) => `${HR}/me/regularisations/${id}/cancel`,
  myLeave: `${HR}/me/leave-requests`,
  mySiteRequests: `${HR}/me/site-requests`,
  summary: `${HR}/summary`,
  masters: `${HR}/masters`,
  master: (id: string) => `${HR}/masters/${id}`,
  sites: `${HR}/sites`,
  site: (id: string) => `${HR}/sites/${id}`,
  holidays: `${HR}/holidays`,
  holiday: (id: string) => `${HR}/holidays/${id}`,
  leaveTypes: `${HR}/leave-types`,
  leaveType: (id: string) => `${HR}/leave-types/${id}`,
  rules: `${HR}/rules`,
  employees: `${HR}/employees`,
  linkableUsers: `${HR}/linkable-users`,
  employee: (id: string) => `${HR}/employees/${id}`,
  employeeAction: (id: string, action: 'change' | 'separate' | 'rejoin' | 'allocations' | 'attendance') => `${HR}/employees/${id}/${action}`,
  assignments: `${HR}/assignments`,
  endAssignment: (id: string) => `${HR}/assignments/${id}/end`,
  siteRequests: `${HR}/site-requests`,
  siteRequestDecision: (id: string) => `${HR}/site-requests/${id}/decision`,
  attendance: `${HR}/attendance`,
  exceptions: `${HR}/exceptions`,
  punchDecision: (id: string) => `${HR}/punches/${id}/decision`,
  regularisationDecision: (id: string) => `${HR}/regularisations/${id}/decision`,
  leaveRequests: `${HR}/leave-requests`,
  leaveAction: (id: string, action: 'decision' | 'cancel') => `${HR}/leave-requests/${id}/${action}`,
} as const;

export const reportPaths = {
  catalog: `${API_PREFIX}/reports`,
  report: (key: string) => `${API_PREFIX}/reports/${key}`,
} as const;

const PAY = `${API_PREFIX}/payroll`;
export const payrollPaths = {
  mine: `${PAY}/my-payslips`,
  payslip: (id: string) => `${PAY}/payslips/${id}`,
  adjustments: (id: string) => `${PAY}/payslips/${id}/adjustments`,
  components: `${PAY}/components`,
  component: (id: string) => `${PAY}/components/${id}`,
  salaries: `${PAY}/salaries`,
  salary: (employeeId: string) => `${PAY}/salaries/${employeeId}`,
  runs: `${PAY}/runs`,
  run: (id: string) => `${PAY}/runs/${id}`,
  runAction: (id: string, action: 'recalculate' | 'submit' | 'decision') => `${PAY}/runs/${id}/${action}`,
} as const;

const NOTES = `${API_PREFIX}/notifications`;
export const notificationPaths = { inbox: NOTES, read: (id: string) => `${NOTES}/${id}/read`, readAll: `${NOTES}/read-all`, settings: `${NOTES}/settings` } as const;

const DOCS = `${API_PREFIX}/documents`;
export const documentPaths = { list: (entity: string, entityId: string) => `${DOCS}/${entity}/${entityId}`, file: (id: string) => `${DOCS}/file/${id}` } as const;

export const dashboardPaths = { overview: `${API_PREFIX}/dashboard`, section: (key: string) => `${API_PREFIX}/dashboard/${key}` } as const;

const LEDGER = `${API_PREFIX}/accounting`;
export const accountingPaths = { overview: LEDGER, exports: `${LEDGER}/exports`, file: (id: string) => `${LEDGER}/exports/${id}/file` } as const;

const SETTINGS = `${API_PREFIX}/settings`;
export const settingsPaths = {
  rules: `${SETTINGS}/rules`,
  roles: `${SETTINGS}/roles`,
  role: (id: string) => `${SETTINGS}/roles/${id}`,
  members: `${SETTINGS}/members`,
  memberRoles: (id: string) => `${SETTINGS}/members/${id}/roles`,
  memberStatus: (id: string) => `${SETTINGS}/members/${id}/status`,
  audit: `${SETTINGS}/audit`,
} as const;

export const REFRESH_COOKIE = 'sipl_refresh';
