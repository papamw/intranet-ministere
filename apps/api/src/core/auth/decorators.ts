import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'auth:public';
export const PERMISSIONS = 'auth:permissions';
export const ALLOW_PASSWORD_CHANGE = 'auth:allow-password-change';

/** Route accessible sans session. Toute autre route exige une session valide (ES-03). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Permissions nommées (`<module>.<action>`) exigées pour appeler la route (AD-06). */
export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS, permissions);

/** Route utilisable même quand l'agent doit encore changer son mot de passe provisoire (EF-02). */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);
