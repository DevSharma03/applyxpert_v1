import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const email = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export class LoginDto {
  @ApiProperty() @email() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(128) password!: string;
}

export class RegisterDto {
  @ApiProperty() @email() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ minLength: 12 }) @IsString() @MinLength(12) @MaxLength(128) password!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) inviteCode!: string;
}

export class CreateInviteDto {
  @ApiProperty({ required: false, default: 7, minimum: 1, maximum: 30 }) @IsOptional() @IsInt() @Min(1) @Max(30) expiresInDays?: number;
}

export class UserView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ['admin', 'user'] }) role!: 'admin' | 'user';
}

export class SessionView {
  @ApiProperty({ type: UserView }) user!: UserView;
}

export class InviteCreated {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Shown once; only its keyed hash is stored' }) code!: string;
  @ApiProperty() expiresAt!: Date;
}

export class InviteView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ nullable: true }) usedAt!: Date | null;
  @ApiProperty({ enum: ['active', 'used', 'expired'] }) status!: 'active' | 'used' | 'expired';
}
