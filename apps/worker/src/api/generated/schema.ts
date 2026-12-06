// DO NOT EDIT, run pnpm openapi:gen (source: apps/api/openapi.json)
/* eslint-disable */
export interface paths { "/api/v1/admin/invites": { get: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": (components["schemas"]["InviteView"])[] } }; } }; post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["CreateInviteDto"] } }; responses: { "201": { content: { "application/json": components["schemas"]["InviteCreated"] } }; } }; };
  "/api/v1/admin/invites/{id}": { delete: { parameters: {  path: { id: string; }; }; requestBody?: never; responses: { "204": never; } }; };
  "/api/v1/auth/login": { post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["LoginDto"] } }; responses: { "200": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/auth/logout": { post: { parameters: {   }; requestBody?: never; responses: { "204": never; } }; };
  "/api/v1/auth/refresh": { post: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/auth/register": { post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["RegisterDto"] } }; responses: { "201": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/me": { get: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": components["schemas"]["UserView"] } }; } }; };
  "/api/v1/resumes/upload": { post: { parameters: {   }; requestBody: { content: { "multipart/form-data": components["schemas"]["UploadResumeBody"] } }; responses: { "200": { content: { "application/json": components["schemas"]["ResumeUploadView"] } }; "201": { content: { "application/json": components["schemas"]["ResumeUploadView"] } }; } }; };
  "/api/v1/resumes/upload/{id}": { get: { parameters: {  path: { id: string; }; }; requestBody?: never; responses: { "200": { content: { "application/json": components["schemas"]["ResumeUploadView"] } }; } }; };
  "/healthz": { get: { parameters: {   }; requestBody?: never; responses: { "200": never; } }; };
  "/readyz": { get: { parameters: {   }; requestBody?: never; responses: { "200": never; } }; }; }
export interface components { schemas: { "CreateInviteDto": { expiresInDays?: number; };
  "InviteCreated": { id: string; code: string; expiresAt: string; };
  "InviteView": { id: string; createdAt: string; expiresAt: string; usedAt: ({  }) | null; status: "active" | "used" | "expired"; };
  "LoginDto": { email: string; password: string; };
  "RegisterDto": { email: string; password: string; inviteCode: string; };
  "ResumeUploadView": { id: string; status: "quarantined" | "ready"; sha256: string; size: number; mime: "application/pdf" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; created_at: string; };
  "SessionView": { user: components["schemas"]["UserView"]; };
  "UploadResumeBody": { file: string; };
  "UserView": { id: string; email: string; role: "admin" | "user"; }; } }
