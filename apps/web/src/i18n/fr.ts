/** Textes de l'interface (ENF-07) : isolés ici pour pouvoir ajouter une langue (le wolof, par exemple). */
export const fr = {
  appName: 'Intranet',
  ministry: 'Infrastructures, Transports Terrestres et Aériens',
  loading: 'Chargement…',
  errors: {
    generic: 'Une erreur est survenue. Réessayez dans un instant.',
    network: 'Impossible de joindre le serveur. Vérifiez votre connexion au réseau du ministère.',
  },
  login: {
    title: 'Connexion',
    intro: 'Connectez-vous avec votre matricule ou votre courriel professionnel.',
    identifier: 'Matricule ou courriel',
    password: 'Mot de passe',
    submit: 'Se connecter',
    submitting: 'Connexion en cours…',
    expired: 'Votre session a expiré. Reconnectez-vous pour continuer.',
    required: 'Renseignez votre identifiant et votre mot de passe.',
  },
  changePassword: {
    title: 'Changer le mot de passe',
    introForced:
      'Votre mot de passe est provisoire : choisissez un mot de passe personnel pour continuer.',
    intro: 'Choisissez un nouveau mot de passe.',
    current: 'Mot de passe actuel',
    next: 'Nouveau mot de passe',
    confirm: 'Confirmer le nouveau mot de passe',
    hint: 'Au moins 12 caractères.',
    submit: 'Enregistrer le mot de passe',
    submitting: 'Enregistrement…',
    tooShort: 'Le nouveau mot de passe doit comporter au moins 12 caractères.',
    mismatch: 'Les deux saisies du nouveau mot de passe ne correspondent pas.',
    currentRequired: 'Renseignez votre mot de passe actuel.',
    logout: 'Se déconnecter',
  },
  user: {
    menu: 'Menu de l’utilisateur',
    changePassword: 'Changer le mot de passe',
    logout: 'Se déconnecter',
    roles: {
      admin: 'Administrateur',
      editor: 'Éditeur',
      contributor: 'Contributeur',
      agent: 'Agent',
    },
  },
  nav: {
    retry: 'Réessayer',
    comingSoon: 'bientôt disponible',
    menuLoading: 'Chargement du menu…',
    menuError: 'Le menu n’a pas pu être chargé.',
  },
  pages: {
    notFound: 'Page introuvable',
    emptyModule: 'Le contenu de ce module sera réalisé prochainement.',
    notFoundText: 'La page demandée n’existe pas ou n’est pas disponible.',
  },
} as const;
