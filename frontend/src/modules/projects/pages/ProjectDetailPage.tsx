import {
  ArrowLeftOutlined,
  CheckOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ProfileOutlined,
  RollbackOutlined,
  SendOutlined,
  UserAddOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { PROJECT_ROLE_LABELS, PROJECT_ROLES, type MilestoneView, type ProjectDetail, type RiskView } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Empty, Modal, Table, Timeline, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PackageTag, PageTitle } from '@/components/common/BdPills';
import { ProgressBar, ProjectStatusPill, RiskPill, RoleTag } from '@/components/common/ProjectPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr, formatInrWhole } from '@/modules/leads/format';
import { MilestoneModal, ProgressModal, RemarksModal, RiskModal, TeamAssignModal } from '@/modules/projects/components/ProjectDialogs';
import { ProjectFormModal } from '@/modules/projects/components/ProjectFormModal';
import {
  addMilestone,
  addRisk,
  assignTeam,
  changeProjectStatus,
  decideProject,
  deleteMilestone,
  endTeamMember,
  fetchProject,
  fetchProjectPeople,
  recordProgress,
  submitProject,
  updateMilestone,
  updateRisk,
  type Person,
} from '@/modules/projects/services/project-api';
import { activityText } from '@/modules/tenders/activity';

const text = (value: string | null | undefined) => (value && value.length > 0 ? value : '—');
const ROUTE_LABELS = { PM_THEN_PH: 'Project Manager → Project Head', PM_ONLY: 'Project Manager only', NONE: 'No approval' };

type Prompt =
  | { kind: 'approve' }
  | { kind: 'sendBack' }
  | { kind: 'status'; status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CLOSED' }
  | null;

export function ProjectDetailPage() {
  const navigate = useNavigate();
  const { projectId = '' } = useParams();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [milestoneEdit, setMilestoneEdit] = useState<{ milestone?: MilestoneView } | null>(null);
  const [progressFor, setProgressFor] = useState<MilestoneView | null>(null);
  const [riskEdit, setRiskEdit] = useState<{ risk?: RiskView } | null>(null);

  const load = () =>
    fetchProject(projectId)
      .then((result) => {
        setDetail(result);
        setError(null);
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this project.')));

  useEffect(() => {
    void load();
    void fetchProjectPeople()
      .then(setPeople)
      .catch(() => undefined);
  }, [projectId]);

  const apply = (next: Promise<ProjectDetail>) => next.then(setDetail);

  if (!detail) {
    return <div className="space-y-4">{error ? <Alert type="error" showIcon title={error} /> : null}</div>;
  }

  const { project, can, team } = detail;
  const current = team.filter((member) => member.active);
  const history = team.filter((member) => !member.active);
  const lastSendBack = [...detail.approvals].reverse().find((item) => item.decision === 'SENT_BACK');
  const waitingFor =
    project.status === 'PENDING_PM_APPROVAL'
      ? current.find((member) => member.role === 'PROJECT_MANAGER')
      : project.status === 'PENDING_PH_APPROVAL'
        ? current.find((member) => member.role === 'PROJECT_HEAD')
        : undefined;
  const statusActions: Array<{ label: string; status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CLOSED'; show: boolean; danger?: boolean }> = [
    { label: 'Put on hold', status: 'ON_HOLD', show: can.changeStatus && project.status === 'ACTIVE' },
    { label: 'Resume', status: 'ACTIVE', show: can.changeStatus && (project.status === 'ON_HOLD' || project.status === 'COMPLETED') },
    { label: 'Mark completed', status: 'COMPLETED', show: can.changeStatus && (project.status === 'ACTIVE' || project.status === 'ON_HOLD') },
    { label: 'Close project', status: 'CLOSED', show: can.close, danger: true },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {project.code}
            <ProjectStatusPill status={project.status} />
          </span>
        }
        subtitle={`${project.name} · ${project.clientName}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/projects')}>
              Projects
            </Button>
            <Button icon={<ProfileOutlined />} onClick={() => navigate(`/projects/${project.id}/boq`)}>
              BOQ
            </Button>
            <Button onClick={() => navigate(`/indents?projectId=${project.id}`)}>Indents</Button>
            {can.edit ? (
              <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null}
            {statusActions
              .filter((action) => action.show)
              .map((action) => (
                <Button key={action.status} danger={action.danger ?? false} onClick={() => setPrompt({ kind: 'status', status: action.status })}>
                  {action.label}
                </Button>
              ))}
            {can.submit ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() => {
                  Modal.confirm({
                    title: `Submit ${project.code} for setup approval?`,
                    content: `Route: ${ROUTE_LABELS[detail.approvalRoute]}. The project cannot be edited while it waits for approval.`,
                    okText: 'Submit',
                    onOk: () =>
                      apply(submitProject(project.id))
                        .then(() => void message.success('Submitted for approval.'))
                        .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to submit.'))),
                  });
                }}
              >
                Submit for approval
              </Button>
            ) : null}
            {can.approve ? (
              <>
                <Button icon={<RollbackOutlined />} onClick={() => setPrompt({ kind: 'sendBack' })}>
                  Send back
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt({ kind: 'approve' })}>
                  Approve
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {project.status === 'DRAFT' ? (
        <Alert
          type={lastSendBack ? 'warning' : 'info'}
          showIcon
          title={lastSendBack ? `Sent back by ${lastSendBack.decidedBy.name}` : 'Draft project'}
          description={
            lastSendBack
              ? `${lastSendBack.remarks ?? ''} — correct the details and submit again.`
              : `Check the team and commercial terms, then submit for setup approval (${ROUTE_LABELS[detail.approvalRoute]}).`
          }
        />
      ) : null}
      {waitingFor ? (
        <Alert
          type="warning"
          showIcon
          title={`Waiting for ${PROJECT_ROLE_LABELS[waitingFor.role]} approval: ${waitingFor.person.name}`}
          description={can.approve ? 'You are the approver at this stage.' : undefined}
        />
      ) : null}
      {project.status === 'CLOSED' ? (
        <Alert type="info" showIcon title={`Closed ${project.closedAt ? formatDateTime(project.closedAt) : ''}`} description={project.closureNotes} />
      ) : null}

      <div className="detail-grid">
        <div className="space-y-4">
          <Card title="Overview">
            <div className="project-overview">
              <div>
                <span>Contract value</span>
                <strong className="money">{formatInr(project.contractValue)}</strong>
                <small>before {Number(project.taxPercent)}% tax</small>
              </div>
              <div>
                <span>Schedule</span>
                <strong>
                  {formatDisplayDate(project.startDate)} → {formatDisplayDate(project.endDate)}
                </strong>
                <small>{project.activatedAt ? `Active since ${formatDisplayDate(project.activatedAt)}` : 'Not active yet'}</small>
              </div>
              <div>
                <span>Progress</span>
                <ProgressBar value={detail.progress} delayed={detail.milestones.some((item) => item.delayed)} />
                <small>{detail.milestones.length} milestone{detail.milestones.length === 1 ? '' : 's'}</small>
              </div>
            </div>
            <div className="package-totals mt-4">
              {project.packages.map((item) => (
                <div key={item.package}>
                  <PackageTag value={item.package} />
                  <strong className="money">{formatInr(item.contractValue)}</strong>
                  <small>{item.scopeSummary ?? `${item.lineCount} quoted lines`}</small>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Milestones"
            extra={
              can.editMilestones ? (
                <Button size="small" icon={<PlusOutlined />} onClick={() => setMilestoneEdit({})}>
                  Add milestone
                </Button>
              ) : null
            }
          >
            {detail.milestones.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No milestones planned yet." />
            ) : (
              <Table<MilestoneView>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.milestones}
                scroll={{ x: 700 }}
                columns={[
                  {
                    title: 'Milestone',
                    key: 'name',
                    render: (_v, row) => (
                      <span className="client-text">
                        <strong>
                          {row.name}
                          {row.delayed ? (
                            <span className="ml-2 text-xs font-semibold text-red-600">
                              <WarningOutlined /> Delayed
                            </span>
                          ) : null}
                        </strong>
                        <span>
                          {formatDisplayDate(row.plannedStart)} → {formatDisplayDate(row.plannedEnd)}
                          {row.actualEnd ? ` · done ${formatDisplayDate(row.actualEnd)}` : ''}
                        </span>
                      </span>
                    ),
                  },
                  { title: 'Weight', dataIndex: 'weight', width: 70, align: 'right' },
                  { title: 'Progress', key: 'progress', width: 170, render: (_v, row) => <ProgressBar value={row.progress} delayed={row.delayed} /> },
                  {
                    title: '',
                    key: 'actions',
                    width: 170,
                    render: (_v, row) => (
                      <span className="row-actions justify-end">
                        {can.updateProgress && project.status === 'ACTIVE' ? (
                          <Button size="small" onClick={() => setProgressFor(row)}>
                            Update
                          </Button>
                        ) : null}
                        {can.editMilestones ? (
                          <button type="button" className="row-action" aria-label={`Edit ${row.name}`} onClick={() => setMilestoneEdit({ milestone: row })}>
                            <EditOutlined />
                          </button>
                        ) : null}
                        {can.editMilestones && row.progress === 0 ? (
                          <button
                            type="button"
                            className="row-action"
                            aria-label={`Delete ${row.name}`}
                            onClick={() =>
                              Modal.confirm({
                                title: `Delete milestone “${row.name}”?`,
                                okText: 'Delete',
                                okButtonProps: { danger: true },
                                onOk: () => apply(deleteMilestone(project.id, row.id)),
                              })
                            }
                          >
                            <DeleteOutlined />
                          </button>
                        ) : null}
                      </span>
                    ),
                  },
                ]}
              />
            )}
          </Card>

          <Card
            title="Risk register"
            extra={
              can.editRisks ? (
                <Button size="small" icon={<PlusOutlined />} onClick={() => setRiskEdit({})}>
                  Raise risk
                </Button>
              ) : null
            }
          >
            {detail.risks.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No risks recorded." />
            ) : (
              <Table<RiskView>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detail.risks}
                scroll={{ x: 700 }}
                onRow={(row) => (can.editRisks ? { onClick: () => setRiskEdit({ risk: row }), style: { cursor: 'pointer' } } : {})}
                columns={[
                  {
                    title: 'Risk',
                    key: 'title',
                    render: (_v, row) => (
                      <span className="client-text">
                        <strong>{row.title}</strong>
                        <span>{row.mitigation ? `Mitigation: ${row.mitigation}` : 'No mitigation recorded'}</span>
                      </span>
                    ),
                  },
                  { title: 'Impact', key: 'severity', width: 90, render: (_v, row) => <RiskPill level={row.severity} /> },
                  { title: 'Likelihood', key: 'likelihood', width: 100, render: (_v, row) => <RiskPill level={row.likelihood} /> },
                  { title: 'Owner', key: 'owner', width: 140, render: (_v, row) => row.owner.name },
                  {
                    title: 'Status',
                    key: 'status',
                    width: 100,
                    render: (_v, row) => <span className={row.status === 'OPEN' ? 'font-semibold text-red-600' : 'text-slate-500'}>{row.status.charAt(0) + row.status.slice(1).toLowerCase()}</span>,
                  },
                ]}
              />
            )}
          </Card>

          <Card title="Client, site and commercial terms">
            <Descriptions column={{ xs: 1, md: 2 }} size="small">
              <Descriptions.Item label="Client">{project.clientName}</Descriptions.Item>
              <Descriptions.Item label="Contact">{text(project.clientContact)}</Descriptions.Item>
              <Descriptions.Item label="Email">{text(project.clientEmail)}</Descriptions.Item>
              <Descriptions.Item label="Mobile">{text(project.clientMobile)}</Descriptions.Item>
              <Descriptions.Item label="Site" span={2}>
                {project.siteAddress}
                {project.city ? `, ${project.city}` : ''}
                {project.state ? `, ${project.state}` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Advance">{project.advancePercent ? `${Number(project.advancePercent)}%` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Retention">{project.retentionPercent ? `${Number(project.retentionPercent)}%` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Defect liability">
                {project.defectLiabilityMonths !== null ? `${project.defectLiabilityMonths} months` : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Payment terms" span={2}>{text(project.paymentTerms)}</Descriptions.Item>
              <Descriptions.Item label="Other terms" span={2}>{text(project.commercialNotes)}</Descriptions.Item>
            </Descriptions>
          </Card>
        </div>

        <div className="space-y-4">
          <Card
            title="Project team"
            extra={
              can.manageTeam ? (
                <Button size="small" icon={<UserAddOutlined />} onClick={() => setAssigning(true)}>
                  Assign
                </Button>
              ) : null
            }
          >
            <ul className="team-list">
              {PROJECT_ROLES.flatMap((role) => current.filter((member) => member.role === role)).map((member) => (
                <li key={member.id}>
                  <span className="client-text">
                    <strong>{member.person.name}</strong>
                    <span>
                      since {formatDisplayDate(member.validFrom)}
                      {member.validTo ? ` · until ${formatDisplayDate(member.validTo)}` : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <RoleTag role={member.role} />
                    {can.manageTeam && member.role === 'SITE_ENGINEER' ? (
                      <Button
                        size="small"
                        type="text"
                        danger
                        onClick={() =>
                          Modal.confirm({
                            title: `End ${member.person.name}'s assignment?`,
                            content: 'They lose access to this project from today. The assignment stays in the history.',
                            okText: 'End assignment',
                            okButtonProps: { danger: true },
                            onOk: () => apply(endTeamMember(project.id, member.id)),
                          })
                        }
                      >
                        End
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {history.length > 0 ? (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-slate-600">Past and future assignments ({history.length})</summary>
                <ul className="mt-2 space-y-1">
                  {history.map((member) => (
                    <li key={member.id} className="text-slate-600">
                      {member.person.name} · {PROJECT_ROLE_LABELS[member.role]} · {formatDisplayDate(member.validFrom)} →{' '}
                      {member.validTo ? formatDisplayDate(member.validTo) : 'open'}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </Card>

          <Card title="Source">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Lead">
                {detail.source.lead ? (
                  <button type="button" className="link-button" onClick={() => navigate(`/bd/leads/${detail.source.lead?.id}`)}>
                    {detail.source.lead.code}
                  </button>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Opportunity">
                {detail.source.opportunity ? (
                  <button type="button" className="link-button" onClick={() => navigate(`/bd/opportunities/${detail.source.opportunity?.id}`)}>
                    {detail.source.opportunity.code}
                  </button>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Tender">
                {detail.source.tender ? (
                  <button type="button" className="link-button" onClick={() => navigate(`/bd/tenders/${detail.source.tender?.id}`)}>
                    {detail.source.tender.code}
                  </button>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Quotation">
                {detail.source.finalQuotation
                  ? `${detail.source.finalQuotation.label} · ${formatInrWhole(detail.source.finalQuotation.total)} incl. tax`
                  : '—'}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title={`Setup approval · ${ROUTE_LABELS[detail.approvalRoute]}`}>
            {detail.approvals.length === 0 ? (
              <span className="text-sm text-slate-500">No decisions yet.</span>
            ) : (
              <Timeline
                items={detail.approvals.map((item) => ({
                  color: item.decision === 'APPROVED' ? 'green' : 'orange',
                  content: (
                    <div className="text-sm">
                      <strong>
                        {PROJECT_ROLE_LABELS[item.stage]} {item.decision === 'APPROVED' ? 'approved' : 'sent back'}
                      </strong>{' '}
                      · round {item.round}
                      {item.remarks ? <div>{item.remarks}</div> : null}
                      <div className="text-xs text-slate-500">
                        {item.decidedBy.name} · {formatDateTime(item.decidedAt)}
                      </div>
                    </div>
                  ),
                }))}
              />
            )}
          </Card>

          <Card title="Activity">
            <Timeline
              items={detail.activity.map((entry) => ({
                content: (
                  <div>
                    <div className="text-sm">{activityText(entry)}</div>
                    <div className="text-xs text-slate-500">
                      {formatDateTime(entry.createdAt)}
                      {entry.actorName ? ` · ${entry.actorName}` : ''}
                    </div>
                  </div>
                ),
              }))}
            />
          </Card>
        </div>
      </div>

      <ProjectFormModal open={editing} project={project} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void load(); }} />
      <TeamAssignModal open={assigning} people={people} onClose={() => setAssigning(false)} onSubmit={(input) => apply(assignTeam(project.id, input))} />
      <MilestoneModal
        open={milestoneEdit !== null}
        milestone={milestoneEdit?.milestone}
        onClose={() => setMilestoneEdit(null)}
        onSubmit={(input) =>
          apply(milestoneEdit?.milestone ? updateMilestone(project.id, milestoneEdit.milestone.id, input) : addMilestone(project.id, input))
        }
      />
      <ProgressModal
        open={progressFor !== null}
        milestone={progressFor ?? undefined}
        onClose={() => setProgressFor(null)}
        onSubmit={(input) => apply(recordProgress(project.id, progressFor?.id ?? '', input))}
      />
      <RiskModal
        open={riskEdit !== null}
        risk={riskEdit?.risk}
        people={people}
        onClose={() => setRiskEdit(null)}
        onSubmit={(input) => apply(riskEdit?.risk ? updateRisk(project.id, riskEdit.risk.id, input) : addRisk(project.id, input))}
      />
      <RemarksModal
        open={prompt !== null}
        title={
          prompt?.kind === 'approve'
            ? `Approve ${project.code}`
            : prompt?.kind === 'sendBack'
              ? `Send ${project.code} back`
              : prompt?.kind === 'status'
                ? statusActions.find((action) => action.status === prompt.status)?.label ?? 'Change status'
                : ''
        }
        okText={prompt?.kind === 'approve' ? 'Approve' : prompt?.kind === 'sendBack' ? 'Send back' : 'Confirm'}
        danger={prompt?.kind === 'sendBack' || (prompt?.kind === 'status' && prompt.status === 'CLOSED')}
        required={prompt?.kind === 'sendBack' || (prompt?.kind === 'status' && (prompt.status === 'ON_HOLD' || prompt.status === 'CLOSED'))}
        label={prompt?.kind === 'status' && prompt.status === 'CLOSED' ? 'Closure notes' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (!prompt) return Promise.resolve();
          if (prompt.kind === 'status') return apply(changeProjectStatus(project.id, { status: prompt.status, remarks }));
          return apply(decideProject(project.id, { decision: prompt.kind === 'approve' ? 'APPROVE' : 'SEND_BACK', remarks }));
        }}
      />
    </div>
  );
}
