import type { Request } from 'express';

export type Role = 'admin' | 'user';
export interface AuthUser {
  id: string;
  role: Role;
}
export type AuthedRequest = Request & { user?: AuthUser };
