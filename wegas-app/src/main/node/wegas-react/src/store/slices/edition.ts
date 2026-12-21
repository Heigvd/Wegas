/**
 * Wegas
 * http://wegas.albasim.ch
 *
 * Copyright (c) 2013-2026 School of Management and Engineering Vaud, Comem, MEI
 * Licensed under the MIT License
 */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { Schema } from 'jsoninput';
import type {
  IAbstractContentDescriptor,
  IAbstractEntity,
  IVariableDescriptor,
} from 'wegas-ts-api';
import type { AvailableViews } from '../../Editor/Components/FormView';
import type { RootState } from '../store';

/* ------------------------------------------------------------------------- *
 * Types
 *
 * Kept here, not with the thunks (store/editionThunks.ts), so the slice imports
 * nothing that imports the store back.
 * ------------------------------------------------------------------------- */

export interface EditionState {
  newEntity?: IAbstractEntity;
  highlight?: boolean;
}

export interface VariableEdition extends EditionState {
  type: 'Variable' | 'VariableFSM';
  entity: IAbstractEntity;
  instanceEditing?: {
    editedInstance?: { instance: IAbstractEntity; saved: boolean };
  };
  config?: Schema<AvailableViews>;
  path?: (string | number)[];
}

export interface VariableCreateEdition extends EditionState {
  type: 'VariableCreate';
  subtype?: 'Choice' | 'Feedback' | 'Comments';
  '@class': IVariableDescriptor['@class'];
  parentId?: number;
  parentType?: string;
  config?: Schema<AvailableViews>;
  path?: (string | number)[];
}

export interface FileEdition extends EditionState {
  type: 'File';
  entity: IAbstractContentDescriptor;
  cb?: (updatedValue: IMergeable) => void;
}

export type Edition = VariableEdition | VariableCreateEdition | FileEdition;

/**
 * What the editor currently has open.
 *
 * A *component-local* edition scope (see store/localEdition.ts) holds this very
 * same shape, so both are reducible by the reducer below.
 */
export interface EditionSliceState {
  current?: Edition;
}

/** Also the initial state of a component-local scope (see store/localEdition). */
export const initialEditionState: EditionSliceState = {};

/**
 * `Variable` and `VariableFSM` are the two editions that carry an entity and an
 * instance editor. Used both as a reducer guard and by components.
 */
export function isEditingVariable(
  edition: Edition | undefined,
): edition is VariableEdition {
  return (
    edition != null &&
    (edition.type === 'Variable' || edition.type === 'VariableFSM')
  );
}

/**
 * Whether two content descriptors are the same file (same absolute path).
 * Not using API/files.api's generateAbsolutePath: it would import the store.
 */
export function isSameFile(
  a: Pick<IAbstractContentDescriptor, 'path' | 'name'> | undefined,
  b: Pick<IAbstractContentDescriptor, 'path' | 'name'> | undefined,
): boolean {
  return (
    a != null &&
    b != null &&
    a.name === b.name &&
    a.path.replace(/\/$/, '') === b.path.replace(/\/$/, '')
  );
}

/* ------------------------------------------------------------------------- *
 * Slice
 * ------------------------------------------------------------------------- */

export interface VariableEditPayload {
  entity: IAbstractEntity;
  config?: Schema<AvailableViews>;
  path?: (string | number)[];
}

function startVariableEdition(
  state: EditionSliceState,
  type: VariableEdition['type'],
  payload: VariableEditPayload,
) {
  const previous = state.current;
  state.current = {
    type,
    entity: payload.entity,
    config: payload.config,
    path: payload.path,
    // keep pending changes only when they belong to the entity being (re)opened
    newEntity:
      previous?.newEntity == null || previous.newEntity.id === payload.entity.id
        ? previous?.newEntity
        : undefined,
  };
}

const editionSlice = createSlice({
  name: 'edition',
  initialState: initialEditionState,
  reducers: {
    variableEdit(state, action: PayloadAction<VariableEditPayload>) {
      startVariableEdition(state, 'Variable', action.payload);
    },
    fsmEdit(
      state,
      action: PayloadAction<
        Omit<VariableEditPayload, 'path'> & { path?: string[] }
      >,
    ) {
      startVariableEdition(state, 'VariableFSM', action.payload);
    },
    instanceEditor(state, action: PayloadAction<{ open: boolean }>) {
      const current = state.current;
      if (isEditingVariable(current)) {
        current.instanceEditing = action.payload.open ? {} : undefined;
      }
    },
    /**
     * `saved` tells whether the instance has pending changes: false (default)
     * for an edit from the form, true when an instance is merely selected.
     */
    instanceEdit(
      state,
      action: PayloadAction<{ instance?: IAbstractEntity; saved?: boolean }>,
    ) {
      const current = state.current;
      if (action.payload.instance != null && isEditingVariable(current)) {
        current.instanceEditing = {
          editedInstance: {
            instance: action.payload.instance,
            saved: action.payload.saved ?? false,
          },
        };
      }
    },
    instanceSave(state) {
      const current = state.current;
      if (
        isEditingVariable(current) &&
        current.instanceEditing?.editedInstance != null
      ) {
        current.instanceEditing.editedInstance.saved = true;
      }
    },
    editionChanges(
      state,
      action: PayloadAction<{ newEntity: IAbstractEntity }>,
    ) {
      if (state.current != null) {
        state.current.newEntity = action.payload.newEntity;
      }
    },
    editionHighlight(state, action: PayloadAction<{ highlight: boolean }>) {
      if (state.current != null) {
        state.current.highlight = action.payload.highlight;
      }
    },
    fileEdit(
      state,
      action: PayloadAction<{
        entity: IAbstractContentDescriptor;
        cb?: (newEntity: IAbstractContentDescriptor) => void;
      }>,
    ) {
      const previous = state.current;
      state.current = {
        type: 'File',
        ...action.payload,
        // keep pending changes only when the same file is re-opened
        newEntity:
          previous?.type === 'File' &&
          isSameFile(previous.entity, action.payload.entity)
            ? previous.newEntity
            : undefined,
      };
    },
    variableCreate(
      state,
      action: PayloadAction<{
        '@class': IAbstractEntity['@class'];
        parentId?: number;
        parentType?: string;
        subtype?: VariableCreateEdition['subtype'];
      }>,
    ) {
      state.current = {
        type: 'VariableCreate',
        subtype: action.payload.subtype,
        '@class': action.payload['@class'] as IVariableDescriptor['@class'],
        parentId: action.payload.parentId,
        parentType: action.payload.parentType,
        newEntity: undefined,
      };
    },
    discardUnsavedChanges(state) {
      if (state.current != null) {
        state.current.newEntity = undefined;
      }
    },
    closeEditor(state) {
      state.current = undefined;
    },
  },
});

/* ------------------------------------------------------------------------- *
 * Selectors
 * ------------------------------------------------------------------------- */

/**
 * The current edition.
 *
 * Works for a component-local edition scope too: its dispatch hands thunks a
 * complete RootState with only `edition` swapped for that scope's own (see
 * store/localEdition.ts), so thunks never need to know which scope they run in.
 */
export const selectEdition = (state: RootState) => state.edition.current;

/**
 * What must be saved to keep the pending changes of an edition: the edited
 * descriptor (`newEntity`) and/or the edited instance (not `saved`).
 *
 * A pending *default* instance is put into the descriptor rather than returned
 * on its own: the server merges `defaultInstance` with the descriptor, so two
 * separate saves would let the descriptor's stale copy overwrite the edit.
 */
export function getPendingChanges(edition: Edition | undefined): {
  descriptor?: IAbstractEntity;
  instance?: IAbstractEntity;
} {
  if (edition == null) {
    return {};
  }
  const descriptor = edition.newEntity;
  const editedInstance = isEditingVariable(edition)
    ? edition.instanceEditing?.editedInstance
    : undefined;
  const instance =
    editedInstance != null && !editedInstance.saved
      ? editedInstance.instance
      : undefined;

  if (descriptor != null && instance != null) {
    const defaultInstance = (descriptor as Partial<IVariableDescriptor>)
      .defaultInstance;
    if (defaultInstance != null && defaultInstance.id === instance.id) {
      return {
        descriptor: { ...descriptor, defaultInstance: instance } as IAbstractEntity,
      };
    }
  }
  return { descriptor, instance };
}

export const {
  variableEdit,
  fsmEdit,
  instanceEditor,
  instanceEdit,
  instanceSave,
  editionChanges,
  editionHighlight,
  fileEdit,
  variableCreate,
  discardUnsavedChanges,
  closeEditor,
} = editionSlice.actions;

export default editionSlice.reducer;
