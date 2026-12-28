import { expect, test } from 'vitest';
import { findNumbers } from '../src/core/numbers.ts';

test.each([
  ['a hundred dollars', [1, 100]],
  ['one hundred and twenty dollars', [120]],
  ['two hundred on shoes', [200]],
  ['thirty-five percent', [35]],
  ['$1,250.50 and 3 bags', [1250.5, 3]],
  ['five or six', [5, 6]],
  ['a tenth off, or half price', [1, 10, 50]],
  ['twenty five', [25]],
  ['two, three', [2, 3]],
  ['no numbers here', []],
])('finds the numbers in "%s"', (text, want) => {
  expect(findNumbers(text).map((n) => n.value)).toEqual(want);
});
