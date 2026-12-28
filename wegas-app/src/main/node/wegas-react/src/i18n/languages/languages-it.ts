import { LanguagesTranslations } from './definitions';

export const languagesTranslationsIT: LanguagesTranslations = {
  warningCopy: (from: string, to: string) =>
    `Sei sicuro di voler copiare le traduzioni da ${from} a ${to}. Le traduzioni saranno sovrascritte!`,
  warningDelete: (language: string, outdated: boolean) =>
    `Sei sicuro di voler eliminare tutte le traduzioni ${
      outdated ? 'obsolete ' : ''
    } di ${language}?`,
  outdated: 'Obsoleto',
  upToDate: 'Aggiornato',
  noTranslation: 'Non tradotto',
  saveTranslations: 'Salvare le traduzioni',
  clearTranslations: 'Cancellare le traduzioni',
  outdatedTranslations: 'Traduzioni obsolete',
  allTranslations: 'Tutte le traduzioni',
  translateFrom: 'Tradurre da',
  swapLanguages: (first: string, second: string) =>
    `Invertire l'ordine di ${first} e ${second}`,
  copyFrom: 'Copiare da',
  CONTENT_EDITOR: 'Editore di contenuti',
  SCENARIO_EDITOR: 'Editore di scenario',
  translationManagement: 'Gestione delle traduzioni',
  outdateOthersQuestion: (languages: string, nb?: number) =>
    nb && nb > 1
      ? `Contrassegnare ${languages} come obsoleto per i ${nb} campi interessati?`
      : `Contrassegnare ${languages} come obsoleto per questo campo?`,
  outdateOthersYes: 'Sì, contrassegnare come obsoleto',
  outdateOthersNo: 'No, salvare soltanto',
  markAsOutdated: 'Impostare obsoleto',
  markAsUpToDate: 'Impostare aggiornato',
  undoModifications: 'Annullare le modifiche',
  saveModifications: 'Salvare le modifiche',
  unsavedModifications: 'Modifiche non salvate',
  nbUnsavedModifications: (nb: number) =>
    `${nb} ${nb > 1 ? 'modifiche non salvate' : 'modifica non salvata'}`,
  filterAll: 'Tutti',
  filterOutdated: 'Obsoleti',
  filterUntranslated: 'Non tradotti',
  filterUnsaved: 'Non salvati',
  noFilterResult: 'Nessun campo corrisponde a questo filtro.',
  showMoreFields: (nbRemaining: number) =>
    `Mostra altri campi (${nbRemaining} rimanenti)`,
  previousOutdated: 'Obsoleto precedente',
  nextOutdated: 'Obsoleto successivo',
  outdatedPosition: (position: number, total: number) =>
    total > 0 ? `Obsoleto ${position || '–'} / ${total}` : 'Nessun obsoleto',
  expandAll: 'Espandi tutto',
  collapseAll: 'Comprimi tutto',
};
