export function isBotIdentity(input: {
  login?: string | null;
  email?: string | null;
  name?: string | null;
  type?: string | null;
}): boolean {
  if (input.type === "Bot") return true;
  const blob = `${input.login ?? ""} ${input.email ?? ""} ${input.name ?? ""}`;
  if (/\[bot\]/i.test(blob)) return true;
  if (isSystemAccount(input)) return true;
  return /\b(dependabot|renovate|github-actions|semantic-release|snyk-bot|imgbot|pyup-bot)\b/i.test(blob);
}

// CI/CD system accounts that commit deploy bumps. Their commits are dropped
// before scoring, so they never count toward people, projects or totals.
const SYSTEM_ACCOUNT_EMAILS = new Set(["ci@vistajet.io"]);
const SYSTEM_ACCOUNT_HANDLES = new Set(["vista ci", "vista-ci"]);

function isSystemAccount(input: { login?: string | null; email?: string | null; name?: string | null }): boolean {
  const email = input.email?.trim().toLowerCase() ?? "";
  if (email && SYSTEM_ACCOUNT_EMAILS.has(email)) return true;
  return [input.login, input.name].some((value) => {
    const handle = value?.trim().toLowerCase() ?? "";
    return handle !== "" && SYSTEM_ACCOUNT_HANDLES.has(handle);
  });
}

// Branches to read in one repo: the configured working branch (or the repo's
// own default when that branch does not exist), then every release/x.y.z.
export function branchesToScan(input: {
  preferred: string;
  repoDefault: string | null;
  branchNames: string[];
  isRelease: (name: string) => boolean;
}): string[] {
  const working = input.branchNames.includes(input.preferred) ? input.preferred : input.repoDefault;
  const releases = input.branchNames.filter((name) => input.isRelease(name) && name !== working).sort((left, right) => left.localeCompare(right));
  return working ? [working, ...releases] : releases;
}

export function isMergeCommit(input: { parentCount: number; message: string }): boolean {
  if (input.parentCount > 1) return true;
  return /^merge(\s+remote-tracking)?\s+(branch|pull request)\b/i.test(input.message.trim());
}

export function githubNextLink(link: string | undefined): string | null {
  if (!link) return null;
  for (const part of link.split(",")) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

export function unionBranches(left: string[], right: string[]): string[] {
  return [...new Set([...left, ...right])];
}
