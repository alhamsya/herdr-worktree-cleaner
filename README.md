# Worktree Cleaner

A [Herdr](https://herdr.dev) mod that shows every git worktree and its pull request in the sidebar, and removes the worktrees whose pull request is already merged.

![The Worktrees list in the sidebar, beside the dialog that removes merged worktrees](preview.png)

## Install

In a Herdr terminal, tell your agent:

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/alhamsya/herdr-worktree-cleaner
```

It needs `git` and the GitHub CLI (`gh`), signed in for the repos you work in. Built on Herdr 0.1.21.

## What you get

**A Worktrees list in the sidebar.** One row per worktree of the repo you are in, its parent project and that project's submodules: the repo, the branch and the pull request's number. Click the heading to fold the list to one line.

**An indicator on every row** that says whether the worktree can go. They are explained in [Indicators](#indicators) below.

**Two ways to remove.**

- One worktree: click its `×`, then **Remove?**. Move the pointer away to cancel.
- All the merged ones: click **Clean N** in the heading, or run **Clean merged worktrees** from the command palette. A dialog lists them with the safe ones ticked; Enter removes what is ticked.

## Indicators

Each row starts with a small mark. It tells you where the worktree's pull request stands and whether removing the worktree would lose anything.

| | Indicator | Color | Meaning |
|:-:|---|---|---|
| <img src="docs/indicator-safe.svg" width="16" height="16" alt=""> | **Green dot** | `#03AF57` | Safe to remove. The pull request is merged, nothing is uncommitted, and no commit came after the merge. |
| <img src="docs/indicator-merged-with-work.svg" width="16" height="16" alt=""> | **Red ring** | `#FC413D` | Merged, but the worktree still holds work: uncommitted files, or commits made after the merge. Look before you remove it. |
| <img src="docs/indicator-open.svg" width="16" height="16" alt=""> | **Yellow ring** | `#FFBE02` | The pull request is still open. |
| <img src="docs/indicator-none.svg" width="16" height="16" alt=""> | **Blue ring** | `#3186FF` | The branch has no pull request, or its pull request was closed without merging. |

The four colors are fixed, so an indicator means the same in every Herdr theme. Text, hover and backgrounds still follow your theme.

Three more signs in the list:

- The pull request's number turns green once it is merged.
- **Clean N** shows in the heading when N worktrees have a merged pull request.
- `…` replaces `↻` while the list is being read.

Hover a row to read the pull request's title, the reason for its indicator ("merged, but 2 uncommitted files") and the worktree's path.

## What it never does

- It never passes `--force`. Git refuses to remove a worktree that has uncommitted or untracked files, and the mod shows git's message.
- It never deletes a branch. Only the worktree's folder goes.

## Putting it in your sidebar

The command palette entry works as soon as the mod is installed. For the sidebar list, ask your agent to add it to your sidebar, or add this block to the sidebar column of your own layout:

```json
{ "id": "worktrees", "type": "block", "min": 38, "size": { "weight": 1 },
  "content": { "mod": "worktree-cleaner", "props": { "block": "worktrees" } } }
```

Herdr's own layouts are read-only, so the block goes in a layout of yours: run **Duplicate layout** from the palette first if you don't have one.

## For agents

[RECIPE.md](RECIPE.md) is the brief to build this mod from an empty folder: what it shows, how it behaves, what it is built from and what to watch out for.
