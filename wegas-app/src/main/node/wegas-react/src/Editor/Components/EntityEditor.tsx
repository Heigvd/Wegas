import { css } from '@emotion/css';
import { produce } from 'immer';
import { Schema } from 'jsoninput';
import { cloneDeep, get, isEqual } from 'lodash-es';
import * as React from 'react';
import { ReflexContainer, ReflexElement, ReflexSplitter } from 'react-reflex';
import {
  IAbstractEntity,
  IChoiceDescriptor,
  IMergeable,
  IPeerReviewDescriptor,
  IResult,
  IVariableDescriptor,
} from 'wegas-ts-api';
import { mediumPadding } from '../../css/classes';
import { searchDeep } from '../../store/slices/search';
import { entityIs, entityIsPersisted } from '../../data/entities';
import { editorTitle } from '../../data/methods/VariableDescriptorMethods';
import { saveEditor } from '../../store/editionThunks';
import {
  deleteDescriptor,
  duplicateDescriptor,
  updateDescriptor,
} from '../../store/slices/variableDescriptors';
import { getParent } from '../../store/entityParents';
import { selectCurrentGameModel } from '../../store/slices/gameModel';
import { selectDescriptor } from '../../store/slices/variableDescriptors';
import { deepUpdate } from '../../data/updateUtils';
import { commonTranslations } from '../../i18n/common/common';
import { useInternalTranslate } from '../../i18n/internalTranslator';
import getEditionConfig, { getClassLabel, getIcon } from '../editionConfig';
import { ErrorBoundary } from '../../Components/ErrorBoundary';
import { FormAction } from './Form';
import { AvailableViews } from './FormView';
import { InstanceProperties } from './Variable/InstanceProperties';
import { IconComp, withDefault } from './Views/FontAwesome';
import { RootState, dispatch, store } from '../../store/store';
import { selectCustomSchemas } from '../../store/slices/scriptRegistry';
import { EditingDispatch } from '../../store/localEdition';
import { customStateEquals, useAppSelector } from '../../store/hooks';
import {
  discardUnsavedChanges,
  Edition,
  editionChanges,
  instanceEditor,
  isEditingVariable,
  selectEdition,
  VariableEdition,
} from '../../store/slices/edition';
import {
  editorEventRead,
  selectEditorEvents,
} from '../../store/slices/editorEvents';

export interface EditorProps<T> extends DisabledReadonly {
  entity?: T;
  update?: (variable: T) => void;
  actions?: FormAction<T>[];
  path?: (string | number)[];
  getConfig(entity: T): Schema<AvailableViews>;
  error?: {
    message: string;
    onRead: () => void;
  };
  onChange?: (newEntity: T) => void;
  highlight?: boolean;
  localDispatch: EditingDispatch | undefined;
}

type VISIBILITY = 'INTERNAL' | 'PROTECTED' | 'INHERITED' | 'PRIVATE';

const PROTECTION_LEVELS = [
  'INTERNAL',
  'PROTECTED',
  'INHERITED',
  'PRIVATE',
  'ALL',
] as const;
type PROTECTION_LEVEL = ValueOf<typeof PROTECTION_LEVELS>;

function getVisibility(
  defaultValue: VISIBILITY,
  inheritedValue?: VISIBILITY,
  entity?: IAbstractEntity,
): VISIBILITY {
  if (entity && typeof entity === 'object') {
    if ('visibility' in entity) {
      return (entity as any).visibility as VISIBILITY;
    }
    if (inheritedValue) {
      return inheritedValue;
    }
    if (
      !entityIsPersisted(entity) &&
      entityIs(entity, 'VariableDescriptor', true)
    ) {
      // New variable: it will be created PRIVATE (server default, same as the legacy editor),
      // whatever the visibility of the folder it is created in.
      return defaultValue;
    }
    let p = getParent(entity);
    while (p) {
      if ('visibility' in p) {
        return (p as any).visibility as VISIBILITY;
      }
      p = getParent(p);
    }
    return defaultValue;
  }

  return inheritedValue || defaultValue;
}

/**
 * when editing a scenatio which depends on a model, some properties are not editable.
 * Hence, the schema must be modified to make some views readonly.
 */
function _overrideSchema(
  schema: Schema<AvailableViews>,
  entity?: IAbstractEntity,
  inheritedVisibility?: VISIBILITY,
  inheritedProtectionLevel?: PROTECTION_LEVEL,
) {
  const v = getVisibility('PRIVATE', inheritedVisibility, entity);
  const pl =
    ('protectionLevel' in schema && schema['protectionLevel']) ||
    inheritedProtectionLevel ||
    'PROTECTED';

  const readOnly =
    PROTECTION_LEVELS.indexOf(v) <= PROTECTION_LEVELS.indexOf(pl);

  if (readOnly) {
    if (schema.view) {
      (schema.view as any).readOnly = true;
    } else {
      schema.view = {
        readOnly,
      };
    }
  }

  if ('properties' in schema) {
    const oSchema = schema as Schema.Object;
    for (const key in oSchema.properties) {
      if (oSchema.properties[key]) {
        if (entity && key in entity) {
          _overrideSchema(
            oSchema.properties[key] as any,
            (entity as any)[key],
            v,
            pl,
          );
        } else {
          _overrideSchema(oSchema.properties[key] as any, undefined, v, pl);
        }
      }
    }
    if (readOnly) {
      if (oSchema.additionalProperties) {
        if (oSchema.additionalProperties.view) {
          (oSchema.additionalProperties.view as any).readOnly = true;
        } else {
          (oSchema.additionalProperties.view as any) = {
            readOnly,
          };
        }
      }
    }
  } else if ('items' in schema) {
    const aSchema = schema as Schema.Array;
    if (Array.isArray(entity) && entity.length > 0) {
      _overrideSchema(aSchema.items as any, entity[0], v, pl);
    } else {
      _overrideSchema(aSchema.items as any, undefined, v, pl);
    }
  }

  return schema;
}

export function overrideSchema(entity: any, schema: Schema<AvailableViews>) {
  const gameModel = selectCurrentGameModel();
  if (gameModel.type === 'SCENARIO') {
    return _overrideSchema(cloneDeep(schema), entity);
  }
  return schema;
}

// Importing Form as a Lazy componenet prevents circular import statements
const Form = React.lazy(() => import('./Form'));

function Fallback() {
  const i18nValues = useInternalTranslate(commonTranslations);
  return <div className={mediumPadding}>{i18nValues.loading + '...'}</div>;
}

export function WindowedEditor<T extends IMergeable>({
  entity,
  update,
  actions = [],
  getConfig,
  path,
  error,
  onChange,
  highlight,
  localDispatch,
  ...options
}: EditorProps<T>): JSX.Element {
  let pathEntity = entity as T & { id?: number };

  if (Array.isArray(path) && path.length > 0) {
    pathEntity = get(entity, path);
  }

  if (pathEntity === undefined) {
    return <></>;
  }

  const schema = getConfig(pathEntity);

  // First try to get schema from simple filters
  const customSchemas = selectCustomSchemas(store.getState());
  let customSchema: SimpleSchema | undefined;
  const simpleCustomSchemaName = customSchemas.filtered[pathEntity['@class']];
  if (simpleCustomSchemaName !== undefined) {
    const nfSchema = customSchemas.views[simpleCustomSchemaName](
      pathEntity,
      schema,
    );
    if (nfSchema !== undefined) {
      customSchema = nfSchema;
    }
  }
  // Then try to get schema from complex filters
  for (const schemaName of customSchemas.unfiltered) {
    const nfSchema = customSchemas.views[schemaName](pathEntity, schema);
    if (nfSchema !== undefined) {
      customSchema = nfSchema;
      break;
    }
  }

  return (
    <React.Suspense fallback={<Fallback />}>
      <Form
        entity={pathEntity}
        label={
          <>
            <IconComp
              icon={withDefault(getIcon(entity!), 'pen')}
              className={css({ marginRight: '2px' })}
            />
            {editorTitle({
              label: entity
                ? (entity as { label?: ITranslatableContent }).label
                : undefined,
              editorTag: entity
                ? (entity as { editorTag?: string }).editorTag
                : undefined,
              name: getClassLabel(pathEntity),
              index: entity ? (entity as { index?: string }).index : undefined,
            })}
          </>
        }
        update={variable =>
          update != null
            ? update(deepUpdate(entity, path, variable) as T)
            : undefined
        }
        actions={actions.map(action => ({
          ...action,
          action: function (e: T) {
            action.action(deepUpdate(entity, path, e) as T, path);
          },
        }))}
        path={path}
        config={overrideSchema(
          entity,
          customSchema !== undefined ? customSchema : schema,
        )}
        onChange={(val: unknown) => {
          onChange && onChange(deepUpdate(entity, path, val) as T);
        }}
        highlight={highlight}
        localDispatch={localDispatch}
        {...options}
      />
    </React.Suspense>
  );
}

/**
 * Retrieve message event and make it readable
 * @param event - the event to parse
 */
export function parseEvent(
  event: WegasEvent,
  scopedDispatch: EditingDispatch = dispatch,
) {
  const onRead = () => scopedDispatch(editorEventRead({ timestamp: event.timestamp }));
  switch (event['@class']) {
    case 'ClientEvent':
      return { message: event.error, onRead };
    case 'ExceptionEvent': {
      if (event.exceptions.length > 0) {
        let message = '';

        for (const exception of event.exceptions) {
          switch (exception['@class']) {
            case 'WegasConflictException':
              message += 'Conflict between variables';
              break;
            case 'WegasErrorMessage':
              message += exception.message;
              break;

            case 'WegasNotFoundException':
              message += exception.message;
              break;

            case 'WegasOutOfBoundException': {
              let error = '';
              if (
                exception.min !== undefined &&
                exception.value < exception.min
              ) {
                error =
                  exception.variableName +
                  ' can not be less than ' +
                  exception.min;
              } else if (
                exception.max !== undefined &&
                exception.value > exception.max
              ) {
                error =
                  exception.variableName +
                  ' can not be more than ' +
                  exception.max;
              } else {
                error = "Something's wrong with " + exception.variableName;
              }
              message += error;
              break;
            }
            case 'WegasScriptException': {
              let error = exception.message;
              if (exception.lineNumber) {
                error += ' at line ' + exception.lineNumber;
              }
              if (exception.script) {
                error += ' in script ' + exception.script;
              }
              message += error;
              break;
            }
            case 'WegasWrappedException':
              message = 'Unexpected error: ' + exception.message;
              break;
            default:
              message += 'Severe error';
          }
        }
        return { message, onRead };
      }
    }
  }
  return { message: `Unknown event : ${event['@class']}`, onRead };
}

/**
 * Retrieve error message from stored events
 *
 * NOTE: this currently discards parseEvent's result and always returns
 * undefined, so the form error banner never receives anything. Fixing that means
 * returning the result -- and keeping the dispatch below on the app store, or the
 * onRead it builds is inert.
 *
 * @param state the events stored
 * @param scopedDispatch the edition scope to mark the event read in
 * @param index the index of the event
 */
export function parseEventFromIndex(
  state: Readonly<WegasEvent[]>,
  scopedDispatch: EditingDispatch = dispatch,
  index: number = 0,
) {
  if (state.length > index) {
    const currentEvent = state[index];
    if (currentEvent) {
      parseEvent(currentEvent, scopedDispatch);
    }
    return undefined;
  }
}

function getStateConfig(state: Readonly<Edition>, entity: IVariableDescriptor) {
  return 'config' in state && state.config != null
    ? state.config
    : getEditionConfig(entity);
}

function getConfig(state: Readonly<Edition>) {
  return (entity: IVariableDescriptor) => getStateConfig(state, entity);
}
export function getEntity(editionState?: Readonly<Edition>) {
  if (!editionState) {
    return undefined;
  }
  switch (editionState.type) {
    case 'VariableCreate':
      return {
        '@class': editionState['@class'],
        parentId: editionState.parentId,
        parentType: editionState.parentType,
      };
    case 'Variable':
    case 'File':
      return editionState.entity;
    case 'VariableFSM': {
      return selectDescriptor(editionState.entity.id);
    }
    default:
      return undefined;
  }
}

export function editingGotPath(
  editing: Edition | undefined,
): editing is VariableEdition {
  return editing?.type === 'Variable' || editing?.type === 'VariableFSM';
}

export function editionActions<T extends IVariableDescriptor>(
  editionState: Edition,
  dispatch: EditingDispatch,
): FormAction<T>[] {
  const actions: FormAction<T>[] = [];
  if (editionState.type === 'Variable' || editionState.type === 'VariableFSM') {
    actions.push({
      type: 'IconAction',
      icon: 'trash',
      label: 'Delete',
      action: (entity: IVariableDescriptor, path?: string[]) => {
        dispatch(
          deleteDescriptor(entity, path),
        );
      },
      confirm: true,
    });
    actions.push({
      type: 'IconAction',
      label: 'Duplicate',
      icon: 'clone',
      action: (entity: T) => {
        dispatch(
          duplicateDescriptor(
            entity,
            editionState.path,
          ),
        );
      },
    });

    if (editionState.path == null || editionState.path.length === 0) {
      actions.push({
        type: 'IconAction',
        label: 'Find usage',
        icon: 'search',
        action: (entity: IVariableDescriptor) => {
          if (entityIsPersisted(entity) && entity.name != null) {
            dispatch(searchDeep(entity.name));
          }
        },
      });
      actions.push({
        type: 'ToolboxAction',
        label: 'Instance',
        action: () => dispatch(instanceEditor({ open: true })),
      });
    } else if (editionState.type === 'VariableFSM') {
      if (editionState.path != null && editionState.path.length === 2) {
        actions.push({
          type: 'ToolboxAction',
          label: 'Set as initial state',
          action: (sm: IVariableDescriptor, path?: (string | number)[]) => {
            if (
              entityIs(sm, 'FSMDescriptor') ||
              entityIs(sm, 'DialogueDescriptor')
            ) {
              if (path != null && path.length === 2) {
                const newSM = produce(sm => {
                  sm.defaultInstance.currentStateId = Number(path[1]);
                  return sm;
                })(sm);
                dispatch(updateDescriptor(newSM));
              }
            }
          },
        });
      }
    }
  }

  return actions;
}

interface VariableFormProps {
  editing: Edition | undefined;
  entity: IAbstractEntity | IAbstractContentDescriptor | undefined;
  events: WegasEvent[];
  readOnly?: boolean;
  localDispatch: EditingDispatch | undefined;
}

function VariableEditionPanel({
  editing,
  entity,
  events,
  readOnly,
  localDispatch,
  highlightInstance,
}: VariableFormProps & { highlightInstance: boolean | undefined }) {
  const scopedDispatch = localDispatch ?? dispatch;
  const config = React.useMemo(() => editing && getConfig(editing), [editing]);

  const path = React.useMemo(
    () => (editingGotPath(editing) ? editing.path : undefined),
    [editing],
  );

  const update = React.useCallback(
    (entity: IMergeable) => {
      if (entity != null) {
        if (editing?.type === 'VariableCreate') {
          if (editing.subtype === 'Choice') {
            const parent = selectDescriptor<IChoiceDescriptor>(
              editing.parentId,
            );
            if (parent) {
              const newChoice = produce(parent, v => {
                v.results.push(entity as IResult);
              });
              const index = newChoice.results.length - 1;

              scopedDispatch(
                updateDescriptor(
                  newChoice,
                  true,
                  ['results', String(index)],
                ),
              );
              return;
            }
          } else {
            const parent = selectDescriptor<IPeerReviewDescriptor>(
              editing.parentId,
            );
            if (parent && entityIs(entity, 'EvaluationDescriptor', true)) {
              const path =
                editing.subtype === 'Feedback' ? 'feedback' : 'fbComments';
              const newChoice = produce(parent, v => {
                v[path].evaluations.push(entity);
              });
              const index = newChoice[path].evaluations.length - 1;
              scopedDispatch(
                updateDescriptor(
                  newChoice,
                  true,
                  [path, 'evaluations', String(index)],
                ),
              );
              return;
            }
          }
        }
        scopedDispatch(saveEditor(entity));
      }
    },
    [scopedDispatch, editing],
  );

  if (!editing || !config) {
    return null;
  }

  return (
    <ErrorBoundary>
      <WindowedEditor
        path={path}
        getConfig={config}
        update={update}
        actions={editionActions(editing, scopedDispatch)}
        entity={entity}
        onChange={newEntity => {
          // same rule as the form's Save button: back to the stored value
          // means nothing is pending anymore
          scopedDispatch(
            isEqual(newEntity, entity)
              ? discardUnsavedChanges()
              : editionChanges({ newEntity: newEntity as IAbstractEntity }),
          );
        }}
        error={parseEventFromIndex(events)}
        highlight={editing?.highlight && !highlightInstance}
        readOnly={readOnly}
        localDispatch={localDispatch}
      />
    </ErrorBoundary>
  );
}

export function VariableForm({
  editing,
  entity,
  events,
  readOnly,
  localDispatch,
}: VariableFormProps) {
  const highlightInstance =
    editing?.highlight &&
    (editing?.type === 'Variable' || editing?.type === 'VariableFSM') &&
    editing?.instanceEditing?.editedInstance != null &&
    !editing.instanceEditing.editedInstance.saved;

  if (!editing) {
    return null;
  }

  const instanceEditing =
    isEditingVariable(editing) && editing.instanceEditing != null;

  if (instanceEditing) {
    return (
      <ReflexContainer orientation="vertical">
        <ReflexElement flex={1000}>
          <VariableEditionPanel
            editing={editing}
            entity={entity}
            events={events}
            readOnly={readOnly}
            localDispatch={localDispatch}
            highlightInstance={highlightInstance}
          />
        </ReflexElement>
        <ReflexSplitter />
        <ReflexElement flex={1000}>
          <InstanceProperties
            editing={editing}
            events={events}
            dispatch={localDispatch ?? dispatch}
            highlight={highlightInstance}
            readOnly={readOnly}
          />
        </ReflexElement>
      </ReflexContainer>
    );
  }

  return (
    <VariableEditionPanel
      editing={editing}
      entity={entity}
      events={events}
      readOnly={readOnly}
      localDispatch={localDispatch}
      highlightInstance={highlightInstance}
    />
  );
}

function editionStoreSelector(state: RootState) {
  const editing = selectEdition(state);
  return {
    editing,
    entity: getEntity(editing),
    events: selectEditorEvents(state),
  };
}

export default function ConnectedVariableForm() {
  const storeProps = useAppSelector(editionStoreSelector, customStateEquals);
  return <VariableForm {...storeProps} localDispatch={undefined} />;
}
