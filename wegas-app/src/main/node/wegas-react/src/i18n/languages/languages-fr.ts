import { LanguagesTranslations } from './definitions';

export const languagesTranslationsFR: LanguagesTranslations = {
  warningCopy: (from: string, to: string) =>
    `Êtes-vous sur de vouloir copier les traduction de ${from} vers ${to}? Les traduction actuelles seront écrasées!`,
  warningDelete: (language: string, outdated: boolean) =>
    `Êtes-vous sur de vouloir supprimer toutes les traductions ${
      outdated ? 'obsolètes ' : ''
    } de ${language}?`,
  outdated: 'Obsolète',
  upToDate: 'À jour',
  noTranslation: 'Non traduit',
  saveTranslations: 'Sauvegarder les traductions',
  clearTranslations: 'Supprimer les traductions',
  outdatedTranslations: 'Traductions obsolètes',
  allTranslations: 'Toutes les traductions',
  translateFrom: 'Traduire depuis',
  swapLanguages: (first: string, second: string) =>
    `Inverser l'ordre de ${first} et ${second}`,
  copyFrom: 'Copier à partir de',
  CONTENT_EDITOR: 'Editeur de contenu',
  SCENARIO_EDITOR: 'Editeur de scénario',
  translationManagement: 'Gestion de la traduction',
  outdateOthersQuestion: (languages: string, nb?: number) =>
    nb && nb > 1
      ? `Rendre ${languages} obsolète pour les ${nb} champs concernés ?`
      : `Rendre ${languages} obsolète pour ce champ ?`,
  outdateOthersYes: 'Oui, rendre obsolète',
  outdateOthersNo: 'Non, juste enregistrer',
  markAsOutdated: 'Marquer comme obsolète',
  markAsUpToDate: 'Marquer comme à jour',
  undoModifications: 'Annuler les modifications',
  saveModifications: 'Sauvegarder les modifications',
  unsavedModifications: 'Modifications non enregistrées',
  nbUnsavedModifications: (nb: number) =>
    `${nb} ${nb > 1 ? 'modifications non enregistrées' : 'modification non enregistrée'}`,
  filterAll: 'Tout',
  filterOutdated: 'Obsolètes',
  filterUntranslated: 'Non traduits',
  filterUnsaved: 'Non enregistrés',
  noFilterResult: 'Aucun champ ne correspond à ce filtre.',
  showMoreFields: (nbRemaining: number) =>
    `Afficher plus de champs (${nbRemaining} restants)`,
  previousOutdated: 'Obsolète précédent',
  nextOutdated: 'Obsolète suivant',
  outdatedPosition: (position: number, total: number) =>
    total > 0 ? `Obsolète ${position || '–'} / ${total}` : 'Aucun obsolète',
  expandAll: 'Tout ouvrir',
  collapseAll: 'Tout fermer',
};
