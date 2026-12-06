import { ApiProperty } from '@nestjs/swagger';

export class UploadResumeBody {
  @ApiProperty({ type: 'string', format: 'binary', description: 'PDF or DOCX, max 5 MB (type decided by magic bytes)' })
  file!: unknown;
}

export class ResumeUploadView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['quarantined', 'ready'] }) status!: 'quarantined' | 'ready';
  @ApiProperty({ description: 'hex SHA-256 of the file' }) sha256!: string;
  @ApiProperty() size!: number;
  @ApiProperty({ enum: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] }) mime!: string;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}
