export function createSessionSubmitHandler(input: { preference: () => "bottom" | "keep" | undefined; toBottom: () => void }) {
  return () => {
    if (input.preference() === "keep") return
    input.toBottom()
  }
}
