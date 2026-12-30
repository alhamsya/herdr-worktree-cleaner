// Lists the git worktrees whose branch has a merged pull request and removes the ones picked.
// Looks at the focused folder's repo, its superproject and that project's submodules.
// Removal is `git worktree remove` without --force: git refuses a worktree with changes.
// ponytail: branches are kept; add `git branch -D` here if stale branches pile up.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, props, closeOverlay, theme, focused, spaces, checking } from "herdr";
import { parseWorktrees, submodulePaths } from "./parse.mjs";

const base = (path) => path.replace(/\/+$/, "").split("/").pop();

async function scan(cwd, on) {
  const call = async (cmd, args, dir) => {
    try { return await exec(cmd, args, { cwd: dir, on, timeout: 30000 }); } catch (e) { return { code: -1, stdout: "", stderr: String(e?.message ?? e) }; }
  };
  const git = async (dir, args) => { const r = await call("git", args, dir); return r.code === 0 ? r.stdout : null; };

  const main = parseWorktrees(await git(cwd, ["worktree", "list", "--porcelain"]))[0]?.path;
  if (!main) throw new Error("The focused folder is not in a git repository.");
  const root = (await git(main, ["rev-parse", "--show-superproject-working-tree"]))?.trim() || main;
  const subs = submodulePaths(await git(root, ["config", "-f", ".gitmodules", "--get-regexp", "\\.path$"]));
  const repos = [root, ...subs.map((p) => `${root}/${p}`)];

  let ghError = null, open = 0;
  const perRepo = await Promise.all(repos.map(async (repo) => {
    const list = parseWorktrees(await git(repo, ["worktree", "list", "--porcelain"]));
    // An uninitialized submodule folder answers with its parent's worktrees.
    if (list[0]?.path !== repo) return [];
    const extra = list.slice(1).filter((w) => w.branch && !w.locked && !w.prunable);
    return Promise.all(extra.map(async (w) => {
      const r = await call("gh", ["pr", "list", "--head", w.branch, "--state", "merged", "--json", "number,title,headRefOid", "--limit", "1"], repo);
      if (r.code !== 0) { ghError ??= r.stderr.trim() || "gh failed"; return null; }
      const pr = JSON.parse(r.stdout)[0];
      if (!pr) { open++; return null; }
      const dirty = (await git(w.path, ["status", "--porcelain"]))?.split("\n").filter(Boolean).length ?? 0;
      const moved = pr.headRefOid !== w.head;
      return { ...w, repo: base(repo), repoPath: repo, pr, dirty, moved, picked: !dirty && !moved, error: null };
    }));
  }));
  return { rows: perRepo.flat().filter(Boolean), open, ghError };
}

export default class WorktreeCleaner extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.rows = [];
    this.state = "scanning"; // scanning | ready | removing | failed
    this.note = "";
    this.removed = 0;
    if (checking()) return;
    const space = spaces().find((s) => s.active);
    this.on = space?.machine ?? null;
    const cwd = focused()?.cwd || space?.folder;
    cx.spawn(async (cx) => {
      try {
        if (!cwd) throw new Error("No folder is focused.");
        const found = await scan(cwd, this.on);
        this.rows = found.rows;
        this.note = found.ghError ? `gh: ${found.ghError}` : `${found.open} other worktree${found.open === 1 ? "" : "s"} without a merged PR left alone.`;
        this.state = "ready";
      } catch (e) {
        this.note = String(e?.message ?? e);
        this.state = "failed";
      }
      cx.notify();
    });
  }

  remove(cx) {
    const picked = this.rows.filter((r) => r.picked && !r.dirty);
    if (this.state !== "ready" || !picked.length) return;
    this.state = "removing";
    cx.notify();
    cx.spawn(async (cx) => {
      // One at a time: removals in one repo take the same lock.
      for (const row of picked) {
        let r;
        try { r = await exec("git", ["worktree", "remove", row.path], { cwd: row.repoPath, on: this.on, timeout: 600000 }); }
        catch (e) { r = { code: -1, stderr: String(e?.message ?? e) }; }
        if (r.code === 0) { this.rows = this.rows.filter((x) => x !== row); this.removed++; }
        else { row.error = r.stderr.trim().split("\n").pop() || "git worktree remove failed"; row.picked = false; }
        cx.notify();
      }
      this.state = "ready";
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const close = () => closeOverlay(props()?.overlay);
    const count = this.rows.filter((r) => r.picked && !r.dirty).length;
    const busy = this.state === "scanning" || this.state === "removing";

    const row = (r, i) => {
      const why = r.error ?? (r.dirty ? `${r.dirty} uncommitted file${r.dirty === 1 ? "" : "s"}: git won't remove it` : r.moved ? "new commits since the merge" : null);
      return h_flex()
        .id(`wt-${i}`)
        .flex_none()
        .px(8)
        .py(6)
        .gap(10)
        .rounded(7)
        .items_center()
        .when(!r.dirty && !busy, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { r.picked = !r.picked; cx.notify(); }))
        .when(Boolean(r.dirty), (el) => el.opacity(0.55))
        .child(h_flex().size(16).flex_none().items_center().justify_center().rounded(4).border_1()
          .border_color(r.picked ? t.accent : t.input).bg(r.picked ? t.accent : t.background)
          .text_size(11).text_color(t.accent_foreground).child(r.picked ? "✓" : ""))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().flex_none().text_color(t.muted).child(r.repo))
            .child(div().min_w(0).truncate().text_color(t.foreground).child(r.branch)))
          .child(div().truncate().text_size(11.5).text_color(t.dim).child(`#${r.pr.number} ${r.pr.title}`))
          .when(Boolean(why), (el) => el.child(div().truncate().text_size(11.5).text_color(r.error || r.dirty ? t.blocked : t.working).child(why))));
    };

    const button = (id, label, primary, onClick, off = false) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1()
        .border_color(primary && !off ? t.ansi1 : t.input).bg(primary && !off ? t.ansi1 : t.raised)
        .text_color(primary && !off ? t.background : t.foreground)
        .when(off, (el) => el.opacity(0.4))
        .when(!off, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick))
        .child(label);

    const empty = this.state === "scanning" ? "Looking for merged pull requests…"
      : this.state === "failed" ? this.note
      : this.removed ? `Removed ${this.removed} worktree${this.removed === 1 ? "" : "s"}.`
      : "No worktree has a merged pull request.";

    return v_flex()
      .id("worktree-cleaner")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.remove(cx);
        else if (e.key === "escape") close();
        else return;
        cx.stop_propagation();
      })
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .rounded(8)
      .bg(t.popover)
      .text_size(13)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Clean merged worktrees"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(v_flex().id("list").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .when(!this.rows.length, (el) => el.child(div().p(8).text_color(this.state === "failed" ? t.blocked : t.muted).child(empty)))
        .children(this.rows.map(row)))
      .when(this.state !== "failed" && Boolean(this.note), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(
        this.removed && this.rows.length ? `Removed ${this.removed}. ${this.note}` : this.note)))
      .child(h_flex().flex_none().justify_end().gap(8).text_size(12)
        .child(button("no", "Close", false, close))
        .child(button("yes", this.state === "removing" ? "Removing…" : `Remove ${count} worktree${count === 1 ? "" : "s"}`, true, (_e, cx) => this.remove(cx), busy || !count)));
  }
}
