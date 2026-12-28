import { parse } from '@babel/parser';
import { css, cx } from '@emotion/css';
import { produce } from 'immer';
import { isArray } from 'lodash-es';
import * as React from 'react';
import { IResult } from 'wegas-ts-api';
import {
  IInScriptUpdate,
  ITranslationUpdate,
  LanguagesAPI,
} from '../../../API/languages.api';
import { IManagedResponse } from '../../../API/rest';
import { DropMenu } from '../../../Components/DropMenu';
import { useGameModel } from '../../../Components/Hooks/useGameModel';
import {
  useEditableLanguages,
  useTranslatableLanguages,
} from '../../../Components/Hooks/useLanguages';
import HTMLEditor from '../../../Components/HTML/HTMLEditor';
import { CheckBox } from '../../../Components/Inputs/Boolean/CheckBox';
import { Button } from '../../../Components/Inputs/Buttons/Button';
import { IconButton } from '../../../Components/Inputs/Buttons/IconButton';
import { SimpleInput } from '../../../Components/Inputs/SimpleInput';
import { TumbleLoader } from '../../../Components/Loader';
import { useOkCancelModal } from '../../../Components/Modal';
import { themeVar } from '../../../Components/Theme/ThemeVars';
import { Toolbar } from '../../../Components/Toolbar';
import {
  componentMarginRight,
  defaultMargin,
  defaultMarginLeft,
  defaultMarginTop,
  defaultPadding,
  defaultPaddingLeft,
  defaultPaddingRight,
  expandWidth,
  flex,
  flexBetween,
  flexColumn,
  flexRow,
  forceScrollY,
  itemCenter,
  justifyStart,
  layoutStyle,
  mediumPadding_notBottom,
  mediumPadding_sides,
  secondaryButtonStyle,
} from '../../../css/classes';
import { RootState, dispatch, store } from '../../../store/store';
import { editGameModel } from '../../../store/slices/gameModel';
import { manageResponseHandler } from '../../../store/managedResponse';
import { entityIs } from '../../../data/entities';
import { unsafeTranslate } from '../../../data/i18n';
import { editorLabel } from '../../../data/methods/VariableDescriptorMethods';
import { LanguagesState } from '../../../store/slices/languages';
import { selectCurrentGameModel } from '../../../store/slices/gameModel';
import { selectDescriptor } from '../../../store/slices/variableDescriptors';

import {
  deepEqual,
  useAppSelector,
  useDataSelector,
} from '../../../store/hooks';
import { wwarn } from '../../../Helper/wegaslog';
import sanitize, { toFullUrl } from '../../../Helper/sanitize';
import { commonTranslations } from '../../../i18n/common/common';
import { useInternalTranslate } from '../../../i18n/internalTranslator';
import { languagesTranslations } from '../../../i18n/languages/languages';
import getEditionConfig, { getIcon } from '../../editionConfig';
import { borderBottom } from '../FormView/commonView';
import { generateCode } from '../FormView/Script/Expressions/astManagement';
import {
  Attributes,
  generateSchema,
  parseCode,
} from '../FormView/Script/Expressions/expressionEditorHelpers';
import { isClientMode } from '../FormView/Script/Script';
import { IconComp, withDefault } from '../Views/FontAwesome';
import {
  isEditingVariable,
  selectEdition,
} from '../../../store/slices/edition';

const langaugeVisitorHeaderStyle = css({
  borderBottom: `solid 1px ${themeVar.colors.PrimaryColor}`,
  marginTop: '0.5em',
  fontWeight: 700,
});

const selectedLangaugeVisitorHeaderStyle = css({
  backgroundColor: themeVar.colors.HoverColor,
  color: themeVar.colors.HoverTextColor,
});

const languageChoiceCbxStyle = css({
  textTransform: 'capitalize',
  margin: '.5rem 1rem',
  padding: '5px 10px',
  border: '1px solid ' + themeVar.colors.DisabledColor,
  borderRadius: themeVar.dimensions.BorderRadius,
});

const translationContainerStyle = (nbLanguages: number) => {
  return css({
    display: 'grid',
    // Equal-width columns: minmax(0, 1fr) keeps the split even regardless of content size
    gridTemplateColumns: `repeat(${nbLanguages}, minmax(0, 1fr))`,
  });
};

const rowSpanStyle = (nbLanguages: number) =>
  css({
    gridColumnStart: 1,
    gridColumnEnd: nbLanguages + 1,
  });

const depthMarginStyle = (depth: number) =>
  css({
    marginLeft: depth + 'em',
  });

const inputStyle = css({
  // Lighter than SecondaryBackgroundColor, the lightest grey of the theme
  backgroundColor: `color-mix(in srgb, ${themeVar.colors.SecondaryBackgroundColor} 50%, ${themeVar.colors.BackgroundColor})`,
});

type TranslationState = 'upToDate' | 'outdated' | 'untranslated';

const translationCardStyle = css({
  // Always keep a border so that the content does not move between states
  border: '1px solid transparent',
  borderRadius: themeVar.dimensions.BorderRadius,
  // Keeps the name of the variable visible when navigating to one of its cards
  scrollMarginTop: '10em',
});

const outdatedCardStyle = css({
  backgroundColor: `color-mix(in srgb, ${themeVar.colors.WarningColor} 15%, ${themeVar.colors.BackgroundColor})`,
  borderColor: themeVar.colors.WarningColor,
});

const untranslatedCardStyle = css({
  border: '1px dashed ' + themeVar.colors.DisabledColor,
});

const unsavedCardStyle = css({
  border: '1px solid ' + themeVar.colors.PrimaryColor,
});

const unsavedNoteStyle = css({
  color: themeVar.colors.PrimaryColorShade,
  fontSize: '12px',
  fontStyle: 'italic',
});

const questionStyle = css({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '8px',
  marginTop: '4px',
  padding: '8px 10px',
  border: '1px solid ' + themeVar.colors.PrimaryColor,
  borderRadius: themeVar.dimensions.BorderRadius,
  backgroundColor: themeVar.colors.BackgroundColor,
  fontSize: '14px',
});

const targetCardStyle = css({
  boxShadow: `0 0 0 3px ${themeVar.colors.HeaderColor}`,
});

const filterBarStyle = css({
  flexWrap: 'wrap',
  gap: '6px',
  // Aligned with the title and the cards
  padding: '10px 1.5em 10px calc(1.5em + 5px)',
  boxSizing: 'border-box',
  fontSize: '13px',
  '& button.wegas-btn': {
    fontSize: '13px',
  },
});

const cardHeaderStyle = css({
  gap: '8px',
  marginBottom: '4px',
});

const cardLabelStyle = css({
  flexWrap: 'wrap',
  gap: '4px 8px',
});

const untranslatedLabelStyle = css({
  fontSize: '12px',
  opacity: 0.7,
});

const statusSelectorStyle = css({
  display: 'inline-flex',
  flexShrink: 0,
  overflow: 'hidden',
  border: '1px solid ' + themeVar.colors.DisabledColor,
  borderRadius: themeVar.dimensions.BorderRadius,
  '&.outdated': {
    borderColor: themeVar.colors.WarningColor,
  },
  '&.disabled': {
    opacity: 0.5,
  },
  '& > button': {
    border: 'none',
    padding: '3px 8px',
    backgroundColor: 'transparent',
    color: `color-mix(in srgb, ${themeVar.colors.DarkTextColor} 70%, transparent)`,
    fontFamily: themeVar.others.TextFont2,
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: 1.3,
    cursor: 'default',
    // Only the other status is clickable, not the current one
    '&[aria-pressed="false"]:not(:disabled)': {
      cursor: 'pointer',
      '&:hover, &:focus-visible': {
        color: themeVar.colors.DarkTextColor,
      },
    },
    '&:focus-visible': {
      outline: `2px solid ${themeVar.colors.PrimaryColor}`,
      outlineOffset: '-2px',
    },
    '&[aria-pressed="true"]': {
      backgroundColor: `color-mix(in srgb, ${themeVar.colors.DarkTextColor} 12%, transparent)`,
      color: themeVar.colors.DarkTextColor,
    },
  },
  '&.outdated > button[aria-pressed="true"]': {
    backgroundColor: themeVar.colors.WarningColor,
    // Dark in every theme mode, to stay readable on the warning color
    color: `color-mix(in srgb, ${themeVar.colors.WarningColor} 20%, black)`,
  },
});

/**
 * Tells if a translation has nothing to display.
 * An empty HTML editor may still contain tags, but medias count as content.
 */
function isBlankTranslation(
  value: string | null | undefined,
  view: I18nViewType,
) {
  if (value == null) {
    return true;
  }
  const text =
    view === 'i18nhtml'
      ? value
          .replace(/<(?!(?:img|video|audio|iframe|source)\b)[^>]*>/gi, '')
          .replace(/&nbsp;/gi, ' ')
      : value;
  return text.trim() === '';
}

/**
 * The state always describes the saved translation, not the edited one
 */
function getTranslationState(
  trContent: ITranslatableContent,
  languageCode: string,
  view: I18nViewType,
): TranslationState {
  const translatedElsewhere = Object.entries(trContent.translations).some(
    ([code, tr]) =>
      code !== languageCode && !isBlankTranslation(tr.translation, view),
  );
  return isBlankTranslation(unsafeTranslate(trContent, languageCode), view) &&
    translatedElsewhere
    ? 'untranslated'
    : trContent.translations[languageCode]?.status?.includes('outdate')
    ? 'outdated'
    : 'upToDate';
}

function isLanguageEditable(
  languageCode: string,
  editableLanguages: LanguagesState['editableLanguages'],
) {
  return (
    editableLanguages != null &&
    (editableLanguages === 'all' || editableLanguages.includes(languageCode))
  );
}

type I18nViewType = 'i18nstring' | 'i18nhtml';

interface SharedItemViewProps {
  language: IGameModelLanguage;
  label: string;
  view: I18nViewType;
}

interface TranslationStatusProps {
  state: TranslationState;
  disabled: boolean;
  onChange: (upToDate: boolean) => void;
}

function TranslationStatus({
  state,
  disabled,
  onChange,
}: TranslationStatusProps) {
  const i18nValues = useInternalTranslate(languagesTranslations);

  if (state === 'untranslated') {
    return (
      <span className={untranslatedLabelStyle}>{i18nValues.noTranslation}</span>
    );
  }

  const upToDate = state === 'upToDate';

  return (
    <div
      role="group"
      className={cx(statusSelectorStyle, { outdated: !upToDate, disabled })}
    >
      <button
        type="button"
        aria-pressed={upToDate}
        title={upToDate ? undefined : i18nValues.markAsUpToDate}
        disabled={disabled}
        onClick={() => !upToDate && onChange(true)}
      >
        {i18nValues.upToDate}
      </button>
      <button
        type="button"
        aria-pressed={!upToDate}
        title={upToDate ? i18nValues.markAsOutdated : undefined}
        disabled={disabled}
        onClick={() => upToDate && onChange(false)}
      >
        {i18nValues.outdated}
      </button>
    </div>
  );
}

interface OutdateOthersQuestionProps {
  /** codes of the languages that would become outdated */
  codes: string[];
  /** number of fields about to be saved, when saving a whole language */
  nbFields?: number;
  onAnswer: (outdateOthers: boolean) => void;
}

/**
 * Asks, when saving a text, if its translations must become outdated
 */
function OutdateOthersQuestion({
  codes,
  nbFields,
  onAnswer,
}: OutdateOthersQuestionProps) {
  const i18nValues = useInternalTranslate(languagesTranslations);
  const question = i18nValues.outdateOthersQuestion(codes.join(', '), nbFields);

  return (
    <div role="group" aria-label={question} className={questionStyle}>
      <span className={css({ flex: '1 1 200px' })}>{question}</span>
      <Button
        label={i18nValues.outdateOthersYes}
        onClick={() => onAnswer(true)}
      />
      <Button
        label={i18nValues.outdateOthersNo}
        className={secondaryButtonStyle}
        onClick={() => onAnswer(false)}
      />
    </div>
  );
}

const htmlPreviewStyle = css({
  minHeight: '2.5em',
  padding: '5px 10px',
  border: '1px solid ' + themeVar.colors.DisabledColor,
  borderRadius: themeVar.dimensions.BorderRadius,
  backgroundColor: themeVar.colors.BackgroundColor,
  overflowWrap: 'anywhere',
  '& img': {
    maxWidth: '100%',
  },
});

const htmlPreviewEditableStyle = css({
  cursor: 'text',
  '&:hover, &:focus': {
    borderColor: themeVar.colors.PrimaryColor,
    outline: 'none',
  },
});

const htmlPreviewEmptyStyle = css({
  fontStyle: 'italic',
  color: themeVar.colors.DisabledColor,
});

interface HTMLPreviewProps {
  value: string | null;
  disabled: boolean;
  emptyLabel: string;
  onEdit: () => void;
}

/**
 * Read-only rendering of an HTML translation, replaced by the editor on click
 */
const HTMLPreview = React.memo(function HTMLPreview({
  value,
  disabled,
  emptyLabel,
  onEdit,
}: HTMLPreviewProps) {
  const html = React.useMemo(
    () => (value ? sanitize(toFullUrl(value)) : ''),
    [value],
  );

  // Links in the content must not navigate away from the editor
  // (unsaved modifications would be lost): a click on them opens the editor instead
  const onClick = (e: React.MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('a') != null) {
      e.preventDefault();
    }
    if (!disabled) {
      onEdit();
    }
  };

  const editProps = disabled
    ? { onClick }
    : {
        role: 'button',
        tabIndex: 0,
        onClick,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onEdit();
          }
        },
      };

  return html ? (
    <div
      className={cx(htmlPreviewStyle, {
        [htmlPreviewEditableStyle]: !disabled,
      })}
      dangerouslySetInnerHTML={{ __html: html }}
      {...editProps}
    />
  ) : (
    <div
      className={cx(htmlPreviewStyle, htmlPreviewEmptyStyle, {
        [htmlPreviewEditableStyle]: !disabled,
      })}
      {...editProps}
    >
      {emptyLabel}
    </div>
  );
});

interface TranslationItemViewProps extends SharedItemViewProps {
  value: string | null;
  state: TranslationState;
  disabledStatus: boolean;
  itemClassName?: string;
  rowSpanClassName: string;
  unsaved: boolean;
  translations: ITranslatableContent;
  disabled: boolean;
  onUndo: () => void;
  onSave: () => void;
  onValueChange: (value: string) => void;
  question: React.ReactNode;
  cardRef: React.Ref<HTMLDivElement>;
  /** the user just navigated to this card */
  isTarget: boolean;
  onStatusChange: (upToDate: boolean) => void;
  /** the user opened the HTML editor */
  editing: boolean;
  onEdit: () => void;
}

function TranslationItemView({
  label,
  value,
  language,
  translations,
  state,
  disabledStatus,
  itemClassName,
  unsaved,
  disabled,
  view,
  onUndo,
  onSave,
  onValueChange,
  question,
  cardRef,
  isTarget,
  onStatusChange,
  editing,
  onEdit,
}: TranslationItemViewProps) {
  const i18nValues = useInternalTranslate(languagesTranslations);
  const translatableLanguages = useTranslatableLanguages();
  const languages = useGameModel().languages;
  const availableLanguagesForTranslation = getAvailableLanguagesForTranslation(
    language,
    languages,
    Array.isArray(translatableLanguages) ? translatableLanguages : [],
  )
    .filter(language => translations.translations[language.code] != null)
    .map(language => ({
      language,
      translation: translations.translations[language.code].translation,
    }));

  return (
    <div
      ref={cardRef}
      className={cx(
        flex,
        flexColumn,
        defaultMargin,
        inputStyle,
        defaultPadding,
        translationCardStyle,
        {
          [outdatedCardStyle]: state === 'outdated',
          [untranslatedCardStyle]: state === 'untranslated',
          // Must stay last: an unsaved modification overrides any other border
          [unsavedCardStyle]: unsaved,
          [targetCardStyle]: isTarget,
        },
        itemClassName,
      )}
    >
      <div className={cx(flex, flexBetween, cardHeaderStyle)}>
        <div className={cx(flex, itemCenter, cardLabelStyle)}>
          {label}
          <TranslationStatus
            state={state}
            disabled={disabledStatus}
            onChange={onStatusChange}
          />
        </div>
        <div className={flex}>
          {!disabled && availableLanguagesForTranslation.length > 0 && (
            <DropMenu
              icon="language"
              tooltip={i18nValues.translateFrom + '…'}
              items={availableLanguagesForTranslation.map(lang => ({
                label: lang.language.lang,
                language: lang,
              }))}
              onSelect={item => {
                LanguagesAPI.translateText(
                  item.language.language.code,
                  language.code,
                  item.language.translation,
                ).then(res => {
                  onValueChange(String(res.text));
                });
              }}
            />
          )}
          <Button
            icon="undo"
            tooltip={i18nValues.undoModifications}
            disabled={!unsaved || disabled}
            onClick={onUndo}
          />
          <Button
            icon="save"
            tooltip={i18nValues.saveModifications}
            disabled={!unsaved || disabled}
            onClick={onSave}
          />
        </div>
      </div>
      {view === 'i18nhtml' ? (
        // Mounting a rich text editor is expensive: show a light preview until
        // the user wants to edit. Keep the editor while there are unsaved changes.
        editing || unsaved ? (
          <HTMLEditor
            value={value || ''}
            onChange={onValueChange}
            disabled={disabled}
            toolbarLayout="full"
            autoFocus={editing}
          />
        ) : (
          <HTMLPreview
            value={value}
            disabled={disabled}
            emptyLabel={i18nValues.noTranslation}
            onEdit={onEdit}
          />
        )
      ) : (
        <SimpleInput
          value={value || ''}
          onChange={value => onValueChange(String(value))}
          disabled={disabled}
        />
      )}
      {unsaved && (
        <span className={cx(unsavedNoteStyle, css({ marginTop: '4px' }))}>
          {i18nValues.unsavedModifications}
        </span>
      )}
      {question}
    </div>
  );
}

interface TranslationViewItemProps extends SharedItemViewProps {
  language: IGameModelLanguage;
  depth?: number;
  selectedLanguages: IGameModelLanguage[];
}

interface TranslatableScript {
  fieldName: string;
  index: number;
  parentClass: string;
  parentId: number;
}

interface PartialTranslationUpdate extends Omit<ITranslationUpdate, 'value'> {
  value: string | undefined;
}

interface PartialScriptUpdate extends Omit<IInScriptUpdate, 'value'> {
  value: string | undefined;
}

type UpdateTranslationsFN = (
  translationObject: PartialTranslationUpdate | PartialScriptUpdate,
) => void;

/**
 * A failed managed request does not reject: it gives no updated entity.
 * The modification must then be kept, not to lose the text.
 */
function hasBeenSaved(response: IManagedResponse) {
  return response.updatedEntities.length > 0;
}

/**
 * Save a text, which becomes up to date
 * @param outdateOthers if true, all its other translations become outdated
 */
function saveTranslation(
  update: ITranslationUpdate | IInScriptUpdate,
  outdateOthers: boolean,
) {
  return outdateOthers
    ? LanguagesAPI.outdateTranslations(update)
    : LanguagesAPI.setTranslationStatus(update, false);
}

/**
 * Identifies a translatable text inside the scripts of a variable
 */
function scriptKey({
  parentClass,
  parentId,
  fieldName,
  index,
}: TranslatableScript) {
  return [parentClass, parentId, fieldName, index].join('|');
}

/**
 * Identifies a translatable text, whatever the language
 */
function fieldKey(trContent: ITranslatableContent, script?: TranslatableScript) {
  return script
    ? 'InScriptUpdate|' + scriptKey(script)
    : 'TranslationUpdate|' + trContent.id;
}

/**
 * Identifies a translatable text in a given language
 */
function translationKey(languageCode: string, field: string) {
  return languageCode + '|' + field;
}

function variableKey(variableId: number) {
  return 'variable|' + variableId;
}

/**
 * Identifies a modification among all the languages.
 * Gives the same key as translationKey for the same text.
 */
function editionKey(
  update: Omit<ITranslationUpdate, 'value'> | Omit<IInScriptUpdate, 'value'>,
) {
  return [
    update.code,
    update['@class'],
    update['@class'] === 'TranslationUpdate' ? update.trId : scriptKey(update),
  ].join('|');
}

interface TranslatableContentViewProps extends TranslationViewItemProps {
  trContent: ITranslatableContent;
  script?: TranslatableScript;
}

function TranslatableContentView({
  trContent,
  label,
  language,
  depth,
  selectedLanguages,
  view,
  script,
}: TranslatableContentViewProps) {
  const languageCode = language.code;
  const translation = unsafeTranslate(trContent, languageCode);
  const editableLanguages = useEditableLanguages();
  const {
    editedTranslations,
    updateTranslations,
    clearSavedTranslation,
    outdatableLanguages,
  } = React.useContext(translationCTX);
  const { target, pendingScroll } = React.useContext(navigationCTX);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const languages = useGameModel().languages;
  const [asking, setAsking] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const startEditing = React.useCallback(() => setEditing(true), []);

  let editedTranslation: ITranslationUpdate | IInScriptUpdate | undefined;
  if (script == null) {
    editedTranslation =
      editedTranslations[languageCode]?.TranslationUpdate[
        String(trContent.id!)
      ];
  } else {
    editedTranslation =
      editedTranslations[languageCode]?.InScriptUpdate[scriptKey(script)];
  }

  const getValue = React.useCallback(
    (value: string | undefined): string | null => {
      return editedTranslation?.value == null
        ? value == null
          ? null
          : value
        : editedTranslation.value;
    },
    [editedTranslation],
  );

  const setValue = React.useCallback(
    (languageCode: string) => {
      return function (newValue: string | undefined) {
        // Going back to the saved text is not a modification anymore
        const value =
          (newValue || '') === (translation || '') ? undefined : newValue;
        if (newValue !== getValue(translation)) {
          updateTranslations(
            script
              ? {
                  '@class': 'InScriptUpdate',
                  code: languageCode,
                  value,
                  ...script,
                }
              : {
                  '@class': 'TranslationUpdate',
                  code: languageCode,
                  trId: trContent.id!,
                  value,
                },
          );
        }
      };
    },
    [getValue, script, trContent?.id, translation, updateTranslations],
  );

  const state = getTranslationState(trContent, languageCode, view);

  const translationObject: ITranslationUpdate | IInScriptUpdate = script
    ? {
        '@class': 'InScriptUpdate',
        code: languageCode,
        value: getValue(translation) || '',
        ...script,
      }
    : {
        '@class': 'TranslationUpdate',
        code: languageCode,
        trId: trContent.id!,
        value: getValue(translation) || '',
      };

  const unsaved = editedTranslation != null;

  // Languages that should be reviewed if this text changes. Nothing to ask when
  // this text is itself a translation being completed or updated.
  const codesToOutdate =
    state === 'upToDate'
      ? languages
          .map(({ code }) => code)
          .filter(code => {
            const other = trContent.translations[code];
            return (
              code !== languageCode &&
              !isBlankTranslation(other?.translation, view) &&
              !other?.status?.includes('outdate')
            );
          })
      : [];

  // Let the header know what to ask when saving the whole language
  const key = editionKey(translationObject);
  const joinedCodes = codesToOutdate.join(',');
  React.useEffect(() => {
    if (unsaved) {
      outdatableLanguages.current[key] = joinedCodes
        ? joinedCodes.split(',')
        : [];
    } else {
      delete outdatableLanguages.current[key];
      setAsking(false);
    }
  }, [joinedCodes, key, outdatableLanguages, unsaved]);

  const isTarget = target?.key === key;
  React.useEffect(() => {
    // Also runs when the card gets mounted by the navigation (closed folder)
    if (isTarget && pendingScroll.current === key) {
      pendingScroll.current = undefined;
      cardRef.current?.scrollIntoView();
    }
  }, [isTarget, key, pendingScroll, target]);

  function save(outdateOthers: boolean) {
    setAsking(false);
    // The preview comes back once saved: the editor stays while it is unsaved
    setEditing(false);
    saveTranslation(translationObject, outdateOthers).then(res => {
      manageResponseHandler(res);
      if (hasBeenSaved(res)) {
        clearSavedTranslation(translationObject);
      }
    });
  }

  return (
    <TranslationItemView
      language={language}
      translations={trContent}
      label={label}
      value={getValue(translation)}
      state={state}
      cardRef={cardRef}
      isTarget={isTarget}
      itemClassName={
        depth != null
          ? cx(depthMarginStyle(depth), defaultMarginTop)
          : undefined
      }
      rowSpanClassName={rowSpanStyle(selectedLanguages.length)}
      disabled={!isLanguageEditable(languageCode, editableLanguages)}
      disabledStatus={
        translation == null ||
        !isLanguageEditable(languageCode, editableLanguages)
      }
      unsaved={unsaved}
      view={view}
      editing={editing}
      onEdit={startEditing}
      onUndo={() => {
        setEditing(false);
        setValue(languageCode)(undefined);
      }}
      onSave={() => {
        if (codesToOutdate.length > 0) {
          // Clicking again on the save button closes the question
          setAsking(asking => !asking);
        } else {
          save(false);
        }
      }}
      question={
        asking &&
        unsaved &&
        codesToOutdate.length > 0 && (
          <OutdateOthersQuestion codes={codesToOutdate} onAnswer={save} />
        )
      }
      onValueChange={setValue(languageCode)}
      onStatusChange={upToDate => {
        // This request also writes the value: send the saved one, so that
        // changing the status never saves the current modifications
        LanguagesAPI.setTranslationStatus(
          { ...translationObject, value: translation || '' },
          !upToDate,
        ).then(res => {
          manageResponseHandler(res);
        });
      }}
    />
  );
}

type ExtractedAttributes = Partial<Record<string, ITranslatableContent>> & Attributes;

type TranslatableEntry = [
  string,
  { view?: { label?: string; type?: I18nViewType } } | undefined,
];

interface TranslatableExpression {
  attributes: ExtractedAttributes;
  translatableEntries: TranslatableEntry[];
  offsetIndex: number;
  script: string;
}

interface ExpressionViewProps
  extends Pick<
    TranslationViewItemProps,
    'language' | 'selectedLanguages'
  > {
  expression: TranslatableExpression;
  fieldName: string;
  parentDescriptor: IAbstractEntity;
  indexOffset: number;
}

function ExpressionView({
  expression,
  fieldName,
  parentDescriptor,
  language,
  selectedLanguages,
}: ExpressionViewProps) {
  const { visible } = React.useContext(navigationCTX);
  return (
    <div
      className={cx(
        flex,
        flexColumn,
        defaultMargin,
        defaultPadding,
        layoutStyle,
      )}
    >
      <div>
        {expression.translatableEntries.map(([k, v], i) => {
          let translatable : unknown = null;
          if(expression.attributes.arguments){
            translatable = expression.attributes.arguments[+k];
          }
          const viewLabel =
            v?.view?.label || expression.attributes.methodId || k;
          const view = v?.view?.type || 'i18nstring';
          const index = i + expression.offsetIndex;
          if(!entityIs(translatable, 'TranslatableContent')){
            wwarn('Translatable content is undefined. Likely data created with YUI');
            return<></>;
          }
          const script: TranslatableScript = {
            fieldName,
            index,
            parentClass: parentDescriptor['@class'],
            parentId: parentDescriptor.id!,
          };
          if (visible && !visible.fields.has(fieldKey(translatable, script))) {
            return null;
          }
          return (
            <TranslatableContentView
              key={String(parentDescriptor.id!) + fieldName + index + k}
              label={viewLabel}
              trContent={translatable}
              language={language}
              selectedLanguages={selectedLanguages}
              view={view}
              script={script}
            />
          );
        })}
      </div>
    </div>
  );
}

interface ParsedTranslatableScript {
  parentDescriptor: IAbstractEntity;
  expressions: TranslatableExpression[];
}

/**
 * Parsing a script (babel + schema generation) is expensive and the result
 * is the same for every displayed language: cache it per script object.
 * Script objects are replaced (not mutated) when the variable changes.
 */
let parsedScriptsCache = new WeakMap<
  IScript,
  Map<string, ParsedTranslatableScript>
>();

/**
 * Finds the expressions of a script which contain translatable texts
 * @param parent entity owning the script, see ScriptViewProps
 */
function parseTranslatableScript(
  value: IScript,
  fieldName: string,
  parent?: IAbstractEntity,
): ParsedTranslatableScript {
  let byField = parsedScriptsCache.get(value);
  if (byField == null) {
    byField = new Map();
    parsedScriptsCache.set(value, byField);
  }
  const cached = byField.get(fieldName);
  if (cached != null) {
    return cached;
  }

  const parentDescriptor = parent ?? selectDescriptor(value.parentId!)!;
  const parentSchema = (getEditionConfig(parentDescriptor)) as {
    properties: { [key: string]: { view: { mode: ScriptMode } } };
  };
  const mode = parentSchema.properties[fieldName].view.mode;
  const parsedExpressions = parse(value.content, {
    sourceType: isClientMode(mode) ? 'module' : 'script',
  }).program.body;

  const expressions: TranslatableExpression[] = [];
  let offsetIndex = 0;

  for (const expression of parsedExpressions) {
    let attributes = null;
    if(expression.start != null && expression.end != null){
      const expressionCode = value.content.substring(expression.start, expression.end);
      attributes = parseCode(expressionCode, mode) as
      | ExtractedAttributes
      | string;
    }

    if (attributes && typeof attributes !== 'string') {

      const schema = generateSchema(attributes, [], mode);
      const script = generateCode(attributes, schema);

      const translatableEntries = Object.entries(schema.properties?.arguments?.properties || {}).filter(
        ([k, v]) =>
          !isNaN(Number(k)) &&
          v &&
          (v.view?.type === 'i18nstring' || v.view?.type === 'i18nhtml' || v.view?.type === 'i18nfile'),
      ) as TranslatableEntry[];

      if (translatableEntries.length > 0) {
        expressions.push({
          attributes,
          translatableEntries,
          offsetIndex,
          script,
        });
      }

      offsetIndex += translatableEntries.length;
    }
  }

  const result = { parentDescriptor, expressions };
  byField.set(fieldName, result);
  return result;
}

/**
 * Lists the texts of an expression, as displayed by ExpressionView
 */
function getExpressionFields(
  { attributes, translatableEntries, offsetIndex }: TranslatableExpression,
  fieldName: string,
  parentDescriptor: IAbstractEntity,
): VariableField[] {
  return translatableEntries.flatMap(([k, v], i) => {
    const translatable: unknown = attributes.arguments?.[+k];
    return entityIs(translatable, 'TranslatableContent')
      ? {
          key: fieldKey(translatable, {
            fieldName,
            index: i + offsetIndex,
            parentClass: parentDescriptor['@class'],
            parentId: parentDescriptor.id!,
          }),
          trContent: translatable,
          view: v?.view?.type || 'i18nstring',
        }
      : [];
  });
}

interface ScriptViewProps extends Omit<TranslationViewItemProps, 'view'> {
  fieldName: string;
  value: IScript;
  /** Entity owning the script (a descriptor or a Result). Defaults to the descriptor matching the script's parentId */
  parent?: IAbstractEntity;
}

function ScriptView({
  value,
  fieldName,
  label,
  language,
  depth,
  selectedLanguages,
  parent,
}: ScriptViewProps) : JSX.Element {
  const { visible } = React.useContext(navigationCTX);
  const { parentDescriptor, expressions: allExpressions } =
    parseTranslatableScript(value, fieldName, parent);
  const expressions = visible
    ? allExpressions.filter(e =>
        getExpressionFields(e, fieldName, parentDescriptor).some(({ key }) =>
          visible.fields.has(key),
        ),
      )
    : allExpressions;

  return expressions.length > 0 ? (
    <div
      className={cx(
        flex,
        flexColumn,
        defaultMargin,
        inputStyle,
        defaultPadding,
        depth != null
          ? cx(depthMarginStyle(depth), defaultMarginTop)
          : undefined,
      )}
    >
      {label}
      {expressions.map(e => (
        <ExpressionView
          key={
            String(parentDescriptor.id!) +
            e.attributes.initExpression +
            e.offsetIndex
          }
          expression={e}
          fieldName={fieldName}
          language={language}
          parentDescriptor={parentDescriptor}
          selectedLanguages={selectedLanguages}
          indexOffset={0}
        />
      ))}
    </div>
  ) : <></>;
}

interface SharedTranslationViewProps {
  selectedLanguages: IGameModelLanguage[];
  depth: number;
}

interface AsyncTranslationViewProps extends SharedTranslationViewProps {
  translations: Translations;
  /** Entity owning the translations, needed to update translations inside its scripts */
  parent?: IAbstractEntity;
}

function TranslationsView({
  translations,
  selectedLanguages,
  depth,
  parent,
}: AsyncTranslationViewProps) {
  const { visible } = React.useContext(navigationCTX);
  return (
    <>
      {Object.entries(translations).map(([k, v]) => {
        if(!v.value){
          wwarn('Translatable content is undefined. Likely data created with YUI');
          return <></>;
        }
        if (
          v.type !== 'script' &&
          visible &&
          !visible.fields.has(fieldKey(v.value))
        ) {
          return null;
        }
        return (
          <React.Fragment key={k}>
            {selectedLanguages.map((language, index) =>
              v.type === 'script' ? (
                <ScriptView
                  key={language.id!}
                  fieldName={k}
                  label={v.label}
                  value={v.value}
                  language={language}
                  depth={index === 0 ? depth : undefined}
                  selectedLanguages={selectedLanguages}
                  parent={parent}
                />
              ) : (
                <TranslatableContentView
                  key={language.id!}
                  label={v.label}
                  trContent={v.value}
                  language={language}
                  depth={index === 0 ? depth : undefined}
                  selectedLanguages={selectedLanguages}
                  view={v.type}
                />
              ),
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

interface TranslationSchema {
  properties: {
    [key: string]: {
      view: { type: string; label?: string };
    } & TranslationSchema;
  };
}

interface StringTranslationEntry {
  type: I18nViewType;
  label: string;
  key: string;
  value: ITranslatableContent;
}

interface ScriptTranslationEntry {
  type: 'script';
  label: string;
  key: string;
  value: IScript;
}

type TranslationEntry = StringTranslationEntry | ScriptTranslationEntry;

interface Translations {
  [key: string]: TranslationEntry;
}

function visitFilter(
  entry: null | TranslationEntry,
): entry is TranslationEntry {
  return entry != null;
}

function visitProperties<T extends IMergeable>(
  object: T,
  schema: TranslationSchema,
): TranslationEntry[] {
  return Object.entries(object)
    .flatMap((entry: [string, IMergeable]) => {
      if (
        entityIs(entry[1], 'TranslatableContent') ||
        entityIs(entry[1], 'Script')
      ) {
        return {
          type: schema.properties[entry[0]].view.type,
          label: schema.properties[entry[0]].view.label || entry[0],
          key: entry[0],
          value: entry[1] as ITranslatableContent | IScript,
        };
      } else if (entityIs(entry[1], 'VariableInstance', true)) {
        return visitProperties(entry[1], schema.properties[entry[0]]);
      } else {
        return null;
      }
    })
    .filter(visitFilter);
}

function getTranslatableProperties<T extends IMergeable>(
  entity: T | undefined,
): Translations {
  if (entity == null) {
    return {};
  } else {
    const schema = getEditionConfig(entity) as TranslationSchema;
    return visitProperties(entity, schema).reduce((o, entry) => {
      const { key, value, type, label } = entry;
      return { ...o, [key]: { type, value, label } };
    }, {});
  }
}

/** A translatable text of a variable, in all the languages */
interface VariableField {
  key: string;
  trContent: ITranslatableContent;
  view: I18nViewType;
}

interface TranslatableField extends VariableField {
  variableId: number;
  /** ids of the folders to open to display the variable */
  ancestors: number[];
}

/**
 * Lists the translatable texts of a variable or a result, in the order of
 * display.
 */
function getEntityFields(entity: IVariableDescriptor | IResult): VariableField[] {
  try {
    return Object.entries(getTranslatableProperties(entity)).flatMap(
      ([fieldName, entry]) => {
        if (entry.value == null) {
          return [];
        } else if (entry.type === 'script') {
          const { parentDescriptor, expressions } = parseTranslatableScript(
            entry.value,
            fieldName,
            entity,
          );
          return expressions.flatMap(e =>
            getExpressionFields(e, fieldName, parentDescriptor),
          );
        } else {
          return entityIs(entry.value, 'TranslatableContent')
            ? {
                key: fieldKey(entry.value),
                trContent: entry.value,
                view: entry.type,
              }
            : [];
        }
      },
    );
  } catch (e) {
    // One unreadable script must not break the whole editor
    wwarn(`Cannot list the translations of ${entity.name}`, e);
    return [];
  }
}

/**
 * Lists the translatable texts of a variable, followed by the ones of its
 * results if it is a choice, as displayed by TranslationView.
 */
function getVariableFields(variable: IVariableDescriptor): VariableField[] {
  return [
    ...getEntityFields(variable),
    ...(entityIs(variable, 'ChoiceDescriptor', true)
      ? variable.results.flatMap(getEntityFields)
      : []),
  ];
}

/**
 * Lists the translatable texts of all the variables, in the order of display,
 * even if they are in a closed folder.
 */
function useTranslatableFields(rootIds: number[]): TranslatableField[] {
  const variables = useAppSelector(s => s.variableDescriptors);
  // Reading scripts is slow: only do it again for the variables that changed
  const cache = React.useRef({
    nbVariables: 0,
    fields: new WeakMap<object, VariableField[]>(),
  });

  return React.useMemo(() => {
    const nbVariables = Object.keys(variables).length;
    if (nbVariables !== cache.current.nbVariables) {
      // The way a script is read depends on the variables it uses
      cache.current = { nbVariables, fields: new WeakMap() };
      parsedScriptsCache = new WeakMap();
    }
    const cachedFields = cache.current.fields;

    function visit(ids: number[], ancestors: number[]): TranslatableField[] {
      return ids.flatMap(id => {
        const variable = variables[id];
        if (variable == null) {
          return [];
        }
        let fields = cachedFields.get(variable);
        if (fields == null) {
          fields = getVariableFields(variable);
          cachedFields.set(variable, fields);
        }
        return [
          ...fields.map(field => ({ ...field, variableId: id, ancestors })),
          ...(variableIsList(variable)
            ? visit(variable.itemsIds, [...ancestors, id])
            : []),
        ];
      });
    }

    return visit(rootIds, []);
  }, [rootIds, variables]);
}

interface TranslationViewProps extends SharedTranslationViewProps {
  variableId: number;
}

function TranslationView({
  variableId,
  selectedLanguages,
  depth,
}: TranslationViewProps) {
  const variable = useAppSelector(
    s => s.variableDescriptors[variableId],
    deepEqual,
  );

  // Computed while rendering, not in an effect: the height of the content must
  // be right as soon as it is displayed, to scroll to the right place
  const translations = React.useMemo(
    () => getTranslatableProperties(variable),
    [variable],
  );

  return variable ? (
    <>
      <TranslationsView
        depth={depth}
        selectedLanguages={selectedLanguages}
        translations={translations}
        parent={variable}
      />
      {entityIs(variable, 'ChoiceDescriptor', true) &&
        variable.results.map((result, index) => (
          <ResultTranslationView
            key={result.id ?? index}
            result={result}
            index={index}
            showHeader={variable.results.length > 1}
            selectedLanguages={selectedLanguages}
            depth={depth + 1}
          />
        ))}
    </>
  ) : null;
}

interface ResultTranslationViewProps extends SharedTranslationViewProps {
  result: IResult;
  index: number;
  /** When a choice has only one result, it's displayed as part of the choice: no header needed */
  showHeader: boolean;
}

/**
 * Translations of a choice's result (label, feedbacks and impacts),
 * displayed right under the choice they belong to
 */
function ResultTranslationView({
  result,
  index,
  showHeader,
  selectedLanguages,
  depth,
}: ResultTranslationViewProps) {
  const translations = React.useMemo(
    () => getTranslatableProperties(result),
    [result],
  );
  const { visible } = React.useContext(navigationCTX);

  if (
    visible &&
    !getEntityFields(result).some(({ key }) => visible.fields.has(key))
  ) {
    return null;
  }

  return (
    <>
      {showHeader && (
        <div
          className={cx(
            flex,
            flexRow,
            itemCenter,
            langaugeVisitorHeaderStyle,
            rowSpanStyle(selectedLanguages.length),
            depthMarginStyle(depth),
          )}
        >
          <IconComp
            icon={withDefault(getIcon(result), 'cog')}
            className={css({ marginRight: '5px' })}
          />
          {editorLabel(result) || `Result ${index + 1}`}
        </div>
      )}
      <TranslationsView
        depth={depth}
        selectedLanguages={selectedLanguages}
        translations={translations}
        parent={result}
      />
    </>
  );
}

function variableIsList(
  variable: IVariableDescriptor,
): variable is IVariableDescriptor & { itemsIds: number[] } {
  return (
    'itemsIds' in variable &&
    isArray((variable as IVariableDescriptor & { itemsIds: number[] }).itemsIds)
  );
}

interface LanguagesVisitorProps {
  itemId: number | undefined;
  selectedLanguages: IGameModelLanguage[];
  depth?: number;
}

function LanguagesVisitor({
  itemId,
  selectedLanguages,
  depth = 0,
}: LanguagesVisitorProps) {
  const translatableViewElement = React.useRef<HTMLDivElement>(null);

  const itemSelector = React.useCallback(() => {
    return {
      item: selectDescriptor(itemId),
    };
  }, [itemId]);

  const editionSelector = React.useCallback(
    (state: RootState) => {
      const edition = selectEdition(state);
      return isEditingVariable(edition) && itemId === edition.entity.id;
    },
    [itemId],
  );

  const { visible, openedIds, toggleOpened, pendingScroll } =
    React.useContext(navigationCTX);
  const hidden =
    visible != null && itemId != null && !visible.variables.has(itemId);

  const { item } = useDataSelector(itemSelector, deepEqual);
  const editing = useAppSelector(editionSelector);

  React.useEffect(() => {
    if (editing) {
      translatableViewElement.current?.scrollIntoView();
    }
  }, [editing]);

  React.useEffect(() => {
    // The variable was selected while a filter was hiding it
    if (
      !hidden &&
      itemId != null &&
      pendingScroll.current === variableKey(itemId)
    ) {
      pendingScroll.current = undefined;
      translatableViewElement.current?.scrollIntoView();
    }
  }, [hidden, itemId, pendingScroll]);

  // A filter shows its results even if they are in a closed folder
  const open = visible != null || (itemId != null && openedIds.includes(itemId));

  if (item == null || hidden) {
    return null;
  }

  return (
    <>
      <div
        ref={translatableViewElement}
        className={cx(
          flex,
          flexRow,
          itemCenter,
          langaugeVisitorHeaderStyle,
          rowSpanStyle(selectedLanguages.length),
          depthMarginStyle(depth),
          { [selectedLangaugeVisitorHeaderStyle]: editing },
        )}
      >
        <IconComp
          icon={withDefault(getIcon(item), 'question')}
          className={css({ marginRight: '5px' })}
        />
        {editorLabel(item)}
        {variableIsList(item) && visible == null && (
          <IconButton
            icon={open ? 'caret-down' : 'caret-right'}
            onClick={() => toggleOpened(item.id!)}
          />
        )}
      </div>
      <TranslationView
        variableId={item.id!}
        selectedLanguages={selectedLanguages}
        depth={depth}
      />
      {open &&
        variableIsList(item) &&
        item.itemsIds.map(childrenId => (
          <LanguagesVisitor
            key={childrenId}
            itemId={childrenId}
            selectedLanguages={selectedLanguages}
            depth={depth + 1}
          />
        ))}
    </>
  );
}

function languageLabel(language: IGameModelLanguage) {
  return `${language.lang} (${language.code})`;
}

function getAvailableLanguagesForTranslation(
  currentLanguage: IGameModelLanguage,
  languages: IGameModelLanguage[],
  translatableCodes: string[],
) {
  return languages.filter(
    lang =>
      translatableCodes.includes(currentLanguage.code) &&
      lang.code !== currentLanguage.code &&
      translatableCodes.includes(lang.code.toUpperCase()),
  );
}

interface LanguageClearAction {
  type: 'CLEAR_OUTDATED' | 'CLEAR_ALL';
  language: IGameModelLanguage;
}

interface LanguageCopyAction {
  type: 'COPY' | 'TRANSLATE';
  language: IGameModelLanguage;
  sourceLanguage: IGameModelLanguage;
}

interface DefaultItem extends DropMenuItem<unknown> {
  type:
    | 'SAVE_TRANSLATIONS'
    | 'CLEAR_TRANSLATIONS'
    | 'CLEAR_OUTDATED'
    | 'CLEAR_ALL'
    | 'COPY_TRANSLATIONS'
    | 'AUTO_TRANSLATE';
  label: string;
}

interface CopyItem extends DropMenuItem<unknown> {
  type: 'COPY' | 'TRANSLATE';
  label: string;
  language: IGameModelLanguage;
}

type TranslationHeaderMenuItem = CopyItem | DefaultItem;

type LanguageAction = LanguageClearAction | LanguageCopyAction;

interface TranslationHeaderProps {
  language: IGameModelLanguage;
  languages: IGameModelLanguage[];
  translatableLanguages: string[];
  onSelect: (action: LanguageAction) => void;
}

function TranslationHeader({
  language,
  languages,
  translatableLanguages,
  onSelect,
}: TranslationHeaderProps) {
  const {
    editedTranslations,
    resetLanguage,
    clearSavedTranslation,
    outdatableLanguages,
  } = React.useContext(translationCTX);
  // What to ask before saving the whole language
  const [question, setQuestion] = React.useState<
    { codes: string[]; nbFields: number } | undefined
  >();
  const [saving, setSaving] = React.useState(false);
  const i18nValues = useInternalTranslate(languagesTranslations);
  const i18nValues_basics = useInternalTranslate(commonTranslations);
  const editableLanguages = useEditableLanguages();

  const editedValues = getEditedValues(editedTranslations, language.code);

  const availableLanguagesForTranslation = getAvailableLanguagesForTranslation(
    language,
    languages,
    translatableLanguages,
  );

  const enabled = isLanguageEditable(language.code, editableLanguages);

  function codesToOutdate(update: ITranslationUpdate | IInScriptUpdate) {
    return outdatableLanguages.current[editionKey(update)] || [];
  }

  function onSaveAll() {
    const toAsk = editedValues.map(codesToOutdate).filter(c => c.length > 0);
    if (question != null) {
      setQuestion(undefined);
    } else if (toAsk.length > 0) {
      setQuestion({
        codes: Array.from(new Set(toAsk.flat())),
        nbFields: toAsk.length,
      });
    } else {
      saveAll(false);
    }
  }

  async function saveAll(outdateOthers: boolean) {
    setQuestion(undefined);
    setSaving(true);
    try {
      // One request at a time: several updates may target the same script.
      // Not a batch update, as it would leave the saved translations outdated.
      for (const update of editedValues) {
        const res = await saveTranslation(
          update,
          outdateOthers && codesToOutdate(update).length > 0,
        );
        manageResponseHandler(res);
        if (hasBeenSaved(res)) {
          clearSavedTranslation(update);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  if (editableLanguages === 'loading'){
    return <TumbleLoader />;
  }

  return (
    <div>
      <div className={cx(flex, flexRow, itemCenter)}>
        <h3 className={css({ margin: '.5rem 0' })}>{languageLabel(language)}</h3>
        {enabled && (
          <>
            <DropMenu
              icon="ellipsis-h"
              items={
                [
                  {
                    label: i18nValues.clearTranslations,
                    type: 'CLEAR_TRANSLATIONS',
                    items: [
                      {
                        label: i18nValues.outdatedTranslations,
                        type: 'CLEAR_OUTDATED',
                      },
                      {
                        label: i18nValues.allTranslations,
                        type: 'CLEAR_ALL',
                      },
                    ],
                  },
                  {
                    label: i18nValues.translateFrom,
                    type: 'AUTO_TRANSLATE',
                    disabled: availableLanguagesForTranslation.length === 0,
                    items: availableLanguagesForTranslation.map(lang => ({
                      label: lang.lang,
                      type: 'TRANSLATE',
                      language: lang,
                    })),
                  },
                  {
                    label: i18nValues.copyFrom,
                    type: 'COPY_TRANSLATIONS',
                    items: languages
                      .filter(lang => lang.id !== language.id)
                      .map(lang => ({
                        label: languageLabel(lang),
                        language: lang,
                        type: 'COPY',
                      })),
                  },
                ] as TranslationHeaderMenuItem[]
              }
              onSelect={item => {
                if (item.type === 'COPY') {
                  onSelect({
                    type: 'COPY',
                    language: language,
                    sourceLanguage: item.language,
                  });
                } else if (item.type === 'TRANSLATE') {
                  LanguagesAPI.initLanguage(
                    item.language.code,
                    language.code,
                  ).then(res => {
                    resetLanguage(language.code);
                    manageResponseHandler(res);
                  });
                } else if (
                  item.type === 'CLEAR_OUTDATED' ||
                  item.type === 'CLEAR_ALL'
                ) {
                  onSelect({
                    type: item.type as LanguageClearAction['type'],
                    language: language,
                  });
                }
              }}
              containerClassName={cx(flex, itemCenter)}
            />
            <IconButton
              icon="save"
              tooltip={i18nValues_basics.save}
              disabled={editedValues.length === 0 || saving}
              onClick={onSaveAll}
              className={cx(itemCenter, css({ padding: 0 }))}
            />
            {editedValues.length > 0 && (
              <span className={cx(unsavedNoteStyle, defaultMarginLeft)}>
                {i18nValues.nbUnsavedModifications(editedValues.length)}
              </span>
            )}
          </>
        )}
      </div>
      {question && editedValues.length > 0 && (
        <OutdateOthersQuestion {...question} onAnswer={saveAll} />
      )}
    </div>
  );
}

interface EditedTranslations {
  [languageCode: string]: {
    TranslationUpdate: { [key: string]: ITranslationUpdate };
    InScriptUpdate: { [key: string]: IInScriptUpdate };
  };
}

function getEditedValues(
  editedTranslations: EditedTranslations,
  languageCode: string,
): (ITranslationUpdate | IInScriptUpdate)[] {
  const edited = editedTranslations[languageCode];
  return [
    ...Object.values(edited?.TranslationUpdate || {}),
    ...Object.values(edited?.InScriptUpdate || {}),
  ];
}

export const translationCTX = React.createContext<{
  editedTranslations: EditedTranslations;
  updateTranslations: UpdateTranslationsFN;
  /**
   * Forget a modification once saved, unless the text changed in the meantime
   */
  clearSavedTranslation: (saved: ITranslationUpdate | IInScriptUpdate) => void;
  resetLanguage: (language: string) => void;
  /**
   * For each modification, the up to date languages its saving may outdate.
   * Kept when its field is not displayed anymore (e.g. closed folder).
   */
  outdatableLanguages: React.MutableRefObject<Record<string, string[]>>;
}>({
  editedTranslations: {},
  updateTranslations: () => {},
  clearSavedTranslation: () => {},
  resetLanguage: () => {},
  outdatableLanguages: { current: {} },
});

type TranslationFilter = 'all' | 'outdated' | 'untranslated' | 'unsaved';

const translationFilters: TranslationFilter[] = [
  'all',
  'outdated',
  'untranslated',
  'unsaved',
];

/**
 * A filter displays its results without having to open the folders. As there
 * may be hundreds of them, they are displayed step by step.
 */
const FILTERED_FIELDS_STEP = 50;

const navigationCTX = React.createContext<{
  /** What the current filter displays, undefined if everything is displayed */
  visible?: { fields: Set<string>; variables: Set<number> };
  openedIds: number[];
  toggleOpened: (variableId: number) => void;
  /** The last translation the user navigated to */
  target?: { key: string };
  /** Key of the translation or variable to scroll to, once it is displayed */
  pendingScroll: React.MutableRefObject<string | undefined>;
}>({
  openedIds: [],
  toggleOpened: () => {},
  pendingScroll: { current: undefined },
});

function editedIdSelector(state: RootState) {
  const edition = selectEdition(state);
  return isEditingVariable(edition) ? edition.entity.id : undefined;
}

function parentIdSelector(state: RootState) {
  const edition = selectEdition(state);
  return isEditingVariable(edition) ? edition.entity.parentId : undefined;
}

export function TranslationEditor() {
  const outdatableLanguages = React.useRef<Record<string, string[]>>({});
  const [editedTranslations, setEditedTranslations] =
    React.useState<EditedTranslations>({});
  const [languageAction, setLanguageAction] = React.useState<LanguageAction>();

  const parentId = useAppSelector(parentIdSelector);

  const translationSelector = React.useCallback(() => {
    let newParentId = parentId;
    const parentIds: number[] = [];
    while (newParentId != null) {
      parentIds.push(newParentId);
      newParentId = selectDescriptor(newParentId)?.parentId;
    }
    return {
      parentIds,
    };
  }, [parentId]);

  const { parentIds } = useDataSelector(translationSelector, deepEqual);
  const root = useGameModel();
  const languages = root.languages;
  const i18nValues = useInternalTranslate(languagesTranslations);
  const [selectedLanguagesIds, setSelectedLanguagesIds] = React.useState(
    languages.filter(language => language.active).map(lang => lang.id!),
  );
  const { showModal, OkCancelModal } = useOkCancelModal();
  const translatableLanguages = useTranslatableLanguages();

  function toggleLanguage(language: IGameModelLanguage) {
    setSelectedLanguagesIds(osli =>
      osli.find(id => id === language.id)
        ? osli.filter(id => id !== language.id)
        : [...osli, language.id!],
    );
  }

  const selectedLanguages = React.useMemo(
    () => languages.filter(lang => selectedLanguagesIds.includes(lang.id!)),
    [languages, selectedLanguagesIds],
  );

  const [filter, setFilter] = React.useState<TranslationFilter>('all');
  const [nbDisplayed, setNbDisplayed] = React.useState(FILTERED_FIELDS_STEP);
  const [openedIds, setOpenedIds] = React.useState<number[]>([]);
  const [target, setTarget] = React.useState<{ key: string }>();
  const pendingScroll = React.useRef<string>();
  const contentRef = React.useRef<HTMLDivElement>(null);

  // All the translations in the selected languages, in the order of display
  const fields = useTranslatableFields(root.itemsIds);
  const translations = React.useMemo(
    () =>
      fields.flatMap(field =>
        selectedLanguages.map(({ code }) => ({
          key: translationKey(code, field.key),
          field,
          state: getTranslationState(field.trContent, code, field.view),
        })),
      ),
    [fields, selectedLanguages],
  );
  const unsavedKeys = new Set(
    languages.flatMap(({ code }) =>
      getEditedValues(editedTranslations, code).map(editionKey),
    ),
  );

  const translationsByFilter: Record<TranslationFilter, typeof translations> = {
    all: translations,
    outdated: translations.filter(({ state }) => state === 'outdated'),
    untranslated: translations.filter(({ state }) => state === 'untranslated'),
    unsaved: translations.filter(({ key }) => unsavedKeys.has(key)),
  };
  const outdated = translationsByFilter.outdated;

  // A field is displayed in all the selected languages if one of them matches
  const filteredFields =
    filter === 'all'
      ? []
      : Array.from(
          new Set(translationsByFilter[filter].map(({ field }) => field)),
        );
  const displayedFields = filteredFields.slice(0, nbDisplayed);
  const visible =
    filter === 'all'
      ? undefined
      : {
          fields: new Set(displayedFields.map(({ key }) => key)),
          variables: new Set(
            displayedFields.flatMap(({ variableId, ancestors }) => [
              ...ancestors,
              variableId,
            ]),
          ),
        };

  function applyFilter(newFilter: TranslationFilter) {
    setFilter(newFilter);
    setNbDisplayed(FILTERED_FIELDS_STEP);
    contentRef.current?.scrollTo({ top: 0 });
  }

  // Selecting a variable scrolls to it: display it if the filter hides it
  const editedId = useAppSelector(editedIdSelector);
  const visibleRef = React.useRef(visible);
  visibleRef.current = visible;
  React.useEffect(() => {
    if (editedId != null && visibleRef.current?.variables.has(editedId) === false) {
      pendingScroll.current = variableKey(editedId);
      setFilter('all');
    }
  }, [editedId]);

  // Reveal the variable being edited, while still allowing the user to collapse its parents
  React.useEffect(() => {
    setOpenedIds(ids => Array.from(new Set([...ids, ...parentIds])));
  }, [editedId, parentIds]);

  function expandAll() {
    setOpenedIds(
      Object.values(store.getState().variableDescriptors).flatMap(variable =>
        variable != null && variableIsList(variable) ? variable.id! : [],
      ),
    );
  }

  /**
   * Go to the next (or previous) outdated translation, starting from the last
   * visited one, even if it is not outdated anymore.
   */
  function goToOutdated(direction: 'previous' | 'next') {
    const current = translations.findIndex(({ key }) => key === target?.key);
    const indexes = translations.flatMap(({ state }, index) =>
      state === 'outdated' ? index : [],
    );
    const index =
      direction === 'next'
        ? indexes.find(i => i > current) ?? indexes[0]
        : indexes.filter(i => i < current).pop() ?? indexes[indexes.length - 1];

    if (index != null) {
      const { key, field } = translations[index];
      const filteredIndex = filteredFields.indexOf(field);
      if (filteredIndex >= 0) {
        setNbDisplayed(nb => Math.max(nb, filteredIndex + 1));
      } else {
        setFilter('all');
      }
      setOpenedIds(ids => Array.from(new Set([...ids, ...field.ancestors])));
      pendingScroll.current = key;
      setTarget({ key });
    }
  }

  const outdatedPosition =
    outdated.findIndex(({ key }) => key === target?.key) + 1;

  const filterLabels: Record<TranslationFilter, string> = {
    all: i18nValues.filterAll,
    outdated: i18nValues.filterOutdated,
    untranslated: i18nValues.filterUntranslated,
    unsaved: i18nValues.filterUnsaved,
  };

  // Includes the languages that are not displayed
  const nbUnsaved = languages.reduce(
    (nb, { code }) => nb + getEditedValues(editedTranslations, code).length,
    0,
  );

  return (
    <translationCTX.Provider
      value={{
        editedTranslations,
        outdatableLanguages,
        updateTranslations: translationObject => {
          setEditedTranslations(oet =>
            produce(oet, oet => {
              if (translationObject.value == null) {
                if (translationObject['@class'] === 'TranslationUpdate') {
                  delete oet[translationObject.code]?.TranslationUpdate[
                    String(translationObject.trId)
                  ];
                } else {
                  delete oet[translationObject.code]?.InScriptUpdate[
                    scriptKey(translationObject)
                  ];
                }
              } else {
                if (oet[translationObject.code] == null) {
                  oet[translationObject.code] = {
                    TranslationUpdate: {},
                    InScriptUpdate: {},
                  };
                }
                if (translationObject['@class'] === 'TranslationUpdate') {
                  oet[translationObject.code].TranslationUpdate[
                    String(translationObject.trId)
                  ] = translationObject as ITranslationUpdate;
                } else {
                  oet[translationObject.code].InScriptUpdate[
                    scriptKey(translationObject)
                  ] = translationObject as IInScriptUpdate;
                }
              }
              return oet;
            }),
          );
        },
        clearSavedTranslation: saved => {
          setEditedTranslations(oet =>
            produce(oet, oet => {
              const edited = oet[saved.code];
              if (saved['@class'] === 'TranslationUpdate') {
                const key = String(saved.trId);
                if (edited?.TranslationUpdate[key]?.value === saved.value) {
                  delete edited.TranslationUpdate[key];
                }
              } else {
                const key = scriptKey(saved);
                if (edited?.InScriptUpdate[key]?.value === saved.value) {
                  delete edited.InScriptUpdate[key];
                }
              }
              return oet;
            }),
          );
        },
        resetLanguage: code => {
          setEditedTranslations(oet =>
            produce(oet, oet => {
              oet[code] = { TranslationUpdate: {}, InScriptUpdate: {} };
              return oet;
            }),
          );
        },
      }}
    >
      <Toolbar className={expandWidth}>
        <Toolbar.Header className={cx(justifyStart, flexColumn)}>
          <div
            className={cx(
              flex,
              expandWidth,
              itemCenter,
              mediumPadding_notBottom,
            )}
          >
            <h2 className={css({ margin: 0 })}>
              {i18nValues.translationManagement}
            </h2>
            <Button
              onClick={expandAll}
              // A filter already displays its results in every folder
              disabled={filter !== 'all'}
              className={cx(
                css({ fontSize: '13px' }),
                secondaryButtonStyle,
                defaultMarginLeft,
              )}
            >
              <IconComp icon="caret-down" className={componentMarginRight} />
              {i18nValues.expandAll}
            </Button>
            <Button
              onClick={() => setOpenedIds([])}
              disabled={filter !== 'all'}
              className={cx(
                css({ fontSize: '13px' }),
                secondaryButtonStyle,
                defaultMarginLeft,
              )}
            >
              <IconComp icon="caret-right" className={componentMarginRight} />
              {i18nValues.collapseAll}
            </Button>
            {nbUnsaved > 0 && (
              <span
                className={cx(
                  unsavedNoteStyle,
                  css({ marginLeft: 'auto', fontSize: '13px' }),
                )}
              >
                {i18nValues.nbUnsavedModifications(nbUnsaved)}
              </span>
            )}
          </div>
          <div
            className={cx(
              flex,
              expandWidth,
              borderBottom,
              defaultPaddingLeft,
              defaultPaddingRight,
              defaultMarginTop,
            )}
          >
            {languages.map((language, i) => (
              <React.Fragment key={language.id!}>
                {i !== 0 && (
                  <IconButton
                    icon="arrows-alt-h"
                    tooltip={i18nValues.swapLanguages(
                      languages[i - 1].lang,
                      language.lang,
                    )}
                    onClick={() => {
                      LanguagesAPI.upLanguage(language).then(res =>
                        dispatch(
                          editGameModel({
                            gameModel: res,
                            gameModelId: selectCurrentGameModel().id!,
                          }),
                        ),
                      );
                    }}
                  />
                )}
                <CheckBox
                  value={
                    selectedLanguagesIds.find(id => id === language.id) != null
                  }
                  onChange={() => {
                    toggleLanguage(language);
                  }}
                  label={languageLabel(language)}
                  className={languageChoiceCbxStyle}
                  checkBoxClassName={cx(
                    css({ padding: 0 }),
                    componentMarginRight,
                  )}
                  key={language.code}
                  horizontal
                />
              </React.Fragment>
            ))}
          </div>
          <div
            className={cx(flex, itemCenter, expandWidth, filterBarStyle)}
          >
            {translationFilters.map(f => (
              <Button
                key={f}
                label={`${filterLabels[f]} (${translationsByFilter[f].length})`}
                aria-pressed={filter === f}
                className={cx({ [secondaryButtonStyle]: filter !== f })}
                onClick={() => applyFilter(f)}
              />
            ))}
            <div className={cx(flex, itemCenter, css({ marginLeft: 'auto' }))}>
              <IconButton
                icon="chevron-left"
                tooltip={i18nValues.previousOutdated}
                disabled={outdated.length === 0}
                onClick={() => goToOutdated('previous')}
              />
              <span className={css({ minWidth: '96px', textAlign: 'center' })}>
                {i18nValues.outdatedPosition(outdatedPosition, outdated.length)}
              </span>
              <IconButton
                icon="chevron-right"
                tooltip={i18nValues.nextOutdated}
                disabled={outdated.length === 0}
                onClick={() => goToOutdated('next')}
              />
            </div>
          </div>
        </Toolbar.Header>
        <Toolbar.Content className={cx(flex, flexColumn)}>
          <div
            className={cx(
              translationContainerStyle(selectedLanguagesIds.length),
              mediumPadding_sides,
              borderBottom,
            )}
          >
            {selectedLanguages.map(language => (
              <TranslationHeader
                key={language.id!}
                language={language}
                languages={languages}
                translatableLanguages={
                  Array.isArray(translatableLanguages)
                    ? translatableLanguages
                    : []
                }
                onSelect={action => {
                  showModal();
                  setLanguageAction(action);
                }}
              />
            ))}
          </div>
          <div
            ref={contentRef}
            className={cx(
              translationContainerStyle(selectedLanguagesIds.length),
              forceScrollY,
              mediumPadding_sides,
            )}
          >
            <navigationCTX.Provider
              value={{
                visible,
                openedIds,
                toggleOpened: id =>
                  setOpenedIds(ids =>
                    ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id],
                  ),
                target,
                pendingScroll,
              }}
            >
              {root.itemsIds.map(itemId => (
                <LanguagesVisitor
                  key={itemId}
                  itemId={itemId}
                  selectedLanguages={selectedLanguages}
                />
              ))}
            </navigationCTX.Provider>
            {filter !== 'all' && filteredFields.length === 0 && (
              <p
                className={cx(
                  rowSpanStyle(selectedLanguages.length),
                  css({ textAlign: 'center', padding: '40px 0', opacity: 0.7 }),
                )}
              >
                {i18nValues.noFilterResult}
              </p>
            )}
            {filteredFields.length > nbDisplayed && (
              <div
                className={cx(
                  rowSpanStyle(selectedLanguages.length),
                  css({ justifySelf: 'center', margin: '1em' }),
                )}
              >
                <Button
                  label={i18nValues.showMoreFields(
                    filteredFields.length - nbDisplayed,
                  )}
                  className={secondaryButtonStyle}
                  onClick={() =>
                    setNbDisplayed(nb => nb + FILTERED_FIELDS_STEP)
                  }
                />
              </div>
            )}
            {languageAction && (
              <OkCancelModal
                onOk={() => {
                  if (languageAction.type === 'COPY') {
                    LanguagesAPI.copyTranslations(
                      languageAction.language,
                      languageAction.sourceLanguage,
                    ).then(res => {
                      manageResponseHandler(res);
                    });
                  } else {
                    LanguagesAPI.clearTranslations(
                      languageAction.language,
                      languageAction.type === 'CLEAR_OUTDATED',
                    ).then(res => {
                      manageResponseHandler(res);
                    });
                  }

                  setLanguageAction(undefined);
                }}
              >
                {languageAction.type === 'COPY'
                  ? i18nValues.warningCopy(
                      languageLabel(languageAction.sourceLanguage),
                      languageLabel(languageAction.language),
                    )
                  : i18nValues.warningDelete(
                      languageLabel(languageAction.language),
                      languageAction.type === 'CLEAR_OUTDATED',
                    )}
              </OkCancelModal>
            )}
          </div>
        </Toolbar.Content>
      </Toolbar>
    </translationCTX.Provider>
  );
}
