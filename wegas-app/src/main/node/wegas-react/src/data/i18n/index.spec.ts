/**
 * Wegas
 * http://wegas.albasim.ch
 *
 * Copyright (c) 2013-2026 School of Management and Engineering Vaud, Comem, MEI
 * Licensed under the MIT License
 */

// These modules pull the whole app (and server-injected globals) at import time.
jest.mock('../../store/slices/gameModel', () => ({ selectCurrentGameModel: jest.fn() }));
jest.mock('../../store/slices/players', () => ({ selectCurrentPlayer: jest.fn() }));
jest.mock('../entities', () => ({ entityIs: jest.fn() }));
jest.mock('wegas-ts-api', () => ({ STranslatableContent: class {} }));

// Jest runs in the node environment: provide the browser globals index.ts uses.
const storage = new Map<string, string>();
Object.assign(globalThis, {
  CurrentGM: { id: 1 },
  window: {
    localStorage: {
      getItem: (key: string) => (storage.has(key) ? storage.get(key)! : null),
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  },
});

import { getUserLanguage } from '.';

const LOBBY_KEY = 'wegas_common.wegas-ui-language';
const LEGACY_KEY = 'wegas-config';

beforeEach(() => {
  storage.clear();
});

describe('getUserLanguage', () => {
  it('defaults to EN when nothing is stored', () => {
    expect(getUserLanguage()).toBe('EN');
  });

  it("uses the lobby's language", () => {
    storage.set(LOBBY_KEY, JSON.stringify('FR'));
    expect(getUserLanguage()).toBe('FR');
  });

  it("prefers the lobby's language over the legacy config", () => {
    storage.set(LOBBY_KEY, JSON.stringify('FR'));
    storage.set(LEGACY_KEY, JSON.stringify({ commons: { language: 'de' } }));
    expect(getUserLanguage()).toBe('FR');
  });

  it('falls back on the legacy config', () => {
    storage.set(LEGACY_KEY, JSON.stringify({ commons: { language: 'de' } }));
    expect(getUserLanguage()).toBe('DE');
  });

  it('ignores languages the editor does not know', () => {
    storage.set(LOBBY_KEY, JSON.stringify('ES'));
    storage.set(LEGACY_KEY, JSON.stringify({ commons: { language: 'xx' } }));
    expect(getUserLanguage()).toBe('EN');
  });

  it('ignores malformed entries', () => {
    storage.set(LOBBY_KEY, 'FR'); // not JSON-encoded
    storage.set(LEGACY_KEY, JSON.stringify({ something: 'else' }));
    expect(getUserLanguage()).toBe('EN');
  });

  it('falls back on the legacy config when the lobby entry is malformed', () => {
    storage.set(LOBBY_KEY, '{oops');
    storage.set(LEGACY_KEY, JSON.stringify({ commons: { language: 'it' } }));
    expect(getUserLanguage()).toBe('IT');
  });
});
