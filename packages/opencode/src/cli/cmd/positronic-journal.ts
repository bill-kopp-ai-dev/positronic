import type { Argv } from "yargs"
import { cmd } from "./cmd"
import { PositronicJournalNoteCommand } from "./positronic-journal-note"

export const PositronicJournalCommand = cmd({
  command: "journal",
  describe: "read OKF notes or request agent writing through the authenticated server",
  builder: (yargs: Argv) => yargs.strict().command(PositronicJournalNoteCommand).demandCommand(),
  async handler() {},
})
