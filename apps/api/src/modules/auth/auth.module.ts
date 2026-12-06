import { Module } from '@nestjs/common';
import { AdminInvitesController } from './admin-invites.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthRepo } from './auth.repo.js';
import { AuthService } from './auth.service.js';
import { InvitesService } from './invites.service.js';

@Module({
  controllers: [AuthController, AdminInvitesController],
  providers: [AuthService, InvitesService, AuthRepo],
  exports: [AuthService],
})
export class AuthModule {}
