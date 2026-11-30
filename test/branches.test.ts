import { describe, expect, it } from "vitest";
import { branchesToScan } from "../src/collectors/shared.js";
import { collectGitlab } from "../src/collectors/gitlab.js";
import { releaseVersion } from "../src/model.js";
import { json, recorded } from "./helpers.js";

const isRelease = (name: string) => releaseVersion(name) !== null;

describe("branchesToScan", () => {
  it("reads the configured branch instead of the repo default, plus release branches", () => {
    expect(
      branchesToScan({
        preferred: "develop",
        repoDefault: "main",
        branchNames: ["main", "develop", "release/0.15.0", "release/0.14.0", "feature/x"],
        isRelease,
      }),
    ).toEqual(["develop", "release/0.14.0", "release/0.15.0"]);
  });

  it("falls back to the repo default when the configured branch does not exist", () => {
    expect(
      branchesToScan({ preferred: "develop", repoDefault: "main", branchNames: ["main", "feature/x"], isRelease }),
    ).toEqual(["main"]);
  });

  it("returns only release branches when there is no working branch at all", () => {
    expect(branchesToScan({ preferred: "main", repoDefault: null, branchNames: ["release/1.0.0"], isRelease })).toEqual([
      "release/1.0.0",
    ]);
  });
});

describe("GitLab collector branch choice", () => {
  it("reads develop and not main when a project has both", async () => {
    const now = new Date("2026-11-30T00:00:00.000Z");
    const http = recorded((url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("/projects")) {
        return json([
          { id: 7, name: "aerobrief-web", path_with_namespace: "g/aerobrief-web", web_url: "https://gitlab.com/g/aerobrief-web", default_branch: "main" },
        ]);
      }
      if (parsed.pathname.endsWith("/repository/branches")) return json([{ name: "main" }, { name: "develop" }]);
      if (parsed.pathname.endsWith("/repository/commits")) {
        const branch = parsed.searchParams.get("ref_name");
        return json([
          {
            id: `${branch}-1`,
            message: "fix: something",
            author_name: "Sharon",
            author_email: "sharon.li@vistaglobal.com",
            committed_date: "2026-11-29T09:00:00Z",
            parent_ids: ["base"],
            diff: [{ old_path: "a.ts", new_path: "a.ts", diff: "@@\n+x\n" }],
          },
        ]);
      }
      if (parsed.pathname.endsWith("/merge_requests")) return json([]);
      throw new Error(`unexpected ${url}`);
    });
    const { commits } = await collectGitlab({
      http,
      token: "gl",
      baseUrl: "https://gitlab.com",
      group: "g",
      branch: "develop",
      since: new Date("2026-11-23T00:00:00.000Z"),
      until: now,
    });
    expect(commits.map((commit) => commit.sha)).toEqual(["develop-1"]);
    expect(http.urls.some((url) => new URL(url).searchParams.get("ref_name") === "main")).toBe(false);
  });
});
