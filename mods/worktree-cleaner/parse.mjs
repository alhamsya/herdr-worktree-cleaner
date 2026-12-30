// `git worktree list --porcelain` as [{ path, head, branch, locked, prunable }]; the main worktree is first.
export function parseWorktrees(text) {
  return (text ?? "").split(/\n\s*\n/).map((block) => {
    const w = { path: null, head: null, branch: null, locked: false, prunable: false };
    for (const line of block.split("\n")) {
      const [key, ...rest] = line.split(" ");
      const value = rest.join(" ");
      if (key === "worktree") w.path = value;
      else if (key === "HEAD") w.head = value;
      else if (key === "branch") w.branch = value.replace(/^refs\/heads\//, "");
      else if (key === "locked") w.locked = true;
      else if (key === "prunable") w.prunable = true;
    }
    return w;
  }).filter((w) => w.path);
}

// `git config -f .gitmodules --get-regexp '\.path$'` as the submodule paths.
export const submodulePaths = (text) => (text ?? "").split("\n").map((l) => l.replace(/^\S+\s+/, "").trim()).filter(Boolean);
