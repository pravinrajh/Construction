import type {
  OrderedLine,
  PoFields,
  PoLineDraft,
  PoLineRecord,
  PoListQuery,
  PoRevisionRecord,
  PoStateFields,
  PoStatus,
  PurchaseOrderRecord,
  RfqLineDraft,
  RfqLineRecord,
  RfqLineUse,
  RfqListQuery,
  RfqQuoteDraft,
  RfqQuoteRecord,
  RfqRecord,
  RfqStateFields,
  RfqStatus,
  RfqVendorFields,
  RfqVendorRecord,
} from './procurement.js';
import type {
  BilledLine,
  GrnFields,
  GrnLineDraft,
  GrnLineRecord,
  GrnListQuery,
  GrnRecord,
  GrnStateFields,
  GrnStatus,
  InvoiceFields,
  InvoiceLineDraft,
  InvoiceLineRecord,
  InvoiceListQuery,
  InvoiceRecord,
  InvoiceStateFields,
  InvoiceStatus,
  PaymentFields,
  PaymentListQuery,
  PaymentRecord,
  PaymentStateFields,
  PaymentStatus,
  ReceivedLine,
} from './receipts.js';
import type { HrStore } from './hr.js';
import type { OfficeStore } from './office.js';
import type {
  ApprovalStepRecord,
  CommittedLine,
  IndentFields,
  IndentLineDraft,
  IndentLineRecord,
  IndentListQuery,
  IndentRecord,
  IndentStateFields,
  IndentStatus,
} from './indents.js';
import type {
  BoqItemRecord,
  BoqLineDraft,
  BoqLineRecord,
  BoqVersionFields,
  BoqVersionRecord,
  CategoryRecord,
  MaterialFields,
  MaterialListQuery,
  MaterialRecord,
  VendorApprovalRecord,
  VendorDocumentRecord,
  VendorFields,
  VendorListQuery,
  VendorRecord,
  VendorStateFields,
} from './masters.js';
import type {
  MilestoneFields,
  MilestoneRecord,
  ProjectApprovalRecord,
  ProjectFields,
  ProjectInsert,
  ProjectListQuery,
  ProjectRecord,
  ProjectStateFields,
  ProjectStatus,
  RiskFields,
  RiskRecord,
  TeamMemberRecord,
} from './projects.js';
import type {
  FollowUpRecord,
  OpportunityFields,
  OpportunityListQuery,
  OpportunityRecord,
  OpportunityStage,
  QuotationContent,
  QuotationRecord,
  TenderFields,
  TenderListQuery,
  TenderRecord,
  TenderStatus,
} from './bd.js';
import type {
  AuditEntry,
  DuplicateKeys,
  LeadDocumentRecord,
  LeadDraft,
  LeadListQuery,
  LeadOwnerRow,
  LeadRecord,
  LeadSource,
  LeadStatus,
  LeadStatusEvent,
} from './leads.js';
import type {
  BillingInterval,
  CompanyMembership,
  InvitationRecord,
  InvitationStatus,
  MembershipStatus,
  MemberRecord,
  PlanRecord,
  PlanStatus,
  PlatformRole,
  PublicUser,
  RequestMeta,
  RoleRecord,
  SessionRecord,
  TenantRecord,
  TenantStatus,
  UserStatus,
  UserWithSecret,
} from './records.js';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  status: UserStatus;
  platformRole: PlatformRole;
};

export type TenantProfileInput = {
  name?: string;
  email?: string;
  phone?: string;
  address?: {
    line1?: string | undefined;
    line2?: string | undefined;
    city?: string | undefined;
    state?: string | undefined;
    postalCode?: string | undefined;
    country?: string | undefined;
  };
  registrationNumber?: string;
  settings?: Record<string, string>;
};

export type DataStore = {
  users: {
    findByEmail(email: string): Promise<UserWithSecret | null>;
    findById(id: string): Promise<UserWithSecret | null>;
    findManyByIds(ids: readonly string[]): Promise<PublicUser[]>;
    create(input: CreateUserInput): Promise<UserWithSecret>;
    updatePassword(id: string, passwordHash: string, activateInvited: boolean): Promise<void>;
    list(skip: number, take: number): Promise<{ users: PublicUser[]; total: number }>;
  };
  sessions: {
    create(input: {
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      activeTenantId: string | null;
      meta: RequestMeta;
    }): Promise<SessionRecord>;
    findById(id: string): Promise<SessionRecord | null>;
    findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
    revoke(id: string, revokedAt: Date): Promise<void>;
    revokeAllForUser(userId: string, revokedAt: Date): Promise<void>;
    markReplaced(id: string, replacedById: string, revokedAt: Date): Promise<void>;
    setActiveTenant(id: string, tenantId: string): Promise<void>;
  };
  resets: {
    invalidateActive(userId: string, usedAt: Date): Promise<void>;
    create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
    findValid(tokenHash: string, now: Date): Promise<{ id: string; userId: string } | null>;
    markUsed(id: string, usedAt: Date): Promise<void>;
  };
  tenants: {
    create(input: TenantProfileInput & { name: string; code: string; slug: string }): Promise<TenantRecord>;
    update(id: string, input: TenantProfileInput): Promise<TenantRecord | null>;
    findById(id: string): Promise<TenantRecord | null>;
    codeTaken(code: string): Promise<boolean>;
    slugTaken(slug: string): Promise<boolean>;
    list(skip: number, take: number): Promise<{ tenants: TenantRecord[]; total: number }>;
    setStatus(id: string, status: TenantStatus): Promise<TenantRecord | null>;
  };
  memberships: {
    create(input: {
      tenantId: string;
      userId: string;
      status: MembershipStatus;
      joinedAt: Date | null;
    }): Promise<{ id: string; status: MembershipStatus }>;
    findByUserAndTenant(
      userId: string,
      tenantId: string,
    ): Promise<{ id: string; status: MembershipStatus } | null>;
    updateStatus(id: string, status: MembershipStatus, joinedAt: Date | null): Promise<void>;
    listForUser(userId: string): Promise<CompanyMembership[]>;
    /** Everyone in the company who is not removed. */
    listForTenant(tenantId: string): Promise<MemberRecord[]>;
  };
  access: {
    createRole(input: { tenantId: string; code: string; name: string; isSystem: boolean }): Promise<{ id: string }>;
    createPermission(input: { tenantId: string; code: string; name: string }): Promise<{ id: string }>;
    linkRolePermission(input: { tenantId: string; roleId: string; permissionId: string }): Promise<void>;
    assignUserRole(input: { tenantId: string; tenantUserId: string; roleId: string }): Promise<void>;
    findRole(tenantId: string, code: string): Promise<{ id: string } | null>;
    listRoles(tenantId: string): Promise<RoleRecord[]>;
    updateRole(tenantId: string, roleId: string, input: { name: string; description: string | null }): Promise<void>;
    deleteRole(tenantId: string, roleId: string): Promise<void>;
    /** Replaces the role's permissions. Unknown codes are ignored. */
    setRolePermissions(tenantId: string, roleId: string, codes: readonly string[]): Promise<void>;
    /** Replaces the roles held by one membership. */
    setMemberRoles(tenantId: string, membershipId: string, roleIds: readonly string[]): Promise<void>;
    permissionsForMembership(
      tenantId: string,
      membershipId: string,
    ): Promise<{ roles: string[]; permissions: string[] }>;
  };
  invitations: {
    upsertPending(input: {
      tenantId: string;
      email: string;
      roleCode: string;
      tokenHash: string;
      invitedById: string;
      expiresAt: Date;
    }): Promise<InvitationRecord>;
    findByHash(tokenHash: string): Promise<InvitationRecord | null>;
    setStatus(id: string, status: InvitationStatus, respondedAt: Date): Promise<void>;
    listPending(tenantId: string): Promise<InvitationRecord[]>;
  };
  settings: {
    upsert(tenantId: string, settings: Record<string, string>): Promise<void>;
  };
  plans: {
    list(): Promise<PlanRecord[]>;
    findById(id: string): Promise<PlanRecord | null>;
    findByCode(code: string): Promise<PlanRecord | null>;
    create(input: {
      code: string;
      name: string;
      description: string | null;
      billingInterval: BillingInterval;
      priceAmount: string;
      currency: string;
    }): Promise<PlanRecord>;
    update(
      id: string,
      input: {
        name?: string;
        description?: string | null;
        billingInterval?: BillingInterval;
        priceAmount?: string;
        currency?: string;
        status?: PlanStatus;
      },
    ): Promise<PlanRecord | null>;
  };
  audit: {
    write(input: {
      tenantId: string | null;
      actorUserId: string | null;
      action: string;
      entityType: string;
      entityId: string | null;
      metadata?: Record<string, string>;
      meta: RequestMeta;
    }): Promise<void>;
    listForEntity(tenantId: string, entityType: string, entityId: string): Promise<AuditEntry[]>;
    /** Company-wide audit log, newest first. */
    list(
      tenantId: string,
      query: { entityType: string | null; actorUserId: string | null; from: Date | null; to: Date | null; page: number; pageSize: number },
    ): Promise<{ items: AuditEntry[]; total: number }>;
  };
  leads: {
    allocateNumber(tenantId: string, year: number): Promise<number>;
    insert(input: LeadDraft & { tenantId: string; code: string; status: LeadStatus; createdById: string; updatedById: string }): Promise<LeadRecord>;
    update(tenantId: string, id: string, input: LeadDraft & { updatedById: string }): Promise<LeadRecord | null>;
    findById(tenantId: string, id: string): Promise<LeadRecord | null>;
    list(tenantId: string, query: LeadListQuery): Promise<{ items: LeadRecord[]; total: number }>;
    summary(tenantId: string): Promise<{ total: number; fresh: number; active: number; qualified: number }>;
    breakdown(
      tenantId: string,
      today: string,
    ): Promise<{
      byStatus: Partial<Record<LeadStatus, number>>;
      bySource: Partial<Record<LeadSource, number>>;
      followUpsToday: number;
    }>;
    findDuplicates(tenantId: string, keys: DuplicateKeys, excludeId: string | null): Promise<LeadRecord[]>;
    setStatus(input: {
      tenantId: string;
      leadId: string;
      status: LeadStatus;
      remarks: string | null;
      changedById: string;
    }): Promise<LeadRecord | null>;
    archive(tenantId: string, id: string, archivedById: string): Promise<LeadRecord | null>;
    listStatusHistory(tenantId: string, leadId: string): Promise<LeadStatusEvent[]>;
    countDocuments(tenantId: string, leadId: string): Promise<number>;
    addDocument(input: Omit<LeadDocumentRecord, 'id' | 'createdAt'>): Promise<LeadDocumentRecord>;
    listDocuments(tenantId: string, leadId: string): Promise<LeadDocumentRecord[]>;
    findDocument(tenantId: string, leadId: string, documentId: string): Promise<LeadDocumentRecord | null>;
    listOwners(tenantId: string): Promise<LeadOwnerRow[]>;
    setNextFollowUp(tenantId: string, leadId: string, date: string | null, updatedById: string): Promise<void>;
    /** Open, unarchived leads whose next follow-up falls in the range, earliest first. */
    listFollowUpsDue(
      tenantId: string,
      range: { from: string | null; to: string | null; ownerUserId: string | null; limit: number },
    ): Promise<LeadRecord[]>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<LeadRecord[]>;
  };
  sequences: {
    /** Reserves the next number for a document kind in a company and year. */
    next(tenantId: string, kind: string, year: number): Promise<number>;
  };
  followUps: {
    insert(input: Omit<FollowUpRecord, 'id' | 'createdAt'>): Promise<FollowUpRecord>;
    listForLead(tenantId: string, leadId: string): Promise<FollowUpRecord[]>;
  };
  opportunities: {
    insert(
      input: OpportunityFields & { tenantId: string; leadId: string; code: string; createdById: string },
    ): Promise<OpportunityRecord>;
    update(tenantId: string, id: string, patch: Partial<OpportunityFields>): Promise<OpportunityRecord | null>;
    findById(tenantId: string, id: string): Promise<OpportunityRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<OpportunityRecord[]>;
    list(tenantId: string, query: OpportunityListQuery): Promise<{ items: OpportunityRecord[]; total: number }>;
    listForLead(tenantId: string, leadId: string): Promise<OpportunityRecord[]>;
    pipeline(
      tenantId: string,
    ): Promise<Array<{ stage: OpportunityStage; estimatedValue: string | null; probability: number }>>;
  };
  tenders: {
    insert(
      input: TenderFields & { tenantId: string; opportunityId: string; leadId: string; code: string; createdById: string },
    ): Promise<TenderRecord>;
    update(tenantId: string, id: string, patch: Partial<TenderFields>): Promise<TenderRecord | null>;
    findById(tenantId: string, id: string): Promise<TenderRecord | null>;
    list(tenantId: string, query: TenderListQuery): Promise<{ items: TenderRecord[]; total: number }>;
    listForOpportunity(tenantId: string, opportunityId: string): Promise<TenderRecord[]>;
    statusCounts(tenantId: string): Promise<Partial<Record<TenderStatus, number>>>;
  };
  quotations: {
    insert(
      input: QuotationContent & {
        tenantId: string;
        tenderId: string;
        versionNumber: number;
        isFinal: boolean;
        authorId: string;
      },
    ): Promise<QuotationRecord>;
    /** Replaces the content and lines of a draft. Returns null when the quotation is missing. */
    replaceDraft(tenantId: string, id: string, content: QuotationContent & { isFinal: boolean }): Promise<QuotationRecord | null>;
    markSubmitted(tenantId: string, id: string, submittedById: string, submittedAt: Date): Promise<QuotationRecord | null>;
    findById(tenantId: string, id: string): Promise<QuotationRecord | null>;
    listForTender(tenantId: string, tenderId: string): Promise<QuotationRecord[]>;
    /** Latest version of each tender, for registers. */
    latestForTenders(tenantId: string, tenderIds: readonly string[]): Promise<QuotationRecord[]>;
  };
  projects: {
    insert(input: ProjectInsert): Promise<ProjectRecord>;
    update(tenantId: string, id: string, patch: Partial<ProjectFields & ProjectStateFields>): Promise<ProjectRecord | null>;
    findById(tenantId: string, id: string): Promise<ProjectRecord | null>;
    findByTenderId(tenantId: string, tenderId: string): Promise<ProjectRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<ProjectRecord[]>;
    list(tenantId: string, query: ProjectListQuery): Promise<{ items: ProjectRecord[]; total: number }>;
    statusCounts(
      tenantId: string,
      visibleTo: { userId: string; today: string } | null,
    ): Promise<Partial<Record<ProjectStatus, { count: number; value: string }>>>;
  };
  projectTeam: {
    add(input: Omit<TeamMemberRecord, 'id' | 'createdAt' | 'endedAt' | 'endedById'>): Promise<TeamMemberRecord>;
    end(tenantId: string, id: string, input: { endedById: string; endedAt: Date; validTo: string }): Promise<TeamMemberRecord | null>;
    listForProject(tenantId: string, projectId: string): Promise<TeamMemberRecord[]>;
    listForProjects(tenantId: string, projectIds: readonly string[]): Promise<TeamMemberRecord[]>;
    /** Assignments that are not ended, for one user across projects. */
    listOpenForUser(tenantId: string, userId: string): Promise<TeamMemberRecord[]>;
  };
  projectApprovals: {
    add(input: Omit<ProjectApprovalRecord, 'id'>): Promise<ProjectApprovalRecord>;
    listForProject(tenantId: string, projectId: string): Promise<ProjectApprovalRecord[]>;
  };
  milestones: {
    insert(input: MilestoneFields & { tenantId: string; projectId: string }): Promise<MilestoneRecord>;
    update(tenantId: string, id: string, patch: Partial<MilestoneFields>): Promise<MilestoneRecord | null>;
    remove(tenantId: string, id: string): Promise<boolean>;
    findById(tenantId: string, id: string): Promise<MilestoneRecord | null>;
    listForProjects(tenantId: string, projectIds: readonly string[]): Promise<MilestoneRecord[]>;
  };
  risks: {
    insert(input: RiskFields & { tenantId: string; projectId: string; raisedById: string }): Promise<RiskRecord>;
    update(tenantId: string, id: string, patch: Partial<RiskFields>): Promise<RiskRecord | null>;
    findById(tenantId: string, id: string): Promise<RiskRecord | null>;
    listForProject(tenantId: string, projectId: string): Promise<RiskRecord[]>;
    openCounts(tenantId: string, projectIds: readonly string[]): Promise<Record<string, number>>;
  };
  materialCategories: {
    list(tenantId: string): Promise<CategoryRecord[]>;
    findByKey(tenantId: string, nameKey: string): Promise<CategoryRecord | null>;
    insert(input: Omit<CategoryRecord, 'id'>): Promise<CategoryRecord>;
  };
  materials: {
    insert(input: MaterialFields & { tenantId: string; code: string; createdById: string }): Promise<MaterialRecord>;
    update(tenantId: string, id: string, patch: Partial<MaterialFields>): Promise<MaterialRecord | null>;
    findById(tenantId: string, id: string): Promise<MaterialRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<MaterialRecord[]>;
    /** Exact duplicate: same normalized description, specification and unit. */
    findDuplicate(tenantId: string, key: { descriptionKey: string; specKey: string; uom: string }, excludeId: string | null): Promise<MaterialRecord | null>;
    findSimilar(tenantId: string, descriptionKey: string, excludeId: string | null): Promise<MaterialRecord[]>;
    list(tenantId: string, query: MaterialListQuery): Promise<{ items: MaterialRecord[]; total: number }>;
  };
  vendors: {
    insert(
      input: VendorFields & VendorStateFields & { tenantId: string; code: string; createdById: string; categoryIds: string[] },
    ): Promise<VendorRecord>;
    update(
      tenantId: string,
      id: string,
      patch: Partial<VendorFields & VendorStateFields> & { categoryIds?: string[] },
    ): Promise<VendorRecord | null>;
    findById(tenantId: string, id: string): Promise<VendorRecord | null>;
    findByGstin(tenantId: string, gstin: string, excludeId: string | null): Promise<VendorRecord | null>;
    findByPan(tenantId: string, pan: string, excludeId: string | null): Promise<VendorRecord[]>;
    list(tenantId: string, query: VendorListQuery): Promise<{ items: VendorRecord[]; total: number }>;
    statusCounts(tenantId: string): Promise<Record<string, number>>;
    addDocument(input: Omit<VendorDocumentRecord, 'id' | 'createdAt'>): Promise<VendorDocumentRecord>;
    removeDocument(tenantId: string, vendorId: string, documentId: string): Promise<boolean>;
    listDocuments(tenantId: string, vendorIds: readonly string[]): Promise<VendorDocumentRecord[]>;
    addApproval(input: Omit<VendorApprovalRecord, 'id' | 'createdAt'>): Promise<VendorApprovalRecord>;
    listApprovals(tenantId: string, vendorId: string): Promise<VendorApprovalRecord[]>;
  };
  boq: {
    listItems(tenantId: string, projectId: string): Promise<BoqItemRecord[]>;
    insertItem(input: Omit<BoqItemRecord, 'id' | 'itemNo'>): Promise<BoqItemRecord>;
    removeItem(tenantId: string, itemId: string): Promise<void>;
    listVersions(tenantId: string, projectId: string): Promise<BoqVersionRecord[]>;
    findVersion(tenantId: string, versionId: string): Promise<BoqVersionRecord | null>;
    insertVersion(
      input: Omit<BoqVersionRecord, 'id' | 'createdAt' | 'updatedAt'>,
      lines: readonly BoqLineDraft[],
    ): Promise<BoqVersionRecord>;
    updateVersion(tenantId: string, versionId: string, patch: Partial<BoqVersionFields>): Promise<BoqVersionRecord | null>;
    listLines(tenantId: string, versionIds: readonly string[]): Promise<BoqLineRecord[]>;
    upsertLine(tenantId: string, versionId: string, line: BoqLineDraft): Promise<BoqLineRecord>;
    removeLine(tenantId: string, versionId: string, itemId: string): Promise<void>;
  };
  indents: {
    insert(input: IndentFields & IndentStateFields & { tenantId: string; projectId: string; code: string; raisedById: string }): Promise<IndentRecord>;
    update(tenantId: string, id: string, patch: Partial<IndentFields & IndentStateFields>): Promise<IndentRecord | null>;
    findById(tenantId: string, id: string): Promise<IndentRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<IndentRecord[]>;
    list(tenantId: string, query: IndentListQuery): Promise<{ items: IndentRecord[]; total: number }>;
    statusCounts(tenantId: string, projectIds: readonly string[] | null): Promise<Partial<Record<IndentStatus, number>>>;
    replaceLines(tenantId: string, indentId: string, lines: readonly IndentLineDraft[]): Promise<void>;
    listLines(tenantId: string, indentIds: readonly string[]): Promise<IndentLineRecord[]>;
    /** Lines of the project's indents in the given statuses, optionally excluding one indent. */
    committedLines(
      tenantId: string,
      projectId: string,
      statuses: readonly IndentStatus[],
      excludeIndentId: string | null,
    ): Promise<CommittedLine[]>;
  };
  approvals: {
    insertMany(steps: ReadonlyArray<Omit<ApprovalStepRecord, 'id' | 'createdAt'>>): Promise<void>;
    listForEntity(tenantId: string, entityType: string, entityId: string): Promise<ApprovalStepRecord[]>;
    update(tenantId: string, id: string, patch: Partial<Pick<ApprovalStepRecord, 'status' | 'decidedById' | 'decidedAt' | 'remarks'>>): Promise<void>;
    listPending(tenantId: string, entityType: string): Promise<ApprovalStepRecord[]>;
  };
  rfqs: {
    insert(
      input: Omit<RfqRecord, 'id' | 'createdAt' | 'updatedAt'>,
      lines: readonly RfqLineDraft[],
      vendorIds: readonly string[],
    ): Promise<RfqRecord>;
    update(tenantId: string, id: string, patch: Partial<RfqStateFields>): Promise<RfqRecord | null>;
    findById(tenantId: string, id: string): Promise<RfqRecord | null>;
    list(tenantId: string, query: RfqListQuery): Promise<{ items: RfqRecord[]; total: number }>;
    statusCounts(tenantId: string): Promise<Partial<Record<RfqStatus, number>>>;
    listLines(tenantId: string, rfqId: string): Promise<RfqLineRecord[]>;
    updateLine(tenantId: string, lineId: string, patch: Pick<RfqLineRecord, 'awardedVendorId' | 'justification'>): Promise<void>;
    listVendors(tenantId: string, rfqId: string): Promise<RfqVendorRecord[]>;
    updateVendor(tenantId: string, id: string, patch: Partial<RfqVendorFields>): Promise<void>;
    listQuotes(tenantId: string, rfqId: string): Promise<RfqQuoteRecord[]>;
    replaceQuotes(tenantId: string, rfqVendorId: string, quotes: readonly RfqQuoteDraft[]): Promise<void>;
    /** RFQ lines that carry any of these indent lines. */
    linesForIndentLines(tenantId: string, indentLineIds: readonly string[]): Promise<RfqLineUse[]>;
  };
  purchaseOrders: {
    insert(
      input: PoFields & PoStateFields & { tenantId: string; projectId: string; rfqId: string | null; directReason: string | null; vendorId: string; code: string; createdById: string },
      lines: readonly PoLineDraft[],
    ): Promise<PurchaseOrderRecord>;
    update(tenantId: string, id: string, patch: Partial<PoFields & PoStateFields>): Promise<PurchaseOrderRecord | null>;
    replaceLines(tenantId: string, poId: string, lines: readonly PoLineDraft[]): Promise<void>;
    findById(tenantId: string, id: string): Promise<PurchaseOrderRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<PurchaseOrderRecord[]>;
    list(tenantId: string, query: PoListQuery): Promise<{ items: PurchaseOrderRecord[]; total: number }>;
    statusCounts(tenantId: string): Promise<Partial<Record<PoStatus, number>>>;
    listLines(tenantId: string, poIds: readonly string[]): Promise<PoLineRecord[]>;
    /** Quantities on purchase orders that are not cancelled, for these indent lines. */
    orderedLines(tenantId: string, indentLineIds: readonly string[]): Promise<OrderedLine[]>;
    addRevision(input: Omit<PoRevisionRecord, 'id' | 'createdAt'> & { tenantId: string }): Promise<void>;
    listRevisions(tenantId: string, poId: string): Promise<PoRevisionRecord[]>;
  };
  grns: {
    insert(
      input: GrnFields & GrnStateFields & { tenantId: string; projectId: string; poId: string; poRevision: number; vendorId: string; code: string; createdById: string },
      lines: readonly GrnLineDraft[],
    ): Promise<GrnRecord>;
    update(tenantId: string, id: string, patch: Partial<GrnFields & GrnStateFields>): Promise<GrnRecord | null>;
    replaceLines(tenantId: string, grnId: string, lines: readonly GrnLineDraft[]): Promise<void>;
    findById(tenantId: string, id: string): Promise<GrnRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<GrnRecord[]>;
    list(tenantId: string, query: GrnListQuery): Promise<{ items: GrnRecord[]; total: number }>;
    statusCounts(tenantId: string, projectIds: readonly string[] | null): Promise<Partial<Record<GrnStatus, number>>>;
    listForPos(tenantId: string, poIds: readonly string[]): Promise<GrnRecord[]>;
    listLines(tenantId: string, grnIds: readonly string[]): Promise<GrnLineRecord[]>;
    findLinesByIds(tenantId: string, lineIds: readonly string[]): Promise<GrnLineRecord[]>;
    /** Lines of GRNs that are not draft, rejected or cancelled, for these purchase orders. */
    receivedLines(tenantId: string, poIds: readonly string[]): Promise<ReceivedLine[]>;
  };
  invoices: {
    insert(
      input: InvoiceFields & InvoiceStateFields & { tenantId: string; projectId: string; poId: string; vendorId: string; code: string; createdById: string },
      lines: readonly InvoiceLineDraft[],
    ): Promise<InvoiceRecord>;
    update(tenantId: string, id: string, patch: Partial<InvoiceFields & InvoiceStateFields>): Promise<InvoiceRecord | null>;
    replaceLines(tenantId: string, invoiceId: string, lines: readonly InvoiceLineDraft[]): Promise<void>;
    findById(tenantId: string, id: string): Promise<InvoiceRecord | null>;
    findManyByIds(tenantId: string, ids: readonly string[]): Promise<InvoiceRecord[]>;
    findByVendorInvoiceNo(tenantId: string, vendorId: string, invoiceNo: string): Promise<InvoiceRecord | null>;
    list(tenantId: string, query: InvoiceListQuery): Promise<{ items: InvoiceRecord[]; total: number }>;
    statusCounts(tenantId: string): Promise<Partial<Record<InvoiceStatus, number>>>;
    listForPos(tenantId: string, poIds: readonly string[]): Promise<InvoiceRecord[]>;
    listLines(tenantId: string, invoiceIds: readonly string[]): Promise<InvoiceLineRecord[]>;
    /** Quantities billed on invoices that are not rejected or cancelled, for these GRNs. */
    billedLines(tenantId: string, grnIds: readonly string[]): Promise<BilledLine[]>;
  };
  payments: {
    insert(input: PaymentFields & PaymentStateFields & { tenantId: string; invoiceId: string; projectId: string; vendorId: string; code: string; createdById: string }): Promise<PaymentRecord>;
    update(tenantId: string, id: string, patch: Partial<PaymentFields & PaymentStateFields>): Promise<PaymentRecord | null>;
    findById(tenantId: string, id: string): Promise<PaymentRecord | null>;
    list(tenantId: string, query: PaymentListQuery): Promise<{ items: PaymentRecord[]; total: number }>;
    statusCounts(tenantId: string): Promise<Partial<Record<PaymentStatus, number>>>;
    listForInvoices(tenantId: string, invoiceIds: readonly string[]): Promise<PaymentRecord[]>;
  };
  /** Employees, sites, attendance and leave. */
  hr: HrStore;
  /** Payroll, notifications, documents, PO charges and accounting exports. */
  office: OfficeStore;
  transaction<T>(work: (store: DataStore) => Promise<T>): Promise<T>;
};
