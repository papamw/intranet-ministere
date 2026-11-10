import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import semver from 'semver';
import { AuditService } from '../audit/audit.service.js';
import { isReadPermission, VISITOR_ROLE } from '../database/core-data.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import type { DiscoveredModule } from './discovery.js';
import { CORE_VERSION } from './version.js';

export const DISCOVERED_MODULES = Symbol('DISCOVERED_MODULES');

export interface ModuleState {
  id: string;
  name: string;
  description: string | null;
  version: string;
  row: 'main' | 'complementary';
  order: number;
  route: string;
  enabled: boolean;
  installed: boolean;
  core: boolean;
  comingSoon: boolean;
  /** Codes des rôles destinataires ; vide = tous. */
  audience: string[];
}

/** L'état en mémoire est relu au plus toutes les 10 s, et immédiatement après une modification. */
const CACHE_TTL_MS = 10_000;

/** Vérifie qu'un module est compatible avec le contrat du noyau (EM-06) : même version majeure, version mineure suffisante. */
export function assertCompatible(
  moduleId: string,
  minCoreVersion: string,
  coreVersion = CORE_VERSION,
) {
  if (
    semver.major(coreVersion) !== semver.major(minCoreVersion) ||
    semver.lt(coreVersion, minCoreVersion)
  ) {
    throw new Error(
      `Module « ${moduleId} » : exige le noyau ${minCoreVersion}, le noyau est en version ${coreVersion}.`,
    );
  }
}

@Injectable()
export class ModuleRegistryService implements OnApplicationBootstrap {
  private readonly log = new Logger('Modules');
  private cache = new Map<string, ModuleState>();
  private loadedAt = 0;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DISCOVERED_MODULES) private readonly discovered: DiscoveredModule[],
  ) {}

  async onApplicationBootstrap() {
    await this.sync();
  }

  /** Inscrit les modules trouvés dans la table `modules` (AD-04). Idempotent ; ne touche ni à l'activation ni aux rôles destinataires d'un module existant. */
  async sync(): Promise<void> {
    const roles = new Map((await this.prisma.role.findMany()).map((r) => [r.code, r.id]));
    const roleId = (code: string, moduleId: string) => {
      const id = roles.get(code);
      if (!id) throw new Error(`Module « ${moduleId} » : rôle inconnu « ${code} ».`);
      return id;
    };

    for (const { manifest: m } of this.discovered) {
      assertCompatible(m.id, m.minCoreVersion);
      const existing = await this.prisma.module.findUnique({ where: { code: m.id } });
      const shared = {
        name: m.name,
        description: m.description ?? null,
        version: m.version,
        row: m.row,
        sortOrder: m.order,
        route: m.route,
        core: m.core,
        installed: true,
      };

      if (!existing) {
        await this.prisma.module.create({
          data: {
            code: m.id,
            ...shared,
            enabled: m.core ? true : m.defaultEnabled,
            audience: { create: m.defaultRoles.map((c) => ({ roleId: roleId(c, m.id) })) },
          },
        });
        await this.audit.record({
          action: 'module.registered',
          objectType: 'module',
          objectId: m.id,
          details: { version: m.version },
        });
        this.log.log(`Module inscrit : ${m.id} ${m.version}`);
      } else {
        await this.prisma.module.update({
          where: { id: existing.id },
          data: { ...shared, ...(m.core ? { enabled: true } : {}) },
        });
        if (existing.version !== m.version) {
          await this.audit.record({
            action: 'module.version_changed',
            objectType: 'module',
            objectId: m.id,
            details: { from: existing.version, to: m.version },
          });
        }
      }
      await this.grantDefaultPermissions(m.id, m.permissions, roleId);
      await this.dropRetiredPermissions(m.id, Object.keys(m.permissions));
    }

    // Un module dont le dossier a disparu reste en base (données conservées) mais devient indisponible.
    await this.prisma.module.updateMany({
      where: { code: { notIn: this.discovered.map((d) => d.manifest.id) } },
      data: { installed: false },
    });
    this.invalidate();
  }

  /**
   * Accorde les permissions par défaut une seule fois par couple (permission, rôle) : un retrait fait ensuite par
   * l'administrateur est respecté, et un rôle ajouté plus tard à un manifeste reçoit tout de même son droit.
   * Les entrées anciennes (permission seule, contrat 1.2 et avant) valent pour tous les rôles, sauf le visiteur,
   * apparu en 1.3.0 (AD-11). Le visiteur ne reçoit jamais qu'un droit de lecture.
   */
  private async grantDefaultPermissions(
    moduleId: string,
    permissions: Record<string, string[]>,
    roleId: (code: string, moduleId: string) => string,
  ) {
    const key = `modules.${moduleId}.permissions`;
    const stored =
      ((await this.prisma.setting.findUnique({ where: { key } }))?.value as string[] | undefined) ??
      [];
    const known = new Set(stored);
    const isKnown = (permission: string, code: string) =>
      known.has(`${permission}@${code}`) || (known.has(permission) && code !== VISITOR_ROLE);

    const pairs: string[] = [];
    for (const [permission, codes] of Object.entries(permissions)) {
      for (const code of codes) {
        pairs.push(`${permission}@${code}`);
        if (isKnown(permission, code)) continue;
        if (code === VISITOR_ROLE && !isReadPermission(permission)) {
          throw new Error(
            `Module « ${moduleId} » : le visiteur ne peut recevoir que des droits de lecture (« ${permission} »).`,
          );
        }
        await this.prisma.rolePermission.upsert({
          where: { roleId_permission: { roleId: roleId(code, moduleId), permission } },
          update: {},
          create: { roleId: roleId(code, moduleId), permission },
        });
      }
    }
    const next = [...new Set([...stored.filter((e) => e.includes('@')), ...pairs])].sort();
    if (next.length !== stored.length || next.some((e, i) => e !== [...stored].sort()[i])) {
      await this.prisma.setting.upsert({
        where: { key },
        update: { value: next },
        create: { key, value: next },
      });
    }
  }

  /**
   * Retire des rôles les droits qu'un module ne déclare plus (renommés ou supprimés dans une nouvelle version) : un
   * droit orphelin resterait dans la liste d'un rôle et ferait refuser l'enregistrement de ses droits. Seuls les droits
   * du module (préfixe « <id>. ») sont concernés ; ceux d'un module absent ne sont pas touchés.
   */
  private async dropRetiredPermissions(moduleId: string, declared: string[]) {
    const { count } = await this.prisma.rolePermission.deleteMany({
      where: { permission: { startsWith: `${moduleId}.`, notIn: declared } },
    });
    if (count > 0)
      this.log.log(`Module ${moduleId} : ${count} droit(s) retiré(s) car plus déclaré(s).`);
  }

  /** Permissions déclarées par les manifestes des modules installés, avec leur module. */
  declaredPermissions(): { permission: string; module: string }[] {
    return this.discovered.flatMap((d) =>
      Object.keys(d.manifest.permissions).map((permission) => ({
        permission,
        module: d.manifest.id,
      })),
    );
  }

  /** Types de notification déclarés par les manifestes des modules installés : type → libellé et module. */
  declaredNotificationTypes(): Map<string, { label: string; module: string }> {
    return new Map(
      this.discovered.flatMap((d) =>
        d.manifest.notificationTypes.map(
          (n) => [n.type, { label: n.label, module: d.manifest.id }] as const,
        ),
      ),
    );
  }

  /** Blocs d'accueil déclarés par les manifestes des modules installés. */
  declaredHomeBlocks(): {
    module: string;
    id: string;
    title: string;
    order: number;
    column: 'main' | 'side';
  }[] {
    return this.discovered.flatMap((d) =>
      d.manifest.homeBlocks.map((b) => ({ module: d.manifest.id, ...b })),
    );
  }

  /**
   * Modules que cet utilisateur voit : installés, activés ou « bientôt disponibles », dont il est destinataire
   * (l'administrateur voit tout). Source commune du menu et de la page d'accueil.
   */
  async visibleFor(roles: string[]): Promise<ModuleState[]> {
    const isAdmin = roles.includes('admin');
    return [...(await this.states()).values()]
      .filter((m) => m.installed && (m.enabled || m.comingSoon))
      .filter(
        (m) => isAdmin || m.audience.length === 0 || m.audience.some((r) => roles.includes(r)),
      )
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  invalidate() {
    this.loadedAt = 0;
  }

  async states(): Promise<Map<string, ModuleState>> {
    if (Date.now() - this.loadedAt > CACHE_TTL_MS) {
      const rows = await this.prisma.module.findMany({
        include: { audience: { include: { role: true } } },
      });
      const manifests = new Map(this.discovered.map((d) => [d.manifest.id, d.manifest]));
      this.cache = new Map(
        rows.map((r) => [
          r.code,
          {
            id: r.code,
            name: r.name,
            description: r.description,
            version: r.version,
            row: r.row,
            order: r.sortOrder,
            route: r.route,
            enabled: r.enabled,
            installed: r.installed,
            core: r.core,
            comingSoon: manifests.get(r.code)?.comingSoon ?? false,
            audience: r.audience.map((a) => a.role.code).sort(),
          },
        ]),
      );
      this.loadedAt = Date.now();
    }
    return this.cache;
  }
}
