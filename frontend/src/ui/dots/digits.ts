/** The 5 by 7 grid of each digit (the mock's `GLYPHS`): a "1" is a lit dot. */
const FLAT = [
  "01110100011001110101110011000101110",
  "00100011000010000100001000010001110",
  "01110100010000100110010001000011111",
  "11110000010000101110000010000111110",
  "00010001100101010010111110001000010",
  "11111100001111000001000011000101110",
  "00110010001000011110100011000101110",
  "11111000010001000100010000100001000",
  "01110100011000101110100011000101110",
  "01110100011000101111000010001001100",
];

export const GLYPHS: Record<string, readonly string[]> = Object.fromEntries(
  FLAT.map((flat, digit) => [
    String(digit),
    Array.from({ length: 7 }, (_, row) => flat.slice(row * 5, row * 5 + 5)),
  ]),
);

/** The lit dots of one digit, as grid positions. */
export function litDots(digit: string): { col: number; row: number }[] {
  const rows = GLYPHS[digit] ?? [];
  return rows.flatMap((line, row) =>
    [...line].flatMap((cell, col) => (cell === "1" ? [{ col, row }] : [])),
  );
}
