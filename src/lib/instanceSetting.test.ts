// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownAutoTakeOver, servedAutoTakeOver, wantsAutoTakeOver } from './instanceSetting';

const serve = (content: string | null) => {
  document.head.innerHTML = content === null ? '' : `<meta name="calendar-defaults" content="${content}">`;
};
const choose = (state: unknown) => localStorage.setItem('calendar.settings', JSON.stringify({ state, version: 1 }));

beforeEach(() => {
  localStorage.clear();
  serve(null);
});

afterEach(() => {
  document.head.innerHTML = '';
});

describe('the default the operator gave', () => {
  it('is on only when the server wrote it as true', () => {
    expect(servedAutoTakeOver()).toBe(false);
    serve('{&quot;autoTakeOver&quot;:true}');
    expect(servedAutoTakeOver()).toBe(true);
    for (const content of ['{&quot;autoTakeOver&quot;:&quot;true&quot;}', '{&quot;autoTakeOver&quot;:1}', '{}', 'null', '{not json', '']) {
      serve(content);
      expect(servedAutoTakeOver(), content).toBe(false);
    }
  });
});

describe("the user's own choice", () => {
  it('is what the settings hold, when it is a yes or a no', () => {
    expect(ownAutoTakeOver()).toBeUndefined();
    choose({ autoTakeOver: true });
    expect(ownAutoTakeOver()).toBe(true);
    choose({ autoTakeOver: false });
    expect(ownAutoTakeOver()).toBe(false);
  });

  it('is nothing when the settings do not say, or cannot be read', () => {
    choose({ language: 'pl' });
    expect(ownAutoTakeOver()).toBeUndefined();
    choose({ autoTakeOver: 'yes' });
    expect(ownAutoTakeOver()).toBeUndefined();
    localStorage.setItem('calendar.settings', '{not json');
    expect(ownAutoTakeOver()).toBeUndefined();
    expect(ownAutoTakeOver({ getItem: () => { throw new Error('blocked'); } })).toBeUndefined();
  });
});

describe('whether a page takes over at once', () => {
  it('is no without a default and without a choice', () => {
    expect(wantsAutoTakeOver()).toBe(false);
  });

  it('follows the operator\'s default until the user chooses', () => {
    serve('{&quot;autoTakeOver&quot;:true}');
    expect(wantsAutoTakeOver()).toBe(true);
    choose({ autoTakeOver: false });
    expect(wantsAutoTakeOver()).toBe(false);
  });

  it('follows the user when the operator gave no default', () => {
    choose({ autoTakeOver: true });
    expect(wantsAutoTakeOver()).toBe(true);
  });
});
