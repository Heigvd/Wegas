import { LanguagesTranslations } from './definitions';

export const languagesTranslationsEN: LanguagesTranslations = {
  warningCopy: (from: string, to: string) =>
    `Are you sure that you want to copy translations from ${from} to ${to}? Translations will be overriden!`,
  warningDelete: (language: string, outdated: boolean) =>
    `Are you sure that you want to delete all ${
      outdated ? 'outdated ' : ''
    }translations of ${language}?`,
  outdated: 'Outdated',
  upToDate: 'Up to date',
  noTranslation: 'Not translated',
  saveTranslations: 'Save translations',
  clearTranslations: 'Clear translations',
  outdatedTranslations: 'Outdated translations',
  allTranslations: 'All translations',
  translateFrom: 'Translate from',
  swapLanguages: (first: string, second: string) =>
    `Swap the order of ${first} and ${second}`,
  copyFrom: 'Copy from',
  CONTENT_EDITOR: 'Content editor',
  SCENARIO_EDITOR: 'Scenario editor',
  translationManagement: 'Translation management',
  outdateOthersQuestion: (languages: string, nb?: number) =>
    nb && nb > 1
      ? `Mark ${languages} as outdated for the ${nb} fields concerned?`
      : `Mark ${languages} as outdated for this field?`,
  outdateOthersYes: 'Yes, mark as outdated',
  outdateOthersNo: 'No, just save',
  markAsOutdated: 'Mark as outdated',
  markAsUpToDate: 'Mark as up to date',
  undoModifications: 'Undo modifications',
  saveModifications: 'Save modifications',
  unsavedModifications: 'Unsaved changes',
  nbUnsavedModifications: (nb: number) =>
    `${nb} unsaved ${nb > 1 ? 'changes' : 'change'}`,
  filterAll: 'All',
  filterOutdated: 'Outdated',
  filterUntranslated: 'Not translated',
  filterUnsaved: 'Unsaved',
  noFilterResult: 'No field matches this filter.',
  showMoreFields: (nbRemaining: number) =>
    `Show more fields (${nbRemaining} remaining)`,
  previousOutdated: 'Previous outdated',
  nextOutdated: 'Next outdated',
  outdatedPosition: (position: number, total: number) =>
    total > 0 ? `Outdated ${position || '–'} / ${total}` : 'None outdated',
  expandAll: 'Expand all',
  collapseAll: 'Collapse all',
};
