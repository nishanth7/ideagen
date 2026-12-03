import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  ApprovalDecision,
  ApprovalDecisionResponse,
  ApprovalResponse,
  ApprovalStatus,
  ApprovalsResponse,
  CreateProjectRequest,
  DeleteProjectResponse,
  EmailHealthResponse,
  FactoryOverview,
  FactoryStatus,
  InternalLinkResponse,
  LeadsQuery,
  LeadsResponse,
  ProjectDetailResponse,
  ProjectResponse,
  ProjectStatus,
  ProjectsResponse,
  StarredIdeasResponse,
  UpdateProjectRequest,
} from '../models/factory.model';

/** HTTP client for the factory admin API. The bearer token is added by `authInterceptor`. */
@Injectable({
  providedIn: 'root',
})
export class FactoryService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/factory';

  private projectUrl(id: string, suffix = ''): string {
    return `${this.apiUrl}/projects/${encodeURIComponent(id)}${suffix}`;
  }

  getStatus(): Observable<FactoryStatus> {
    return this.http.get<FactoryStatus>(`${this.apiUrl}/status`);
  }

  getOverview(): Observable<FactoryOverview> {
    return this.http.get<FactoryOverview>(`${this.apiUrl}/overview`);
  }

  getStarredIdeas(): Observable<StarredIdeasResponse> {
    return this.http.get<StarredIdeasResponse>(`${this.apiUrl}/starred-ideas`);
  }

  getProjects(status?: ProjectStatus): Observable<ProjectsResponse> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<ProjectsResponse>(`${this.apiUrl}/projects`, { params });
  }

  getProject(id: string): Observable<ProjectDetailResponse> {
    return this.http.get<ProjectDetailResponse>(this.projectUrl(id));
  }

  createProject(body: CreateProjectRequest): Observable<ProjectResponse> {
    return this.http.post<ProjectResponse>(`${this.apiUrl}/projects`, body);
  }

  updateProject(id: string, body: UpdateProjectRequest): Observable<ProjectResponse> {
    return this.http.patch<ProjectResponse>(this.projectUrl(id), body);
  }

  requestPublish(id: string): Observable<ApprovalResponse> {
    return this.http.post<ApprovalResponse>(this.projectUrl(id, '/request-publish'), {});
  }

  pauseProject(id: string): Observable<ProjectResponse> {
    return this.http.post<ProjectResponse>(this.projectUrl(id, '/pause'), {});
  }

  requestKill(id: string, reason?: string): Observable<ApprovalResponse> {
    const trimmed = reason?.trim();
    return this.http.post<ApprovalResponse>(this.projectUrl(id, '/request-kill'), trimmed ? { reason: trimmed } : {});
  }

  deleteProject(id: string): Observable<DeleteProjectResponse> {
    return this.http.delete<DeleteProjectResponse>(this.projectUrl(id));
  }

  getInternalLink(id: string): Observable<InternalLinkResponse> {
    return this.http.get<InternalLinkResponse>(this.projectUrl(id, '/internal-link'));
  }

  getApprovals(status?: ApprovalStatus): Observable<ApprovalsResponse> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<ApprovalsResponse>(`${this.apiUrl}/approvals`, { params });
  }

  decideApproval(id: string, decision: ApprovalDecision, note?: string): Observable<ApprovalDecisionResponse> {
    const trimmed = note?.trim();
    return this.http.post<ApprovalDecisionResponse>(
      `${this.apiUrl}/approvals/${encodeURIComponent(id)}/decision`,
      trimmed ? { decision, note: trimmed } : { decision }
    );
  }

  getLeads(query: LeadsQuery = {}): Observable<LeadsResponse> {
    let params = new HttpParams();
    if (query.projectId) params = params.set('projectId', query.projectId);
    if (query.status) params = params.set('status', query.status);
    if (query.internal) params = params.set('internal', 'true');
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));
    return this.http.get<LeadsResponse>(`${this.apiUrl}/leads`, { params });
  }

  getEmailHealth(): Observable<EmailHealthResponse> {
    return this.http.get<EmailHealthResponse>(`${this.apiUrl}/email-health`);
  }

  setEmailPaused(paused: boolean): Observable<EmailHealthResponse> {
    return this.http.post<EmailHealthResponse>(`${this.apiUrl}/email-health/pause`, { paused });
  }
}
