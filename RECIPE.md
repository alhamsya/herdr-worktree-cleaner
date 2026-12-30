# Worktree Cleaner

Find the git worktrees whose pull request is already merged and remove the ones you pick. It checks the repo you are in, its parent project and that project's submodules in one pass.

![Worktree Cleaner listing four worktrees with merged pull requests, two of them picked](preview.png)

## What you see

A 640×460 dialog titled **Clean merged worktrees**, with "Esc" at the top right. Each row is one worktree whose branch has a merged pull request: a 16 px checkbox, the repo's folder name in the muted color, the branch, and under them the pull request's number and title in the dim color at 11.5 px. A third line appears when something needs saying: "new commits since the merge" in the working color, or "N uncommitted files: git won't remove it" in the blocked color on a row dimmed to 55%. Below the list, one dim line counts the worktrees left alone because they have no merged pull request. At the bottom right are **Close** and a red **Remove N worktrees** button.

## How it behaves

Open it from the command palette: **Clean merged worktrees** (group Git). While it looks, the list reads "Looking for merged pull requests…". A row is ticked from the start only when its worktree is clean and its HEAD is the merged pull request's last commit. Click a row to tick or untick it. A worktree with uncommitted files can't be ticked. Enter or the red button removes the ticked worktrees one at a time; each row disappears as it goes, and a row git refuses stays with git's last error line. Esc or Close shuts the dialog. Branches are never deleted. Agent status plays no part.

## Built from

One mod, `mods/worktree-cleaner/`, with `"place": "none"`, an `overlay` size of 640×460 and a `palette` entry that runs `mod.open {name: "worktree-cleaner"}`. No layout change and no keys.

`main.js` takes the folder from `focused().cwd`, else the active space's `folder`, and the machine from the active space. It finds the main worktree with `git worktree list --porcelain`, the parent project with `git rev-parse --show-superproject-working-tree`, and the submodules with `git config -f .gitmodules --get-regexp '\.path$'`. For every worktree after the first of each repo it runs `gh pr list --head <branch> --state merged --json number,title,headRefOid --limit 1` in that repo and `git status --porcelain` in the worktree. Removal is `git worktree remove <path>` run in the worktree's repo, with a 10 minute timeout. Everything goes through `exec` with `on` set to the space's machine. `parse.mjs` holds the two pure parsers and `parse.test.mjs` tests them with `node --test`.

## Watch out

- Never pass `--force`: git's refusal to remove a worktree with changes or untracked files is the safety net.
- A folder of a submodule that was never initialized answers `git worktree list` with its parent's worktrees. Skip a repo whose first listed worktree is not the folder asked.
- Skip detached, locked and prunable worktrees.
- A branch reused after its pull request merged has new commits: compare `headRefOid` with the worktree's HEAD and leave such a row unticked.
- `gh` must be installed and signed in for every repo's host. When it fails, the line under the list shows its error instead of the count.
- `gh pr list --head` matches by branch name only, so a fork's branch of the same name counts too.
- Start the scan only when `checking()` is false: `init()` runs for real under `herdr-app check`.
- A terminal still sitting in a removed worktree keeps running in a folder that is gone.

## Done when

- `node --test mods/worktree-cleaner/parse.test.mjs` passes and `herdr-app check mods/worktree-cleaner` passes.
- With a worktree whose pull request is merged and clean, the dialog lists it ticked; Enter removes it and `git worktree list` no longer shows it.
- A worktree with an uncommitted file is listed dimmed and can't be ticked.
- A worktree whose pull request is still open is not listed and is counted in the line under the list.
