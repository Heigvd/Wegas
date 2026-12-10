import { css, cx } from '@emotion/css';
import { isEqual } from 'lodash-es';
import * as React from 'react';
import { IVariableInstance } from 'wegas-ts-api';
import { VariableInstanceAPI } from '../../../API/variableInstance.api';
import { IconButton } from '../../../Components/Inputs/Buttons/IconButton';
import { useOnEditionChangesModal } from '../../../Components/Modal';
import { ThemeComponent } from '../../../Components/Theme/Theme';
import { themeVar } from '../../../Components/Theme/ThemeVars';
import { Toolbar } from '../../../Components/Toolbar';
import {
  flex,
  flexBetween,
  flexColumn,
  flexRow,
  grow,
  localSelection,
  mediumPadding,
} from '../../../css/classes';
import { getScopeEntity } from '../../../data/methods/VariableDescriptorMethods';
import { Edition, VariableEdition } from '../../../store/slices/edition';
import { updateInstance } from '../../../store/slices/variableInstances';
import { selectDescriptor } from '../../../store/slices/variableDescriptors';
import { commonTranslations } from '../../../i18n/common/common';
import { editorTabsTranslations } from '../../../i18n/editorTabs/editorTabs';
import { useInternalTranslate } from '../../../i18n/internalTranslator';
import getEditionConfig from '../../editionConfig';
import {
  EditorProps,
  parseEventFromIndex,
  WindowedEditor,
} from '../EntityEditor';
import { VariableTreeTitle } from './VariableTreeTitle';
import { EditingDispatch } from '../../../store/localEdition';
import {
  instanceEdit,
  instanceEditor,
  instanceSave,
} from '../../../store/slices/edition';

const listBox = css({
  width: '100%',
  maxHeight: '100px',
  overflowY: 'auto',
  border: '1px solid ' + themeVar.colors.PrimaryColor,
  borderRadius: themeVar.dimensions.BorderRadius,
});

const listItem = css({
  padding: '5px',
  width: '100%',
  cursor: 'pointer',
  ':hover': {
    backgroundColor: themeVar.colors.HoverColor,
  },
});

const titleStyle = css({
  margin: '5px',
  fontWeight: 700,
});

function isEditingVariable(editing?: Edition): editing is VariableEdition {
  return (
    editing != null &&
    (editing.type === 'Variable' || editing.type === 'VariableFSM') &&
    editing.entity.id != null
  );
}

interface InstancePropertiesProps
  extends ThemeComponent,
    DisabledReadonly {
  editing: Edition;
  events: WegasEvent[];
  dispatch: EditingDispatch;
  actions?: EditorProps<IVariableInstance>['actions'];
  highlight?: boolean;
}

export function InstanceProperties({
  editing,
  events,
  dispatch: scopedDispatch,
  actions,
  highlight,
  ...options
}: InstancePropertiesProps) {
  const mounted = React.useRef(false);
  const i18nValues = useInternalTranslate(editorTabsTranslations);
  const i18nCommon = useInternalTranslate(commonTranslations);

  const instanceState = isEditingVariable(editing)
    ? editing.instanceEditing?.editedInstance
    : undefined;

  const selectedInstance = instanceState?.instance;

  const [instances, setInstances] = React.useState<IVariableInstance[]>([]);
  const instance = instances.find(i => i.id === selectedInstance?.id);

  const descriptor = isEditingVariable(editing)
    ? selectDescriptor(editing.entity.id)
    : undefined;

  const getInstances = React.useCallback((descriptor?: IVariableDescriptor) => {
    if (descriptor != null) {
      VariableInstanceAPI.getByDescriptor(descriptor).then(res => {
        if (mounted.current) {
          setInstances(res);
        }
      });
    }
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    getInstances(descriptor);
    return () => {
      mounted.current = false;
    };
  }, [descriptor, getInstances]);

  const subpath = isEditingVariable(editing) ? editing.path : undefined;
  const title = descriptor ? (
    <VariableTreeTitle
      open={false}
      variable={descriptor}
      subPath={subpath}
      className={cx(grow, titleStyle)}
    />
  ) : (
    i18nValues.instanceProps.noDescriptorEdited
  );

  const onEditionChanges = useOnEditionChangesModal(
    true,
    editing,
    scopedDispatch,
  );

  const closeCb = React.useCallback(() => {
    scopedDispatch(instanceEditor({ open: false }));
  }, [scopedDispatch]);

  return (
    <Toolbar className={mediumPadding}>
      <Toolbar.Header>
        <div className={cx(grow, flex, flexColumn)}>
          <div className={cx(grow, flex, flexRow, flexBetween)}>
            <div>{title}</div>
            <IconButton
              icon="times"
              tooltip={i18nCommon.close}
              onClick={closeCb}
            />
          </div>
          <div className={cx(listBox, grow)}>
            {instances.map(i => {
              if (i) {
                const scope = getScopeEntity(i);
                return (
                  <div
                    key={i.id}
                    className={cx(
                      listItem,
                      i.id === selectedInstance?.id && localSelection,
                    )}
                    onClick={e => {
                      onEditionChanges(i.id!, e, () => {
                        // just selected: nothing to save yet
                        scopedDispatch(
                          instanceEdit({ instance: i, saved: true }),
                        );
                      });
                    }}
                  >
                    {`#${i.id} - ${
                      scope
                        ? `${scope.name} (#${scope.id})`
                        : i18nValues.instanceProps.currentGameModel
                    }`}
                  </div>
                );
              }
            })}
          </div>
        </div>
      </Toolbar.Header>
      <Toolbar.Content>
        {instance != null && (
          <WindowedEditor
            getConfig={si =>
              getEditionConfig(si)
            }
            update={(entity: IVariableInstance) =>
              scopedDispatch(updateInstance(entity)).then(() => {
                  getInstances(descriptor);
                scopedDispatch(instanceSave());
                },
              )
            }
            entity={instance}
            error={parseEventFromIndex(events)}
            actions={actions}
            onChange={newEntity => {
              scopedDispatch(
                instanceEdit({
                  instance: newEntity as IVariableInstance,
                  // if same as before => hide save button
                  saved: isEqual(newEntity, instance),
                }),
              );
            }}
            highlight={highlight}
            localDispatch={scopedDispatch}
            {...options}
          />
        )}
      </Toolbar.Content>
    </Toolbar>
  );
}
