import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, problem } from '../auth/decorators.js';
import { UploadThrottle } from './upload-throttle.js';
import { ResumeUploadView, UploadResumeBody } from './dto/resume-upload.dto.js';
import { ResumesService } from './resumes.service.js';
import { MAX_UPLOAD_BYTES } from './upload-validator.js';

@ApiTags('resumes') @ApiCookieAuth()
@Controller('resumes')
export class ResumesController {
  constructor(private readonly svc: ResumesService) {}

  @UploadThrottle() @ApiSecurity('csrf')
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } })) // memory storage
  @ApiConsumes('multipart/form-data') @ApiBody({ type: UploadResumeBody })
  @ApiCreatedResponse({ type: ResumeUploadView, description: 'new upload accepted' })
  @ApiOkResponse({ type: ResumeUploadView, description: 'same file (sha256) already uploaded by this user' })
  async upload(@CurrentUser() u: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw problem(400, 'file_required', 'Multipart field "file" is required');
    const { created, record } = await this.svc.upload(u.id, req.ip, file.buffer);
    res.status(created ? 201 : 200);
    return record;
  }

  @Get('upload/:id') @HttpCode(200)
  @ApiOkResponse({ type: ResumeUploadView })
  getUpload(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.getUpload(u.id, id);
  }
}
