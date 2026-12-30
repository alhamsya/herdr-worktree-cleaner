// Git worktrees and their pull requests. In a layout block: a foldable sidebar list of every
// worktree. As a dialog (palette, or the list's Clean button): removes the merged ones picked.
// Looks at the focused folder's repo, its superproject and that project's submodules.
// Removal is `git worktree remove` without --force: git refuses a worktree with changes.
// ponytail: branches are kept; add `git branch -D` here if stale branches pile up.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, notify, props, openOverlay, closeOverlay, theme, focused, spaces, layout, shared, setShared, window, checking } from "herdr";
import { parseWorktrees, submodulePaths } from "./parse.mjs";

const MOD = "worktree-cleaner";
const REV = "worktree-cleaner.rev"; // bumped after a removal: the sidebar list reads again
const EVERY_MS = 5 * 60000;
const FOLDED_PX = 38;
// Fixed, not from theme(): a mark means the same in every theme.
const COLOR = { green: "#03AF57", red: "#FC413D", yellow: "#FFBE02", blue: "#3186FF" };
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const plural = (n) => `${n} worktree${n === 1 ? "" : "s"}`;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Every worktree but each repo's main one, with its pull request (a merged one first).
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

  let ghError = null;
  const perRepo = await Promise.all(repos.map(async (repo) => {
    const list = parseWorktrees(await git(repo, ["worktree", "list", "--porcelain"]));
    // An uninitialized submodule folder answers with its parent's worktrees.
    if (list[0]?.path !== repo) return [];
    const extra = list.slice(1).filter((w) => w.branch && !w.locked && !w.prunable);
    return Promise.all(extra.map(async (w) => {
      const row = { ...w, repo: base(repo), repoPath: repo, pr: null, merged: false, dirty: 0, moved: false, picked: false, error: null };
      const r = await call("gh", ["pr", "list", "--head", w.branch, "--state", "all", "--json", "number,title,headRefOid,state", "--limit", "10"], repo);
      if (r.code !== 0) { ghError ??= r.stderr.trim() || "gh failed"; return row; }
      const prs = JSON.parse(r.stdout);
      row.pr = prs.find((p) => p.state === "MERGED") ?? prs[0] ?? null;
      row.merged = row.pr?.state === "MERGED";
      if (!row.merged) return row;
      row.dirty = (await git(w.path, ["status", "--porcelain"]))?.split("\n").filter(Boolean).length ?? 0;
      row.moved = row.pr.headRefOid !== w.head;
      row.picked = !row.dirty && !row.moved;
      return row;
    }));
  }));
  return { rows: perRepo.flat(), ghError };
}

export default class WorktreeCleaner extends View {
  init(_props, cx) {
    this.dialog = Boolean(props()?.overlay);
    this.rows = [];
    this.state = "scanning"; // scanning | ready | removing | failed
    this.note = "";
    this.removed = 0;
    if (this.dialog) {
      this.handle = cx.focus_handle();
      this.handle.focus();
    } else {
      this.folded = localStorage.getItem("folded") === "true";
      this.rev = shared(REV);
    }
    if (checking()) return;
    this.refresh(cx);
    if (!this.dialog) cx.timer.every(EVERY_MS, (cx) => { if (window()?.visible && !this.folded) this.refresh(cx); });
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy = true;
    const space = spaces().find((s) => s.active);
    this.on = space?.machine ?? null;
    const cwd = focused()?.cwd || space?.folder;
    cx.spawn(async (cx) => {
      try {
        if (!cwd) throw new Error("No folder is focused.");
        const found = await scan(cwd, this.on);
        const open = found.rows.filter((r) => !r.merged).length;
        this.rows = this.dialog ? found.rows.filter((r) => r.merged) : found.rows;
        this.note = found.ghError ? `gh: ${found.ghError}` : `${open} other worktree${open === 1 ? "" : "s"} without a merged PR left alone.`;
        this.state = "ready";
      } catch (e) {
        // The sidebar keeps the list it had: the focus may just be outside a repo.
        if (this.dialog || !this.rows.length) { this.note = String(e?.message ?? e); this.state = "failed"; }
      }
      this.busy = false;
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
      setShared(REV, Date.now());
      cx.notify();
    });
  }

  // The sidebar row's ×, after its second click. Any worktree: git still refuses one with changes.
  removeOne(row, cx) {
    if (row.removing) return;
    row.removing = true;
    this.confirm = null;
    cx.spawn(async (cx) => {
      let r;
      try { r = await exec("git", ["worktree", "remove", row.path], { cwd: row.repoPath, on: this.on, timeout: 600000 }); }
      catch (e) { r = { code: -1, stderr: String(e?.message ?? e) }; }
      row.removing = false;
      if (r.code === 0) this.rows = this.rows.filter((x) => x !== row);
      else notify({ title: `Couldn't remove ${row.branch}`, body: r.stderr.trim().split("\n").pop() || "git worktree remove failed", level: "error" });
      cx.notify();
    });
  }

  render(cx) {
    return this.dialog ? this.renderDialog() : this.renderPanel(cx);
  }

  // The sidebar list. Its heading folds it: the block shrinks to the heading and grows back.
  renderPanel(cx) {
    const t = theme();
    if ((find(layout(), "sidebar")?.size?.px ?? Infinity) < 160) return div();
    const rev = shared(REV);
    if (rev !== this.rev && !checking()) {
      this.rev = rev;
      cx.spawn(async (cx) => { await cx.sleep(0); this.refresh(cx); });
    }
    const merged = this.rows.filter((r) => r.merged).length;
    const block = props()?.block;
    const fold = (_e, cx) => {
      this.folded = !this.folded;
      localStorage.setItem("folded", String(this.folded));
      if (block) run("layout.resize", this.folded ? { id: block, px: FOLDED_PX } : { id: block, weight: 1 });
      if (!this.folded) this.refresh(cx);
      cx.notify();
    };
    const stop = (_e, cx) => cx.stop_propagation();

    const heading = h_flex()
      .id("wt-heading")
      .h(30)
      .flex_none()
      .mx(8)
      .mt(6)
      .px(8)
      .gap(6)
      .rounded(7)
      .items_center()
      .text_size(11.5)
      .font_medium()
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(this.folded ? "Show worktrees" : "Hide worktrees")
      .on_click(fold)
      .child("Worktrees")
      .when(this.rows.length > 0, (el) => el.child(div().opacity(0.8).child(String(this.rows.length))))
      .child(div().flex_1())
      .when(merged > 0, (el) => el.child(h_flex()
        .id("wt-clean")
        .h(18)
        .px(6)
        .rounded(5)
        .items_center()
        .bg(COLOR.green + "26")
        .text_size(10.5)
        .text_color(COLOR.green)
        .hover((s) => s.bg(COLOR.green + "40"))
        .tooltip("Remove worktrees whose pull request is merged")
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: MOD, kind: "dialog", width: 640, height: 460 }); })
        .child(`Clean ${merged}`)))
      .when(!this.folded, (el) => el.child(div()
        .id("wt-refresh")
        .px(4)
        .rounded(4)
        .text_size(13)
        .hover((s) => s.text_color(t.foreground))
        .tooltip("Refresh")
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); this.refresh(cx); cx.notify(); })
        .child(this.busy ? "…" : "↻")))
      .child(svg(`mods/workspace-chrome/chevron-${this.folded ? "right" : "down"}.svg`).size(11).flex_none());

    const row = (r, i) => {
      // Safe to remove: merged, nothing uncommitted, no commits after the merge.
      const safe = r.merged && !r.dirty && !r.moved;
      const state = safe ? "merged: safe to remove"
        : r.dirty ? `merged, but ${r.dirty} uncommitted file${r.dirty === 1 ? "" : "s"}`
        : r.moved ? "merged, but new commits since the merge"
        : r.pr ? r.pr.state.toLowerCase() : "no pull request";
      const dot = div().size(7).flex_none().rounded_full();
      return h_flex()
        .id(`wt-row-${i}`)
        .h(26)
        .px(8)
        .gap(7)
        .rounded(7)
        .flex_none()
        .items_center()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => { if (!on && this.confirm === r.path) { this.confirm = null; cx.notify(); } })
        .tooltip([r.pr ? `#${r.pr.number} ${r.pr.title}` : null, state, r.path].filter(Boolean).join("\n"))
        .child(h_flex().w(14).flex_none().items_center().justify_center()
          .child(safe ? dot.bg(COLOR.green) : dot.border(1.5).border_color(r.merged ? COLOR.red : r.pr?.state === "OPEN" ? COLOR.yellow : COLOR.blue)))
        .child(div().flex_none().max_w(90).truncate().text_color(t.muted).child(r.repo))
        .child(div().flex_1().min_w(0).truncate().text_color(r.merged ? t.foreground : t.muted).child(r.branch))
        .when(Boolean(r.pr), (el) => el.child(div().flex_none().text_size(11.5).text_color(r.merged ? COLOR.green : t.dim).child(`#${r.pr.number}`)))
        .child(div()
          .id(`wt-del-${i}`)
          .flex_none()
          .px(4)
          .rounded(4)
          .text_size(this.confirm === r.path ? 11 : 13)
          .text_color(this.confirm === r.path ? COLOR.red : t.dim)
          .cursor_pointer()
          .hover((s) => s.text_color(COLOR.red))
          .tooltip(r.merged ? "Remove this worktree" : "Remove this worktree (its pull request is not merged)")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (this.confirm === r.path) this.removeOne(r, cx);
            else this.confirm = r.path;
            cx.notify();
          })
          .child(r.removing ? "…" : this.confirm === r.path ? "Remove?" : "×"));
    };

    const empty = this.state === "scanning" ? "Looking for worktrees…" : this.state === "failed" ? this.note : "No extra worktrees.";
    return v_flex()
      .size_full()
      .min_h(0)
      .text_size(13)
      .child(heading)
      .when(!this.folded, (el) => el.child(v_flex().id("wt-list").flex_1().min_h(0).px(8).overflow_y_scrollbar()
        .when(!this.rows.length, (el) => el.child(div().px(8).text_size(12).text_color(t.dim).child(empty)))
        .children(this.rows.map(row))));
  }

  renderDialog() {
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
          .border_color(r.picked ? COLOR.blue : t.input).bg(r.picked ? COLOR.blue : t.background)
          .text_size(11).text_color(t.accent_foreground).child(r.picked ? "✓" : ""))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().flex_none().text_color(t.muted).child(r.repo))
            .child(div().min_w(0).truncate().text_color(t.foreground).child(r.branch)))
          .child(div().truncate().text_size(11.5).text_color(t.dim).child(`#${r.pr.number} ${r.pr.title}`))
          .when(Boolean(why), (el) => el.child(div().truncate().text_size(11.5).text_color(COLOR.red).child(why))));
    };

    const button = (id, label, primary, onClick, off = false) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1()
        .border_color(primary && !off ? COLOR.red : t.input).bg(primary && !off ? COLOR.red : t.raised)
        .text_color(primary && !off ? t.background : t.foreground)
        .when(off, (el) => el.opacity(0.4))
        .when(!off, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick))
        .child(label);

    const empty = this.state === "scanning" ? "Looking for merged pull requests…"
      : this.state === "failed" ? this.note
      : this.removed ? `Removed ${plural(this.removed)}.`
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
        .when(!this.rows.length, (el) => el.child(div().p(8).text_color(this.state === "failed" ? COLOR.red : t.muted).child(empty)))
        .children(this.rows.map(row)))
      .when(this.state !== "failed" && Boolean(this.note), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(
        this.removed && this.rows.length ? `Removed ${this.removed}. ${this.note}` : this.note)))
      .child(h_flex().flex_none().justify_end().gap(8).text_size(12)
        .child(button("no", "Close", false, close))
        .child(button("yes", this.state === "removing" ? "Removing…" : `Remove ${plural(count)}`, true, (_e, cx) => this.remove(cx), busy || !count)));
  }
}
