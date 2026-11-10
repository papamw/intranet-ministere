/**
 * Version du contrat du noyau (manifeste, `SearchProvider`, événements — EM-06).
 * Un changement incompatible augmente la version majeure ; le démarrage refuse un module
 * dont `minCoreVersion` n'est pas satisfaite.
 */
export const CORE_VERSION = '1.4.0';

/*
 * Historique du contrat :
 *  1.0.0 — manifeste, droits, audit, menu.
 *  1.1.0 — `notificationTypes` (EF-05) et `homeBlocks` (EF-14) ajoutés au manifeste ; file de tâches et notifications du noyau.
 *  1.2.0 — `FilesService` (dépôt, analyse antivirus, quarantaine, téléchargement — AD-08, ES-05) et `registerOwner`.
 *  1.3.0 — lecture libre (AD-11) : rôle `visitor`, `@OpenRead()`, `permissionsOf()` ; `HomeContext.userId` peut être vide.
 *  1.4.0 — recherche globale (EF-04) : `SearchRegistry.register` et fournisseurs de recherche ; `FilesService` accepte `extensions` et `maxMb` par module.
 */
