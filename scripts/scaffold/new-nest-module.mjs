#!/usr/bin/env node
// node scripts/scaffold/new-nest-module.mjs <kebab-name> [--dry-run]
import { emit, parse, pascal } from './lib.mjs';

const { name, dry } = parse(process.argv.slice(2), 'new-nest-module');
const P = pascal(name), d = `apps/api/src/modules/${name}`;

const files = {
  [`${d}/${name}.module.ts`]: `import { Module } from '@nestjs/common';

import { ${P}Controller } from './${name}.controller.js';
import { ${P}Repo } from './${name}.repo.js';
import { ${P}Service } from './${name}.service.js';

@Module({ controllers: [${P}Controller], providers: [${P}Service, ${P}Repo], exports: [${P}Service] })
export class ${P}Module {}
`,
  [`${d}/${name}.controller.ts`]: `import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { Create${P}Dto } from './dto/create-${name}.dto.js';
import { ${P}Service } from './${name}.service.js';

// TODO scaffold: replace the x-user-id header with the real authenticated-user decorator (auth module).
@ApiTags('${name}')
@Controller('${name}')
export class ${P}Controller {
  constructor(private readonly svc: ${P}Service) {}

  @Get()
  list(@Headers('x-user-id') userId: string) {
    return this.svc.list(userId);
  }

  @Get(':id')
  get(@Headers('x-user-id') userId: string, @Param('id') id: string) {
    return this.svc.get(userId, id);
  }

  @Post()
  create(@Headers('x-user-id') userId: string, @Body() dto: Create${P}Dto) {
    return this.svc.create(userId, dto);
  }
}
`,
  [`${d}/${name}.service.ts`]: `import { Injectable, NotFoundException } from '@nestjs/common';

import { Create${P}Dto } from './dto/create-${name}.dto.js';
import { ${P}Repo } from './${name}.repo.js';

@Injectable()
export class ${P}Service {
  constructor(private readonly repo: ${P}Repo) {}

  list(userId: string) {
    return this.repo.findAll(userId);
  }

  async get(userId: string, id: string) {
    const row = await this.repo.findOne(userId, id);
    if (!row) throw new NotFoundException(); // other users' rows look absent (R9)
    return row;
  }

  create(userId: string, dto: Create${P}Dto) {
    return this.repo.create(userId, dto);
  }
}
`,
  [`${d}/${name}.repo.ts`]: `import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { Create${P}Dto } from './dto/create-${name}.dto.js';

export interface ${P}Row extends Create${P}Dto {
  id: string;
  userId: string;
}

// TODO scaffold: swap the in-memory Map for Prisma. Every query MUST keep the userId filter (R9).
@Injectable()
export class ${P}Repo {
  private readonly rows = new Map<string, ${P}Row>();

  async findAll(userId: string): Promise<${P}Row[]> {
    return [...this.rows.values()].filter((r) => r.userId === userId);
  }

  async findOne(userId: string, id: string): Promise<${P}Row | undefined> {
    const row = this.rows.get(id);
    return row && row.userId === userId ? row : undefined;
  }

  async create(userId: string, dto: Create${P}Dto): Promise<${P}Row> {
    const row = { ...dto, id: randomUUID(), userId };
    this.rows.set(row.id, row);
    return row;
  }
}
`,
  [`${d}/dto/create-${name}.dto.ts`]: `import { IsString, MaxLength, MinLength } from 'class-validator';

export class Create${P}Dto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}
`,
  [`${d}/${name}.spec.ts`]: `import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { ${P}Module } from './${name}.module.js';
import { ${P}Service } from './${name}.service.js';

// TODO scaffold: make pass. Set PENDING to false once the repo is Prisma-backed and user-scoped,
// and the denial test below runs against the real repo.
const PENDING = true;

describe('${P}Service', () => {
  let svc: ${P}Service;
  beforeEach(async () => {
    const mod = await Test.createTestingModule({ imports: [${P}Module] }).compile();
    svc = mod.get(${P}Service);
  });

  it('creates and lists rows for the owner', async () => {
    const row = await svc.create('user-a', { name: 'x' });
    expect(await svc.list('user-a')).toEqual([row]);
  });

  it('denies cross-user access (R9)', async () => {
    const row = await svc.create('user-a', { name: 'x' });
    expect(await svc.list('user-b')).toEqual([]);
    await expect(svc.get('user-b', row.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(PENDING, 'TODO scaffold: make pass (set PENDING = false)').toBe(false);
  });
});
`,
};
emit(files, dry);
if (!dry) console.log(`
next: set PENDING=false in ${name}.spec.ts, import ${P}Module in app.module.ts, run pnpm -F api test, pnpm openapi:gen`);
