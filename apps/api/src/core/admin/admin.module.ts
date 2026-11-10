import { Module } from '@nestjs/common';
import { AuditAdminController } from './audit-admin.controller.js';
import { RolesAdminController } from './roles-admin.controller.js';
import { UsersImportController } from './users-import.controller.js';
import { UsersAdminController } from './users-admin.controller.js';

/** Administration du noyau : utilisateurs (EF-62, import CSV compris), rôles (EF-63), consultation du journal d'audit (EF-06). */
@Module({
  controllers: [
    UsersImportController,
    UsersAdminController,
    RolesAdminController,
    AuditAdminController,
  ],
})
export class AdminModule {}
