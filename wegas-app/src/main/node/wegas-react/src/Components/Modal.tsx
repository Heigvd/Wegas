import { css, cx } from '@emotion/css';
import { get } from 'lodash-es';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { IAbstractContentDescriptor, IVariableInstance } from 'wegas-ts-api';
import {
  componentMarginLeft,
  contentCenter,
  defaultMarginLeft,
  defaultMarginTop,
  flex,
  flexColumn,
  flexRow,
  justifyCenter,
  layoutStyle,
  pointer,
  secondaryButtonStyle,
} from '../css/classes';
import { saveEditor } from '../store/editionThunks';
import {
  discardUnsavedChanges,
  Edition,
  editionHighlight,
  getPendingChanges,
  isEditingVariable,
  isSameFile,
  selectEdition,
} from '../store/slices/edition';
import { updateInstance } from '../store/slices/variableInstances';
import { store, dispatch } from '../store/store';
import { focusTab } from '../Editor/Components/LinearTabLayout/LinearLayout';
import { CTreeProps } from '../Editor/Components/Variable/CTree';
import { SharedTreeProps } from '../Editor/Components/Variable/VariableTreeView';
import { IconComp } from '../Editor/Components/Views/FontAwesome';
import { mainLayoutId } from '../Editor/layouts';
import { classNameOrEmpty } from '../Helper/className';
import { commonTranslations } from '../i18n/common/common';
import { useInternalTranslate } from '../i18n/internalTranslator';
import { modalTranslations } from '../i18n/modal/modal';
import { Button } from './Inputs/Buttons/Button';
import { themeCTX } from './Theme/Theme';
import { themeVar } from './Theme/ThemeVars';

////////////////////////////////////////////////////////////////////////////////////////////////////
// styles

const modalStyle = (fixed: boolean) =>
  css({
    position: fixed ? 'fixed' : 'absolute',
    top: 0,
    left: 0,
    overflow: 'auto',
    minWidth: '100%',
    width: '100%',
    height: '100%',
    padding: '1.5em',
    backgroundColor: 'rgba(0,0,0,0.2)',
    zIndex: 1000,
  });

export const modalContentStyle = css({
  margin: '0 auto',
  maxWidth: '100%',
  backgroundColor: themeVar.colors.BackgroundColor,
  padding: '30px',
  cursor: 'initial',
  boxShadow: '4px 4px 8px rgba(0,0,0,0.2)',
  borderRadius: themeVar.dimensions.BorderRadius,
  '&:focus': {
    outline: 'none',
  },
  position: 'relative',
});

export const modalCloseDivStyle = css({
  display: 'flex',
  position: 'absolute',
  top: 0,
  left: 'calc(100% - 2em)',
  width: '2em',
  height: '2em',
  cursor: 'pointer',
  color: themeVar.colors.DisabledColor,
  justifyContent: 'center',
  alignItems: 'center',
  fontSize: '18px',
  '&:hover': {
    color: themeVar.colors.PrimaryColor,
  },
});

export const modalTitleDivStyle = css({
  display: 'flex',
  position: 'absolute',
  justifyContent: 'center',
  alignItems: 'center',
  top: '-1.4em',
  left: 0,
});

const modalCloseButtonStyle = css({
  margin: 'auto',
});

////////////////////////////////////////////////////////////////////////////////////////////////////
//<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>//
// React element

export type ModalProps = React.PropsWithChildren<
  {
    /**
     * onExit - called when <esc> key is pressed or when clicked outside of the content of the modal
     */
    onExit?: (event?: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
    /**
     * unattached - The modal component will be rendered as a child of the calling component.
     * attachedToId won't be used
     */
    unattached?: boolean;
    /**
     * attachedToId - the ID of the element to insert the modal (will cover the whole element). By default, gets the last themeCTX provider
     * <strike>if unattached is set to true, this prop won't be used</strike>
     */
    attachedToId?: string;
    /**
     * attachToClosest - CSS selector. Modal will be attached to nearest parent which match the given selector.
     * Ignored if <code>attachedToId</code> is defined
     */
    attachToClosest?: string;
    /**
     * attachToMostDistant - CSS selector. Modal will be attached to farthest parent which match the given selector
     * Ignored if <code>attachedToId</code> or <code>attachToClosest</code> is defined
     */
    attachToMostDistant?: string;
    /**
     * innerClassName - the class to apply on the inner component
     * if false, will simply render in the parent element.
     */
    innerClassName?: string;
    /**
     * innerStyle- the style to apply on the inner component
     */
    innerStyle?: React.CSSProperties;
  } & ClassStyleId
>;

function findClosestParent(
  element: Element | null | undefined,
  selector: string,
): Element | null {
  return element?.parentElement?.closest(selector) || null;
}

function findMostDistantParent(
  element: Element | null | undefined,
  selector: string,
): Element | null {
  let current: Element | null = element || null;
  let parent: Element | null = null;

  do {
    const x = findClosestParent(current, selector);
    current = null;
    if (x) {
      parent = x;
      current = x;
    }
  } while (current != null);

  return parent;
}

export function Modal({
  children,
  onExit,
  unattached,
  attachedToId,
  attachToClosest,
  attachToMostDistant,
  className,
  style,
  innerStyle,
  innerClassName,
  id,
}: ModalProps) {
  const { themeRoot } = React.useContext(themeCTX);
  const container = React.useRef<Element | null>(null);
  const modal = React.useRef<HTMLDivElement | null>(null);

  //const divRef = React.useRef<HTMLDivElement>(null);
  const [divRef, setDivRef] = React.useState<Element | null>(null);

  let effectiveContainer: Element | null = null;
  if (attachedToId) {
    effectiveContainer = document.getElementById(attachedToId);
  } else if (attachToClosest) {
    effectiveContainer = findClosestParent(divRef, attachToClosest);
  } else if (attachToMostDistant) {
    effectiveContainer = findMostDistantParent(divRef, attachToMostDistant);
  } else if (!unattached && themeRoot?.current) {
    effectiveContainer = themeRoot?.current;
  }

  if (effectiveContainer != null) {
    container.current = effectiveContainer;
  }

  const onEscape = React.useCallback(
    (e: KeyboardEvent) => {
      if (onExit && e.key === 'Escape') {
        onExit();
      }
    },
    [onExit],
  );

  const bgClick = React.useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (onExit && e.target === e.currentTarget) {
        e.stopPropagation();
        onExit(e);
      }
    },
    [onExit],
  );

  React.useEffect(() => {
    document.addEventListener('keydown', onEscape, { passive: true });
    if (modal.current !== null) {
      modal.current.focus();
    }
    return () => {
      document.removeEventListener('keydown', onEscape);
    };
  }, [onEscape]);

  const modalComponent = React.useMemo(() => {
    return (
      <div
        className={
          cx(
            layoutStyle,
            modalStyle(!(attachedToId || attachToClosest || attachToMostDistant)),
            flex,
            flexColumn,
            justifyCenter,
            contentCenter,
            {
              [pointer]: onExit != null,
            },
          ) + classNameOrEmpty(className)
        }
        style={style}
        id={id}
        onClick={bgClick}
      >
        <div
          ref={modal}
          aria-modal="true"
          role="dialog"
          tabIndex={-1}
          style={innerStyle}
          className={modalContentStyle + classNameOrEmpty(innerClassName)}
        >
          {onExit && (
            <div className={modalCloseDivStyle} onClick={onExit}>
              <IconComp icon="times" className={modalCloseButtonStyle} />
            </div>
          )}
          {children}
        </div>
      </div>
    );
  }, [
    attachedToId,
    attachToMostDistant,
    attachToClosest,
    bgClick,
    children,
    className,
    id,
    innerClassName,
    innerStyle,
    onExit,
    style,
  ]);

  return (
    <div
      ref={ref => {
        if (ref !== divRef) {
          setDivRef(ref);
        }
      }}
    >
      {container.current
        ? createPortal(modalComponent, container.current)
        : modalComponent}
    </div>
  );
}

interface OkCancelModalProps {
  onOk?: (event: React.MouseEvent<HTMLElement, MouseEvent>) => void;
  onCancel?: (event?: React.MouseEvent<HTMLElement, MouseEvent>) => void;
  unattached?: boolean;
  attachedToId?: string;
}

export function OkCancelModal({
  onOk,
  onCancel,
  unattached,
  attachedToId,
  children,
}: React.PropsWithChildren<OkCancelModalProps>) {
  const i18nValues = useInternalTranslate(modalTranslations);

  return (
    <Modal
      attachedToId={attachedToId}
      unattached={unattached}
      onExit={onCancel}
    >
      <div className={cx(flex, flexColumn)}>
        {children}
        <div className={cx(flex, flexRow, justifyCenter, defaultMarginTop)}>
          <Button
            label={i18nValues.ok}
            onClick={onOk}
            className={defaultMarginLeft}
          />
          <Button
            label={i18nValues.cancel}
            onClick={onCancel}
            className={secondaryButtonStyle}
          />
        </div>
      </div>
    </Modal>
  );
}

export function useOkCancelModal(attachedToId?: string) {
  const [show, setShow] = React.useState(false);
  const showModal = function () {
    setShow(true);
  };
  const Modal = React.useCallback(
    ({
      onCancel,
      onOk,
      children,
    }: React.PropsWithChildren<OkCancelModalProps>) => {
      return show ? (
        <OkCancelModal
          attachedToId={attachedToId}
          onCancel={e => {
            setShow(false);
            onCancel && onCancel(e);
          }}
          onOk={e => {
            setShow(false);
            onOk && onOk(e);
          }}
        >
          {children}
        </OkCancelModal>
      ) : null;
    },
    [attachedToId, show],
  );
  return { showModal, OkCancelModal: Modal };
}

export function useModal() {
  const [show, setShow] = React.useState(false);
  const showModal = function () {
    setShow(true);
  };
  const closeModal = function () {
    setShow(false);
  };
  const ModalComp = React.useCallback(
    (props: React.PropsWithChildren<ModalProps>) => {
      return show ? <Modal {...props} onExit={() => setShow(false)} /> : null;
    },
    [show],
  );
  return { showModal, closeModal, show, Modal: ModalComp };
}

interface ModalContext {
  showModal: (element: React.ReactNode) => void;
  closeModal: () => void;
}

export const modalCTX = React.createContext<ModalContext>({
  showModal: () => { },
  closeModal: () => { },
});

export function ModalProvider({
  children,
}: React.PropsWithChildren<UnknownValuesObject>) {
  const { showModal, closeModal, Modal } = useModal();
  const [modalContent, setModalContent] = React.useState<React.ReactNode>(null);

  return (
    <modalCTX.Provider
      value={{
        showModal: element => {
          setModalContent(element);
          showModal();
        },
        closeModal,
      }}
    >
      {children}
      <Modal>{modalContent}</Modal>
    </modalCTX.Provider>
  );
}

export interface EditionModalProps {
  onSaveChanges: () => void;
  onDeleteChanges: () => void;
  onShowChanges: () => void;
}

export function EditionModal({
  onSaveChanges,
  onDeleteChanges,
  onShowChanges,
}: EditionModalProps) {
  const { closeModal } = React.useContext(modalCTX);
  const i18nValues = useInternalTranslate(commonTranslations);
  return (
    <div className={cx(flex, flexColumn)}>
      <p>{i18nValues.changesWillBeLost}</p>
      <div className={cx(flex, flexRow, justifyCenter, defaultMarginTop)}>
        <Button
          label={i18nValues.save}
          onClick={() => {
            onSaveChanges();
            closeModal();
          }}
        />
        <Button
          label={i18nValues.doNotSave}
          onClick={() => {
            onDeleteChanges();
            closeModal();
          }}
          className={componentMarginLeft}
          dark
        />
        <Button
          label={i18nValues.seeChanges}
          onClick={() => {
            onShowChanges();
            closeModal();
          }}
          className={componentMarginLeft}
          dark
        />
      </div>
    </div>
  );
}

/**
 * Whether the edition holds changes that are not saved yet: an edited entity
 * (descriptor, file, new variable) or an edited instance.
 */
function hasPendingInstance(state: Edition | undefined): boolean {
  return (
    isEditingVariable(state) &&
    state.instanceEditing?.editedInstance != null &&
    !state.instanceEditing.editedInstance.saved
  );
}

/**
 * Before an action that replaces the current edition, prompts to save or drop
 * its pending changes. `isUnsaved` tells, from the edition of the scope the
 * action runs in, whether the action would lose any.
 */
function useEditionChangesGuard(
  forceLocalDispatch: SharedTreeProps['forceLocalDispatch'],
  localState: SharedTreeProps['localState'],
  localDispatch: SharedTreeProps['localDispatch'],
) {
  const { showModal } = React.useContext(modalCTX);

  return function (
    isUnsaved: (state: Edition | undefined) => boolean,
    e: ModifierKeysEvent,
    onClickAction: (e: ModifierKeysEvent) => void,
  ) {
    // same rule as the click actions: local only when a local scope exists
    const localChanges =
      localDispatch != null && (forceLocalDispatch || e.ctrlKey);
    const state = localChanges ? localState : selectEdition(store.getState());
    const scopedDispatch = localChanges ? localDispatch : dispatch;

    if (isUnsaved(state)) {
      showModal(
        <EditionModal
          onSaveChanges={() => {
            if (scopedDispatch == null) {
              return;
            }
            // pending instance edits are saved too (used to be ignored: with
            // only an instance edited, Save did nothing and blocked the click)
            const { descriptor, instance } = getPendingChanges(state);
            if (descriptor == null && instance == null) {
              return;
            }
            if (descriptor != null) {
              scopedDispatch(saveEditor(descriptor));
            }
            if (instance != null) {
              scopedDispatch(updateInstance(instance as IVariableInstance));
            }
            onClickAction(e);
          }}
          onDeleteChanges={() => {
            // Drop the pending changes: re-opening another part of the
            // same entity (e.g. another FSM state/transition) keeps newEntity,
            // which would make every following selection look unsaved.
            if (scopedDispatch != null) {
              scopedDispatch(discardUnsavedChanges());
            }
            onClickAction(e);
          }}
          onShowChanges={() => {
            if (scopedDispatch != null) {
              scopedDispatch(editionHighlight({ highlight: true }));
            }
            if (!localChanges) {
              focusTab(mainLayoutId, 'Variable Properties');
            }
          }}
        />,
      );
    } else {
      onClickAction(e);
    }
  };
}

/**
 * Guards the selection of a variable (or a part of it) against losing the
 * pending changes of the current edition.
 */
export function useOnEditionChangesModal(
  forceLocalDispatch: SharedTreeProps['forceLocalDispatch'],
  localState: SharedTreeProps['localState'],
  localDispatch: SharedTreeProps['localDispatch'],
) {
  const guard = useEditionChangesGuard(
    forceLocalDispatch,
    localState,
    localDispatch,
  );

  return function (
    variableId: CTreeProps['variableId'],
    e: ModifierKeysEvent,
    onClickAction: (e: ModifierKeysEvent) => void,
  ) {
    guard(
      state => {
        let pathEntity = state?.newEntity;
        if (
          isEditingVariable(state) &&
          Array.isArray(state.path) &&
          state.path.length > 0
        ) {
          pathEntity = get(pathEntity, state.path);
        }
        return (
          (pathEntity != null && pathEntity.id !== variableId) ||
          hasPendingInstance(state)
        );
      },
      e,
      onClickAction,
    );
  };
}

/**
 * Guards the selection of a file against losing the pending changes of the
 * current edition (another file's metadata, a variable, ...).
 */
export function useOnFileEditionChangesModal(
  localState: SharedTreeProps['localState'],
  localDispatch: SharedTreeProps['localDispatch'],
) {
  const guard = useEditionChangesGuard(false, localState, localDispatch);

  return function (
    file: IAbstractContentDescriptor,
    e: ModifierKeysEvent,
    onClickAction: (e: ModifierKeysEvent) => void,
  ) {
    guard(
      state =>
        // re-opening the edited file keeps its pending changes
        (state?.newEntity != null &&
          !(state.type === 'File' && isSameFile(state.entity, file))) ||
        hasPendingInstance(state),
      e,
      onClickAction,
    );
  };
}
