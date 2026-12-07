import { describe, expect, it } from 'vitest';
import { completionFor, matchRanges, showsAllWords } from '../globalSearchModel';

describe('Words typed in the search box', () => {
  it('are found without case and without Vietnamese marks, and every word must be shown', () => {
    expect(showsAllWords('nguyen quality', 'EMP-7', 'Nguyễn Văn A', 'Quality Assurance')).toBe(true);
    expect(showsAllWords('  NGUYEN   van ', 'Nguyễn Văn A')).toBe(true);
    expect(showsAllWords('nguyen production', 'Nguyễn Văn A', 'Quality Assurance')).toBe(false);
    expect(showsAllWords(' ', 'anything')).toBe(true);
  });

  it('are marked where they are in the text as written (marks and case do not matter)', () => {
    expect(matchRanges('Nguyễn Văn A', 'nguyen')).toEqual([[0, 6]]);
    expect(matchRanges('Data integrity: data', 'data')).toEqual([[0, 4], [16, 20]]);
    expect(matchRanges('Đào tạo', 'dao')).toEqual([[0, 3]]);
    expect(matchRanges('SOP.0037 data', 'sop data')).toEqual([[0, 3], [9, 13]]);
    expect(matchRanges('abc', 'x')).toEqual([]);
    expect(matchRanges('abc', '')).toEqual([]);
  });

  it('are completed with the rest of the first code, then name, that begins with exactly what was typed', () => {
    const candidates = [
      { code: 'X.SOP.0001', title: 'SOP of cleaning' },
      { code: 'SOP.0037', title: 'Hoàng test' },
      { code: null, title: 'SOP review' },
    ];
    expect(completionFor('SOP.00', candidates)).toBe('37');
    expect(completionFor('sop.00', candidates)).toBe('37');
    expect(completionFor('SOP r', candidates)).toBe('eview');
    expect(completionFor('SOP.0037', candidates)).toBe('');
    expect(completionFor('s', candidates)).toBe('');
    expect(completionFor('zzz', candidates)).toBe('');
  });
});
