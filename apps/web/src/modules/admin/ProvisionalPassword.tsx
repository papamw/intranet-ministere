import { useState } from 'react';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';

const t = fr.admin.users;

/** Mot de passe provisoire affiché une seule fois, avec un bouton pour le copier. */
export function ProvisionalPassword({
  title,
  password,
  onClose,
}: {
  title: string;
  password: string;
  onClose(): void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={ui.notice} role="status">
      <div className={ui.stack}>
        <strong>{title}</strong>
        <div className={ui.row}>
          <span>{t.provisional} :</span>
          <span className={ui.secret}>{password}</span>
          <button
            type="button"
            className={ui.btnSecondary}
            onClick={() => {
              void navigator.clipboard?.writeText(password).then(() => setCopied(true));
            }}
          >
            {copied ? t.copied : t.copy}
          </button>
        </div>
        <span>{t.provisionalHelp}</span>
        <div>
          <button type="button" className={ui.btnSecondary} onClick={onClose}>
            {fr.admin.common.close}
          </button>
        </div>
      </div>
    </div>
  );
}
