// Message catalog: every UI string lives here so another language can be added later.
export const messages = {
  appName: "Kairos",
  tabs: { dashboard: "Dashboard", kanban: "Kanban", others: "Others" },
  logout: "Log out",
  logoutFailed: "The server did not confirm the log out. Try again.",
  notFound: "This page does not exist.",
  loading: "Loading…",
  login: {
    password: "Password",
    submit: "Log in",
    invalid: "The password is not correct.",
    locked: (seconds: number) =>
      `Too many failed attempts. Try again in ${Math.ceil(seconds / 60)} min.`,
    lockedNoWait: "Too many failed attempts. Try again later.",
    failed: "Could not log in. Try again.",
  },
  problems: {
    network: "The server cannot be reached.",
    unexpected: (status: number) => `Unexpected answer from the server (${status}).`,
  },
} as const;
