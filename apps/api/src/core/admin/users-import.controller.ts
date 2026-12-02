import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { PasswordService } from '../auth/password.service.js';
import { parseBody } from '../auth/schemas.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { parseCsv, toCsv } from './csv.js';
import { RateLimit } from '../security/rate-limit.js';

/** Au plus 200 comptes par fichier : le hachage de chaque mot de passe provisoire prend du temps (argon2). */
export const MAX_IMPORT_ROWS = 200;

const bodySchema = z
  .object({ csv: z.string().min(1, 'Fichier vide').max(80_000, 'Fichier trop volumineux') })
  .strict();

/** Minuscules sans accents : « Prénom » et « prenom » désignent la même colonne. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const COLUMNS = {
  matricule: ['matricule', 'identifiant', 'employeenumber'],
  prenom: ['prenom', 'firstname'],
  nom: ['nom', 'lastname'],
  courriel: ['courriel', 'email', 'mail'],
  direction: ['direction', 'department'],
  roles: ['roles', 'role'],
} as const;
type Column = keyof typeof COLUMNS;
const REQUIRED: Column[] = ['matricule', 'prenom', 'nom', 'courriel'];

export const IMPORT_TEMPLATE = [
  ['matricule', 'prenom', 'nom', 'courriel', 'direction', 'roles'],
  ['M-1001', 'Awa', 'DIOP', 'awa.diop@exemple.sn', 'DSSI', 'agent'],
  ['M-1002', 'Moussa', 'FALL', 'moussa.fall@exemple.sn', 'DRH', 'agent|contributor'],
];

export interface RowError {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  line: number;
  message: string;
}
interface ValidRow {
  line: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  departmentId: string | null;
  departmentLabel: string | null;
  roles: string[];
}

const emailSchema = z.string().email().max(254);

/**
 * Import CSV des utilisateurs (EF-62). Toujours en deux temps côté interface — aperçu puis création —, mais le
 * serveur revérifie tout à la création : « tout ou rien », aucun compte n'est créé si une seule ligne est invalide.
 * Déclarée avant `UsersAdminController` pour que `users/import` ne soit pas pris pour un identifiant.
 */
@Controller('admin/users/import')
@RequirePermission('core.users.manage')
export class UsersImportController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Modèle de fichier à remplir. */
  @Get('template')
  template(@Res() res: Response) {
    res
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="modele-import-utilisateurs.csv"',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(toCsv(IMPORT_TEMPLATE));
  }

  @RateLimit({ name: 'users-import', max: 30, windowSeconds: 3600, by: 'account' })
  @Post('preview')
  @HttpCode(200)
  async preview(@Body() body: unknown) {
    const { csv } = parseBody(bodySchema, body);
    const { rows, errors } = await this.validate(csv);
    return {
      valid: errors.length === 0,
      count: rows.length,
      errors,
      rows: rows.map((r) => ({
        line: r.line,
        employeeNumber: r.employeeNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        email: r.email,
        department: r.departmentLabel,
        roles: r.roles,
      })),
    };
  }

  /** Crée les comptes. Les mots de passe provisoires ne sont renvoyés qu'ici, une seule fois (EF-02). */
  @RateLimit({ name: 'users-import', max: 30, windowSeconds: 3600, by: 'account' })
  @Post()
  async run(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { csv } = parseBody(bodySchema, body);
    const { rows, errors } = await this.validate(csv);
    if (errors.length) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Le fichier contient des erreurs : aucun compte n’a été créé.',
        errors: errors.map((e) => ({ field: `ligne ${e.line}`, message: e.message })),
      });
    }
    const roleRows = await this.prisma.role.findMany({
      where: { code: { in: [...new Set(rows.flatMap((r) => r.roles))] } },
    });
    const roleId = new Map(roleRows.map((r) => [r.code, r.id]));
    const passwords = rows.map(() => this.passwords.generateProvisional());
    const hashes = await Promise.all(passwords.map((p) => this.passwords.hash(p)));

    let created;
    try {
      created = await this.prisma.$transaction(
        rows.map((r, i) =>
          this.prisma.user.create({
            data: {
              employeeNumber: r.employeeNumber,
              firstName: r.firstName,
              lastName: r.lastName,
              email: r.email,
              departmentId: r.departmentId,
              passwordHash: hashes[i]!,
              mustChangePassword: true,
              roles: { create: r.roles.map((code) => ({ roleId: roleId.get(code)! })) },
            },
            select: { id: true },
          }),
        ),
      );
    } catch (e) {
      // Un compte créé entre l'aperçu et la validation : la transaction est annulée en entier.
      if ((e as { code?: string }).code === 'P2002')
        throw new BadRequestException(
          'Un matricule ou un courriel vient d’être utilisé : recommencez.',
        );
      throw e;
    }
    const actor = req.auth!.user.id;
    for (const [i, u] of created.entries()) {
      await this.audit.record({
        action: 'user.created',
        userId: actor,
        ipAddress: req.ip,
        objectType: 'user',
        objectId: u.id,
        details: { roles: rows[i]!.roles, department: rows[i]!.departmentId, import: true },
      });
    }
    await this.audit.record({
      action: 'user.imported',
      userId: actor,
      ipAddress: req.ip,
      objectType: 'user',
      details: { count: created.length },
    });
    return {
      count: created.length,
      accounts: rows.map((r, i) => ({
        employeeNumber: r.employeeNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        email: r.email,
        provisionalPassword: passwords[i]!,
      })),
    };
  }

  /** Vérifie tout le fichier ; renvoie les lignes valides et la liste complète des erreurs. */
  private async validate(csv: string): Promise<{ rows: ValidRow[]; errors: RowError[] }> {
    let table: string[][];
    try {
      table = parseCsv(csv);
    } catch (e) {
      return { rows: [], errors: [{ line: 1, message: (e as Error).message }] };
    }
    if (table.length === 0) return { rows: [], errors: [{ line: 1, message: 'Fichier vide.' }] };

    const header = table[0]!.map(fold);
    const index = {} as Record<Column, number>;
    const errors: RowError[] = [];
    for (const col of Object.keys(COLUMNS) as Column[]) {
      index[col] = header.findIndex((h) => (COLUMNS[col] as readonly string[]).includes(h));
    }
    for (const col of REQUIRED) {
      if (index[col] < 0) errors.push({ line: 1, message: `Colonne manquante : « ${col} ».` });
    }
    if (errors.length) return { rows: [], errors };
    if (table.length - 1 > MAX_IMPORT_ROWS) {
      return {
        rows: [],
        errors: [{ line: 1, message: `Au plus ${MAX_IMPORT_ROWS} comptes par fichier.` }],
      };
    }
    if (table.length === 1)
      return { rows: [], errors: [{ line: 1, message: 'Aucun compte dans le fichier.' }] };

    const [departments, roles] = await Promise.all([
      this.prisma.department.findMany({ select: { id: true, code: true, name: true } }),
      this.prisma.role.findMany({ select: { code: true } }),
    ]);
    const deptByKey = new Map<string, (typeof departments)[number]>();
    for (const d of departments) {
      deptByKey.set(fold(d.code), d);
      deptByKey.set(fold(d.name), d);
    }
    const knownRoles = new Set(roles.map((r) => r.code));

    const cell = (row: string[], col: Column) =>
      index[col] >= 0 ? (row[index[col]] ?? '').trim() : '';
    const parsed: ValidRow[] = [];
    const seenNumbers = new Map<string, number>();
    const seenEmails = new Map<string, number>();

    table.slice(1).forEach((row, i) => {
      const line = i + 2;
      const problems: string[] = [];
      const employeeNumber = cell(row, 'matricule');
      const firstName = cell(row, 'prenom');
      const lastName = cell(row, 'nom');
      const email = cell(row, 'courriel').toLowerCase();
      const dept = cell(row, 'direction');
      const roleCodes = [
        ...new Set(
          cell(row, 'roles')
            .split(/[|,\s]+/)
            .map((r) => r.trim().toLowerCase())
            .filter(Boolean),
        ),
      ];
      if (!employeeNumber || employeeNumber.length > 50)
        problems.push('matricule absent ou trop long');
      if (!firstName || firstName.length > 100) problems.push('prénom absent ou trop long');
      if (!lastName || lastName.length > 100) problems.push('nom absent ou trop long');
      if (!emailSchema.safeParse(email).success) problems.push('courriel invalide');
      let department: (typeof departments)[number] | null = null;
      if (dept) {
        department = deptByKey.get(fold(dept)) ?? null;
        if (!department) problems.push(`direction inconnue : « ${dept} »`);
      }
      const finalRoles = roleCodes.length ? roleCodes : ['agent'];
      for (const r of finalRoles) {
        if (r === 'visitor') problems.push('le rôle visiteur ne s’attribue pas à un compte');
        else if (!knownRoles.has(r)) problems.push(`rôle inconnu : « ${r} »`);
      }
      const dupNumber = seenNumbers.get(employeeNumber.toLowerCase());
      if (employeeNumber && dupNumber)
        problems.push(`matricule déjà présent à la ligne ${dupNumber}`);
      const dupEmail = seenEmails.get(email);
      if (email && dupEmail) problems.push(`courriel déjà présent à la ligne ${dupEmail}`);
      if (employeeNumber) seenNumbers.set(employeeNumber.toLowerCase(), line);
      if (email) seenEmails.set(email, line);

      if (problems.length) {
        for (const message of problems) errors.push({ line, message });
        return;
      }
      parsed.push({
        line,
        employeeNumber,
        firstName,
        lastName,
        email,
        departmentId: department?.id ?? null,
        departmentLabel: department ? department.name : null,
        roles: finalRoles,
      });
    });

    // Comptes déjà existants (matricule ou courriel), en une seule requête.
    const taken = await this.prisma.user.findMany({
      where: {
        OR: [
          { employeeNumber: { in: parsed.map((p) => p.employeeNumber) } },
          { email: { in: parsed.map((p) => p.email) } },
        ],
      },
      select: { employeeNumber: true, email: true },
    });
    const takenNumbers = new Set(taken.map((t) => t.employeeNumber.toLowerCase()));
    const takenEmails = new Set(taken.map((t) => t.email.toLowerCase()));
    const rows: ValidRow[] = [];
    for (const p of parsed) {
      let bad = false;
      if (takenNumbers.has(p.employeeNumber.toLowerCase())) {
        errors.push({ line: p.line, message: `matricule déjà utilisé : « ${p.employeeNumber} »` });
        bad = true;
      }
      if (takenEmails.has(p.email)) {
        errors.push({ line: p.line, message: `courriel déjà utilisé : « ${p.email} »` });
        bad = true;
      }
      if (!bad) rows.push(p);
    }
    errors.sort((a, b) => a.line - b.line);
    return { rows, errors };
  }
}
