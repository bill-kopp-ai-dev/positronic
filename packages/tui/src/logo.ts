// A single-line wordmark remains legible in narrow terminals and across fonts.
export const wordmark = ["<positronic>"]
export const wordmarkColumns = wordmark[0].length
export const logo = { left: wordmark, right: wordmark.map(() => "") }

// Blocos de meia altura preservam os pixels da referencia sem exigir imagens no terminal.
// O wordmark compacto continua sendo usado pela CLI e pelos resumos de sessao.
export const homeLogo = {
  left: [
    "  ▄                   ▀  █  ",
    "▄▀  █▀▀▀█ █▀▀▀█ █▀▀▀▀ █ ▀█▀▀",
    " ▀▄ █▄▄▄█ █   █ ▀▀▀▀█ █  █  ",
    "    █     ▀▀▀▀▀ ▀▀▀▀▀ ▀  ▀▀▀",
  ],
  right: [
    "                 ▀      ",
    "█▀▀▀ █▀▀▀█ █▀▀▀█ █ █▀▀▀▀",
    "█    █   █ █   █ █ █    ",
    "▀    ▀▀▀▀▀ ▀   ▀ ▀ ▀▀▀▀▀",
  ],
  bracket: ["▄  ", " ▀▄", "▄▀ ", "   "],
  cursor: ["   ", "   ", "   ", "▄▄▄"],
}
export const homeLogoColumns =
  homeLogo.left[0].length + homeLogo.right[0].length + homeLogo.bracket[0].length + homeLogo.cursor[0].length + 3

// Retained for consumers of the previous logo module shape and background effect.
export const go = { left: wordmark, right: wordmark.map(() => "") }
export const marks = "_^~,"
