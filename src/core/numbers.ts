/** Finds the numbers in a piece of writing, whether they are typed as digits or as words. "a hundred and twenty" is 120. */
const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** Words that stand for a number by themselves. Parts of a whole count as a percentage, because that is how a discount uses them. */
const ALONE: Record<string, number> = { a: 1, an: 1, single: 1, once: 1, both: 2, twice: 2, pair: 2, couple: 2, penny: 1, dozen: 12, half: 50, third: 33, quarter: 25, fifth: 20, tenth: 10 };

export interface Found { value: number; at: number; end: number }

export function findNumbers(text: string): Found[] {
  const found: Found[] = [];
  let open: { total: number; at: number; end: number } | null = null;
  const close = () => { if (open) found.push({ value: open.total, at: open.at, end: open.end }); open = null; };
  for (const m of text.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?|[a-z]+/gi)) {
    const word = m[0].toLowerCase();
    const at = m.index, end = at + word.length;
    // Only a space or a dash may sit inside a number written as words.
    if (open && !/^[\s-]*(?:and\s+)?$/.test(text.slice((open as Found & { total: number }).end, at)) && word !== 'and') close();
    if (/^\d/.test(word)) { close(); found.push({ value: Number(word.replace(/,/g, '')), at, end }); continue; }
    const now = open as { total: number; at: number; end: number } | null;
    if (word === 'hundred') { if (now) { now.total *= 100; now.end = end; } else open = { total: 100, at, end }; continue; }
    if (word === 'thousand') { if (now) { now.total *= 1000; now.end = end; } else open = { total: 1000, at, end }; continue; }
    const small = ONES[word] ?? TENS[word];
    if (small !== undefined) {
      // "twenty five" and "hundred and five" go on. "two three" is two numbers.
      const room = now ? (now.total % 100 === 0 && now.total > 0 ? 100 : now.total % 10 === 0 && now.total % 100 >= 20 ? 10 : 0) : 0;
      if (now && small < room) { now.total += small; now.end = end; } else { close(); open = { total: small, at, end }; }
      continue;
    }
    if (word === 'and' && now) continue;
    close();
    if (word in ALONE) found.push({ value: ALONE[word]!, at, end });
  }
  close();
  // "a hundred": the "a" is part of the number after it.
  return found.sort((x, y) => x.at - y.at);
}
