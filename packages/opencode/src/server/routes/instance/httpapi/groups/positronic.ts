import { harnessEndpoints, HarnessErrors, IdentityUpdateRequest } from "./harness"
import { NavigatorStatus, OperationStatus } from "@/positronic/memory/navigator"
import { Authorization } from "../middleware/authorization"
import { memoryEndpoints, MemoryErrors } from "./memory"
import { journalEndpoints, JournalErrors, LegacyJournal } from "./journal"
import { Run } from "@/positronic/memory/dream-store"
import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiError, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { McpSchema } from "@positronic/mcp-docker"
import { Goal } from "@positronic/goal"
import { Schedule } from "@positronic/schedule"
import { Projects } from "@positronic/projects"
import { Schema as HeartbeatSchema } from "@positronic/heartbeat"
import { Reconciliation } from "@positronic/journal"
import { WorkspaceRoutingQueryFields } from "../middleware/workspace-routing"
import { InstanceContextMiddleware } from "../middleware/instance-context"
import { WorkspaceRoutingMiddleware } from "../middleware/workspace-routing"
import { described } from "./metadata"
import { ServiceUnavailableError } from "../errors"
import { AgentStats } from "@/positronic/agent-stats/collector"
import { McpInventory } from "@/mcp/inventory"

export const PositronicPaths = {
  projects: "/experimental/positronic/projects",
  openedProjects: "/experimental/positronic/projects/opened",
  project: "/experimental/positronic/projects/:keyOrName",
  openProject: "/experimental/positronic/projects/:keyOrName/open",
  deleteProject: "/experimental/positronic/projects/:keyOrName/delete",
  cloneProject: "/experimental/positronic/projects/clone",
  cloneProjectAnalyze: "/experimental/positronic/projects/clone/analyze",
  projectTree: "/experimental/positronic/projects/:keyOrName/tree",
  projectCapabilities: "/experimental/positronic/projects/:keyOrName/capabilities",
  projectFile: "/experimental/positronic/projects/:keyOrName/file",
  projectMetadata: "/experimental/positronic/projects/:keyOrName/metadata",
  sessionProject: "/experimental/positronic/sessions/:sessionID/project",
  sessionProjectRequest: "/experimental/positronic/sessions/:sessionID/project/requests/:requestID",
  placementInstance: "/experimental/positronic/placement/instance",
  context: "/experimental/positronic/context",
  identity: "/experimental/positronic/agent/identity",
  journal: "/experimental/positronic/journal/:keyOrName",
  journalReconcile: "/experimental/positronic/journal/:keyOrName/reconcile",
  goal: "/experimental/positronic/goal/:sessionID",
  sessionActivity: "/experimental/positronic/session/:sessionID/activity",
  sessionDelegationCancel: "/experimental/positronic/session/:sessionID/delegation/:delegationID/cancel",
  sessionProcessCancel: "/experimental/positronic/session/:sessionID/process/:jobID/cancel",
  goalCreate: "/experimental/positronic/goal/:sessionID/create",
  goalEdit: "/experimental/positronic/goal/:sessionID/edit",
  goalLimits: "/experimental/positronic/goal/:sessionID/limits",
  goalPause: "/experimental/positronic/goal/:sessionID/pause",
  goalResume: "/experimental/positronic/goal/:sessionID/resume",
  goalComplete: "/experimental/positronic/goal/:sessionID/complete",
  goalBlock: "/experimental/positronic/goal/:sessionID/block",
  schedule: "/experimental/positronic/schedule",
  scheduleSessions: "/experimental/positronic/schedule/sessions",
  scheduleItem: "/experimental/positronic/schedule/:name",
  schedulePause: "/experimental/positronic/schedule/:name/pause",
  scheduleResume: "/experimental/positronic/schedule/:name/resume",
  scheduleRuns: "/experimental/positronic/schedule/:name/runs",
  scheduleCancelRun: "/experimental/positronic/schedule/:name/runs/:runID/cancel",
  scheduleRetryRun: "/experimental/positronic/schedule/:name/runs/:runID/retry",
  scheduleAuthorization: "/experimental/positronic/schedule/:name/authorization",
  heartbeat: "/experimental/positronic/heartbeat",
  heartbeatPause: "/experimental/positronic/heartbeat/pause",
  heartbeatResume: "/experimental/positronic/heartbeat/resume",
  heartbeatHistory: "/experimental/positronic/heartbeat/history",
  policy: "/experimental/positronic/policy/authorize",
  dreamStatus: "/experimental/positronic/dream/status",
  mcpInstalled: "/experimental/positronic/mcp/installed",
  mcpImages: "/experimental/positronic/mcp/images",
  mcpManagedInspect: "/experimental/positronic/mcp/managed/inspect",
  mcpManagedCommand: "/experimental/positronic/mcp/managed/command",
  mcpPreviewScopeTransition: "/experimental/positronic/mcp/preview-scope-transition",
  mcpApplyScopeTransition: "/experimental/positronic/mcp/apply-scope-transition",
  mcpPreviewProjectSelection: "/experimental/positronic/mcp/preview-project-selection",
  mcpApplyProjectSelection: "/experimental/positronic/mcp/apply-project-selection",
  mcpIndexList: "/experimental/positronic/mcp/index",
  mcpIndexShow: "/experimental/positronic/mcp/index/show",
  mcpIndexVerify: "/experimental/positronic/mcp/index/verify",
  mcpIndexSnapshot: "/experimental/positronic/mcp/index/snapshot",
  workshop: "/experimental/positronic/workshop",
  workshopInspect: "/experimental/positronic/workshop/:agentID/:proposalID",
  workshopApprove: "/experimental/positronic/workshop/:agentID/:proposalID/approve",
  workshopReject: "/experimental/positronic/workshop/:agentID/:proposalID/reject",
  skillList: "/experimental/positronic/skill/list",
  skillShow: "/experimental/positronic/skill/show",
  skillEdit: "/experimental/positronic/skill/edit",
  skillDelete: "/experimental/positronic/skill/delete",
  tokens: "/experimental/positronic/agent/tokens",
  agentStats: "/experimental/positronic/agent/stats",
  mcpInventory: "/experimental/positronic/mcp/inventory",
  agentStatsProjects: "/experimental/positronic/agent/projects",
} as const

const AgentStatsProjectsResponse = Schema.Struct({
  items: Schema.Array(Schema.Struct({ projectKey: Schema.String, label: Schema.String })),
  offset: Schema.Number,
  limit: Schema.Number,
  total: Schema.Number,
  effectiveProjectKey: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicAgentStatsProjects" })

const AgentStatsProjectMeasurementResponse = Schema.Union([
  Schema.Struct({ status: Schema.Literal("busy") }),
  Schema.Struct({
    status: Schema.Literal("measured"),
    observedAt: Schema.String,
    durationMs: Schema.Number,
    coverage: Schema.Literals(["complete", "partial", "unavailable"]),
    logicalBytes: Schema.Number,
    files: Schema.Number,
    directories: Schema.Number,
    entriesVisited: Schema.Number,
    reason: Schema.optional(Schema.String),
  }),
]).annotate({ identifier: "PositronicAgentStatsProjectMeasurement" })

const ProjectStatsSchema = Schema.Struct({
  lastActivityAt: Schema.optional(Schema.Number),
  entryCount: Schema.optional(Schema.Number),
  fileCount: Schema.Number,
  dirCount: Schema.Number,
  sensitiveCount: Schema.Number,
  treeTruncated: Schema.Boolean,
  branch: Schema.optional(Schema.String),
})

const ProjectSummarySchema = Schema.Struct({
  name: Schema.String,
  displayName: Schema.String,
  projectKey: Schema.String,
  projectRoot: Schema.String,
  createdAt: Schema.Number,
  trust: Schema.Literals(["full", "minimal", "default"]),
  open: Schema.Boolean,
  git: Schema.Boolean,
  stats: ProjectStatsSchema,
  description: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicProjectSummary" })

const CloneAnalysisSchema = Schema.Struct({
  defaultBranch: Schema.String,
  remoteUrl: Schema.String,
  headCommit: Schema.String,
  isClean: Schema.Boolean,
  inferredStack: Schema.Array(Schema.String),
  inferredVerify: Schema.Array(Schema.String),
  hasGitignore: Schema.Boolean,
  hasReadme: Schema.Boolean,
  hasLicense: Schema.Boolean,
}).annotate({ identifier: "PositronicProjectCloneAnalysis" })

const CloneAnalyzeInputSchema = Schema.Struct({ projectRoot: Schema.String })

const ProjectListResponse = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      projectRoot: Schema.String,
      summary: Schema.optional(ProjectSummarySchema),
      issue: Schema.optional(Schema.String),
    }),
  ),
}).annotate({ identifier: "PositronicProjectList" })

const OpenedProjectsResponse = Schema.Struct({
  projects: Schema.Array(ProjectSummarySchema),
}).annotate({ identifier: "PositronicOpenedProjects" })

const CloseProjectResponse = Schema.Struct({
  closed: Schema.Boolean,
}).annotate({ identifier: "PositronicCloseProject" })

const DeleteProjectResponse = Schema.Struct({
  deleted: Schema.Literal(true),
  path: Schema.String,
}).annotate({ identifier: "PositronicDeleteProject" })

const ProjectTreeNodeSchema = Schema.Struct({
  path: Schema.String,
  type: Schema.Literals(["dir", "file"]),
  size: Schema.Number,
  mtime: Schema.Number,
  sensitive: Schema.Boolean,
}).annotate({ identifier: "PositronicTreeNode" })

const ProjectTreeResponseSchema = Schema.Struct({
  projectRoot: Schema.String,
  depth: Schema.Number,
  nodes: Schema.Array(ProjectTreeNodeSchema),
  truncated: Schema.Boolean,
}).annotate({ identifier: "PositronicTreeResponse" })

const ProjectCapabilitiesResponseSchema = Schema.Struct({
  project: Schema.Struct({ name: Schema.String, projectKey: Schema.String, registered: Schema.Boolean }),
  observedAt: Schema.String,
  vcs: Schema.Struct({
    state: Schema.Literals(["available", "unconfigured", "unavailable", "incompatible"]),
    observedAt: Schema.String,
    code: Schema.optional(Schema.String),
    repositories: Schema.Array(
      Schema.Struct({
        repository: Schema.String,
        refs: Schema.Array(
          Schema.Struct({ ref: Schema.String, status: Schema.Literals(["allow", "ask", "deny"]), publish: Schema.Literals(["allow", "ask", "deny"]) }),
        ),
        truncated: Schema.Boolean,
      }),
    ),
    projectDiagnostics: Schema.Array(
      Schema.Struct({
        state: Schema.Literals([
          "granted",
          "static-override",
          "no-git",
          "no-remote",
          "unsupported-remote",
          "owner-profile-missing",
          "authentication-incompatible",
          "no-refs",
          "invalid-repository",
        ]),
        githubOwner: Schema.optional(Schema.String),
        authenticationProfile: Schema.optional(Schema.String),
        authenticationRevision: Schema.optional(Schema.String),
      }),
    ),
    truncated: Schema.Boolean,
  }),
  images: Schema.Struct({
    state: Schema.Literals(["available", "unconfigured", "unavailable", "incompatible"]),
    observedAt: Schema.String,
    code: Schema.optional(Schema.String),
    recipes: Schema.Array(
      Schema.Struct({
        recipe: Schema.String,
        serverId: Schema.optional(Schema.String),
        association: Schema.optional(
          Schema.Union([
            Schema.Struct({ state: Schema.Literal("verified"), serverId: Schema.String }),
            Schema.Struct({ state: Schema.Literal("unverified"), serverId: Schema.String }),
            Schema.Struct({ state: Schema.Literal("not-configured") }),
          ]),
        ),
        buildAvailable: Schema.Boolean,
        buildIssue: Schema.optional(
          Schema.Literals([
            "context-unavailable",
            "dockerfile-unavailable",
            "dockerignore-unavailable",
            "dockerfile-outside-context",
          ]),
        ),
        scanGate: Schema.Union([Schema.String, Schema.Array(Schema.String)]),
        build: Schema.Literals(["allow", "ask", "deny"]),
        scan: Schema.Literals(["allow", "ask", "deny"]),
        authorize: Schema.Literals(["allow", "ask", "deny"]),
        remove: Schema.Literals(["allow", "ask", "deny"]),
      }),
    ),
    truncated: Schema.Boolean,
  }),
  sessionAuthorization: Schema.Literal("rechecked-at-tool-call"),
}).annotate({ identifier: "PositronicProjectCapabilities" })

const TreeQuery = Schema.Struct({
  depth: Schema.optional(Schema.NumberFromString.check(Schema.isBetween({ minimum: 1, maximum: 8 }))),
  includeHidden: Schema.optional(Schema.Literals(["true", "false"])),
  includeIgnored: Schema.optional(Schema.Literals(["true", "false"])),
})

const FileResponseSchema = Schema.Struct({
  path: Schema.String,
  content: Schema.String,
  size: Schema.Number,
  mtime: Schema.Number,
}).annotate({ identifier: "PositronicFileResponse" })

const FileQuery = Schema.Struct({
  path: Schema.String,
})

const WriteFileRequestSchema = Schema.Struct({
  path: Schema.String,
  content: Schema.String,
  expectedMtime: Schema.Number,
}).annotate({ identifier: "PositronicWriteFileRequest" })

const UpdateProjectMetadataSchema = Schema.Struct({
  metadata: Projects.Capsule.ProjectMetadata,
  expectedMtime: Schema.Number,
}).annotate({ identifier: "PositronicUpdateProjectMetadata" })

const ContextResponse = Schema.Struct({
  payload: Schema.String,
}).annotate({ identifier: "PositronicContext" })

const IdentityResponse = Schema.Struct({
  soul: Schema.optional(Schema.String),
  user: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicAgentIdentity" })

const JournalListResponse = LegacyJournal

export const JournalReconcileRequestSchema = Schema.Struct({
  sourceHash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  inventoryReportPath: Schema.String,
  reviewedAt: Schema.String,
  inventoryScan: Schema.Struct({
    target: Schema.Struct({
      home: Schema.String,
      relativePath: Schema.optional(Schema.String),
    }),
    entries: Schema.Array(
      Schema.Struct({
        position: Schema.Number,
        sourceHash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
        document: Schema.String,
        documentHash: Schema.String,
        noteId: Schema.String,
      }),
    ),
    sourceHash: Schema.String,
    format: Schema.Literals(["v1-markdown-marker", "v1-heading", "v1-frontmatter"]),
    scannedAt: Schema.String,
  }),
  dryRun: Schema.Boolean,
}).annotate({ identifier: "PositronicJournalReconcileRequest" })

export const JournalReconcileResponseSchema = Schema.Struct({
  sourceHash: Schema.String,
  dryRun: Schema.Boolean,
  reviewedAt: Schema.String,
  published: Schema.Number,
  skipped: Schema.Number,
  rejected: Schema.Number,
  projections: Schema.Array(
    Schema.Struct({
      noteId: Schema.String,
      operationId: Schema.String,
      action: Schema.Literals(["created", "skipped", "rejected"]),
      documentRevision: Schema.String,
      destination: Schema.String,
      requestKey: Schema.String,
      reason: Schema.optional(Schema.String),
    }),
  ),
}).annotate({ identifier: "PositronicJournalReconcileResult" })

const GoalSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  id: Schema.String,
  sessionID: Schema.String,
  projectKey: Schema.String,
  projectPath: Schema.String,
  displayName: Schema.String,
  objective: Schema.String,
  status: Schema.Literals(["active", "paused", "blocked", "budget_limited", "complete"]),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
  progress: Schema.Struct({
    turns: Schema.Number,
    tokens: Schema.Number,
    noProgressTurns: Schema.Number,
  }),
  limits: Schema.Struct({
    maxTurns: Schema.Number,
    maxDurationSeconds: Schema.Number,
    maxTokens: Schema.Number,
    maxNoProgressTurns: Schema.Number,
    minProgressTokens: Schema.Number,
  }),
  reason: Schema.optional(Schema.String),
  evidence: Schema.optional(Goal.Schema.GoalEvidence),
  revision: Schema.optional(Schema.Number),
  continuation: Schema.optional(Schema.Literals(["off", "on"])),
  review: Schema.optional(
    Schema.Struct({
      state: Schema.String,
      decision: Schema.optional(Schema.String),
      reason: Schema.optional(Schema.String),
    }),
  ),
}).annotate({ identifier: "PositronicGoal" })

const GoalReadResponse = Schema.Struct({
  goal: Schema.optional(GoalSchema),
}).annotate({ identifier: "PositronicGoalRead" })

/**
 * The origin of one session input. It names the work that produced it, so the
 * client can correlate an occurrence with its input and its child instead of
 * counting them as independent work.
 */
const ActivityOriginSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("human") }),
  Schema.Struct({ type: Schema.Literal("schedule"), scheduleID: Schema.String, runID: Schema.String }),
  Schema.Struct({ type: Schema.Literal("delegation"), delegationID: Schema.String }),
  Schema.Struct({
    type: Schema.Literal("goal"),
    goalID: Schema.String,
    decisionID: Schema.String,
    revision: Schema.Number,
  }),
]).annotate({ identifier: "PositronicActivityOrigin" })

const ActivityInputSchema = Schema.Struct({
  messageID: Schema.String,
  delivery: Schema.Literals(["steer", "queue"]),
  state: Schema.Literals(["admitted", "promoted", "dispositioned"]),
  admittedAt: Schema.Number,
  origin: Schema.optional(ActivityOriginSchema),
  disposition: Schema.optional(Schema.Literals(["blocked", "skipped"])),
}).annotate({ identifier: "PositronicActivityInput" })

const ActivityDelegationSchema = Schema.Struct({
  id: Schema.String,
  childSessionID: Schema.String,
  state: Schema.Literals(["registered", "linked", "admitted", "started", "terminal"]),
  phase: Schema.Literals(["admitted", "progress", "active", "queued", "cancel_requested", "terminal"]),
  origin: Schema.Union([
    Schema.Struct({ type: Schema.Literal("tool"), assistantMessageID: Schema.String, toolCallID: Schema.String }),
    Schema.Struct({ type: Schema.Literal("schedule"), scheduleID: Schema.String, runID: Schema.String }),
  ]),
  mode: Schema.Literals(["sync", "background"]),
  outcome: Schema.optional(Schema.Literals(["success", "failure", "cancelled", "uncertain"])),
  cancelRequested: Schema.Boolean,
}).annotate({ identifier: "PositronicActivityDelegation" })

const ActivityProcessSchema = Schema.Struct({
  id: Schema.String,
  toolCallID: Schema.String,
  state: Schema.Literals(["reserved", "running", "completed", "error", "cancelled", "uncertain"]),
  cancelRequested: Schema.Boolean,
  reason: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicActivityProcess" })

const ActivityResponse = Schema.Struct({
  sessionID: Schema.String,
  location: Schema.String,
  inbox: Schema.Struct({
    pending: Schema.Array(ActivityInputSchema),
    pendingTotal: Schema.Number,
    settled: Schema.Array(ActivityInputSchema),
    settledTotal: Schema.Number,
  }),
  delegations: Schema.Array(ActivityDelegationSchema),
  delegationsTotal: Schema.Number,
  processes: Schema.Array(ActivityProcessSchema),
  processesTotal: Schema.Number,
}).annotate({ identifier: "PositronicSessionActivity" })

const ActivityQuery = Schema.Struct({
  limit: Schema.optional(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(50))),
})

/**
 * The confirmed state of one delegation or one shell process, read by its
 * original identity after the cancel. The client shows this state, not the
 * answer it received.
 */
const SessionDelegationPath = Schema.Struct({
  sessionID: Schema.String,
  delegationID: Schema.String,
})

const SessionProcessPath = Schema.Struct({
  sessionID: Schema.String,
  jobID: Schema.String,
})

const ActivityCancelResponse = Schema.Struct({
  delegation: Schema.optional(ActivityDelegationSchema),
  process: Schema.optional(ActivityProcessSchema),
  /** True when the state was read back as terminal for the identity asked. */
  confirmed: Schema.Boolean,
  detail: Schema.String,
}).annotate({ identifier: "PositronicActivityCancel" })

const GoalCreateRequest = Schema.Struct({
  projectKeyOrName: Schema.optional(Schema.String),
  objective: Schema.String,
  continuation: Schema.optional(Schema.Literals(["off", "on"])),
}).annotate({ identifier: "PositronicGoalCreateRequest" })

const GoalEditRequest = Schema.Struct({
  objective: Schema.String,
  continuation: Schema.optional(Schema.Literals(["off", "on"])),
}).annotate({ identifier: "PositronicGoalEditRequest" })

const GoalLimitsUpdateRequest = Goal.Schema.GoalLimitsUpdate.annotate({
  identifier: "PositronicGoalLimitsUpdateRequest",
})

const GoalPauseRequest = Schema.Struct({
  reason: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicGoalPauseRequest" })

const GoalCompleteRequest = Schema.Struct({
  evidence: Goal.Schema.GoalEvidence,
}).annotate({ identifier: "PositronicGoalCompleteRequest" })

const GoalBlockRequest = Schema.Struct({
  reason: Schema.String,
}).annotate({ identifier: "PositronicGoalBlockRequest" })

const GoalMutationResponse = Schema.Struct({
  goal: GoalSchema,
}).annotate({ identifier: "PositronicGoalMutation" })

const GoalClearResponse = Schema.Struct({
  cleared: Schema.Boolean,
}).annotate({ identifier: "PositronicGoalClear" })

const ScheduleSummarySchema = Schema.Struct({
  schedule: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    enabled: Schema.Boolean,
    kind: Schema.Literals(["cron", "interval", "once"]),
    trigger: Schema.Literals(["wake_session", "run_skill", "notify_only", "fixed_shell"]),
    prompt: Schema.String,
    action: Schema.optional(Schema.Literals(["shell"])),
    command: Schema.optional(Schema.String),
    shell: Schema.optional(Schema.String),
    location: Schema.optional(Schema.String),
    directory: Schema.optional(Schema.String),
    deadlineMs: Schema.optional(Schema.Number),
    directoryIdentity: Schema.optional(Schema.String),
    cron: Schema.optional(Schema.String),
    intervalMs: Schema.optional(Schema.Number),
    runAt: Schema.optional(Schema.Number),
    projectKey: Schema.optional(Schema.String),
    projectPath: Schema.optional(Schema.String),
    sessionID: Schema.optional(Schema.String),
    target: Schema.optional(Schedule.Schema.ScheduleTarget),
    skill: Schema.optional(Schema.String),
    grants: Schema.optional(Schema.Array(Schedule.Schema.AuthorizationGrant)),
  }),
  nextRunAt: Schema.optional(Schema.Number),
}).annotate({ identifier: "PositronicScheduleSummary" })

const ScheduleListResponse = Schema.Struct({
  schedules: Schema.Array(ScheduleSummarySchema),
}).annotate({ identifier: "PositronicScheduleList" })
const ScheduleSessionSummary = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  projectKey: Schema.String,
  projectPath: Schema.String,
  directory: Schema.String,
  updatedAt: Schema.Number,
}).annotate({ identifier: "PositronicScheduleSession" })
const ScheduleSessionListResponse = Schema.Struct({ sessions: Schema.Array(ScheduleSessionSummary) }).annotate({ identifier: "PositronicScheduleSessionList" })
const ScheduleSessionQuery = Schema.Struct({ projectKey: Schema.String })

const ScheduleNamePath = Schema.Struct({ name: Schema.String })
const ScheduleCreateRequest = Schema.Struct({
  name: Schema.String,
  kind: Schedule.Schema.ScheduleKind,
  trigger: Schedule.Schema.TriggerKind,
  prompt: Schema.String,
  cron: Schema.optional(Schema.String),
  intervalMs: Schema.optional(Schema.Number),
  runAt: Schema.optional(Schema.Number),
  projectKey: Schema.optional(Schema.String),
  projectPath: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  target: Schema.optional(Schedule.Schema.ScheduleTarget),
  skill: Schema.optional(Schema.String),
  grants: Schema.optional(Schema.Array(Schedule.Schema.AuthorizationGrant)),
}).annotate({ identifier: "PositronicScheduleCreateRequest" })
const ScheduleReadResponse = Schema.Struct({
  schedule: Schedule.Schema.Schedule,
  nextRunAt: Schema.optional(Schema.Number),
  authorization: Schema.Literals(["current", "approval-stale", "grants-absent"]),
  authorizationInvalidated: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicScheduleRead" })
const ScheduleUpdateRequest = Schema.Struct({
  prompt: Schema.String,
  expected: Schedule.Schema.Schedule,
  confirmAuthorizationInvalidation: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicScheduleUpdateRequest" })
const ScheduleTargetUpdateRequest = Schema.Struct({ target: Schema.optional(Schedule.Schema.ScheduleTarget), expected: Schedule.Schema.Schedule }).annotate({ identifier: "PositronicScheduleTargetUpdateRequest" })
const ScheduleAuthorizationRequest = Schema.Struct({
  grants: Schema.Array(Schedule.Schema.AuthorizationGrant),
  expected: Schedule.Schema.Schedule,
}).annotate({ identifier: "PositronicScheduleAuthorizationRequest" })
const ScheduleRunPath = Schema.Struct({ name: Schema.String, runID: Schema.String })
const ScheduleRetryRequest = Schema.Struct({ confirmPossibleDuplicate: Schema.optional(Schema.Boolean) })
const ScheduleDeleteResponse = Schema.Struct({ name: Schema.String, deleted: Schema.Boolean })
const ScheduleHistoryResponse = Schema.Struct({
  runs: Schema.Array(Schedule.Schema.ScheduleRun),
  total: Schema.Number.annotate({ description: "How many occurrences the schedule has. The list is bounded, so the total says what the bound left out." }),
})
const ScheduleHistoryQuery = Schema.Struct({
  ...WorkspaceRoutingQueryFields,
  limit: Schema.optional(Schema.NumberFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 200 }))),
})
const ScheduleErrors = [
  HttpApiError.BadRequest,
  HttpApiError.NotFound,
  HttpApiError.Conflict,
  HttpApiError.InternalServerError,
] as const

const PolicyAuthorizeRequest = Schema.Struct({
  permission: Schema.String,
  pattern: Schema.String,
  projectPath: Schema.optional(Schema.String),
  workspaceID: Schema.optional(Schema.String),
  sessionID: Schema.optional(Schema.String),
  callID: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicPolicyAuthorizeRequest" })

const PolicyAuthorizeResponse = Schema.Struct({
  action: Schema.Literals(["allow", "deny", "ask"]),
  scope: Schema.Literals(["global", "project", "workspace", "session", "schedule", "inherited"]),
  trust: Schema.Literals(["full", "minimal", "default"]),
  matched: Schema.optional(
    Schema.Struct({
      permission: Schema.String,
      pattern: Schema.String,
      action: Schema.Literals(["allow", "deny", "ask", "inherit"]),
    }),
  ),
}).annotate({ identifier: "PositronicPolicyDecision" })

const DreamStatusResponse = Schema.Struct({
  ...NavigatorStatus.fields,
  schemaVersion: Schema.Literal(3),
  intervalHours: Schema.Number,
  sessionsConsolidated: Schema.optional(Schema.Number),
  workshopSignals: Schema.optional(Schema.Number),
  globalSuggestions: Schema.Array(Schema.String),
  runs: Schema.Array(OperationStatus),
  enabled: Schema.Boolean,
  lastError: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicDreamStatus" })

const McpIndexIdRequest = Schema.Struct({ id: Schema.String }).annotate({
  identifier: "PositronicMcpIndexIdRequest",
})
const McpIndexVerifyRequest = Schema.Struct({ id: Schema.String, digest: Schema.String }).annotate({
  identifier: "PositronicMcpIndexVerifyRequest",
})
const McpIndexListResponse = Schema.Struct({ apps: Schema.Array(McpSchema.IndexApp) }).annotate({
  identifier: "PositronicMcpIndexApps",
})
const McpReadErrors = [HttpApiError.BadRequest, HttpApiError.NotFound, HttpApiError.InternalServerError] as const
const McpRuntimeObservation = Schema.Struct({
  status: Schema.Literals(["not-started", "starting", "ready", "degraded"]),
  generation: Schema.optional(Schema.String),
  cause: Schema.optional(Schema.Literals(["connection-failed", "transport-closed", "generation-mismatch", "observation-unavailable", "identity-mismatch"])),
  message: Schema.optional(Schema.String),
  warnings: Schema.optional(Schema.Array(Schema.String)),
})

const McpInstalledResponse = Schema.Struct({
  servers: Schema.Array(McpSchema.InstalledServer),
  statuses: Schema.Record(Schema.String, McpSchema.ManagedServerStatus),
  runtime: Schema.Record(Schema.String, McpRuntimeObservation),
  projectStatuses: Schema.Record(Schema.String, Schema.Record(Schema.String, McpSchema.ManagedServerStatus)),
  retainedProjects: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  currentDirectory: Schema.String,
  currentProjectRoot: Schema.optional(Schema.String),
})
const McpImagesResponse = Schema.Struct({
  images: Schema.Array(Schema.Struct({ id: Schema.String, repository: Schema.String, tag: Schema.String })),
})
const McpManagedInspectRequest = Schema.Struct({ id: Schema.String, projectRoot: Schema.optional(Schema.String) })
const McpManagedInspectResponse = Schema.Struct({
  server: McpSchema.InstalledServer,
  config: Schema.optional(McpSchema.ServerConfig),
})
const McpTransitionChoices = Schema.Struct({
  id: Schema.String,
  targetScope: Schema.Literals(["global", "local"]),
  expectedServerRevision: Schema.Number,
  projectKeys: Schema.Array(Schema.String),
  sourceProjectKey: Schema.optional(Schema.String),
  mountDecisions: Schema.optional(Schema.Record(Schema.String, Schema.Literals(["reuse", "omit"]))),
  activateWhenReady: Schema.Boolean,
  saveDisabledDraft: Schema.optional(Schema.Boolean),
})
const McpTransitionProposal = Schema.Struct({
  id: Schema.String,
  targetScope: Schema.Literals(["global", "local"]),
  expectedServerRevision: Schema.Number,
  projects: Schema.Array(Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String })),
  sourceProjectKey: Schema.optional(Schema.String),
  mountDecisions: Schema.optional(Schema.Record(Schema.String, Schema.Literals(["reuse", "omit"]))),
  activateWhenReady: Schema.Boolean,
  saveDisabledDraft: Schema.optional(Schema.Boolean),
})
const McpTransitionPreview = Schema.Struct({
  proposal: McpTransitionProposal,
  previewToken: Schema.String,
  before: Schema.Struct({
    scope: Schema.Literals(["global", "local"]),
    projects: Schema.Array(Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String })),
    activated: Schema.Boolean,
  }),
  after: Schema.Struct({
    scope: Schema.Literals(["global", "local"]),
    projects: Schema.Array(Schema.Struct({ projectKey: Schema.String, projectRoot: Schema.String })),
    activated: Schema.Boolean,
  }),
  sourceProfiles: Schema.Array(
    Schema.Struct({ projectKey: Schema.String, config: Schema.optional(McpSchema.ServerConfig) }),
  ),
  destinationProfiles: Schema.Array(
    Schema.Struct({
      projectKey: Schema.String,
      config: Schema.optional(McpSchema.ServerConfig),
      availability: McpSchema.ManagedServerStatus.fields.status,
    }),
  ),
  differences: Schema.Array(
    Schema.Struct({
      projectKey: Schema.String,
      network: Schema.Boolean,
      tools: Schema.Boolean,
      mounts: Schema.Boolean,
      env: Schema.Boolean,
      resources: Schema.Boolean,
    }),
  ),
  warnings: Schema.Array(Schema.String),
  blockers: Schema.Array(Schema.String),
  imageId: Schema.optional(Schema.String),
})
const McpTransitionApply = Schema.Struct({
  proposal: McpTransitionProposal,
  previewToken: Schema.String,
  idempotencyKey: Schema.String,
  confirmationId: Schema.optional(Schema.String),
})
const McpTransitionResult = Schema.Struct({
  server: McpSchema.InstalledServer,
  backup: Schema.String,
  idempotencyKey: Schema.String,
  runtime: Schema.optional(Schema.Record(Schema.String, McpRuntimeObservation)),
})
export type McpTransitionChoices = Schema.Schema.Type<typeof McpTransitionChoices>
export type McpTransitionApply = Schema.Schema.Type<typeof McpTransitionApply>
const McpManagedCommand = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("install"),
    id: Schema.String,
    displayName: Schema.String,
    description: Schema.String,
    version: Schema.String,
    scope: Schema.Literals(["global", "local"]),
    source: McpSchema.ImageSource,
  }),
  Schema.Struct({
    action: Schema.Literal("activate"),
    id: Schema.String,
    activated: Schema.Boolean,
    revision: Schema.Number,
  }),
  Schema.Struct({
    action: Schema.Literal("image"),
    id: Schema.String,
    source: McpSchema.ImageSource,
    revision: Schema.Number,
  }),
  Schema.Struct({
    action: Schema.Literal("metadata"),
    id: Schema.String,
    displayName: Schema.String,
    description: Schema.String,
    version: Schema.String,
    revision: Schema.Number,
  }),
  Schema.Struct({
    action: Schema.Literal("save-config"),
    id: Schema.String,
    projectRoot: Schema.optional(Schema.String),
    network: Schema.Literals(["none", "bridge"]),
    mounts: Schema.Array(McpSchema.Mount),
    env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    allowedTools: Schema.Array(Schema.String),
    requestPolicy: McpSchema.ServerConfig.fields.requestPolicy,
    permissions: McpSchema.ServerConfig.fields.permissions,
    resources: McpSchema.ServerConfig.fields.resources,
    revision: Schema.Number,
  }),
  Schema.Struct({
    action: Schema.Literal("forget-config"),
    id: Schema.String,
    projectRoot: Schema.String,
    revision: Schema.Number,
  }),
  Schema.Struct({
    action: Schema.Literal("delete"),
    id: Schema.String,
    revision: Schema.Number,
    confirmation: Schema.String,
  }),
  Schema.Struct({ action: Schema.Literal("restore"), backup: Schema.String }),
  Schema.Struct({
    action: Schema.Literal("recover-transition"),
    id: Schema.String,
    backup: Schema.String,
    revision: Schema.Number,
    confirmation: Schema.String,
  }),
  Schema.Struct({
    action: Schema.Literal("discover"),
    id: Schema.String,
    projectRoot: Schema.optional(Schema.String),
    network: Schema.optional(Schema.Literals(["none", "bridge"])),
    mounts: Schema.optional(Schema.Array(McpSchema.Mount)),
  }),
  Schema.Struct({ action: Schema.Literal("browse-path"), directory: Schema.String }),
  Schema.Struct({ action: Schema.Literal("reconnect"), id: Schema.String }),
])
export type McpManagedCommand = Schema.Schema.Type<typeof McpManagedCommand>
const McpManagedResult = Schema.Union([
  McpSchema.InstalledServer,
  McpSchema.ServerConfig,
  Schema.Struct({ forgotten: Schema.Literal(true) }),
  Schema.Struct({ backup: Schema.String }),
  Schema.Record(Schema.String, McpRuntimeObservation),
  Schema.Struct({
    tools: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.optional(Schema.String) })),
    error: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    directory: Schema.String,
    entries: Schema.Array(Schema.Struct({ path: Schema.String, kind: Schema.Literals(["directory", "file"]) })),
  }),
])
const McpWriteErrors = [
  HttpApiError.BadRequest,
  HttpApiError.NotFound,
  HttpApiError.Conflict,
  HttpApiError.Unauthorized,
  HttpApiError.InternalServerError,
] as const

const WorkshopListResponse = Schema.Struct({
  proposals: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      agentID: Schema.String,
      name: Schema.String,
      description: Schema.optional(Schema.String),
      scope: Schema.Literals(["global", "project"]),
      scopeLabel: Schema.Literals(["Global Skill", "Local Skill"]),
      projectPath: Schema.optional(Schema.String),
      status: Schema.Literals(["staged", "approved", "rejected"]),
      operation: Schema.Literals(["create", "update", "delete"]),
      createdAt: Schema.String,
      decidedAt: Schema.optional(Schema.String),
      decisionNote: Schema.optional(Schema.String),
    }),
  ),
}).annotate({ identifier: "PositronicWorkshopList" })

const TokenListResponse = Schema.Struct({
  tokens: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.optional(Schema.String),
      createdAt: Schema.String,
      lastUsedAt: Schema.optional(Schema.String),
      revokedAt: Schema.optional(Schema.String),
    }),
  ),
}).annotate({ identifier: "PositronicTokenList" })

const SkillSummarySchema = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  path: Schema.String,
  description: Schema.optional(Schema.String),
  size: Schema.Number,
  mtime: Schema.Number,
}).annotate({ identifier: "PositronicSkillSummary" })

const SkillListResponse = Schema.Struct({
  skills: Schema.Array(SkillSummarySchema),
}).annotate({ identifier: "PositronicSkillList" })

const SkillListQuery = Schema.Struct({
  scope: Schema.Literals(["global", "local"]),
  projectPath: Schema.optional(Schema.String),
})

const SkillShowResponse = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  path: Schema.String,
  description: Schema.optional(Schema.String),
  content: Schema.String,
  size: Schema.Number,
  mtime: Schema.Number,
}).annotate({ identifier: "PositronicSkillShow" })

const SkillShowQuery = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  projectPath: Schema.optional(Schema.String),
})

const SkillEditRequestSchema = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  projectPath: Schema.optional(Schema.String),
  content: Schema.String,
  expectedMtime: Schema.Number,
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicSkillEditRequest" })

const SkillEditResponse = SkillShowResponse

const SkillDeleteRequestSchema = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  projectPath: Schema.optional(Schema.String),
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicSkillDeleteRequest" })

const SkillDeleteResponse = Schema.Struct({
  name: Schema.String,
  scope: Schema.Literals(["global", "local"]),
  path: Schema.String,
  deletedAt: Schema.String,
}).annotate({ identifier: "PositronicSkillDeleteResponse" })

const WorkshopInspectResponse = Schema.Struct({
  id: Schema.String,
  agentID: Schema.String,
  name: Schema.String,
  scope: Schema.Literals(["global", "project"]),
  scopeLabel: Schema.Literals(["Global Skill", "Local Skill"]),
  status: Schema.Literals(["staged", "approved", "rejected"]),
  operation: Schema.Literals(["create", "update", "delete"]),
  createdAt: Schema.String,
  decidedAt: Schema.optional(Schema.String),
  decisionNote: Schema.optional(Schema.String),
  content: Schema.String,
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
  description: Schema.optional(Schema.String),
  projectPath: Schema.optional(Schema.String),
}).annotate({ identifier: "PositronicWorkshopInspect" })

const WorkshopApproveRequestSchema = Schema.Struct({
  note: Schema.optional(Schema.String),
  acknowledgeGlobal: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "PositronicWorkshopApproveRequest" })

const WorkshopProposalPath = Schema.Struct({
  agentID: Schema.String,
  proposalID: Schema.String,
})

const WorkshopRejectRequestSchema = Schema.Struct({
  reason: Schema.String,
}).annotate({ identifier: "PositronicWorkshopRejectRequest" })

const ProjectKeyOrNamePath = Schema.Struct({
  keyOrName: Schema.String,
})

const SessionIDPath = Schema.Struct({
  sessionID: Schema.String,
})

const SessionProjectRequestPath = Schema.Struct({
  sessionID: Schema.String,
  requestID: Schema.String,
})

const SessionProjectSelection = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("global") }),
  Schema.Struct({ kind: Schema.Literal("project"), keyOrName: Schema.String }),
]).annotate({ identifier: "PositronicSessionProjectSelection" })

const SessionProjectTransitionRequest = Schema.Struct({
  requestID: Schema.String,
  expectedRevision: Schema.Number,
  selection: SessionProjectSelection,
}).annotate({ identifier: "PositronicSessionProjectTransitionRequest" })

const SessionProjectState = Schema.Struct({
  selection: Schema.Literals(["global", "project"]),
  projectKey: Schema.optional(Schema.String),
  revision: Schema.Number,
  projectID: Schema.String,
  directory: Schema.String,
  subpath: Schema.optional(Schema.String),
  availability: Schema.Literals(["available", "unavailable"]),
}).annotate({ identifier: "PositronicSessionProjectState" })

const PlacementInstance = Schema.Struct({ instance: Schema.String }).annotate({ identifier: "PositronicPlacementInstance" })

const SessionProjectResult = Schema.Struct({
  receipt: Schema.Struct({ requestID: Schema.String, revision: Schema.Number }),
  state: SessionProjectState,
  journal: Schema.Union([
    Schema.Struct({ status: Schema.Literal("recorded"), noteID: Schema.String }),
    Schema.Struct({ status: Schema.Literal("not-configured") }),
    Schema.Struct({ status: Schema.Literal("journal-failure-after-open") }),
  ]),
}).annotate({ identifier: "PositronicSessionProjectResult" })

const SessionProjectErrors = [
  HttpApiError.BadRequest,
  HttpApiError.Forbidden,
  HttpApiError.NotFound,
  HttpApiError.Conflict,
  HttpApiError.InternalServerError,
] as const

const HeartbeatRoutingQuery = Schema.Struct(WorkspaceRoutingQueryFields)
const HeartbeatHistoryQuery = Schema.Struct({
  ...WorkspaceRoutingQueryFields,
  limit: Schema.optional(Schema.NumberFromString),
})
const HeartbeatSetRequest = Schema.Struct({
  everyMs: Schema.Number,
  prompt: Schema.String,
}).annotate({ identifier: "PositronicHeartbeatSetRequest" })
const HeartbeatReadResponse = Schema.Struct({
  heartbeat: Schema.NullOr(HeartbeatSchema.WithNextRun),
}).annotate({ identifier: "PositronicHeartbeatReadResponse" })
const HeartbeatHistoryResponse = Schema.Struct({
  runs: Schema.Array(HeartbeatSchema.Run),
}).annotate({ identifier: "PositronicHeartbeatHistoryResponse" })
const HeartbeatClearResponse = Schema.Struct({
  cleared: Schema.Boolean,
}).annotate({ identifier: "PositronicHeartbeatClearResponse" })
const HeartbeatErrors = [
  HttpApiError.BadRequest,
  HttpApiError.NotFound,
  HttpApiError.Conflict,
  HttpApiError.InternalServerError,
] as const

export const agentStatsEndpoint = HttpApiEndpoint.get("agentStats", PositronicPaths.agentStats, {
  success: described(AgentStats.Snapshot, "Agent memory footprint snapshot"),
  error: HttpApiError.InternalServerError,
}).annotateMerge(
  OpenApi.annotations({
    identifier: "experimental.positronic.agentStats.snapshot",
    summary: "Read the agent memory footprint",
    description:
      "Return one memory sample for the group that runs the agent, read from the Linux cgroup v2 of the authority. The scope names the measured perimeter; when no group is attributable to the agent, only the server process RSS is reported. Unavailable metrics are absent, never zero.",
  }),
)

export const mcpInventoryEndpoint = HttpApiEndpoint.get("mcpInventory", PositronicPaths.mcpInventory, {
  query: Schema.Struct({
    offset: Schema.optional(Schema.NumberFromString),
    limit: Schema.optional(Schema.NumberFromString),
  }),
  success: described(McpInventory.Page, "Passive inventory and memory snapshot for the visible MCP page"),
  error: [HttpApiError.Unauthorized, HttpApiError.Forbidden, HttpApiError.InternalServerError],
}).annotateMerge(OpenApi.annotations({
  identifier: "experimental.positronic.agentStats.mcp",
  summary: "Read visible MCP instances and memory",
  description: "Read one paginated MCP inventory for the current Location. Memory is included only when a running owned container's cgroup v2 identity is revalidated on the same Engine.",
}))

export const agentStatsProjectsEndpoint = HttpApiEndpoint.get("agentStatsProjects", PositronicPaths.agentStatsProjects, {
  query: Schema.Struct({
    offset: Schema.optional(Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
    limit: Schema.optional(Schema.NumberFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 64 }))),
    sessionID: Schema.optional(Schema.String),
  }),
  success: described(AgentStatsProjectsResponse, "Lightweight registered project identities"),
  error: [HttpApiError.Forbidden, HttpApiError.InternalServerError],
}).annotateMerge(OpenApi.annotations({
  identifier: "experimental.positronic.agentStats.projects",
  summary: "List registered projects for Agent Stats",
  description: "Read a paginated projection of registered project keys and labels without tree statistics, Git, or Location construction.",
}))

export const agentStatsProjectMeasureEndpoint = HttpApiEndpoint.post("agentStatsProjectMeasure", `${PositronicPaths.agentStatsProjects}/:projectKey/measure`, {
  params: Schema.Struct({ projectKey: Schema.String }),
  success: described(AgentStatsProjectMeasurementResponse, "Explicit project inventory measurement"),
  error: [HttpApiError.Unauthorized, HttpApiError.Forbidden, HttpApiError.NotFound, HttpApiError.InternalServerError],
}).annotateMerge(OpenApi.annotations({
  identifier: "experimental.positronic.agentStats.projects.measure",
  summary: "Measure a registered project inventory",
  description: "Explicitly measure a registered project key with bounded traversal. A concurrent measurement returns busy without queueing.",
}))

export const PositronicApi = HttpApi.make("positronic")
  .add(
    HttpApiGroup.make("positronic")
      .add(
        ...memoryEndpoints,
        ...journalEndpoints,
        HttpApiEndpoint.get("listProjects", PositronicPaths.projects, {
          success: described(ProjectListResponse, "Discovered Positronic projects"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.list",
            summary: "List Positronic projects",
            description: "Enumerate every project capsule under $POSITRONIC_PROJECTS/Projects.",
          }),
        ),
        HttpApiEndpoint.post("cloneProject", PositronicPaths.cloneProject, {
          payload: Projects.Clone.CloneInput,
          success: described(ProjectSummarySchema, "Cloned Positronic project"),
          error: [HttpApiError.BadRequest, HttpApiError.Conflict, HttpApiError.InternalServerError, ServiceUnavailableError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.clone",
            summary: "Clone Positronic project",
            description: "Clone a git repository under $POSITRONIC_PROJECTS/Projects/ and scaffold its capsule.",
          }),
        ),
        HttpApiEndpoint.post("cloneProjectAnalyze", PositronicPaths.cloneProjectAnalyze, {
          payload: CloneAnalyzeInputSchema,
          success: described(CloneAnalysisSchema, "Positronic project clone analysis"),
          error: [HttpApiError.BadRequest, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.clone.analyze",
            summary: "Analyze Positronic project clone",
            description:
              "Inspect a direct child of $POSITRONIC_PROJECTS/Projects/. Existing symlink targets and paths outside the registry are rejected; missing paths return the analyzer's empty fallback.",
          }),
        ),
        HttpApiEndpoint.get("infoProject", PositronicPaths.project, {
          params: ProjectKeyOrNamePath,
          success: described(ProjectSummarySchema, "Positronic project summary"),
          error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.info",
            summary: "Show Positronic project",
            description: "Resolve a project by name, key, or absolute path and return its summary.",
          }),
        ),
        HttpApiEndpoint.get("openedProjects", PositronicPaths.openedProjects, {
          success: described(OpenedProjectsResponse, "Opened Positronic projects"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.opened",
            summary: "List opened Positronic projects",
            description: "Return the currently active Positronic project, if one is selected.",
          }),
        ),
        HttpApiEndpoint.get("getSessionProject", PositronicPaths.sessionProject, {
          params: SessionIDPath,
          success: described(SessionProjectState, "Effective session project placement"),
          error: SessionProjectErrors,
        }).annotateMerge(OpenApi.annotations({
          identifier: "experimental.positronic.session.project.get",
          summary: "Get the durable project placement for one session",
        })),
        HttpApiEndpoint.get("getPlacementInstance", PositronicPaths.placementInstance, {
          success: described(PlacementInstance, "Authenticated placement server instance"),
          error: HttpApiError.Forbidden,
        }).annotateMerge(OpenApi.annotations({
          identifier: "experimental.positronic.placement.instance",
          summary: "Get the current TLS placement authority instance",
        })),
        HttpApiEndpoint.post("transitionSessionProject", PositronicPaths.sessionProject, {
          params: SessionIDPath,
          payload: SessionProjectTransitionRequest,
          success: described(SessionProjectResult, "Committed session project placement"),
          error: SessionProjectErrors,
        }).annotateMerge(OpenApi.annotations({
          identifier: "experimental.positronic.session.project.transition",
          summary: "Select or explicitly close a session project",
        })),
        HttpApiEndpoint.get("getSessionProjectRequest", PositronicPaths.sessionProjectRequest, {
          params: SessionProjectRequestPath,
          success: described(SessionProjectResult, "Session project transition receipt"),
          error: SessionProjectErrors,
        }).annotateMerge(OpenApi.annotations({
          identifier: "experimental.positronic.session.project.receipt",
          summary: "Read a session project transition receipt",
        })),
        HttpApiEndpoint.post("openProject", PositronicPaths.openProject, {
          params: ProjectKeyOrNamePath,
          success: described(ProjectSummarySchema, "Opened Positronic project"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.open",
            summary: "Open Positronic project",
            description: "Resolve a project and make it the active Positronic project.",
          }),
        ),
        HttpApiEndpoint.delete("closeProject", PositronicPaths.openProject, {
          params: ProjectKeyOrNamePath,
          success: described(CloseProjectResponse, "Positronic project close result"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.close",
            summary: "Close Positronic project",
            description: "Deactivate a Positronic project and report whether it was active.",
          }),
        ),
        HttpApiEndpoint.delete("deleteProject", PositronicPaths.deleteProject, {
          params: ProjectKeyOrNamePath,
          success: described(DeleteProjectResponse, "Positronic project delete result"),
          error: [HttpApiError.NotFound, HttpApiError.Conflict, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.delete",
            summary: "Delete Positronic project",
            description:
              "Recursively delete the project directory under $POSITRONIC_PROJECTS/Projects/. Refuses with 409 Conflict if the project is currently open. Cannot be undone.",
          }),
        ),
        HttpApiEndpoint.get("projectTree", PositronicPaths.projectTree, {
          params: ProjectKeyOrNamePath,
          query: TreeQuery,
          success: described(ProjectTreeResponseSchema, "Positronic project file tree"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.tree",
            summary: "List Positronic project tree",
            description:
              "Recursively list files and dirs under the projectRoot up to a depth, applying gitignore and policy.sensitivePaths.",
          }),
        ),
        HttpApiEndpoint.get("projectCapabilities", PositronicPaths.projectCapabilities, {
          params: ProjectKeyOrNamePath,
          success: described(ProjectCapabilitiesResponseSchema, "Read-only project operational capabilities"),
          error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.capabilities",
            summary: "Inspect registered project capabilities",
            description:
              "Return sanitized host VCS/image announcements and project-policy decisions for one registered project. Session authorization is rechecked by native tools at invocation.",
          }),
        ),
        HttpApiEndpoint.get("readProjectFile", PositronicPaths.projectFile, {
          params: ProjectKeyOrNamePath,
          query: FileQuery,
          success: described(FileResponseSchema, "Positronic project file content"),
          error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.file.read",
            summary: "Read Positronic project file",
            description:
              "Reads a single file from the projectRoot. The `path` query must be a relative POSIX path; absolute, `..`, NUL or symlink escapes are rejected.",
          }),
        ),
        HttpApiEndpoint.post("writeProjectFile", PositronicPaths.projectFile, {
          params: ProjectKeyOrNamePath,
          payload: WriteFileRequestSchema,
          success: described(FileResponseSchema, "Positronic project file content after write"),
          error: [HttpApiError.Conflict, HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.file.write",
            summary: "Write Positronic project file",
            description:
              "Writes a single file under the projectRoot with atomic rename and `expectedMtime` check. Returns 409 on conflict.",
          }),
        ),
        HttpApiEndpoint.post("updateProjectMetadata", PositronicPaths.projectMetadata, {
          params: ProjectKeyOrNamePath,
          payload: UpdateProjectMetadataSchema,
          success: described(FileResponseSchema, "Positronic project metadata after validated update"),
          error: [HttpApiError.Conflict, HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.metadata.update",
            summary: "Update project metadata",
            description:
              "Update display name, description, or bounded operational hints through the validated project adapter. Uses expectedMtime compare-and-swap and preserves identity and unrelated metadata.",
          }),
        ),
        HttpApiEndpoint.get("globalContext", PositronicPaths.context, {
          success: described(ContextResponse, "Positronic global agent context"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.context.get",
            summary: "Get global agent context",
            description:
              "Rebuild the global agent context payload (SOUL/USER identity, project metadata, active project capsule).",
          }),
        ),
        ...harnessEndpoints,
        HttpApiEndpoint.get("identity", PositronicPaths.identity, {
          success: described(IdentityResponse, "Positronic agent identity"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.agent.identity.read",
            summary: "Read agent identity",
            description: "Return the current SOUL.md and USER.md identity files injected into every conversation.",
          }),
        ),
        HttpApiEndpoint.put("updateIdentity", PositronicPaths.identity, {
          payload: IdentityUpdateRequest,
          success: described(IdentityResponse, "Updated Positronic agent identity"),
          error: HarnessErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.agent.identity.edit",
            summary: "Update agent SOUL",
            description:
              "Trusted local host channel only (including trusted plugins); HTTP attach cannot write. The previous SOUL.md revision is retained under $POSITRONIC_HOME/identity/versions.",
          }),
        ),
        HttpApiEndpoint.get("journalEntries", PositronicPaths.journal, {
          params: ProjectKeyOrNamePath,
          success: described(JournalListResponse, "Positronic journal entries"),
          error: JournalErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.journal.list",
            deprecated: true,
            summary: "List journal entries",
            description:
              "Deprecated composite reader; use journal note list/read. Preserved during the coordinated OKF cutover with a bounded authorized adapter.",
          }),
        ),
        HttpApiEndpoint.post("journalReconcile", PositronicPaths.journalReconcile, {
          params: ProjectKeyOrNamePath,
          payload: JournalReconcileRequestSchema,
          success: described(JournalReconcileResponseSchema, "Positronic journal reconcile result"),
          error: JournalErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.project.journal.reconcile",
            summary: "Apply a reviewed reconciliation manifest to a journal bundle",
            description:
              "Operator-only. Default `dryRun` is true: the endpoint returns the projected actions without publishing notes. The applied manifest must hold a `journal_reconcile` capability grant; `journal_maintenance` alone is insufficient. The wire shape is fixed; idempotency follows the manifest `sourceHash` and the per-note `already-present` probe.",
          }),
        ),
        HttpApiEndpoint.get("goalStatus", PositronicPaths.goal, {
          params: SessionIDPath,
          success: described(GoalReadResponse, "Positronic session goal"),
          error: [HttpApiError.BadRequest, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.read",
            summary: "Read a session goal",
            description: "Return the active or terminal goal for a session, or `{ goal: undefined }` when missing.",
          }),
        ),
        HttpApiEndpoint.get("sessionActivity", PositronicPaths.sessionActivity, {
          params: SessionIDPath,
          query: ActivityQuery,
          success: described(ActivityResponse, "Positronic session activity"),
          error: [HttpApiError.BadRequest, HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.session.activity",
            summary: "Read the activity of a session",
            description:
              "Return the bounded evidence of one session: the inputs it still owes, the inputs it already settled, the delegations it owns and the shell jobs it owns. Every list is capped by `limit`, the delegations are read by the parent link and the Location of the session, and the shell jobs are read from their receipt. The read never promotes, disposes, wakes or spawns.",
          }),
        ),
        HttpApiEndpoint.post("cancelSessionDelegation", PositronicPaths.sessionDelegationCancel, {
          params: SessionDelegationPath,
          success: described(ActivityCancelResponse, "Confirmed state of the delegation after the cancel"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.session.delegation.cancel",
            summary: "Cancel one delegation owned by a session",
            description:
              "Cancel a delegation of the session. The delegation is authorized by the parent link and by the Location of the session, and the answer carries the state read back by the original identity, so a lost answer still shows the confirmed outcome. The cancel never touches another session or another Location.",
          }),
        ),
        HttpApiEndpoint.post("cancelSessionProcess", PositronicPaths.sessionProcessCancel, {
          params: SessionProcessPath,
          success: described(ActivityCancelResponse, "Confirmed state of the shell job after the cancel"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.session.process.cancel",
            summary: "Cancel one shell job owned by a session",
            description:
              "Cancel a shell job owned by the session and located in its Location. The supervisor that launched the process stops it, and the answer carries the state read back from the receipt, so a lost answer still shows the confirmed outcome.",
          }),
        ),
        HttpApiEndpoint.post("goalCreate", PositronicPaths.goalCreate, {
          params: SessionIDPath,
          payload: GoalCreateRequest,
          success: described(GoalMutationResponse, "Positronic session goal after create"),
          error: [HttpApiError.BadRequest, HttpApiError.Conflict, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.create",
            summary: "Create a session goal",
            description:
              "Create the sole non-terminal goal for a session. `projectKeyOrName` resolves the project through `Projects.Service.info`. `continuation` defaults to off. Returns 409 when the session already has a non-terminal goal.",
          }),
        ),
        HttpApiEndpoint.post("goalEdit", PositronicPaths.goalEdit, {
          params: SessionIDPath,
          payload: GoalEditRequest,
          success: described(GoalMutationResponse, "Positronic session goal after edit"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.edit",
            summary: "Edit a session goal",
            description:
              "Replace the objective of a non-terminal session goal. An omitted `continuation` leaves the current opt-in. Returns 404 when no goal exists, 409 when the goal is terminal.",
          }),
        ),
        HttpApiEndpoint.post("goalLimits", PositronicPaths.goalLimits, {
          params: SessionIDPath,
          payload: GoalLimitsUpdateRequest,
          success: described(GoalMutationResponse, "Positronic session goal with updated limits"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.limits",
            summary: "Update the turn and token limits for a session goal",
          }),
        ),
        HttpApiEndpoint.post("goalPause", PositronicPaths.goalPause, {
          params: SessionIDPath,
          payload: GoalPauseRequest,
          success: described(GoalMutationResponse, "Positronic session goal after pause"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.pause",
            summary: "Pause a session goal",
            description:
              "Move an active goal to paused. Accepts an optional `reason` payload. Returns 404 when the goal is missing, 409 when the lifecycle forbids pausing.",
          }),
        ),
        HttpApiEndpoint.post("goalResume", PositronicPaths.goalResume, {
          params: SessionIDPath,
          success: described(GoalMutationResponse, "Positronic session goal after resume"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.resume",
            summary: "Resume a paused, blocked, or budget-limited session goal",
            description: "Move a non-terminal goal back to `active`. Returns 404 when the goal is missing.",
          }),
        ),
        HttpApiEndpoint.post("goalComplete", PositronicPaths.goalComplete, {
          params: SessionIDPath,
          payload: GoalCompleteRequest,
          success: described(GoalMutationResponse, "Positronic session goal after completion"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.complete",
            summary: "Complete an active session goal with structured evidence",
          }),
        ),
        HttpApiEndpoint.post("goalBlock", PositronicPaths.goalBlock, {
          params: SessionIDPath,
          payload: GoalBlockRequest,
          success: described(GoalMutationResponse, "Positronic session goal after blocking"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.block",
            summary: "Block an active session goal with a concrete reason",
          }),
        ),
        HttpApiEndpoint.delete("clearGoal", PositronicPaths.goal, {
          params: SessionIDPath,
          success: described(GoalClearResponse, "Positronic session goal clear result"),
          error: [HttpApiError.BadRequest, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.goal.clear",
            summary: "Clear a session goal",
            description:
              "Delete the goal shard for the session. Returns `{ cleared: false }` with 200 when the session had no goal; never errors on idempotent replay.",
          }),
        ),
        HttpApiEndpoint.get("listSchedules", PositronicPaths.schedule, {
          success: described(ScheduleListResponse, "Positronic schedules"),
          error: [
            HttpApiError.BadRequest,
            HttpApiError.NotFound,
            HttpApiError.Conflict,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.list",
            summary: "List Positronic schedules",
            description: "Return every durable schedule definition with its next eligible run.",
          }),
        ),
        HttpApiEndpoint.get("listScheduleSessions", PositronicPaths.scheduleSessions, {
          query: ScheduleSessionQuery,
          success: described(ScheduleSessionListResponse, "Eligible V2 schedule sessions"),
          error: ScheduleErrors,
        }).annotateMerge(OpenApi.annotations({
          identifier: "experimental.positronic.schedule.sessions",
          summary: "List eligible V2 schedule sessions",
          description: "List active sessions with implicit-local placement in the selected registered project. This is read-only and does not wake sessions.",
        })),
        HttpApiEndpoint.post("createSchedule", PositronicPaths.schedule, {
          payload: ScheduleCreateRequest,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.schedule.create", summary: "Create schedule" }),
        ),
        HttpApiEndpoint.get("getSchedule", PositronicPaths.scheduleItem, {
          params: ScheduleNamePath,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.schedule.get", summary: "Read schedule" }),
        ),
        HttpApiEndpoint.put("updateSchedulePrompt", PositronicPaths.scheduleItem, {
          params: ScheduleNamePath,
          payload: ScheduleUpdateRequest,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.update-prompt",
            summary: "Update schedule prompt",
            description:
              "Changing a prompt with current approval requires confirmAuthorizationInvalidation: true; otherwise the request returns 409. A confirmed update preserves the grants for explicit reapproval and sets authorizationInvalidated to true.",
          }),
        ),
        HttpApiEndpoint.put("updateScheduleTarget", `${PositronicPaths.scheduleItem}/target`, {
          params: ScheduleNamePath,
          payload: ScheduleTargetUpdateRequest,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(OpenApi.annotations({ identifier: "experimental.positronic.schedule.target", summary: "Change verified schedule destination" })),
        HttpApiEndpoint.put("updateScheduleAuthorization", PositronicPaths.scheduleAuthorization, {
          params: ScheduleNamePath,
          payload: ScheduleAuthorizationRequest,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.authorization",
            summary: "Approve or revoke schedule grants",
          }),
        ),
        HttpApiEndpoint.post("pauseSchedule", PositronicPaths.schedulePause, {
          params: ScheduleNamePath,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.schedule.pause", summary: "Pause schedule" }),
        ),
        HttpApiEndpoint.post("resumeSchedule", PositronicPaths.scheduleResume, {
          params: ScheduleNamePath,
          success: ScheduleReadResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.schedule.resume", summary: "Resume schedule" }),
        ),
        HttpApiEndpoint.delete("deleteSchedule", PositronicPaths.scheduleItem, {
          params: ScheduleNamePath,
          success: ScheduleDeleteResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.schedule.delete", summary: "Delete schedule" }),
        ),
        HttpApiEndpoint.get("scheduleHistory", PositronicPaths.scheduleRuns, {
          params: ScheduleNamePath,
          query: ScheduleHistoryQuery,
          success: ScheduleHistoryResponse,
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.history",
            summary: "List schedule runs",
          }),
        ),
        HttpApiEndpoint.post("cancelScheduleRun", PositronicPaths.scheduleCancelRun, {
          params: ScheduleRunPath,
          success: Schema.Struct({
            scheduleID: Schema.String,
            scheduleName: Schema.String,
            status: Schema.String,
            runID: Schema.optional(Schema.String),
            detail: Schema.optional(Schema.String),
            reasonCode: Schema.optional(Schema.String),
          }),
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.cancel-run",
            summary: "Cancel a fixed shell run after the supervisor accepts the job id",
          }),
        ),
        HttpApiEndpoint.post("retryScheduleRun", PositronicPaths.scheduleRetryRun, {
          params: ScheduleRunPath,
          payload: ScheduleRetryRequest,
          success: Schema.Struct({ run: Schedule.Schema.ScheduleRun }),
          error: ScheduleErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.schedule.retry-run",
            summary: "Retry a policy-blocked schedule run",
          }),
        ),
        HttpApiEndpoint.put("heartbeatSet", PositronicPaths.heartbeat, {
          query: HeartbeatRoutingQuery,
          payload: HeartbeatSetRequest,
          success: described(HeartbeatSchema.WithNextRun, "Global heartbeat"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.heartbeat.set", summary: "Set global heartbeat" }),
        ),
        HttpApiEndpoint.get("heartbeatGet", PositronicPaths.heartbeat, {
          query: HeartbeatRoutingQuery,
          success: described(HeartbeatReadResponse, "Global heartbeat or null"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({ identifier: "experimental.positronic.heartbeat.get", summary: "Get global heartbeat" }),
        ),
        HttpApiEndpoint.post("heartbeatPause", PositronicPaths.heartbeatPause, {
          query: HeartbeatRoutingQuery,
          success: described(HeartbeatSchema.WithNextRun, "Paused global heartbeat"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.heartbeat.pause",
            summary: "Pause global heartbeat",
          }),
        ),
        HttpApiEndpoint.post("heartbeatResume", PositronicPaths.heartbeatResume, {
          query: HeartbeatRoutingQuery,
          success: described(HeartbeatSchema.WithNextRun, "Resumed global heartbeat"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.heartbeat.resume",
            summary: "Resume global heartbeat",
          }),
        ),
        HttpApiEndpoint.delete("heartbeatClear", PositronicPaths.heartbeat, {
          query: HeartbeatRoutingQuery,
          success: described(HeartbeatClearResponse, "Heartbeat removal result"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.heartbeat.clear",
            summary: "Clear global heartbeat",
          }),
        ),
        HttpApiEndpoint.get("heartbeatHistory", PositronicPaths.heartbeatHistory, {
          query: HeartbeatHistoryQuery,
          success: described(HeartbeatHistoryResponse, "Global heartbeat runs"),
          error: HeartbeatErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.heartbeat.history",
            summary: "List global heartbeat runs",
          }),
        ),
        HttpApiEndpoint.post("authorize", PositronicPaths.policy, {
          payload: PolicyAuthorizeRequest,
          success: described(PolicyAuthorizeResponse, "Positronic policy decision"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.policy.authorize",
            summary: "Authorize a permission request",
            description:
              "Run the policy hierarchy (global → project → workspace → session) for a permission/pattern pair and append a metadata-only audit record.",
          }),
        ),
        HttpApiEndpoint.get("dreamStatus", PositronicPaths.dreamStatus, {
          query: Schema.Struct({}),
          success: described(DreamStatusResponse, "Positronic Dream System status"),
          error: MemoryErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.dream.status",
            summary: "Get Dream System status",
            description: "Read the durable background consolidation status for the Dream TUI surface.",
          }),
        ),
        HttpApiEndpoint.get("mcpInstalled", PositronicPaths.mcpInstalled, {
          success: described(McpInstalledResponse, "Installed Positronic MCP servers"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.installed",
            summary: "List installed MCP servers",
          }),
        ),
        HttpApiEndpoint.get("mcpImages", PositronicPaths.mcpImages, {
          success: described(McpImagesResponse, "Docker images in the local Engine"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.images",
            summary: "List local images for MCP installation",
          }),
        ),
        HttpApiEndpoint.post("mcpManagedInspect", PositronicPaths.mcpManagedInspect, {
          payload: McpManagedInspectRequest,
          success: described(McpManagedInspectResponse, "Installed MCP server and effective configuration"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.managed.inspect",
            summary: "Inspect managed MCP server",
          }),
        ),
        HttpApiEndpoint.post("mcpManagedCommand", PositronicPaths.mcpManagedCommand, {
          payload: McpManagedCommand,
          success: described(McpManagedResult, "Managed MCP mutation result"),
          error: McpWriteErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.managed.command",
            summary: "Manage MCP server as operator",
          }),
        ),
        HttpApiEndpoint.post("mcpPreviewScopeTransition", PositronicPaths.mcpPreviewScopeTransition, {
          payload: McpTransitionChoices,
          success: described(McpTransitionPreview, "MCP scope transition preview"),
          error: McpWriteErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.preview-scope-transition",
            summary: "Preview MCP scope transition as operator",
          }),
        ),
        HttpApiEndpoint.post("mcpApplyScopeTransition", PositronicPaths.mcpApplyScopeTransition, {
          payload: McpTransitionApply,
          success: described(McpTransitionResult, "MCP scope transition result"),
          error: McpWriteErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.apply-scope-transition",
            summary: "Apply MCP scope transition as operator",
          }),
        ),
        HttpApiEndpoint.post("mcpPreviewProjectSelection", PositronicPaths.mcpPreviewProjectSelection, {
          payload: McpTransitionChoices,
          success: described(McpTransitionPreview, "MCP project selection preview"),
          error: McpWriteErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.preview-project-selection",
            summary: "Preview MCP local project selection as operator",
          }),
        ),
        HttpApiEndpoint.post("mcpApplyProjectSelection", PositronicPaths.mcpApplyProjectSelection, {
          payload: McpTransitionApply,
          success: described(McpTransitionResult, "MCP project selection result"),
          error: McpWriteErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.apply-project-selection",
            summary: "Apply MCP local project selection as operator",
          }),
        ),
        HttpApiEndpoint.get("mcpIndexList", PositronicPaths.mcpIndexList, {
          success: described(McpIndexListResponse, "MCP apps published in the PBLabs index"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.index.list",
            summary: "List MCP apps published in the PBLabs index",
            description: "Read-only metadata from the locally pinned PBLabs index. No image is acquired.",
          }),
        ),
        HttpApiEndpoint.post("mcpIndexShow", PositronicPaths.mcpIndexShow, {
          payload: McpIndexIdRequest,
          success: described(McpSchema.IndexApp, "MCP app published in the PBLabs index"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.index.show",
            summary: "Show an MCP app published in the PBLabs index",
            description: "Read-only metadata for one indexed app; the app id is supplied in the request body.",
          }),
        ),
        HttpApiEndpoint.post("mcpIndexVerify", PositronicPaths.mcpIndexVerify, {
          payload: McpIndexVerifyRequest,
          success: described(McpSchema.IndexApp, "Verified MCP app from the PBLabs index"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.index.verify",
            summary: "Verify an indexed MCP app against a recorded metadata digest",
            description: "Read-only comparison with an expected sha256 digest; it never pulls an image.",
          }),
        ),
        HttpApiEndpoint.get("mcpIndexSnapshot", PositronicPaths.mcpIndexSnapshot, {
          success: described(McpSchema.IndexCatalog, "Pinned PBLabs index snapshot"),
          error: McpReadErrors,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.mcp.index.snapshot",
            summary: "Print the pinned PBLabs index snapshot",
            description: "Read-only view of the pinned catalog, including the schema pins in force.",
          }),
        ),
        HttpApiEndpoint.get("workshopList", PositronicPaths.workshop, {
          success: described(WorkshopListResponse, "Positronic workshop proposals"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.workshop.list",
            summary: "List skill workshop proposals",
            description: "Return proposal metadata without untrusted skill content.",
          }),
        ),
        HttpApiEndpoint.get("workshopInspect", PositronicPaths.workshopInspect, {
          params: WorkshopProposalPath,
          success: described(WorkshopInspectResponse, "Positronic workshop proposal"),
          error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.workshop.inspect",
            summary: "Inspect a staged skill proposal",
            description: "Read the full SKILL.md content plus metadata for one proposal.",
          }),
        ),
        HttpApiEndpoint.post("workshopApprove", PositronicPaths.workshopApprove, {
          params: WorkshopProposalPath,
          payload: WorkshopApproveRequestSchema,
          success: described(WorkshopListResponse, "Positronic workshop proposals after approval"),
          error: [
            HttpApiError.Forbidden,
            HttpApiError.Conflict,
            HttpApiError.NotFound,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.workshop.approve",
            summary: "Approve a staged skill proposal",
            description:
              "Atomic publish/replace/remove. Global approvals require `acknowledgeGlobal: true` (HTTP 403 otherwise).",
          }),
        ),
        HttpApiEndpoint.post("workshopReject", PositronicPaths.workshopReject, {
          params: WorkshopProposalPath,
          payload: WorkshopRejectRequestSchema,
          success: described(WorkshopListResponse, "Positronic workshop proposals after rejection"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.workshop.reject",
            summary: "Reject a staged skill proposal",
            description: "Records the rejection reason while keeping the staging material for inspection.",
          }),
        ),
        HttpApiEndpoint.get("skillList", PositronicPaths.skillList, {
          query: SkillListQuery,
          success: described(SkillListResponse, "Positronic installed skills"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.list",
            summary: "List installed skills",
            description: "List installed Global Skills (`scope=global`) or Local Skills (`scope=local`).",
          }),
        ),
        HttpApiEndpoint.get("skillShow", PositronicPaths.skillShow, {
          query: SkillShowQuery,
          success: described(SkillShowResponse, "Positronic skill content"),
          error: [HttpApiError.NotFound, HttpApiError.InternalServerError],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.show",
            summary: "Show an installed skill",
            description: "Read SKILL.md content plus metadata for a single skill.",
          }),
        ),
        HttpApiEndpoint.post("skillEdit", PositronicPaths.skillEdit, {
          payload: SkillEditRequestSchema,
          success: described(SkillEditResponse, "Positronic skill after edit"),
          error: [
            HttpApiError.Forbidden,
            HttpApiError.Conflict,
            HttpApiError.NotFound,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.edit",
            summary: "Edit an installed skill",
            description:
              "Local Skills are edited in place (with `expectedMtime` check). Global Skills stage an update proposal; `acknowledgeGlobal: true` is forwarded to the proposal.",
          }),
        ),
        HttpApiEndpoint.post("skillDelete", PositronicPaths.skillDelete, {
          payload: SkillDeleteRequestSchema,
          success: described(SkillDeleteResponse, "Positronic skill delete result"),
          error: [
            HttpApiError.Forbidden,
            HttpApiError.Conflict,
            HttpApiError.NotFound,
            HttpApiError.InternalServerError,
          ],
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.skill.delete",
            summary: "Delete an installed skill",
            description:
              "Local Skills are removed atomically. Global Skills stage a delete proposal; `acknowledgeGlobal: true` is forwarded to the proposal.",
          }),
        ),
        HttpApiEndpoint.get("tokenList", PositronicPaths.tokens, {
          success: described(TokenListResponse, "Positronic remote access tokens"),
          error: HttpApiError.InternalServerError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "experimental.positronic.agent.tokens.list",
            summary: "List remote access token metadata",
            description: "Return bearer token metadata without token secrets.",
          }),
        ),
        agentStatsEndpoint,
        mcpInventoryEndpoint,
        agentStatsProjectsEndpoint,
        agentStatsProjectMeasureEndpoint,
      )
      .annotateMerge(
        OpenApi.annotations({
          title: "positronic",
          description: "alternative-positronic HTTP surface for projects, journal, goal, schedule, and policy.",
        }),
      )
      .middleware(InstanceContextMiddleware)
      .middleware(WorkspaceRoutingMiddleware)
      .middleware(Authorization),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "opencode positronic HttpApi",
      version: "0.0.1",
      description: "alternative-positronic V2 HTTP surface for F1 capabilities.",
    }),
  )

export const Positronic = { PositronicPaths } as const
