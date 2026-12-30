# Worktree Cleaner

See every git worktree and its pull request in the sidebar, and remove the ones whose pull request is already merged. It covers the repo you are in, its parent project and that project's submodules in one pass.

![Worktree Cleaner: the sidebar list of seven worktrees beside the dialog that removes the merged ones](preview.png)

## What you see

**In the sidebar**, a section headed **Worktrees** with the count, in the same 11.5 px dim heading the Agents list uses. Each 26 px row is one worktree: a 7 px mark, the repo's folder name in the muted color, the branch, the pull request's number (green once it is merged), and a `×`. The mark says what the worktree is, in four fixed colors that stay the same in every theme:

- a filled green dot, `#03AF57`: safe to remove. Its pull request is merged, nothing is uncommitted and no commit came after the merge;
- a red ring, `#FC413D`: merged, but it still holds uncommitted files or newer commits;
- a yellow ring, `#FFBE02`: the pull request is open;
- a blue ring, `#3186FF`: no pull request, or one closed without merging.

The row's tooltip gives the pull request's title, that state in words and the worktree's path. When at least one pull request is merged, the heading shows a green **Clean N** chip. The heading also has a `↻` and a fold chevron.

**The dialog**, 640×460, is titled **Clean merged worktrees** with "Esc" at the top right. It lists only the merged worktrees: a 16 px checkbox that fills blue when ticked, the repo, the branch, and under them the pull request's number and title. A third line in red says "new commits since the merge", or "N uncommitted files: git won't remove it" on a row dimmed to 55%. One dim line counts the worktrees left alone. At the bottom right are **Close** and a red **Remove N worktrees** button.

## How it behaves

Click the **Worktrees** heading to fold the section to its heading; the block shrinks to 38 px and the lists above take the room. Click again to open it. The choice is remembered. The list reads again every 5 minutes while the window shows and the section is open, on `↻`, on unfolding, and after the dialog removes something. Below 160 px of sidebar width (the rail) it draws nothing.

Click a row's `×` and it turns into a red **Remove?**; click that to remove the worktree. Moving the pointer off the row cancels. This works for any worktree, merged or not. A refusal from git shows as an error notification.

**Clean N**, or the palette's **Clean merged worktrees** (group Git), opens the dialog. A row starts ticked only when it is safe to remove. Click a row to tick or untick it; one with uncommitted files can't be ticked. Enter or the red button removes the ticked worktrees one at a time; each row leaves as it goes, and a row git refuses stays with git's last error line. Esc or Close shuts it.

Branches are never deleted. Agent status plays no part.

## Built from

One mod, `mods/worktree-cleaner/`, with `"place": "none"`, an `overlay` size of 640×460 and a `palette` entry that runs `mod.open {name: "worktree-cleaner"}`. No keys.

For the sidebar section, add a block to the personal layout's sidebar column, after the agents block:

```json
{ "id": "worktrees", "type": "block", "min": 38, "size": { "weight": 1 },
  "content": { "mod": "worktree-cleaner", "props": { "block": "worktrees" } } }
```

`props.block` is the block's own id: folding runs `layout.resize {id, px: 38}` and unfolding `layout.resize {id, weight: 1}`. Without the block the mod still works from the palette.

`main.js` draws the dialog when `props().overlay` is set and the sidebar list otherwise. It takes the folder from `focused().cwd`, else the active space's `folder`, and the machine from the active space. It finds the main worktree with `git worktree list --porcelain`, the parent project with `git rev-parse --show-superproject-working-tree`, and the submodules with `git config -f .gitmodules --get-regexp '\.path$'`. For every worktree after the first of each repo it runs `gh pr list --head <branch> --state all --json number,title,headRefOid,state --limit 10` in that repo and takes a merged pull request first, else the first listed; for a merged one it also runs `git status --porcelain` in the worktree. Removal is `git worktree remove <path>` run in the worktree's repo, with a 10 minute timeout. Everything goes through `exec` with `on` set to the space's machine. The fold is kept in `localStorage`; shared `worktree-cleaner.rev` is bumped after the dialog removes something so the sidebar reads again. Chevrons come from `mods/workspace-chrome/`. Every color with a hue is one of four constants in `main.js`: green `#03AF57`, red `#FC413D`, yellow `#FFBE02` and blue `#3186FF`. Text, hover and backgrounds come from `theme()`. `parse.mjs` holds the two pure parsers and `parse.test.mjs` tests them with `node --test`.

## Watch out

- Never pass `--force`: git's refusal to remove a worktree with changes or untracked files is the safety net.
- A folder of a submodule that was never initialized answers `git worktree list` with its parent's worktrees. Skip a repo whose first listed worktree is not the folder asked.
- Skip detached, locked and prunable worktrees.
- A branch reused after its pull request merged has new commits: compare `headRefOid` with the worktree's HEAD, mark it with the red ring and leave it unticked.
- `gh` must be installed and signed in for every repo's host. When it fails, rows show no pull request and the dialog's line shows gh's error.
- `gh pr list --head` matches by branch name only, so a fork's branch of the same name counts too.
- Each read costs one `gh` call per worktree: keep the timer slow.
- When the focus is outside a git repository, the sidebar keeps the list it had.
- Start reading only when `checking()` is false: `init()` runs for real under `herdr-app check`.
- A terminal still sitting in a removed worktree keeps running in a folder that is gone.

## Done when

- `node --test mods/worktree-cleaner/parse.test.mjs` passes and `herdr-app check mods/worktree-cleaner` passes.
- The sidebar lists every worktree of the repo and its submodules, each with its pull request's number, and folds to one line on a click of its heading.
- A worktree whose pull request is merged and clean has a filled green dot and is ticked in the dialog; Enter removes it and `git worktree list` no longer shows it.
- A merged worktree with an uncommitted file has a red ring, is dimmed in the dialog and can't be ticked.
- A worktree with an open pull request has a yellow ring, and one with no pull request has a blue ring.
- A row's `×` asks **Remove?** before it removes anything.
