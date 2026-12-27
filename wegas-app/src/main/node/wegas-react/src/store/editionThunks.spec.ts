/**
 * Wegas
 * http://wegas.albasim.ch
 *
 * Copyright (c) 2013-2026 School of Management and Engineering Vaud, Comem, MEI
 * Licensed under the MIT License
 */

/**
 * saveEditor and createDescriptor: what happens to the pending changes and the
 * selection when the response arrives.
 *
 * The real store and the REST layer are mocked (see editing.spec.ts for why the
 * real store is not imported): thunks run against a store built from the
 * edition reducer only.
 */
import { configureStore } from '@reduxjs/toolkit';
import editionReducer, {
  editionChanges,
  fileEdit,
  variableCreate,
  variableEdit,
} from './slices/edition';
import { saveEditor } from './editionThunks';
import { createDescriptor } from './slices/variableDescriptors';
import { FileAPI } from '../API/files.api';
import { VariableDescriptorAPI } from '../API/variableDescriptor.api';

jest.mock('./store', () => ({
  dispatch: jest.fn(),
  store: {
    getState: () => ({
      gameModels: { currentGameModelId: 1 },
      variableDescriptors: {},
    }),
  },
}));
jest.mock('../API/files.api', () => ({
  FileAPI: { updateMetadata: jest.fn() },
}));
jest.mock('../API/variableDescriptor.api', () => ({
  VariableDescriptorAPI: { post: jest.fn() },
}));
jest.mock('./managedResponse', () => ({ manageResponseHandler: jest.fn() }));
jest.mock('../API/peerReview.api', () => ({}));
jest.mock('../Helper/pageEffectsManager', () => ({}));
jest.mock('../data/entities', () => ({}));
jest.mock('../data/updateUtils', () => ({}));
jest.mock('./slices/game', () => ({}));
jest.mock('./slices/players', () => ({}));
jest.mock('./slices/initStatus', () => ({}));

const updateMetadata = FileAPI.updateMetadata as jest.Mock;
const post = VariableDescriptorAPI.post as jest.Mock;

function makeStore() {
  return configureStore({
    reducer: { edition: editionReducer },
    middleware: getDefaultMiddleware =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
  });
}

type TestStore = ReturnType<typeof makeStore>;
// thunks are typed for the app store
const run = (store: TestStore, thunk: unknown) =>
  (store.dispatch as (a: unknown) => unknown)(thunk) as Promise<unknown>;

/** A promise resolved by hand, to act while a request is pending. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const fileA = { '@class': 'FileDescriptor', path: '/img', name: 'a.png' };
const fileB = { '@class': 'FileDescriptor', path: '/img', name: 'b.png' };
const created = { '@class': 'NumberDescriptor', id: 42, name: 'x' };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('saveEditor on a file', () => {
  it('keeps the pending changes when the save fails', async () => {
    const store = makeStore();
    store.dispatch(fileEdit({ entity: fileA as never }));
    const edited = { ...fileA, description: 'typed' };
    store.dispatch(editionChanges({ newEntity: edited as never }));
    updateMetadata.mockRejectedValue(new Error('boom'));

    await run(store, saveEditor(edited as never));

    expect(store.getState().edition.current?.newEntity).toEqual(edited);
  });

  it('drops the pending changes once saved, even text typed while the save was in progress', async () => {
    const store = makeStore();
    store.dispatch(fileEdit({ entity: fileA as never }));
    const edited = { ...fileA, description: 'typed' };
    store.dispatch(editionChanges({ newEntity: edited as never }));
    const req = deferred<unknown>();
    updateMetadata.mockReturnValue(req.promise);

    const saving = run(store, saveEditor(edited as never));
    store.dispatch(
      editionChanges({ newEntity: { ...edited, note: 'later' } as never }),
    );
    req.resolve(edited);
    await saving;

    const current = store.getState().edition.current;
    expect(current?.newEntity).toBeUndefined();
    expect(current?.type === 'File' && current.entity).toEqual(edited);
  });

  it('keeps the pending changes of another file opened while the save was in progress', async () => {
    const store = makeStore();
    store.dispatch(fileEdit({ entity: fileA as never }));
    const req = deferred<unknown>();
    updateMetadata.mockReturnValue(req.promise);

    const saving = run(store, saveEditor(fileA as never));
    store.dispatch(fileEdit({ entity: fileB as never }));
    const typedInB = { ...fileB, description: 'b' };
    store.dispatch(editionChanges({ newEntity: typedInB as never }));
    req.resolve(fileA);
    await saving;

    const current = store.getState().edition.current;
    expect(current?.type === 'File' && current.entity).toEqual(fileB);
    expect(current?.newEntity).toEqual(typedInB);
  });
});

describe('saveEditor on a variable creation', () => {
  function openCreation(store: TestStore) {
    store.dispatch(variableCreate({ '@class': 'NumberDescriptor' }));
    const typed = { '@class': 'NumberDescriptor', name: 'x' };
    store.dispatch(editionChanges({ newEntity: typed as never }));
    return typed;
  }

  it('keeps the form and its pending changes when the creation is refused', async () => {
    const store = makeStore();
    const typed = openCreation(store);
    post.mockResolvedValue({ updatedEntities: [], deletedEntities: [] });

    await run(store, saveEditor(typed as never));

    const current = store.getState().edition.current;
    expect(current?.type).toBe('VariableCreate');
    expect(current?.newEntity).toEqual(typed);
  });

  it('selects the created variable', async () => {
    const store = makeStore();
    const typed = openCreation(store);
    post.mockResolvedValue({ updatedEntities: [created], deletedEntities: [] });

    await run(store, saveEditor(typed as never));

    const current = store.getState().edition.current;
    expect(current?.type).toBe('Variable');
    expect(current?.type === 'Variable' && current.entity).toEqual(created);
    expect(current?.newEntity).toBeUndefined();
  });

  it('does not replace a file opened while the creation was pending', async () => {
    const store = makeStore();
    const typed = openCreation(store);
    const req = deferred<unknown>();
    post.mockReturnValue(req.promise);

    const saving = run(store, saveEditor(typed as never));
    store.dispatch(fileEdit({ entity: fileA as never }));
    req.resolve({ updatedEntities: [created], deletedEntities: [] });
    await saving;

    const current = store.getState().edition.current;
    expect(current?.type === 'File' && current.entity).toEqual(fileA);
  });
});

describe('saveEditor on a variable', () => {
  it('still drops the pending changes up front', () => {
    const store = makeStore();
    const entity = { '@class': 'NumberDescriptor', id: 3 };
    store.dispatch(variableEdit({ entity: entity as never }));
    store.dispatch(
      editionChanges({ newEntity: { ...entity, name: 'y' } as never }),
    );
    // never resolves: only the synchronous part matters here
    jest.requireMock(
      '../API/variableDescriptor.api',
    ).VariableDescriptorAPI.update = jest.fn(() => new Promise(() => {}));

    run(store, saveEditor({ ...entity, name: 'y' } as never));

    expect(store.getState().edition.current?.newEntity).toBeUndefined();
  });
});

describe('createDescriptor without a creation form (Question displays)', () => {
  it('still selects what it created', async () => {
    const store = makeStore();
    post.mockResolvedValue({ updatedEntities: [created], deletedEntities: [] });

    await run(store, createDescriptor(created as never));

    const current = store.getState().edition.current;
    expect(current?.type === 'Variable' && current.entity).toEqual(created);
  });

  it('does not break the edition when refused', async () => {
    const store = makeStore();
    store.dispatch(fileEdit({ entity: fileA as never }));
    post.mockResolvedValue({ updatedEntities: [], deletedEntities: [] });

    await run(store, createDescriptor(created as never));

    const current = store.getState().edition.current;
    expect(current?.type === 'File' && current.entity).toEqual(fileA);
  });
});
