type Glyph = "<" | "p" | "o" | "s" | "i" | "t" | "r" | "n" | "c" | ">" | "_"

// The brand is defined as cells, not a font-dependent ASCII-art string.
export const GLYPHS: Record<Glyph, readonly string[]> = {
  "<": ["...#.", "..#..", ".#...", "#....", ".#...", "..#..", "...#."],
  p: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  o: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  s: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  i: ["..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."],
  t: ["..#..", "..#..", "#####", "..#..", "..#..", "..#..", "...##"],
  r: ["#....", "#.##.", "##..#", "#....", "#....", "#....", "#...."],
  n: [".....", "#.##.", "##..#", "#...#", "#...#", "#...#", "#...#"],
  c: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."],
  _: [".....", ".....", ".....", ".....", ".....", ".....", "#####"],
}

const BRAND: readonly Glyph[] = ["<", "p", "o", "s", "i", "t", "r", "o", "n", "i", "c", ">", "_"]

export const wordmark = Array.from({ length: 7 }, (_, row) =>
  BRAND.map((glyph) => GLYPHS[glyph][row]!.replaceAll("#", "█").replaceAll(".", " ")).join(""),
)

export const wordmarkColumns = wordmark[0]!.length
export const logo = { left: wordmark, right: wordmark.map(() => "") }

// Retained for consumers of the previous logo module shape.
export const go = { left: wordmark, right: wordmark.map(() => "") }
export const marks = "_^~,"
