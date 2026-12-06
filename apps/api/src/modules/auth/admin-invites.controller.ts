import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from './auth.types.js';
import { CurrentUser, Roles } from './decorators.js';
import { CreateInviteDto, InviteCreated, InviteView } from './dto/auth.dto.js';
import { InvitesService } from './invites.service.js';

@ApiTags('admin')
@ApiCookieAuth()
@ApiSecurity('csrf')
@Roles('admin')
@Controller('admin/invites')
export class AdminInvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Post()
  @ApiCreatedResponse({ type: InviteCreated })
  create(@CurrentUser() u: AuthUser, @Body() b: CreateInviteDto, @Req() req: Request) {
    return this.invites.create(u.id, b.expiresInDays, req.ip);
  }

  @Get()
  @ApiOkResponse({ type: [InviteView] })
  list(@CurrentUser() u: AuthUser) {
    return this.invites.list(u.id);
  }

  @Delete(':id') @HttpCode(204)
  @ApiNoContentResponse()
  revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.invites.revoke(u.id, id, req.ip);
  }
}
