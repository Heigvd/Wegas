export interface LanguagesTranslations {
  warningCopy: (from: string, to: string) => string;
  warningDelete: (language: string, outdated: boolean) => string;
  outdated: string;
  upToDate: string;
  noTranslation: string;
  saveTranslations: string;
  clearTranslations: string;
  outdatedTranslations: string;
  allTranslations: string;
  translateFrom: string;
  swapLanguages: (first: string, second: string) => string;
  copyFrom: string;
  CONTENT_EDITOR: string;
  SCENARIO_EDITOR: string;
  translationManagement: string;
  outdateOthersQuestion: (languages: string, nb?: number) => string;
  outdateOthersYes: string;
  outdateOthersNo: string;
  markAsOutdated: string;
  markAsUpToDate: string;
  undoModifications: string;
  saveModifications: string;
  unsavedModifications: string;
  nbUnsavedModifications: (nb: number) => string;
  filterAll: string;
  filterOutdated: string;
  filterUntranslated: string;
  filterUnsaved: string;
  noFilterResult: string;
  showMoreFields: (nbRemaining: number) => string;
  previousOutdated: string;
  nextOutdated: string;
  /** position is 0 when no outdated translation is selected */
  outdatedPosition: (position: number, total: number) => string;
  expandAll: string;
  collapseAll: string;
}
