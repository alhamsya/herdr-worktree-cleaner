// node --test ~/.config/herdr-app/mods/worktree-cleaner/parse.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { parseWorktrees, submodulePaths } from "./parse.mjs";

test("parses main, branch, detached, locked and prunable worktrees", () => {
  const text = [
    "worktree /r\nHEAD aaa\nbranch refs/heads/main",
    "worktree /r/wt/my feature\nHEAD bbb\nbranch refs/heads/feat/queue-x",
    "worktree /r/wt/d\nHEAD ccc\ndetached",
    "worktree /r/wt/l\nHEAD ddd\nbranch refs/heads/keep\nlocked by me",
    "worktree /r/wt/p\nHEAD eee\nbranch refs/heads/gone\nprunable gitdir file points to non-existent location\n",
  ].join("\n\n");
  assert.deepEqual(parseWorktrees(text), [
    { path: "/r", head: "aaa", branch: "main", locked: false, prunable: false },
    { path: "/r/wt/my feature", head: "bbb", branch: "feat/queue-x", locked: false, prunable: false },
    { path: "/r/wt/d", head: "ccc", branch: null, locked: false, prunable: false },
    { path: "/r/wt/l", head: "ddd", branch: "keep", locked: true, prunable: false },
    { path: "/r/wt/p", head: "eee", branch: "gone", locked: false, prunable: true },
  ]);
  assert.deepEqual(parseWorktrees(""), []);
});

test("reads submodule paths", () => {
  assert.deepEqual(submodulePaths("submodule.app.path app\nsubmodule.x.path .claude/skills/x\n"), ["app", ".claude/skills/x"]);
  assert.deepEqual(submodulePaths(null), []);
});
