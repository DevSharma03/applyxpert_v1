// DO NOT EDIT, run pnpm openapi:gen (source: apps/api/openapi.json)
/* eslint-disable */
export interface paths { "/api/v1/admin/invites": { get: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": (components["schemas"]["InviteView"])[] } }; } }; post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["CreateInviteDto"] } }; responses: { "201": { content: { "application/json": components["schemas"]["InviteCreated"] } }; } }; };
  "/api/v1/admin/invites/{id}": { delete: { parameters: {  path: { id: string; }; }; requestBody?: never; responses: { "204": never; } }; };
  "/api/v1/auth/login": { post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["LoginDto"] } }; responses: { "200": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/auth/logout": { post: { parameters: {   }; requestBody?: never; responses: { "204": never; } }; };
  "/api/v1/auth/refresh": { post: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/auth/register": { post: { parameters: {   }; requestBody: { content: { "application/json": components["schemas"]["RegisterDto"] } }; responses: { "201": { content: { "application/json": components["schemas"]["SessionView"] } }; } }; };
  "/api/v1/me": { get: { parameters: {   }; requestBody?: never; responses: { "200": { content: { "application/json": components["schemas"]["UserView"] } }; } }; };
  "/healthz": { get: { parameters: {   }; requestBody?: never; responses: { "200": never; } }; };
  "/readyz": { get: { parameters: {   }; requestBody?: never; responses: { "200": never; } }; }; }
export interface components { schemas: { "CreateInviteDto": { expiresInDays?: number; };
  "InviteCreated": { id: string; code: string; expiresAt: string; };
  "InviteView": { id: string; createdAt: string; expiresAt: string; usedAt: ({  }) | null; status: "active" | "used" | "expired"; };
  "LoginDto": { email: string; password: string; };
  "RegisterDto": { email: string; password: string; inviteCode: string; };
  "SessionView": { user: components["schemas"]["UserView"]; };
  "UserView": { id: string; email: string; role: "admin" | "user"; }; } }
