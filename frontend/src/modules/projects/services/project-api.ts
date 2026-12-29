import {
  projectPaths,
  type ApiSuccess,
  type ApprovalQueueItem,
  type Paged,
  type ProjectCreateInput,
  type ProjectDetail,
  type ProjectDetailsInput,
  type ProjectForTender,
  type ProjectListItem,
  type ProjectRole,
  type ProjectSummary,
  type RiskLevel,
  type RiskStatus,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export type Person = { id: string; name: string; email: string };

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);

export const fetchProjects = (params: Record<string, string | number>) =>
  data<Paged<ProjectListItem, 'projects'>>(httpClient.get(projectPaths.collection, { params }));
export const fetchProjectSummary = () => data<ProjectSummary>(httpClient.get(projectPaths.summary));
export const fetchApprovalQueue = () => data<{ projects: ApprovalQueueItem[] }>(httpClient.get(projectPaths.approvals));
export const fetchProjectPeople = () => data<{ people: Person[] }>(httpClient.get(projectPaths.people)).then((result) => result.people);
export const fetchProjectForTender = (tenderId: string) => data<ProjectForTender>(httpClient.get(projectPaths.byTender(tenderId)));
export const fetchProject = (id: string) => data<ProjectDetail>(httpClient.get(projectPaths.byId(id)));

export const createProject = (input: ProjectCreateInput) =>
  data<{ project: { id: string; code: string } }>(httpClient.post(projectPaths.collection, input)).then((result) => result.project);
export const updateProject = (id: string, input: ProjectDetailsInput) => data<ProjectDetail>(httpClient.put(projectPaths.byId(id), input));
export const assignTeam = (id: string, input: { userId: string; role: ProjectRole; validFrom: string | null; validTo: string | null }) =>
  data<ProjectDetail>(httpClient.post(projectPaths.team(id), input));
export const endTeamMember = (id: string, memberId: string) => data<ProjectDetail>(httpClient.post(projectPaths.endMember(id, memberId)));
export const submitProject = (id: string) => data<ProjectDetail>(httpClient.post(projectPaths.submit(id)));
export const decideProject = (id: string, input: { decision: 'APPROVE' | 'SEND_BACK'; remarks: string | null }) =>
  data<ProjectDetail>(httpClient.post(projectPaths.decision(id), input));
export const changeProjectStatus = (id: string, input: { status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CLOSED'; remarks: string | null }) =>
  data<ProjectDetail>(httpClient.patch(projectPaths.status(id), input));

export type MilestoneInput = { name: string; plannedStart: string; plannedEnd: string; weight: number; notes: string | null };
export const addMilestone = (id: string, input: MilestoneInput) => data<ProjectDetail>(httpClient.post(projectPaths.milestones(id), input));
export const updateMilestone = (id: string, milestoneId: string, input: MilestoneInput) =>
  data<ProjectDetail>(httpClient.put(projectPaths.milestone(id, milestoneId), input));
export const deleteMilestone = (id: string, milestoneId: string) => data<ProjectDetail>(httpClient.delete(projectPaths.milestone(id, milestoneId)));
export const recordProgress = (id: string, milestoneId: string, input: { progress: number; actualEnd: string | null }) =>
  data<ProjectDetail>(httpClient.patch(projectPaths.milestoneProgress(id, milestoneId), input));

export type RiskInput = {
  title: string;
  description: string | null;
  severity: RiskLevel;
  likelihood: RiskLevel;
  mitigation: string | null;
  ownerUserId: string;
  status: RiskStatus;
};
export const addRisk = (id: string, input: RiskInput) => data<ProjectDetail>(httpClient.post(projectPaths.risks(id), input));
export const updateRisk = (id: string, riskId: string, input: RiskInput) => data<ProjectDetail>(httpClient.put(projectPaths.risk(id, riskId), input));
