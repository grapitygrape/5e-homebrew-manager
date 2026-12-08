import { describe, it, expect } from 'vitest';
import { checkDisk, textChange } from './disk-sync.ts';

const base = { saved: 'a\nb', current: 'a\nb', dirty: false, kept: null };

describe('checkDisk', () => {
  it('does nothing while the file matches the last load or save', () => {
    expect(checkDisk({ ...base, disk: 'a\nb' })).toBe('same');
  });

  it('ignores CRLF line endings on disk', () => {
    expect(checkDisk({ ...base, disk: 'a\r\nb' })).toBe('same');
  });

  it('reloads a changed file when there are no unsaved edits', () => {
    expect(checkDisk({ ...base, disk: 'a\nc' })).toBe('reload');
  });

  it('asks before replacing unsaved edits', () => {
    expect(
      checkDisk({ ...base, current: 'a\nx', dirty: true, disk: 'a\nc' }),
    ).toBe('conflict');
  });

  it('stops asking about a version the user chose to keep their edits over', () => {
    expect(
      checkDisk({
        ...base,
        current: 'a\nx',
        dirty: true,
        kept: 'a\nc',
        disk: 'a\r\nc',
      }),
    ).toBe('same');
  });

  it('asks again when the file changes after that', () => {
    expect(
      checkDisk({
        ...base,
        current: 'a\nx',
        dirty: true,
        kept: 'a\nc',
        disk: 'a\nd',
      }),
    ).toBe('conflict');
  });

  it('takes the disk text when the edits already match it', () => {
    expect(
      checkDisk({ ...base, current: 'a\nc', dirty: true, disk: 'a\nc' }),
    ).toBe('reload');
  });
});

describe('textChange', () => {
  it('replaces only the part that differs', () => {
    expect(textChange('abcXYZdef', 'abc12def')).toEqual({
      from: 3,
      to: 6,
      insert: '12',
    });
  });

  it('handles an insert and a delete at the ends', () => {
    expect(textChange('abc', 'abcd')).toEqual({ from: 3, to: 3, insert: 'd' });
    expect(textChange('abcd', 'bcd')).toEqual({ from: 0, to: 1, insert: '' });
  });

  it('does not let prefix and suffix overlap on repeated text', () => {
    expect(textChange('aa', 'aaa')).toEqual({ from: 2, to: 2, insert: 'a' });
  });

  it('returns null for identical text', () => {
    expect(textChange('same', 'same')).toBeNull();
  });
});
