# Agent Note: A builder on the maintainer's Mac releases Yolo

Status: implemented

English | [中文](2026-12-26-local-release-builder.zh.md)

## Problem

Since GitHub Actions stopped running checks ([agent acceptance](../testing/2026-11-20-agent-acceptance.md)), every step of a release ran by hand on the maintainer's Mac: `npm run check`, both Apple apps archived and uploaded with `clients/apple/archive.sh`, and the GitHub Release. Only a session on that Mac could do them, so a second collaborator with write access could merge and tag but not ship, and TestFlight builds waited for someone to remember them. Building the Apple apps on GitHub's macOS runners would put the signing identity and an App Store Connect key in the cloud and bill macOS minutes at ten times the Linux rate.

## Decision

### What runs

`npm run yolo -- builder install` ([`ops/commands/builder.js`](../../../../ops/commands/builder.js)) sets up a release builder on one of the maintainer's own Macs, the one that already builds the Apple apps and never sleeps. It clones the repository into its own home, `~/Projects/yolo-builder` by default, apart from the dev clone and the live instance's checkout, copies the ignored `clients/apple/Local.xcconfig` there, and runs [`ops/builder/builder.js`](../../../../ops/builder/builder.js) as the LaunchAgent `app.useyolo.builder`. Existing tags count as built at install, and the first pass checks main.

Every 15 seconds it asks origin for main and the release tags with one `git ls-remote`, about a second, and fetches only when they moved. Two lanes then run side by side, each in its own worktree of the clone, so an Apple build never holds up the web:

- **The web lane** (`repo/`), one job at a time, tags first. A new `vX.Y.Z` tag on main must equal the root `package.json` version, then gets `npm run yolo -- release check`, `npm run check` unless the same commit already passed, the live upgrade below, and the GitHub Release with the CHANGELOG section's prose if the tag has none. A tag off main is skipped. A new commit on main gets `npm run check`. A job runs `npm ci` only when `package-lock.json` changed since that worktree's last install, and its clean keeps `node_modules` and the pinned tools.
- **The Apple lane** (`apple/`): both apps archived in Release and uploaded for TestFlight from the newest commit that passed, only when the commits since the last upload touched `clients/apple/`.

### Putting a release live

With live upgrades on (`builder live on`; `builder install --live <path>` names the deploy checkout, `~/Projects/yolo` when it holds an instance), a tag that passed moves the maintainer's instance with that checkout's own [`yolo upgrade`](../../../../ops/commands/upgrade.js): its plan first, then `upgrade --to <tag> --approve`, which backs up D1, migrates, restarts the node, deploys the Worker, and runs `doctor`. A failed upgrade is rolled back at once with `rollback --approve`, which returns the Worker, the checkout, and the node and leaves D1 as it is. The builder stops before the upgrade, and reports it, when the plan says a rollback would have to restore D1 (`"rollback": "restore"`), or when it needs a setting or secret only a person can give; it never restores D1 itself. The maintainer asked for every release to go live without waiting for them.

### Where it reports

On GitHub, where every collaborator sees it without access to the Mac: a commit status per lane on the built commit, `yolo-builder` for the web and `yolo-builder/apple` for the apps, pending, then success or failure, with the release's state (live, rolled back) or the TestFlight build numbers and each step's time; and an issue when a job fails, with the log's last lines. The repository is public, so the issue carries no home path, team id, or key id from `Local.xcconfig`. Main and the Apple lane keep one open issue each, which later failures comment on and the next passing job closes. The whole log stays in the home's `logs/`; `builder status` lists the last jobs with their steps' times, and `builder retry <tag|main> [--apple]` builds one again.

### What it never does

It never builds a pull request, so code from a fork never runs on the Mac; what it runs is what a collaborator with write access pushed to main or tagged. Its statuses gate nothing: a merge waits for no check.

### Signing and the one sign-in

The builder signs with what `archive.sh` already uses. With an App Store Connect API key named in `Local.xcconfig` (its `.p8` in `~/.appstoreconnect/private_keys/`), uploads need no browser sign-in and the job waits until TestFlight's internal testers can install the build. Without one, Xcode's signed-in Apple ID signs and uploads, and the status says only "uploaded". Neither survives a new Apple Program License Agreement, which only the account holder accepts at developer.apple.com, and every upload fails at export until they do.

### Keeping the builder current

The LaunchAgent runs the home's copy of `builder.js`, since jobs check out other commits and may replace the worktrees' `node_modules`. After a main job passes, a changed `ops/builder/builder.js` on main replaces the copy and the loop exits for launchd to start it again. The builder uses only Node's own modules for the same reason.

## Alternatives considered

**A self-hosted GitHub Actions runner on the Mac**, as some maintainers do for private repositories. Collaborators would read logs and rerun jobs on GitHub. But this repository is public, and a pull request from a fork can change a workflow to run on a self-hosted runner; only the "require approval for outside contributors" setting would stand between it and the Mac that holds the signing identity. Polling needs nothing from GitHub to reach the Mac.

**Polling every two minutes, and building the apps inside the release job.** That was the first version: a tag waited up to two minutes to be seen, and its job archived and uploaded both apps, about four minutes, before its GitHub Release, even when nothing under `clients/apple/` changed. A web-only release now reaches the instance in well under two minutes.

**Xcode Cloud or GitHub's macOS runners.** Both build away from the maintainer's machine, which needs the signing identity or a key in the cloud, and Xcode Cloud covers only the Apple apps, not `npm run check` or the GitHub Release. The maintainer asked for the release to stay on their own Mac.

**The Mac mini that serves Plex.** It never sleeps either, but it has no Xcode, 8 GB of memory, and little free disk; the MacBook already builds and signs both apps.

## Consequences

- A collaborator with write access ships by merging the release PR and pushing the tag; the instance runs the release about a minute and a half later, and TestFlight gets the apps a few minutes after, when they changed.
- Every commit on main gets a `yolo-builder` status, so a broken `npm run check` or Apple build shows on GitHub within minutes of the merge.
- When the Mac is off, nothing builds; the next pass picks up every tag it missed and main's newest commit.
- The release notes, the version, and the tag are still an agent's work through [`yolo-release`](../../../skills/yolo-release/SKILL.md); the builder takes over from the pushed tag.
