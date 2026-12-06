// Message catalog: every UI string lives here so another language can be added later.
import type { components } from "./api/schema";

type Schemas = components["schemas"];

const statuses: Record<Schemas["Status"], string> = {
  proposed: "Proposal",
  backlog: "Backlog",
  ready: "Ready",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
  cancelled: "Cancelled",
};
const projectStatuses: Record<Schemas["ProjectStatus"], string> = {
  active: "active",
  queued: "queued",
  paused: "paused",
  archived: "archived",
};
const requestKinds: Record<Schemas["RequestKind"], string> = {
  delivery: "Delivery",
  cancellation: "Cancellation",
};
const subtaskStatuses: Record<Schemas["SubtaskStatus"], string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
  cancelled: "Cancelled",
};
const actorKinds: Record<Schemas["ActorKind"], string> = {
  owner: "owner",
  agent: "agent",
  orchestrator: "orchestrator",
  system: "system",
};
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// An empty scope allows nothing (domain/assignment.py), so it reads "none", never "any".
const list = (items: readonly string[]) => (items.length > 0 ? items.join(", ") : "none");

export const messages = {
  appName: "Kairos",
  tabs: { dashboard: "Dashboard", kanban: "Kanban", agents: "Agents", others: "Others" },
  logout: "Log out",
  logoutFailed: "The server did not confirm the log out. Try again.",
  notFound: "This page does not exist.",
  loading: "Loading…",
  noValue: "—",
  login: {
    subtitle: "Sign in as the owner",
    password: "Password",
    submit: "Sign in",
    invalid: "That password is not right. Try again.",
    onlyHere: (host: string) => `Only on this computer · ${host}`,
    lockedHead: "Too many attempts.",
    lockedWait: (seconds: number) => {
      const minutes = Math.floor(seconds / 60);
      const wait = minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
      return `Try again in ${wait}.`;
    },
    lockedNoWait: "Too many failed attempts. Try again later.",
    failed: "Could not log in. Try again.",
  },
  problems: {
    network: "The server cannot be reached.",
    unexpected: (status: number) => `Unexpected answer from the server (${status}).`,
  },
  time: {
    justNow: () => "just now",
    minutesAgo: (minutes: number) => `${minutes} min ago`,
    hoursAgo: (hours: number) => `${hours} h ago`,
    yesterday: () => "yesterday",
    daysAgo: (days: number) => `${days} days ago`,
  },
  span: {
    minutes: (n: number) => `${n} min`,
    hours: (n: number) => `${n} h`,
    days: (n: number) => `${n} d`,
  },
  shell: {
    mainNav: "Main",
    breadcrumb: "Breadcrumb",
    owner: (host: string) => `Owner · ${host}`,
    pending: "waiting for you",
    projects: "Projects",
    agents: "Agents",
    activity: {
      working: "Working on a task",
      waiting: "Waiting for your review",
      idle: "No task in progress",
    },
    /** An agent's row in the sidebar, in words: its name and tooltip. */
    agentState: (id: string, state: "working" | "waiting" | "idle", task: string | null) => {
      if (state === "working") return `${id}, working on ${task}`;
      return state === "waiting" ? `${id}, waiting for review of ${task}` : `${id}, no task`;
    },
    synced: (seconds: number) =>
      seconds < 60 ? `Synced ${seconds} s ago` : `Synced ${Math.floor(seconds / 60)} min ago`,
    stale: "Not synced",
    lastSynced: (seconds: number) =>
      seconds < 60
        ? `Last synced ${seconds} s ago`
        : `Last synced ${Math.floor(seconds / 60)} min ago`,
    staleDetail: "The last refresh failed: this may be out of date.",
  },
  search: {
    button: "Search",
    shortcut: "Ctrl K",
    title: "Search",
    field: "Search tasks, projects and agents",
    placeholder: "Id, title or label",
    results: "Results",
    nothing: "Nothing matches.",
    kinds: { task: "Task", project: "Project", agent: "Agent" },
  },
  statuses,
  /** A label and how many: "Backlog: 3". */
  count: (label: string, count: number) => `${label}: ${count}`,
  preview: {
    note: "Read-only preview of the data on the server. The full screen comes in a later point.",
    failed: "Could not load the data.",
    refreshFailed: "Could not refresh: this may be out of date.",
  },
  dashboard: {
    needsYou: "Needs you",
    needs: {
      filterLabel: "Filter requests",
      filters: {
        all: "All",
        delivery: "Deliveries",
        cancellation: "Cancellations",
        project: "Projects",
      },
      none: "Nothing here. Agents are working.",
      noneOf: {
        delivery: "No deliveries waiting.",
        cancellation: "No cancellations waiting.",
        project: "No projects waiting.",
      },
      kinds: { ...requestKinds, project: "Project" },
      jump: "Needs you",
      unread: "The task could not be read.",
      reading: "Reading the task…",
      quote: (text: string) => `“${text}”`,
      openProject: (title: string) => `Open project “${title}”`,
      changeProject: (title: string, status: Schemas["ProjectStatus"]) =>
        `Set project “${title}” to ${projectStatuses[status]}`,
      evidence: (criterion: string, kind: string, who: string) =>
        `${criterion} · ${kind.replaceAll("_", " ")} from ${who}`,
      holds: (ids: string) => `Holds up ${ids}.`,
      unblocks: "A cancelled task no longer blocks them.",
      running: (status: Schemas["Status"], span: string) =>
        `${statuses[status].toLowerCase()} for ${span}`,
      criteria: (met: number, total: number) => `${met} of ${total} criteria met`,
      files: (count: number) => plural(count, "file"),
      act: {
        approve: "Approve",
        approveCancel: "Approve cancellation",
        reject: "Reject",
        dismiss: "Dismiss",
        back: "Back",
        why: "Why",
        whyHint: "Why? The agent reads this.",
        keep: "Keep the task",
        cancelTitle: (id: string, title: string) => `Cancel ${id} “${title}”?`,
        unblocked: (ids: string) => `${ids} will no longer be blocked by it.`,
        noneWaits: "No task waits for it.",
        rejectTitle: {
          delivery: (id: string) => `Reject the delivery of ${id}`,
          cancellation: (id: string) => `Reject the cancellation of ${id}`,
          project: (id: string) => `Reject the proposal for ${id}`,
        },
        notApproved: (message: string) => `Not approved: ${message}`,
        notRejected: (message: string) => `Not rejected: ${message}`,
        changed: "the request changed while this was open. Read it again.",
        approved: (id: string) => `Approved ${id}`,
        rejected: (id: string) => `Rejected ${id}`,
      },
      details: {
        show: "Show everything",
        hide: "Hide",
        none: "None.",
        summary: "Delivery summary",
        criteria: "Acceptance criteria and evidence",
        met: "Met",
        notMet: "Not met",
        noEvidence: "No evidence attached.",
        from: (kind: string, who: string) => `${kind.replaceAll("_", " ")} · ${who}`,
        description: "Task description",
        subtasks: "Subtasks",
        subtaskStatus: subtaskStatuses,
        notes: "Working notes",
        why: "Why the agent wants to cancel",
        changes: "What changes if you approve",
        cancels: (id: string, waiting: number) => {
          if (waiting === 0) return `${id} moves to Cancelled. No task waits for it.`;
          return `${id} moves to Cancelled. ${waiting === 1 ? "This stops" : "These stop"} waiting for it:`;
        },
        wants: "What the agent wants to do",
        opens: (title: string, area: string) => `Open the project “${title}” in ${area}.`,
        sets: (title: string, status: Schemas["ProjectStatus"]) =>
          `Set the project “${title}” to ${projectStatuses[status]}.`,
        files: "Files",
      },
    },
    tasksByStatus: "Tasks by status",
    proposed: {
      title: "Proposed tasks",
      note: "Agent ideas, not yet on the backlog",
      none: "No proposed tasks.",
      accept: "Accept to backlog",
      discard: "Discard",
      reason: "Reason",
      discardTitle: (id: string, title: string) => `Discard ${id} “${title}”?`,
      criteria: (count: number) => `${count} ${count === 1 ? "criterion" : "criteria"}`,
      notAccepted: (message: string) => `Not accepted: ${message}`,
      notDiscarded: (message: string) => `Not discarded: ${message}`,
      accepted: (id: string) => `Accepted ${id} to the backlog`,
      discarded: (id: string) => `Discarded ${id}`,
    },
    activity: {
      title: "Recent activity",
      note: "What agents did, and gates you overrode",
      none: "No agent activity in the last 100 events.",
      you: "You",
      // Each sentence in two halves: the task's id goes between them, as a link.
      overrode: (gates: number) => [
        `You overrode ${gates} ${gates === 1 ? "gate" : "gates"} on `,
        "",
      ],
      review: (who: string) => [`${who} sent `, " to review"],
      started: (who: string) => [`${who} started `, ""],
      moved: (who: string, status: Schemas["Status"]) => [
        `${who} moved `,
        ` to ${statuses[status]}`,
      ],
      evidence: (who: string) => [`${who} attached evidence to `, ""],
      summary: (who: string) => [`${who} wrote the delivery summary of `, ""],
      edited: (who: string) => [`${who} edited `, ""],
      created: (who: string) => [`${who} created `, ""],
      createdEpic: (who: string) => [`${who} created the epic `, ""],
      assigned: (who: string, agent: string) => [`${who} assigned `, ` to ${agent}`],
      unassigned: (who: string, agent: string) => [`${who} unassigned `, ` from ${agent}`],
      commented: (who: string) => [`${who} commented on `, ""],
      waits: (who: string, blocker: string) => [`${who} made `, ` wait for ${blocker}`],
      stopsWaiting: (who: string, blocker: string) => [
        `${who} stopped `,
        ` waiting for ${blocker}`,
      ],
      subtaskAdded: (who: string) => [`${who} added a subtask to `, ""],
      subtaskMoved: (who: string) => [`${who} moved a subtask of `, ""],
      registered: (who: string) => [`${who} registered the agent `, ""],
      other: (who: string, type: string) => [`${who}: ${type.replaceAll("_", " ")} on `, ""],
    },
    epics: {
      title: "Epics",
      none: "No epics.",
      allDone: "Every epic is finished.",
      done: (done: number, total: number) => `${done} of ${total} done`,
      blocked: (count: number) => `, ${count} of them blocked`,
    },
    more: (count: number) => `${count} more`,
    urgent: {
      title: "Urgent",
      note: "P0, P1 and due dates",
      none: "No open P0 or P1.",
      dueTitle: "Overdue or due within 7 days",
      noneDue: "No open task is due within 7 days.",
      noOtherDue: "No other open task is due within 7 days.",
      alsoDue: "Also overdue or due within 7 days",
      overdue: (day: string) => `overdue since ${day}`,
      due: (day: string) => `due ${day}`,
    },
    blockedCard: {
      title: "Blocked",
      note: "Grouped by blocker",
      none: "Nothing is blocked.",
      holds: (count: number) => `holds up ${count}`,
      unknown: "unknown",
    },
    unstartedCard: {
      title: "Not with an agent yet",
      note: "No criteria, or no agent",
      noCriteria: "No acceptance criteria",
      ready: "Ready, with no agent",
      none: "None.",
      paused: (project: string) => `${project} is paused`,
    },
    openBoard: "Open board",
    retry: "Retry",
    couldNotLoad: (title: string) => `Could not load: ${title}.`,
    staleSince: (time: string) => `Not refreshed since ${time}. What you see may be out of date.`,
    statusSummary: (tasks: number, projects: number) =>
      `${tasks} ${tasks === 1 ? "task" : "tasks"} · ${projects} active ${projects === 1 ? "project" : "projects"}`,
    noTasks: "0 tasks",
    barLabel: "Tasks by status, counted in the list below",
    stats: {
      label: "Statistics",
      waiting: "Waiting for you",
      blocked: "Blocked",
      running: "In progress",
      done: "Done",
      deliveries: (n: number) => `${n} ${n === 1 ? "delivery" : "deliveries"}`,
      cancellations: (n: number) => `${n} ${n === 1 ? "cancellation" : "cancellations"}`,
      projects: (n: number) => `${n} ${n === 1 ? "project" : "projects"}`,
      oldest: (age: string) => `oldest ${age}`,
      nothingWaiting: "Nothing is waiting",
      holdsUp: (id: string, n: number) => `${id} holds up ${n}`,
      nothingBlocked: "Nothing is blocked",
      slots: (used: number, total: number) => `${used} of ${total} agent slots in use`,
      approvedToday: (n: string) => `${n} approved today`,
    },
  },
  kanban: {
    noProjects: "No projects yet.",
    noTasks: "No tasks in this project yet.",
    onlyCancelled: "Only cancelled tasks. Pick Cancelled in the Status filter to see them.",
    views: { label: "Views", board: "Board", table: "Table", agents: "By agent" },
    filter: {
      button: (fields: number) => (fields > 0 ? `Filter · ${fields}` : "Filter"),
      clear: "Clear",
      nothing: "No task matches this filter.",
      status: "Status",
      priority: "Priority",
      assignee: "Assignee",
      type: "Type",
      label: "Label",
      epic: "Epic",
      blocked: "Blocked only",
    },
    sort: {
      label: "Sort",
      keys: {
        created: "Created",
        priority: "Priority",
        due: "Due date",
        title: "Title",
        id: "Id",
        status: "Status",
        assignee: "Assignee",
        criteria: "Criteria",
        labels: "Labels",
      },
    },
    table: {
      label: "Tasks",
      columns: {
        id: "Id",
        title: "Title",
        status: "Status",
        priority: "Priority",
        assignee: "Assignee",
        criteria: "Criteria",
        labels: "Labels",
        due: "Due",
      },
    },
    updated: (seconds: number) =>
      seconds < 60 ? `Updated ${seconds} s ago` : `Updated ${Math.floor(seconds / 60)} min ago`,
    overview: (projects: number, tasks: number) =>
      `${plural(projects, "project")} · ${plural(tasks, "task")}`,
    area: "Area",
    status: "Status",
    projectStatus: (status: Schemas["ProjectStatus"]) => capital(projectStatuses[status]),
    holds: (tasks: number, epics: number | null) =>
      [plural(tasks, "task"), ...(epics === null ? [] : [plural(epics, "epic")])].join(" · "),
    project: (area: string, status: Schemas["ProjectStatus"]) =>
      `${area} · ${capital(projectStatuses[status])}`,
    unassigned: "Unassigned",
    board: "Board",
    waitingApproval: "Waiting for your approval",
    criteria: (met: number, total: number) => `Criteria met: ${met} of ${total}`,
    more: (count: number) => `${count} more`,
    cancelledStrip: (count: number) => `${statuses.cancelled} · ${count}`,
    collapse: "Collapse",
    you: "you",
    cancelledBy: (who: string, reason: string | null) =>
      `Cancelled by ${who}${reason ? ` · ${reason}` : ""}`,
    historyFailed: "Could not read why it was cancelled.",
    wentBack: (id: string, status: Schemas["Status"]) => `${id} went back to ${statuses[status]}`,
    changedMeanwhile: "It changed while you were moving it. It is shown where it is now.",
    gate: (code: string) => `gate · ${code}`,
    moveAnyway: "Move anyway…",
    overrideTitle: (id: string, to: Schemas["Status"]) => `Move ${id} to ${statuses[to]} anyway`,
    reasonTitle: (id: string, to: Schemas["Status"]) => `Why move ${id} to ${statuses[to]}?`,
    reason: "Reason",
    confirmMove: "Move",
    keep: "Leave it where it is",
    dismiss: "Dismiss",
    newTask: "New task",
    newCard: "New",
    taskTitle: "Title",
    projectField: "Project",
    type: "Type",
    types: {
      bug: "Bug",
      feature: "Feature",
      chore: "Chore",
      research: "Research",
      personal: "Personal",
    },
    priority: "Priority",
    description: "Description",
    create: "Create task",
    close: "Close",
    refused: (message: string, fields: readonly string[]) =>
      fields.length > 0 ? `${message} (${fields.join(", ")})` : message,
    drag: {
      role: "card",
      instructions:
        "To move a card, press Space, choose a column with the left and right arrows, then press Space again. Escape leaves it where it was.",
      pickedUp: (id: string) => `Picked up ${id}.`,
      over: (id: string, status: Schemas["Status"]) => `${id} is over ${statuses[status]}.`,
      dropped: (id: string, status: Schemas["Status"]) =>
        `${id} was dropped on ${statuses[status]}.`,
      outside: (id: string) => `${id} was dropped outside the columns.`,
      cancelled: (id: string) => `${id} stays where it was.`,
    },
    blockedBy: (ids: readonly string[], more = 0) =>
      `Blocked by ${ids.join(", ")}${more > 0 ? ` +${more}` : ""}`,
  },
  agentsPage: {
    profiles: "Profiles",
    columns: {
      agent: "Agent",
      working: "Working on",
      running: "In progress for",
      slots: "Slots",
      review: "In review",
    },
    slots: (used: number, limit: number) => `${used} of ${limit}`,
    slotsLabel: (used: number, limit: number) => `${used} of ${limit} slots in use`,
    plansOnly: "Plans and assigns; carries no task",
    plans: "plans only",
    kind: (kind: Schemas["ActorKind"]) => actorKinds[kind].toLowerCase(),
  },
  others: {
    agents: "Agents",
    noAgents: "No agents registered.",
    agentMeta: (
      kind: Schemas["ActorKind"],
      types: readonly string[],
      projects: readonly string[],
      queueLimit: number,
    ) =>
      `${actorKinds[kind]} · types: ${list(types)} · projects: ${list(projects)} · queue: ${queueLimit}`,
  },
} as const;
