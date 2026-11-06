import { Module } from '@nestjs/common';
import { AuditAdminController } from './audit-admin.controller.js';
import { RolesAdminController } from './roles-admin.controller.js';
import { UsersAdminController } from './users-admin.controller.js';

/** Administration du noyau : utilisateurs (EF-62), rôles (EF-63), consultation du journal d'audit (EF-06). */
@Module({ controllers: [UsersAdminController, RolesAdminController, AuditAdminController] })
export class AdminModule {}
