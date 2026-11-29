import { toCsv } from './csv';

describe('toCsv', () => {
  it('writes a header and CRLF rows', () => {
    expect(toCsv([{ name: 'a' }, { name: 'b' }], [[1, 'x']])).toBe('a,b\r\n1,x');
  });
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv([{ name: 'a' }], [['x,"y"'], ['l1\nl2']])).toBe('a\r\n"x,""y"""\r\n"l1\nl2"');
  });
  it('neutralises formulas in strings only', () => {
    expect(toCsv([{ name: 'a' }], [['=SUM(1)'], [-3]])).toBe("a\r\n'=SUM(1)\r\n-3");
  });
  it('renders null as empty and objects as JSON', () => {
    expect(toCsv([{ name: 'a' }, { name: 'b' }], [[null, { k: 1 }]])).toBe('a,b\r\n,"{""k"":1}"');
  });
});
