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

**A mark on every row** that says whether the worktree can go:

| Mark | Meaning |
|---|---|
| Filled dot in your theme's "done" color | Safe to remove: the pull request is merged, nothing is uncommitted and no commit came after the merge |
| Ring in the "done" color | Merged, but the worktree still holds uncommitted files or newer commits |
| Ring in the "working" color | The pull request is open |
| Dim ring | No pull request, or one closed without merging |

Hover a row for the pull request's title, the reason behind its mark and the worktree's path.

**Two ways to remove.**

- One worktree: click its `×`, then **Remove?**. Move the pointer away to cancel.
- All the merged ones: click **Clean N** in the heading, or run **Clean merged worktrees** from the command palette. A dialog lists them with the safe ones ticked; Enter removes what is ticked.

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
