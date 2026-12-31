# Weekly automation contract

The Codex weekly task attached to this repository must:

1. Read `README.md`, `data/projects.json`, the most recent file under `reports/`, and `scripts/collect.py`.
2. Run the collector for the seven days ending on the task date. Preserve the raw JSON outside Git or as a temporary artifact. Use `GITHUB_TOKEN` when it is already available; never print or persist it. If the API is rate-limited, use official GitHub pages and repository feeds as a bounded fallback and state the missing metadata explicitly.
3. For every tracked project, inspect official GitHub releases, merged/default-branch commits, relevant pull requests, README/docs and benchmark changes.
4. Classify every finding as one of:
   - released;
   - merged to the default branch but not proven released;
   - in development or proposed;
   - documentation/marketing only.
5. Create `reports/YYYY-MM-DD.md` in Chinese. Include a weekly summary, one section per tracked project, an emerging-project radar, next-week watch items, and evidence boundaries.
   - Lead with key functional capabilities, behavioral or deployment boundaries, and breaking changes.
   - Omit routine bug fixes, documentation edits, UI polish and release-process changes from project prose unless they materially change behavior, compatibility, security, deployment or licensing.
   - If a project has no key functional or breaking change, keep its section to one bounded sentence.
6. Search GitHub for Agent Memory projects created during the last 120 days. Prioritize unusual star velocity, sustained commit activity, original architecture, papers or reproducible benchmarks. Exclude generic agent frameworks, vector databases and curated lists unless they reveal a concrete memory project.
7. Update the roadmap with every issue. Edit `roadmap.excalidraw` in the existing LSE style and export an interactive `roadmap.svg`.
   - Use 每周资讯 for the reader-facing archive and 资讯 for issue labels. Keep a linked timeline from the first issue through the latest. Update the README report link and roadmap caption. If no material milestone emerged, extend the timeline and issue metadata only.
   - Group changes by the technical problem each solves. The current seven tracks are a starting point. Add, split, merge, rename or retire tracks when evidence across issues or a clear technical turning point warrants it. Explain changes in that week's report with links to the evidence. Label tentative signals as early observations.
   - Preserve historical milestones, their status at the time and their links when reorganizing tracks. Keep each marker linked to the relevant report heading or radar section. Preserve distinct topic links on route titles (记忆检索 → topics/recall/retrieval.md, 记忆使用与控制 → topics/recall/README.md) and implementation links on project labels in both the source and interactive export. Distinguish releases, unverified publication after merge, prereleases, development and proposals. Use diamonds for turning points and dashed arrows for forecasts.
   - Keep the roadmap legend brief. Omit editorial notes about terminology, layout and how the diagram was made.
   - Verify dates and node destinations in both files against the reports. Inspect the rendered labels for overlap and test click-through navigation. Update other README baseline content only for material changes.
8. Build the shared reader with `npm ci --ignore-scripts && npm run build && npm run preview`. Check the latest issue, full roadmap and deep links in `dist/index.html`. Include the generated `topics/recall/preview.html` offline snapshot in the commit. GitHub Pages builds from the same sources on pushes to main.
9. Validate Markdown links and run `python3 -m py_compile scripts/collect.py` plus the repository validation workflow before committing.
10. Commit the report, Excalidraw source, SVG and README together. Push to `main`, verify the remote commit and the Pages deployment at https://mchenr.github.io/mem-news/ (check the latest issue and at least one updated roadmap link), and summarize roadmap changes in the run result. If collection, validation or push fails, preserve the evidence and report the failure.

Evidence rules:

- Prefer official repositories, releases, documentation and papers.
- Treat vendor benchmark claims as claims unless independently reproduced under the same harness.
- Never infer a feature from a commit subject alone when the implementation or linked PR contradicts it.
- Report Stars as a dated snapshot, not as a quality score.
