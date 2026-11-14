/** Shared test fixtures for the Positronic projects TUI tests.
 *
 * Keeping these in one file avoids per-test duplication of the
 * `ProjectSummary` shape (especially after the `stats` block landed).
 * Tests that want to focus on a single dimension override only the
 * fields they care about; everything else falls back to a sane
 * default that matches what the backend actually emits.
 */
import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type {
  ProjectListItem,
  ProjectStats,
  ProjectSummary,
} from "../../../src/feature-plugins/positronic/projects/types"

export const api = {
  theme: {
    current: {
      text: "#ffffff",
      textMuted: "#888888",
      primary: "#00ffff",
      accent: "#ff00aa",
      success: "#00ff00",
      warning: "#ffaa00",
      error: "#ff0000",
      backgroundElement: "#222222",
      backgroundPanel: "#111111",
      borderSubtle: "#444444",
      borderActive: "#00ffff",
      secondary: "#8888ff",
    },
  },
} as unknown as TuiPluginApi

export const baseStats: ProjectStats = {
  lastActivityAt: 0,
  entryCount: 0,
  fileCount: 0,
  dirCount: 0,
  sensitiveCount: 0,
  treeTruncated: false,
}

/** Build a fully-typed `ProjectSummary` for tests. */
export function makeSummary(overrides: Partial<ProjectSummary> & { displayName: string }): ProjectSummary {
  const base: ProjectSummary = {
    name: overrides.name ?? overrides.displayName.toLowerCase().replace(/\s+/g, "-"),
    displayName: overrides.displayName,
    projectKey: overrides.projectKey ?? "test-key",
    projectRoot: overrides.projectRoot ?? `/home/bill/Projects/${overrides.displayName}`,
    createdAt: overrides.createdAt ?? 0,
    trust: overrides.trust ?? "full",
    open: overrides.open ?? false,
    git: overrides.git ?? false,
    stats: overrides.stats ?? { ...baseStats },
  }
  const { description, ...rest } = overrides
  const out: ProjectSummary = { ...base, ...rest, stats: overrides.stats ?? { ...baseStats } }
  if (description !== undefined) out.description = description
  return out
}

/** Build a list of `ProjectListItem`s from partial summaries (only summary-aware fields are honored). */
export function makeItems(
  overrides: ReadonlyArray<Partial<ProjectSummary> & { displayName: string; issue?: string }>,
): ProjectListItem[] {
  return overrides.map((override) => {
    if (override.issue !== undefined) {
      return { summary: undefined, projectRoot: override.projectRoot ?? "/tmp/orphan", issue: override.issue }
    }
    return {
      summary: makeSummary(override),
      projectRoot: override.projectRoot ?? `/home/bill/Projects/${override.displayName}`,
    }
  })
}

// The operator's registry selection is deliberately different from both sessions.
export const projectSelectionFixture = {
  operator: makeSummary({ displayName: "cevap-unesp", projectKey: "operator-key", open: true }),
  weather: makeSummary({ displayName: "percival-weather-mcp", projectKey: "opaque-weather-key", open: false }),
  research: makeSummary({ displayName: "percival-deep-research", projectKey: "opaque-research-key", open: false }),
  sessionA: "ses_weather_fixture",
  sessionB: "ses_global_fixture",
}

export * as Fixtures from "./__fixtures__"
