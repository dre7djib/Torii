import { threadsReducer } from './threads';
import type { Thread } from './types';

const t = (id: string, n = 0): Thread => ({
  id,
  title: id,
  messages: Array.from({ length: n }, (_, i) => ({ role: 'user' as const, content: `m${i}` })),
});

describe('threadsReducer', () => {
  it('replace keeps already loaded messages', () => {
    const out = threadsReducer([t('a', 2)], { type: 'replace', threads: [{ id: 'a', title: 'x' }, { id: 'b', title: 'y' }] });
    expect(out.map((x) => x.id)).toEqual(['a', 'b']);
    expect(out[0].messages).toHaveLength(2);
  });

  it('add puts the new thread first', () => {
    expect(threadsReducer([t('a')], { type: 'add', thread: { id: 'b', title: 'b' } })[0].id).toBe('b');
  });

  it('truncate keeps the first n messages', () => {
    expect(threadsReducer([t('a', 4)], { type: 'truncate', id: 'a', keep: 1 })[0].messages).toHaveLength(1);
  });

  it('patchLast accepts an object or a function and ignores empty threads', () => {
    const base = [{ ...t('a'), messages: [{ role: 'assistant' as const, content: 'ab' }] }];
    expect(threadsReducer(base, { type: 'patchLast', id: 'a', patch: (m) => ({ content: m.content + 'c' }) })[0].messages[0].content).toBe('abc');
    expect(threadsReducer(base, { type: 'patchLast', id: 'a', patch: { error: 'e' } })[0].messages[0].error).toBe('e');
    expect(threadsReducer([t('a')], { type: 'patchLast', id: 'a', patch: { error: 'e' } })[0].messages).toEqual([]);
  });

  it('delete and rename', () => {
    expect(threadsReducer([t('a'), t('b')], { type: 'delete', id: 'a' }).map((x) => x.id)).toEqual(['b']);
    expect(threadsReducer([t('a')], { type: 'rename', id: 'a', title: 'z' })[0].title).toBe('z');
  });
});
