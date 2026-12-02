import { Controller, Get, Inject, Query } from '@nestjs/common';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { DirectoryService } from './directory.service.js';
import { listSchema } from './schemas.js';

@Controller('directory')
export class DirectoryController {
  constructor(@Inject(DirectoryService) private readonly directory: DirectoryService) {}

  @Get('departments')
  @RequirePermission('directory.read')
  async departments() {
    return { items: await this.directory.departments() };
  }

  @Get()
  @RequirePermission('directory.read')
  list(@Query() query: unknown) {
    return this.directory.list(parseBody(listSchema, query));
  }
}
