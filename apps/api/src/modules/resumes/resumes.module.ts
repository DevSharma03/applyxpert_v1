import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ResumesController } from './resumes.controller.js';
import { ResumesRepo } from './resumes.repo.js';
import { ResumesService } from './resumes.service.js';

@Module({ imports: [AuthModule], controllers: [ResumesController], providers: [ResumesService, ResumesRepo], exports: [ResumesService] })
export class ResumesModule {}
