# Development progress

## Lead Management — 1 December 2026

Business Development now has a working Lead Management module on the web app and the API. Opportunity, follow-up, tender, WIN/LOSS, client management, and reports are menu labels only. They do not open a screen.

### What was added

- Sidebar group **Business Development**. Lead Management opens `/bd/leads`. The other seven items are disabled and marked Planned.
- Lead list with total, new, active, and qualified counts, search, status, source, owner, date range, sort, and server pagination.
- Create, edit, and detail screens. Detail shows the lead, owner, status history, activity, documents, and duplicate warnings.
- API under the existing `/api/v1` router: create, list, summary, duplicate check, owners, read, update, status, archive, history, and documents.
- Tables `leads`, `lead_sequences`, `lead_status_histories`, and `lead_documents`.
- Permissions `leads.read`, `leads.create`, `leads.update`, `leads.status`, and `leads.archive`. New companies give these to Company Admin only. The migration also grants them to existing Company Admin roles. Member is unchanged.
- Archive keeps the row and the lead code. It does not delete anything.

### Decisions

- The prospect company is stored on the lead. There is no client table yet.
- Lead codes look like `SIPL-LEAD-2026-0001`. The number is per company and per year, reserved with one atomic MySQL statement: `INSERT ... ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1)`. The code is never edited.
- A matching company, email, mobile number, or project name returns a warning. The new lead is still saved. Records are not merged.
- Active leads are Assigned, Contacted, Qualified, and On Hold. Won, Lost, Converted, and Unqualified are not counted as active.
- Interior, MEP, and HVAC scope are text, not yes/no flags.
- A new lead always starts as New. Status changes use a separate permission and are written to history.
- Documents are stored under `backend/storage/leads`, which is gitignored. The database stores the file name and path only.

### Verification

Backend typecheck passed. Frontend typecheck passed. Shared package typecheck passed.

`npm test` in `backend`: 22 tests passed, including the existing authentication suite and the new lead suite. The lead suite covers creation, unique codes under concurrent create, duplicate warnings, edit without changing the code, search, filter, pagination, status history, audit activity, a rejected outside owner, company isolation, a member without permission, document upload, and archive.

The migration file is `backend/prisma/migrations/20261201173000_lead_management/migration.sql`. It only creates tables and inserts missing permissions. It was not applied. MySQL at `localhost:3306` rejected user `sipl` (`P1000`). Do not reset the database. After the credentials are corrected, run:

```bash
cd backend
npx prisma migrate deploy --config prisma7.config.ts
```

Then sign out and sign in once so the web session reloads the new Company Admin permissions.

### Not in this task

Mobile screens, opportunity, follow-up records, tender, WIN/LOSS analysis, and BD reports.

## Business Development Phase 1: Lead to WIN/LOSS — 2 December 2026

Built from the BRD sections 6.1–6.3 and the approval matrix rows for follow-ups and quotation outcome.

### What was added

- **Follow-ups.** Each lead keeps a follow-up log: date and time, method, discussion summary, next action, next follow-up date, owner, and an optional opportunity. Logging one sets the lead's next follow-up date. The first follow-up on a New or Assigned lead moves it to Contacted. `/bd/follow-ups` is the reminder queue: overdue, due today, and the next 7 days, filterable by owner. Closed, unqualified and archived leads are left out.
- **Opportunities.** Only a Qualified lead converts. The opportunity gets its own code (`SIPL-OPP-2026-0001`) and keeps the Lead Code. The lead moves to Converted. One lead can have several opportunities. Fields: stage, estimated value, probability, weighted value, expected closure, competition, notes, owner.
- **Tenders.** Created from an open opportunity (`SIPL-TND-2026-0001`), with Interior, MEP and HVAC package flags, client reference, received and due dates, validity, taxes, exclusions, clarifications and negotiation notes. Creating the first tender moves the opportunity to Proposal. Setting the tender to Negotiation moves the opportunity to Negotiation.
- **Quotation versions.** Q1, Q2, … then Final. Each version has line items per package (description, UOM, quantity, rate, assumptions), a tax %, package totals, a subtotal, tax and total. The server computes every amount with exact decimal arithmetic. Only one draft exists at a time. A new version copies the previous lines and needs a change summary. Submitted versions are locked. Once Final is submitted, no further versions are allowed. The tender page shows the change from the previous version and a revision table with package totals for every version.
- **WIN / LOSS.** Recorded on the tender. WIN needs a submitted Final quotation. LOSS needs a loss reason. Both need closure notes. WIN closes the opportunity as WON (probability 100%, value = Final subtotal before tax) and sets the lead to Won. LOSS closes the opportunity as LOST once it has no other open tender, and the lead follows when all its opportunities are closed. An opportunity can also be marked LOST directly, but only when it has no open tender. WIN cannot be set by hand.
- **Dashboards.** Opportunity pipeline (open value, weighted value, WIN value, win rate, count per stage) and the tender register (open, pending client decision, WIN, LOSS).
- **Permissions.** `opportunities.read`, `opportunities.manage`, `tenders.read`, `tenders.manage`, `tenders.outcome`. Follow-ups use `leads.read` and `leads.update`. New companies give these to Company Admin. The migration grants them to existing Company Admin roles. Member is unchanged.
- **Audit.** Every create, edit, reassignment, stage change, version save/submit and outcome is written to the audit log and shown as activity on the opportunity or tender.

Migration: `backend/prisma/migrations/20261202090000_bd_phase1_opportunity_tender/migration.sql`. Additive only: six new tables and the permission grants. It was applied to the local database on 2 December 2026.

### Verification

Backend, shared and frontend typecheck passed. Frontend build passed. `npm test` in `backend`: 38 tests passed, including 13 new Phase 1 scenarios (conversion rules, follow-up queue, exact totals, version locking, Final rules, WIN/LOSS cascades, summaries, company isolation, member permissions). The full flow was also run in the browser against MySQL on seed lead SIPL-LEAD-2026-0003 (Harbour Hotels), which is now Won with SIPL-OPP-2026-0001 and SIPL-TND-2026-0001.

### Not in this phase

Project creation from a WIN (Phase 2; the API returns `eligibleForProject: true`), follow-up attachments, email/in-app reminder notifications and escalation to the BD Manager (section 16), and a commercial approver step before quotation submission (approval matrix row 2). Mobile screens are not built.

## Projects (Phase 2): WIN to active project — 2 December 2026

Built from BRD section 7, the "Project setup" row of the approval matrix, and the phase-level acceptance criteria for projects.

### What was added

- **Create from WIN only.** A won tender with a submitted Final quotation gets a "Create project" button. One project per tender. LOSS and open tenders are refused. The project (`SIPL-PRJ-2026-0001`) carries the client, the contract value (Final subtotal before tax), the tax %, the package breakdown with each package's value and the lead's scope text, and links back to the lead, opportunity, tender and Final quotation.
- **Project fields.** Name, client contact, site address, city, state, start and planned end dates, payment terms, advance %, retention %, defect liability months, other commercial notes.
- **Team.** Project Head, Project Manager and at least one Site Engineer are required at creation. Project Head and Project Manager must be different people, and a Site Engineer cannot hold either seat. Assignments are effective-dated (from, until, ended). Assigning a new Project Head or Project Manager ends the current holder's assignment from today and keeps it as history. Site Engineers can be added with future dates and ended individually.
- **Visibility.** Anyone on a project's active team sees it. `projects.read_all` sees all projects. Everyone else gets 404, and the list and summary show only their projects. The Projects menu is open to every member, who sees an empty list until assigned.
- **Setup approval.** Draft → Project Manager → Project Head → Active. Only the assigned person at each stage can decide. Send back needs remarks and returns the project to Draft. Every decision is kept with its round number. Each user's "Awaiting your approval" queue is on the Projects page. The route is set per company in the tenant setting `project_setup_approval`: `PM_THEN_PH` (default), `PM_ONLY` or `NONE`.
- **Lifecycle.** Active ⇄ On hold (reason required) → Completed → Closed (Project Head or administrator, closure notes required). A completed project can be reopened. A closed project is read-only.
- **Milestones.** Planned dates, weight, progress and completion date. Project progress is the weighted average. A milestone past its planned end and below 100% shows as delayed. Leaders plan milestones. Site Engineers can update progress, but only while the project is Active. A milestone with progress cannot be deleted.
- **Risk register.** Title, impact, likelihood, owner, mitigation and status, maintained by the team.
- **Permissions.** `projects.read_all` and `projects.manage`, given to Company Admin in new and existing companies. Within a project, rights come from the person's role on the team.
- **Audit.** Creation, edits (with the changed field names), team changes, submissions, decisions, status changes, milestone and risk changes are all shown as project activity.

Migration: `backend/prisma/migrations/20261202120000_projects_phase2/migration.sql`. Additive only: six new tables and the permission grants. It was applied to the local database on 2 December 2026.

### Verification

Backend, shared and frontend typecheck passed. Frontend build passed. `npm test` in `backend`: 48 tests passed, including 10 new project scenarios. The full lifecycle was also run against MySQL in a transaction that was rolled back, so nothing was saved: create from SIPL-TND-2026-0001, PM then PH approval, milestone progress, risk, hold. In the browser, the Projects page and the Create project dialog were checked. A third demo member, `engineer@sipl.test` / `Engineer1234`, was added to `backend/prisma/seed.ts` so a project can have three distinct people, and the seed was re-run. Running the seed also resets the demo admin and member passwords to their seed values. SIPL-PRJ-2026-0001 was then created in the browser from SIPL-TND-2026-0001 and taken through the full flow. Admin (Project Head) created and submitted it. SIPL Member (Project Manager) approved and planned milestones. Admin approved and the project became Active. Senthil Engineer (Site Engineer) recorded progress and raised a risk. Each role saw only the actions it is allowed. The browser run also found two bugs, which are fixed. Dialogs kept the values from their previous use: a second milestone was saved with the first one's name, and it was corrected through Edit. Every dialog now resets when it opens. Also, the leader pickers did not hide people already chosen as Site Engineers; they do now.

### Not in this phase

Variations (changes to the contract value), commitments and actual cost (they come from purchase orders and invoices in Phases 5–6), BOQ (Phase 3), project documents, notifications to approvers, and mobile screens.

## Masters and BOQ (Phase 3) — 2 December 2026

BRD section 8.

- **Material master** (`/masters/materials`). Codes `MAT-00001`. Categories can be added from the form. Fields: specification, unit, HSN/SAC, GST slab, search aliases, active/inactive. An exact duplicate (same normalized description, specification and unit) is refused and the existing code is named. Near-matches are shown as a warning. Every member can read the catalogue; `materials.manage` edits it.
- **Vendor master** (`/masters/vendors`). Codes `VEN-0001`. GSTIN, PAN, IFSC and PIN are validated, and a duplicate GSTIN is refused. Draft → submit → approve or send back. Maker-checker: the submitter cannot approve; company setting `vendor_approval_separation=OFF` turns this off. Changing GSTIN, PAN or bank details on an approved vendor sends it back for approval. Blocking and unblocking need a reason. Bank details are masked without `vendors.bank`. Documents carry an expiry date and are flagged as expired or expiring within 30 days. Only approved vendors are returned with `?selectable=true`, for RFQs and POs.
- **Project BOQ** (`/projects/:id/boq`). The baseline (version 0) can be started empty or from the Final quotation, mapping each quoted line to a catalogue material. Each BOQ item keeps a stable id across versions, ready for Phase 4 indents. The Project Manager, Project Head or a project administrator prepares it. The assigned Project Head approves, and cannot approve a version they submitted themselves. Send back needs remarks. A revision needs a reason and an effective date and copies the current approved lines. Approved items cannot be deleted, only set to quantity 0. Approving a revision supersedes the previous version, and the baseline lines are never changed. Each version shows its change against the previous version and the baseline, per line and in total.
- **Permissions.** `materials.manage`, `vendors.read`, `vendors.manage`, `vendors.approve`, `vendors.bank`, given to Company Admin.

Migration `backend/prisma/migrations/20261202150000_masters_boq_phase3/migration.sql`. Additive only: nine tables and the permission grants. It was applied locally.

### Verification

Backend typecheck passed. `npm test` in `backend`: 64 tests passed, 16 of them new for Phase 3. Shared and frontend typecheck passed. Frontend build passed. Four demo materials (MAT-00001 to MAT-00004) were added to the local database through the API.

The browser walk-through of the new screens was not finished: the vendor approval flow and the BOQ baseline and revision flow on SIPL-PRJ-2026-0001. Vendor approval in the demo needs a second person with `vendors.approve`, or the separation setting turned off.

### Not in this phase

Project-specific approved alternatives for materials, vendor document file uploads, encrypting bank details at rest, and BOQ consumption columns (indented, ordered, received, invoiced), which come with Phases 4–6.

## Indents and approval rules (Phase 4) — 3 December 2026

BRD section 9 and the approval-matrix rows for normal indents, BOQ variance above the threshold, and the major material increase.

- **Indents** (`/indents`, also linked from each project). Codes `SIPL-IND-2026-0001`. Anyone on the project team, or a project administrator, raises them on an active project that has an approved BOQ. An indent has a required-by date, a delivery location, a purpose and lines. A line is either a current BOQ item, which uses the BOQ rate, or a catalogue material marked non-BOQ with an estimated rate.
- **Check against the BOQ.** Each line is compared with the current approved BOQ quantity after the quantities already approved on other indents (the consumption rule). Pending indents are reported as open requests, not counted. Lines are classed Within BOQ, Excess over BOQ (quantity and %) or Non-BOQ. The project-level overrun against the total BOQ value is also computed. Drafts are re-checked live; submitted indents keep the figures they were submitted with.
- **Approval route**, built at submission and snapshotted so later setting changes do not affect it:
  - Project Manager.
  - Project Head, on every indent or only on exceptions.
  - Above the threshold, or any non-BOQ item: Director then MD, or either one.
  - Overall increase above the major limit: marked MAJOR, Project Head required, and an `indent.major_exception` audit entry naming DIRECTOR and MD as the people to notify.
  - Approve, send back (back to draft; resubmitting starts a new round) or reject; remarks are required to send back or reject. The person who raised an indent cannot approve it. Every step keeps who decided, when and the remarks.
- **Company settings**, pending sign-off in BRD section 19:

  | Setting | Default | Other value |
  |---|---|---|
  | `indent_variance_threshold` | 5 | any % |
  | `indent_variance_basis` | `LINE` | `PROJECT` |
  | `indent_major_threshold` | 30 | any % |
  | `indent_ph_approval` | `ALWAYS` | `EXCEPTION_ONLY` |
  | `indent_management_order` | `SEQUENTIAL` | `EITHER` |

- **Approval engine.** A reusable `approval_steps` table and engine (`modules/approvals`): a route of stages, one pending at a time, with approve, send back, reject and cancel. Purchase orders in Phase 5 will use it.
- **Queues and visibility.** "Awaiting your approval" lists indents at a stage the user can decide: Project Manager or Head through the project team; Director or MD through `indents.approve_director` / `indents.approve_md`. Indents are visible to the project team and to anyone with `indents.read_all` or `projects.read_all`.
- **Permissions.** `indents.read_all`, `indents.approve_director`, `indents.approve_md`, given to Company Admin.

Migration `backend/prisma/migrations/20261203090000_indents_approvals_phase4/migration.sql`. Additive only: three tables and the permission grants. It was applied locally.

### Verification

Backend typecheck passed. `npm test` in `backend`: 74 tests passed, 10 of them new for indents. Shared and frontend typecheck passed. Frontend build passed. On MySQL, inside a transaction that was rolled back so nothing was saved, SIPL-PRJ-2026-0001 got an approved baseline. Then a within-BOQ indent went Project Manager → Project Head, and a 16.67% excess went Project Manager → Project Head → Director → MD. The balances updated (ceiling 300 of 850 approved; AC 7 of 6, balance −1). ### Browser walk-through, 3 December 2026

These records now exist in the local database. On SIPL-PRJ-2026-0001:

- **BOQ baseline.** SIPL Member (Project Manager) started it from the Final quotation, mapped the three lines to MAT-00001/2/3 (total ₹32,47,500, the same as the contract value) and submitted it. Admin (Project Head) approved it.
- **SIPL-IND-2026-0001.** Senthil Engineer (Site Engineer) raised 300 SQM of ceiling: within BOQ, route Project Manager → Project Head. Both approved it.
- **SIPL-IND-2026-0002.** Senthil Engineer raised 7 ductable AC units against a BOQ of 6: excess +1 (16.67%), above threshold, route Project Manager → Project Head → Director → MD. Each stage was approved in turn.

Afterwards the BOQ balances showed ceiling 550, lights 220 and AC −1. Each role saw only its own actions and queue. Fixed during the run: the approval steps now show every completed stage the same way, and the indent form's quantity column is wider.

### Not in this phase

Indent attachments, notifications and SLA escalation (section 16), the same person being blocked from deciding more than one stage of one indent (only the raiser is blocked today), and counting orders and receipts in the consumption rule (Phases 5–6).

## Procurement: RFQ, comparison and purchase orders (Phase 5) — 2 December 2026

BRD section 10 and the approval-matrix rows for purchase orders. Everything is under **Procurement** (`/procurement`). The sidebar shows it to anyone with `procurement.manage`, a PO approval permission, `indents.read_all` or `projects.read_all`.

- **Procurement review.** An indent that finishes approval gets the purchase status *Awaiting purchase review*. The purchase team can:
  - **Accept** it: its lines go to "To buy".
  - **Send back**: the indent returns to draft for the project team, and its quantities stop counting against the BOQ.
  - **Reject**: the indent is closed.
  A reason is required to send back or reject. The indent page shows the purchase status.
- **To buy.** Lines of accepted indents with quantity still to order: approved minus what is on POs that are not cancelled. It also shows any open RFQ a line is already on.
- **RFQ** (`SIPL-RFQ-2026-0001`). Covers lines of one project, sent to approved vendors only. A line can be on one open RFQ at a time. Per vendor it records the quote ref and date, a rate and GST % per line, freight, other charges, delivery days, payment terms and validity. A vendor can also be marked as declined.
- **Comparison statement.** For each line it shows every vendor's rate, GST and total, with the lowest total including tax marked **L1**. Per vendor it shows the landed total (lines + GST + freight + other), with the lowest complete quote marked as overall L1.
- **Award.** Choose a vendor per line; L1 is preselected. Awarding a line to anyone else needs a justification, which is kept on the line. An expired quote cannot be awarded. Award raises **one draft PO per vendor** (`SIPL-PO-2026-0001`) and closes the RFQ. Lines not awarded go back to "To buy".
- **Purchase order.**
  - While in draft, quantity, rate, GST, delivery, payment terms, freight and other terms can be edited. The ordered quantity can never exceed the approved indent quantity across all POs; this is checked again at submit and release.
  - **Approval by value**, using the Phase 4 engine, with the route snapshotted at submit:
    - every PO needs the purchase approver;
    - above `po_approver_limit` (default ₹5,00,000), the Director is added;
    - above `po_md_limit` (default ₹25,00,000), the MD is added;
    - a rate above the BOQ rate by more than `indent_variance_threshold` % also adds the Director.
  - The person who raised a PO cannot approve it. Send back returns it to draft; reject cancels it and frees its quantity.
  - **Release** to the vendor is allowed only after approval.
  - **Revise** an approved or released PO with a reason: the current version is saved as a snapshot, the PO becomes `… R1` in draft, and it goes through approval again.
  - **Cancel** with a reason.
- **Permissions.**
  - `procurement.manage` covers review, RFQs and raising and releasing POs.
  - `po.approve`, `po.approve_director` and `po.approve_md` cover the approval stages.
  - All four are given to Company Admin.

Migration `backend/prisma/migrations/20261203120000_procurement_phase5/migration.sql`, applied locally. It is additive only: seven tables, four columns on `indents`, the `PURCHASE_APPROVER` stage, a unique key on `indent_lines (id, tenant_id)`, and the permission grants. Indents already approved were set to *Awaiting purchase review*.

**Demo seed** (`backend/prisma/seed.ts`):
- Two approved demo vendors: VEN-0001 Shree Interiors and VEN-0002 Coolair HVAC.
- A **Purchase Approver** role holding the three PO approval permissions, given to `member@sipl.test`. This gives the demo a second person who can approve POs the admin raises.

### Verification

- Backend and frontend typecheck passed.
- `npm test` in `backend`: 86 tests passed, 11 of them new for procurement. They cover:
  - review accept and send back;
  - RFQ limited to approved vendors;
  - L1 per line and overall;
  - justification when the award is not L1;
  - one PO per vendor;
  - the quantity cap;
  - the rate-over-BOQ route;
  - approval as creator and without permission;
  - the Director and MD routes;
  - release;
  - revision with snapshot;
  - cancel freeing quantity;
  - an expired quote refused.

### Browser walk-through, 2 December 2026

These records now exist in the local database.

1. As admin, accepted SIPL-IND-2026-0001 and SIPL-IND-2026-0002.
2. Raised **SIPL-RFQ-2026-0001** for 300 SQM ceiling and 7 AC units, sent to both demo vendors.
3. Entered both quotes:
   - Coolair: ceiling ₹1,500, AC ₹2,55,000.
   - Shree: ceiling ₹1,400, AC ₹2,75,000, freight ₹15,000.
4. The comparison showed:
   - L1 per line: Shree for the ceiling, Coolair for the AC.
   - Overall L1: Coolair at ₹26,37,300 against ₹27,82,100.
5. Awarded both lines to Coolair. The ceiling line needed a justification.
6. **SIPL-PO-2026-0001** (₹26,37,300) routed Purchase approver → Director → MD. As admin (the raiser), the page said they cannot approve it.
7. SIPL Member approved all three stages. They had no Release button; admin released the PO.
8. Revised it to **R1** (6 AC units, ₹23,36,400). The route dropped the MD, and the original version is kept under "Earlier revisions". R1 is left in draft.

Fixed during the run:
- Detail pages no longer overflow sideways when a wide table sits in a narrow column.
- Indent status pills now show their background colour.

### Not in this phase

- PO PDF / email to the vendor.
- Direct POs without an RFQ.
- Rate contracts.
- Advance payments.
- Splitting one indent line across vendors.
- Blocking the same person from deciding several stages of one PO (only the raiser is blocked).
- GRN against the PO (Phase 6).

## Stores, invoices and payments (Phase 6) — 4 December 2026

BRD section 11 (delivery / GRN) and section 12 (invoice and payment release). Two new sidebar modules: **Stores** (`/stores`) and **Accounts** (`/accounts`). A PO page also shows a *Deliveries and invoices* card, with **Record delivery** and **Register invoice** buttons.

- **GRN** (`SIPL-GRN-2026-0001`), recorded only against a **released** PO.
  - Per line: delivery-note quantity, received, accepted, and rejected (= received − accepted). A rejection needs a reason.
  - Inspection status is Pending, Passed, Partial or Failed, and cannot be Pending at submit.
  - Receiving more than ordered × (1 + `grn_over_receipt_tolerance` %) is blocked.
  - A **clean** GRN is approved on submit.
  - Any **discrepancy** puts the GRN in *Discrepancy review*: short or excess against the delivery note, a rejected quantity, accepted beyond the ordered quantity within tolerance, or inspection Partial or Failed. Someone with `grn.approve`, other than the creator, approves or rejects it.
  - Return tracking: Pending, Returned or Replaced, with a note.
  - A GRN that has been invoiced cannot be cancelled.
  - GRN lines are keyed by the indent line, so they survive PO revisions.
- **PO guards.** A revised PO cannot cut a quantity below what has been received. A PO with receipts cannot be cancelled.
- **Stores page.** Shows expected deliveries (released POs with a balance, with overdue flagged), GRNs, and **material status** per project: BOQ, ordered, accepted, rejected, still to receive and BOQ balance.
- **Invoice** (`SIPL-INV-2026-0001`).
  - Billed against accepted GRN lines of approved GRNs. The quantity cannot exceed accepted minus what live invoices have already billed.
  - Duplicate vendor + invoice no. is refused.
  - Settings `invoice_multiple_grns` and `grn_multiple_invoices` control how one invoice can span GRNs (both default to yes).
  - **Matching at submit:**
    - rate against the PO rate (`invoice_rate_tolerance` %);
    - GST % against the PO;
    - freight and other charges against the PO;
    - goods value against the PO value of the accepted quantity;
    - GSTIN against the vendor master.
  - A clean match is *Submitted · Matched*. Any mismatch puts the invoice **on hold**. Someone with `invoices.approve_exception`, other than the creator, must clear it with remarks, or reject it.
  - Accounts **verify** with an account / cost code (`invoices.verify`). Manual hold and release, reject and cancel are also available.
  - The due date defaults to invoice date + `invoice_credit_days` (30).
- **Payment** (`SIPL-PAY-2026-0001`).
  - Only for verified invoices. Part payments are allowed.
  - Requested + approved + paid can never exceed the invoice total.
  - Flow: Requested → Approved (`payments.approve`, not the requester) → Paid, which needs a UTR, cheque or transaction reference.
  - The invoice shows paid, in process, outstanding and overdue.
- **Accounts page.** Queue cards, plus Invoices, Payments, **vendor balances** and **project costs**: committed, received, invoiced, verified, paid, outstanding and still to invoice.
- **Permissions.** Seven new permissions, all given to Company Admin:
  - `grn.manage` and `grn.approve`
  - `invoices.manage`, `invoices.verify` and `invoices.approve_exception`
  - `payments.manage` and `payments.approve`

  Users who only hold `grn.manage` see only their assigned projects.

Migration `backend/prisma/migrations/20261204100000_receipts_invoices_payments_phase6/migration.sql`, applied locally. It is additive only: five tables and the permission grants.

**Demo seed:**
- **Finance Approver** role (`grn.approve`, `invoices.approve_exception`, `payments.approve`), given to `member@sipl.test`.
- **Stores Receiver** role (`grn.manage`), given to `engineer@sipl.test`.

**Not in this phase:** attachments (challan, invoice PDF), debit / credit notes, TDS, notifications and accounting-system export.

### Verification

- Backend and frontend typecheck passed.
- `npm test` in `backend`: 97 tests passed, 11 of them new for receipts. They cover:
  - clean and discrepancy GRNs;
  - the over-receipt block;
  - a GRN only on a released PO;
  - the PO cut and cancel guards;
  - quantity caps on invoices;
  - duplicate invoice no.;
  - rate and GSTIN mismatch, then the exception;
  - self-approval refused;
  - verify;
  - part payment and overpayment;
  - paid with reference;
  - permission checks.

### Walk-through, 4 December 2026

Run on the alternate dev ports 5001 / 5174, because port 5000 is used by another local project. These records now exist in the local database:

1. Released **SIPL-PO-2026-0001 R1** (Coolair, ₹23,36,400). Admin submitted it; member approved it as Purchase approver and Director.
2. As engineer, **SIPL-GRN-2026-0001**: 200 SQM ceiling and 4 AC units, inspection passed. It was approved on submit.
3. As engineer, **SIPL-GRN-2026-0002**: 100 SQM received, 95 accepted ("5 boards cracked in transit"), plus 2 AC units, inspection partial. It went to discrepancy review, and member approved it.
4. **CA/2026/0911** (SIPL-INV-2026-0001, ₹15,57,600) against GRN-0001 at PO rates: **Matched**.
5. **CA/2026/0937** (SIPL-INV-2026-0002, ₹7,75,555) with ceiling at ₹1,550 against PO ₹1,500. It went **on hold** with RATE and VALUE findings. Member cleared the exception with remarks.
6. Both invoices were verified with code `PRJ-0001/MAT`.
7. **SIPL-PAY-2026-0001**: ₹10,00,000 part payment on INV-0001.
   - A further ₹6,00,000 was refused as overpayment (₹5,57,600 left).
   - Admin's self-approval was refused.
   - Member approved, and it was marked paid with reference UTR HDFC0004471982.
8. **SIPL-PAY-2026-0002**: ₹7,75,555 requested on INV-0002, awaiting approval.
9. Project costs for Harbour Grand Banquet: committed ₹23,36,400, received ₹23,27,550, invoiced ₹23,33,155, paid ₹10,00,000, outstanding ₹13,33,155.

## HR, attendance and leave (Phase 7) — 4 December 2026

BRD section 5 (HR and employee management) and the HR / employee self-service rows of section 15. New sidebar section **People**:
- **My workspace** (`/me`) for every signed-in member.
- **HR** (`/hr`, plus `/hr/setup`) for HR users.

Payroll (BRD 5.4, second half) is **not** in this phase; it is the next phase.

- **Masters** (HR setup):
  - Departments and designations. A designation is separate from login roles and permissions, as BRD 5.1 requires.
  - **Sites**, each with a code, an optional project link, latitude / longitude and its **own geofence radius**. No common radius is hard-coded.
  - Leave types: annual days, paid, half day allowed. A type with 0 days that is unpaid means loss of pay with no quota.
  - Holiday calendar.
  - **Attendance rules** as company settings, because these BRD §19 items are unsigned:
    - out-of-radius policy: send for review (default) or block;
    - shift 09:00–18:00;
    - late grace 10 minutes;
    - weekly offs Saturday and Sunday;
    - default radius 200 m.
- **Employees** (`EMP-0001`).
  - Profile fields: code, personal and contact details, joining date, employment type, department, designation, reporting manager.
  - Optional link to a company login (one employee per login).
  - Lifecycle events with an effective date, shown as a timeline: onboarded, profile updated, **transfer** (department or manager), **role change** (designation), **separation**, and **rejoin** or withdrawn resignation.
  - A manager cannot be the employee or anyone who reports to them.
  - Separation:
    - a future last working day gives *On notice*;
    - site assignments end on the last day;
    - pending site requests are rejected;
    - leave after the last day is cancelled.
- **Site assignments.** These are effective-dated, so an employee can hold many sites over time.
  - HR assigns a site directly.
  - An employee **requests access** to another site; HR (`hr.manage`, not the requester) approves or rejects it.
  - Overlapping assignments for the same site are refused.
- **Attendance** (BRD 5.3).
  - The employee picks an assigned site and punches in or out. The browser's location is required.
  - Distance to the site is calculated server-side (haversine) and the server's time is used.
  - Inside the radius, the punch is *Valid*. Outside it, the punch is either **blocked** or recorded as an **exception** for HR, depending on the rule. A site with no location set always goes to review.
  - Each punch stores coordinates, accuracy, distance, device (user agent), IP, an optional note and an audit entry.
  - In/out order is enforced.
  - **Regularisation**: the employee requests in/out times for a past day (up to 60 days back). HR (`hr.attendance`, not self) approves it with remarks; a rejection needs remarks.
  - **Daily status** comes from the counted punches (valid or approved), approved regularisation, approved leave, holidays and weekly offs. The statuses are: Present, At work, Missed punch-out, Pending review, On leave, Holiday, Weekly off, Absent and Not marked. Lateness is shown against shift start plus grace.
- **Leave** (`SIPL-LV-2026-0001`).
  - Days are counted excluding weekly offs and holidays. A half day is allowed for one date when the type permits it.
  - A request must sit within one calendar year and within the period of employment.
  - Overlapping requests are refused.
  - **Balance** = entitlement (per-employee yearly allocation, else the type's annual days) − approved − pending.
  - Approval is by the **reporting manager** or anyone with `leave.approve`, never the employee themself.
  - The employee can cancel a pending request, or approved leave that has not started; HR can cancel any.
  - HR can record leave on behalf of an employee with no login; it still needs a decision.
- **Screens.**
  - *My workspace*:
    - today's card with **Punch in / out**;
    - month attendance with a punch log;
    - leave balances, apply and cancel;
    - my sites and site access requests;
    - regularisations;
    - *My team* tab for managers to approve their reports' leave.
  - *HR*:
    - cards for headcount, present today, exceptions, and leave and site queues;
    - tabs for Employees (search and filters), Attendance register by date / site / department, Exceptions (geofence punches with a map link, and regularisations), Leave, and Site access.
  - Employee page:
    - Profile with employment history, Sites, Attendance by month and Leave balance;
    - actions: edit, transfer / role change, separation, rejoin, set entitlement.
  - HR setup: one tab per master.
- **Permissions.** Four new permissions, all given to Company Admin:
  - `hr.read`
  - `hr.manage`
  - `hr.attendance`
  - `leave.approve`

  Self-service needs no permission, only an employee profile linked to the login.

- **Code.**
  - Module `backend/src/modules/hr`, mounted at `/v1/hr`.
  - The HR data layer is one generic typed table interface (`DataStore['hr']`), with a Prisma implementation (`composition/prisma-hr-store.ts`) and an in-memory one for tests.

Migration `backend/prisma/migrations/20261204160000_hr_attendance_leave_phase7/migration.sql`. It is additive only: 11 tables and the permission grants. Applied to the local MySQL (confirmed 2026-12-27).

**Demo seed:**
- Departments (Management, Projects, Human Resources) and designations.
- Sites **HO** (Guindy, 200 m) and **PRJ-0001** (Harbour Grand, 300 m, linked to the project if it exists).
- Leave types CL 12 / SL 12 / EL 15 / LOP.
- Holidays: 25 Dec 2026, 1 Jan, 15 Jan and 26 Jan 2027.
- Employees, each with site assignments:
  - EMP-0001 admin (Director);
  - EMP-0002 member (Project Manager, reports to admin);
  - EMP-0003 engineer (Site Engineer, reports to member);
  - EMP-0004 Ravi Kumar (contract, no login).
- **HR Manager** role (all four HR permissions), given to `member@sipl.test`.

**Not in this phase:**
- payroll and payslips;
- document uploads on employee profiles;
- shifts per employee category or site;
- overtime;
- leave carry-forward and pro-rating (use the per-year entitlement override);
- notifications.

### Verification

- Backend, shared and frontend typecheck passed.
- `npm test` in `backend`: 98 passed. The new `hr.test.ts` covers:
  - masters and duplicates;
  - employee codes and the login link;
  - the manager cycle;
  - `hr.read` access;
  - site request, then approval, with self-approval refused;
  - punch without an assignment or without a location;
  - in/out order;
  - inside vs outside the geofence, both exception and block;
  - exception review;
  - regularisation (site check, duplicate, future date, approved hours);
  - attendance register;
  - leave days skipping a holiday, overlap, half day, no working days, balance;
  - self-approval refused, non-manager refused, manager approves;
  - leave on behalf, shown as on leave in the register;
  - role change, separation (assignments ended, later leave cancelled) and rejoin;
  - the HR summary.
- The test found and fixed one bug: an empty weekly-off setting was read as Sunday.
- **Browser walkthrough not done**, because the database was down.

### Demo data, start to end (2026-12-05)

- `backend/src/scripts/demo-data.ts` (`npm run demo:data`): creates demo data through the public API, so codes, approvals and audit entries are real. Uses the seeded logins: admin = company admin and project head; member = PM and approver; engineer = site.
  - **BD:** 6 leads (won, qualified, contacted, new, lost), 3 opportunities and tenders. Apex: won. Coastal: quotation submitted. Harbour: lost on price.
  - **Project:** Apex Tech Park L4 fit-out. Team, PM/PH approval, 5 milestones with progress, 2 risks.
  - **BOQ and indents:** baseline BOQ approved. Indent 1 approved and accepted by procurement. Indent 2 left waiting for the PM.
  - **Procurement:** 2 vendors (KYC approved), RFQ with two quotes, split award into 2 POs, approved and released.
  - **Stores:** a clean GRN (250 SQM ceiling), and a flagged GRN (118 received, 114 accepted, 4 rejected) that is approved and marked returned.
  - **Accounts:**
    - Matched ceiling invoice: verified, 60% paid (UTR recorded), balance payment requested.
    - LED invoice: rate difference, left ON_HOLD for the finance approver.
  - **HR:**
    - 6 past days regularised (5 approved, 1 pending).
    - Today: engineer punches in at the project site; PM punches in 1.8 km from HO, raising a geofence exception.
    - Engineer's HO access request is pending.
    - Leave: engineer CL approved, PM CL pending, sick leave recorded for Ravi on his behalf.
- The script stops without changing anything if the "Apex Tech Park" lead already exists, so it is safe to re-run. Optional steps report a warning instead of aborting.
- Verified by `src/tests/e2e/demo-data.test.ts` (in-memory server, zero warnings, re-run is a no-op). Full suite: 99/99 pass.
- Run on MySQL once the DB is reachable: `npx prisma migrate deploy --config prisma7.config.ts`, then `npm run prisma:seed`, then `DEMO_API=http://localhost:5001 npm run demo:data`. Point `DEMO_API` at whichever port the backend is running on.
- Loaded on the local MySQL (confirmed 2026-12-27).

## Reports and Settings (Phase 8) — 27 December 2026

Both sidebar items are live. No table changes. Migration `20261227100000_settings_reports_phase8` adds the `roles.manage` and `audit.read` permissions and grants them to company admins (applied to the local MySQL).

### Reports (`/reports`, API `/v1/reports`)

- 14 reports: pending approvals and SLA, lead pipeline, follow-ups, tenders, project status and cost, BOQ vs actual, indents, purchase orders, goods receipts, invoices, payments, vendor outstanding and ageing, attendance, leave.
- Each has headline figures, a chart, a sortable table with links to the record, date/project filters where they apply, and CSV download.
- Access follows the module pages. Team members see only their own projects, without cost columns. There is no separate report permission.
- To add a report, add one definition to `backend/src/modules/reports/services/report-definitions.ts`; the page is generic.

### Settings (`/settings`, API `/v1/settings`)

- Company profile; approvals and rules; users (invite, change roles, suspend); roles and access; audit log.
- Rules are listed in `backend/src/modules/settings/services/rule-catalog.ts`. New ones: document prefix and digits (new codes only), approval SLA hours and working calendar.
- Nobody can grant access they do not hold, including by invitation. Company Admin is locked, and one active admin must remain.

### Assumptions and gaps

- **Assumption:** the BRD gives no SLA duration. The default is 18 working hours (two working days) per step.
- Reminders and notification recipients were added in Phase 9.
- Invitations are not emailed; the admin copies the link.

### Checks

- `src/tests/e2e/reports-settings.test.ts`: SLA clock, rule validation and audit, privilege escalation, every report on demo data, totals against the accounts page, and access limits. Full suite: 103/103.

### More start-to-end demo data (2026-12-27)

- `backend/src/scripts/demo-projects.ts`, run by `npm run demo:data` after the Apex project. Loaded on the local MySQL.
- **Kovai Medical:** finished and fully paid. **Lotus Grand:** in progress, with an overdue bill, a rate mismatch, and a PO, GRN and over-BOQ indent waiting. **Infinity Data Centre:** just started, RFQ open. **Silver Oak:** waiting for Project Head approval.
- 5 open or lost leads, 9 materials, 3 vendors, 5 employees (4 with logins, 1 separated), leave, and about a month of attendance.
- Staff logins use `DEMO_STAFF_PASSWORD`, or the script's default. They are for local use only; do not run this script against a live server.
- Each project, lead and employee is skipped if it exists, so the script is safe to re-run.
- POs and indents are dated the day the script runs; the API does not allow back-dating them. GRNs, invoices and payments are back-dated.

### MIPL company (2026-12-27)

- `backend/src/scripts/demo-mipl.ts` (`npm run demo:mipl`) adds **MIPL** as a second company with `MIPL-` document codes, its own users, roles, HR setup, vendors, 4 projects, leads and attendance. Loaded on the local MySQL.
- The seeded admin owns both companies and switches from the header. The other MIPL users belong only to MIPL.
- All names and figures are made up. The company profile is blank except for the name; fill it in Settings > Company.
- `demo:data` now always targets `SIPL-DEMO`, so the two scripts do not mix.
- Checked by `src/tests/e2e/demo-mipl.test.ts`, including that the first company stays unchanged. Full suite: 104/104.

## BRD gap check (Phase 9) — 27 December 2026

Every BRD section was compared with the code. Six things were missing and were added. Migration `20261227110000_brd_gaps_phase9` is applied to the local MySQL.

| Added | Where | API |
| --- | --- | --- |
| Payroll and payslips | `/payroll`, `/payslips/:id`, My workspace | `/v1/payroll` |
| Notifications: bell, reminders, optional email | Header, Settings > Notifications | `/v1/notifications` |
| Department dashboards and "waiting for your decision" | `/` | `/v1/dashboard` |
| TallyPrime export through an accounting adapter | Accounts > TallyPrime export | `/v1/accounting` |
| Itemised PO charges (transport, delivery, installation, loading, other) | PO edit and view, invoice form | purchase order API |
| Documents on employees, GRNs and invoices | Each detail page | `/v1/documents` |

### Rules worth knowing

- Payroll: the person who submits it cannot approve it, and nobody can set their own salary. A month cannot be submitted before it ends or while its attendance is waiting for review.
- No PF, ESI or tax rate is built in. The demo PF line is an example only.
- An approval notice clears itself once that step is decided.
- Vouchers are exported once. A failed one stays in the list with its reason and can be sent again. Ledger names are in Settings > Approvals and rules.

### Also changed

- The lead page and My workspace were redesigned. On phones the sidebar is now behind a Menu button. Stacked cards and alerts no longer touch.
- `demo:data` and `demo:mipl` add an approved payroll for last month (`demo-payroll.ts`). Loaded for both companies.

### Not verified, or waiting for a decision

- Tally output was tested against a stand-in server, not a real TallyPrime. Import one file into a test company first.
- Email needs the SMTP values in `backend/.env`; it was tested with a stand-in mail server.
- BRD section 12 is still open: 3% or 5% variance and how it combines with 30%, approval limits, invoice-to-GRN rule, shifts and overtime, payroll components and statutory rules. These are settings except overtime, which is not calculated.
- The BRD suggests Flutter and PostgreSQL. This project uses a React website, MySQL and a React Native skeleton; the mobile app has sign-in and company selection only; its module screens are not built.

### Checks

- `src/tests/e2e/brd-gaps.test.ts` covers the six additions. Full suite: 114/114. Frontend build passes.
- Walked through in a browser at desktop and phone width.

## Procurement menu, direct purchase orders and templates (Phase 10) — 27 December 2026

- **Menu.** Procurement opens to six pages: Indents to buy, RFQ, Purchase orders, PO templates, GRN and Accounts. Each shows only to people with access. A menu group opens by itself on its own pages. Old `?tab=rfqs` and `?tab=pos` links redirect.
- **Create purchase order** (`/procurement/purchase-orders/new`). A draft from accepted indent lines without an RFQ. It needs an approved vendor and a written reason, cannot exceed the indent quantity, cannot use a line that is out on an RFQ, and follows the normal approval route. Settings > Approvals and rules > "Purchase orders without an RFQ" turns it off (default: allowed).
- **PO templates** (`/procurement/po-templates`). Vendor, delivery, payment terms, conditions, GST % and charges. Use one on a new PO, fill a draft from one, or save an existing PO as one. Quantities and rates are never stored in a template.
- **Print** (`/procurement/purchase-orders/:id/print`). The PO as a document, to print or save as PDF. A PO that is not approved carries a warning.
- Migration `20261227120000_po_templates_phase10`: table `po_templates`, column `purchase_orders.direct_reason`.
- Selected table rows are now light blue; they were too dark to read.

Checks: full suite 115/115, frontend build passes, walked through in a browser with sample data. Printing on paper was not tried.

### Report view redesign — 27 December 2026

- All reports share `ReportPage.tsx`: report switcher, quick date ranges (the financial year is April to March), KPI cards, the report's chart, and a "Compare by" chart grouped by any suitable column, by count or value (`ReportBreakdown.tsx`).
- Clicking a bar or typing in search narrows the table; totals and the CSV then cover only the rows shown. Clicking a row opens its record.
- Win rate shows a dash, not 0%, when no lead has been won or lost in the period.
- The sidebar's gold curve moved into the footer, so it no longer crosses menu items.

## Phase 11 — PO tracker and GRN-wise invoicing (27 December 2026)

- One PO can have many GRNs and many supplier invoices; an invoice can cover several GRNs, and a GRN can be part-invoiced. The rules were already enforced; this phase shows what is pending. No database change.
- `backend/src/modules/receipts/services/po-tracker.service.ts` is the single source for ordered, received, invoiced and paid values, what is left at each stage, and the next steps. `GET /v1/stores/po-tracker` and `GET /v1/accounts/pending-invoices`; the PO receipts, GRN list and GRN detail responses use it too.
- Goods values include GST at the PO's current rates. "To pay" is the vendor's submitted invoices less payments made. Payment figures are hidden from people who only record deliveries.
- Screens: Procurement → PO tracker; Accounts → GRNs to invoice (tick several GRNs for one invoice); stage summary and next steps on the PO; invoice status on the GRN and GRN list; GRN picker and "Left after" on the invoice form; "Fill all that is left" when recording a delivery.
- With the company rule "one invoice per GRN", the rest of a part-invoiced GRN is not offered again.

## Dashboard redesign

- Home (`/`) shows a greeting with quick actions (by permission), the person's own decisions, department tabs with icons, figures that need attention first, then key figures, bars and tables.
- Management, Procurement and Accounts show purchase money from ordered to received, invoiced and paid (`flow` in `GET /v1/dashboard/:key`, from the project cost totals). It is null for people who cannot read company purchase costs; they keep the plain committed/paid tiles.
- Dashboard tiles carry `alert: true` when anything above zero needs attention.

## Start-to-end check and table widths

- One job was taken on screen from lead to final payment (one PO, two GRNs, two invoices, two payments). The recording is `docs/start-to-end-flow.mp4`.
- Tables on the tender, BOQ, indent, RFQ, PO, GRN and invoice pages now fit a 1366 px wide laptop. The payment buttons (Approve, Reject, Mark paid) stay in view when the table scrolls.

## Sign-in pages

- Login, create account, forgot/reset password, invitation and "Choose a company" were redesigned. Super admins use the same login and see a "Signed in as super admin" label on the company page.
- Open: `server.ts` starts the app with the silent mailer, so password reset emails are not sent yet.
