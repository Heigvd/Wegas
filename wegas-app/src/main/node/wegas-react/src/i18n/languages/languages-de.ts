import { LanguagesTranslations } from './definitions';

export const languagesTranslationsDE: LanguagesTranslations = {
  warningCopy: (from: string, to: string) =>
    `Sind Sie sicher, dass Sie die Übersetzungen von ${from} nach ${to} kopieren möchten? Die Übersetzungen werden überschrieben!`,
  warningDelete: (language: string, outdated: boolean) =>
    `Sind Sie sicher, dass Sie alle ${
      outdated ? 'veralteten ' : ''
    } Übersetzungen von ${language} löschen möchten?`,
  outdated: 'Veraltet',
  upToDate: 'Gültig',
  noTranslation: 'Nicht übersetzt',
  saveTranslations: 'Übersetzung speichern',
  clearTranslations: 'Übersetzungen löschen',
  outdatedTranslations: 'Veraltete Übersetzungen',
  allTranslations: 'Alle Übersetzungen',
  translateFrom: 'Übersetzen von',
  swapLanguages: (first: string, second: string) =>
    `Reihenfolge von ${first} und ${second} vertauschen`,
  copyFrom: 'Kopieren von',
  CONTENT_EDITOR: 'Redakteur für Inhalte',
  SCENARIO_EDITOR: 'Redakteur für Szenario',
  translationManagement: 'Übersetzungsmanagement',
  outdateOthersQuestion: (languages: string, nb?: number) =>
    nb && nb > 1
      ? `${languages} für die ${nb} betroffenen Felder als veraltet markieren?`
      : `${languages} für dieses Feld als veraltet markieren?`,
  outdateOthersYes: 'Ja, als veraltet markieren',
  outdateOthersNo: 'Nein, nur speichern',
  markAsOutdated: 'Als veraltet markieren',
  markAsUpToDate: 'Als gültig markieren',
  undoModifications: 'Änderungen zurücknehmen',
  saveModifications: 'Änderungen speichern',
  unsavedModifications: 'Nicht gespeicherte Änderungen',
  nbUnsavedModifications: (nb: number) =>
    `${nb} nicht gespeicherte ${nb > 1 ? 'Änderungen' : 'Änderung'}`,
};
