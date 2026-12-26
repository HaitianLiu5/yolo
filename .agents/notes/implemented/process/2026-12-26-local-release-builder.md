# Agent Note: A builder on the maintainer's Mac releases Yolo

Status: implemented

English | [中文](2026-12-26-local-release-builder.zh.md)

## Problem

Since GitHub Actions stopped running checks ([agent acceptance](../testing/2026-11-20-agent-acceptance.md)), every step of a release ran by hand on the maintainer's Mac: `npm run check`, both Apple apps archived and uploaded with `clients/apple/archive.sh`, and the GitHub Release. Only a session on that Mac could do them, so a second collaborator with write access could merge and tag but not ship, and TestFlight builds waited for someone to remember them. Building the Apple apps on GitHub's macOS runners would put the signing identity and an App Store Connect key in the cloud and bill macOS minutes at ten times the Linux rate.

## Decision

### What runs

`npm run yolo -- builder install` ([`ops/commands/builder.js`](../../../../ops/commands/builder.js)) sets up a release builder on one of the maintainer's own Macs, the one that already builds the Apple apps and never sleeps. It clones the repository into its own home, `~/Projects/yolo-builder` by default, apart from the dev clone and the live instance's checkout, copies the ignored `clients/apple/Local.xcconfig` there, and runs [`ops/builder/builder.js`](../../../../ops/builder/builder.js) as the LaunchAgent `app.useyolo.builder`. Existing tags count as built at install, and the first pass checks main.

Every two minutes it fetches origin and builds what is new, one job at a time, in a clean checkout of the commit after `npm ci`:

- **A new `vX.Y.Z` tag on main:** the tag must equal the root `package.json` version, then `npm run yolo -- release check`, `npm run check`, both Apple apps archived in Release and uploaded for TestFlight, and the GitHub Release with the CHANGELOG section's prose if the tag has none. A tag off main is skipped.
- **A new commit on main:** `npm run check`, and both Apple apps uploaded when the commits since the last upload touched `clients/apple/`. A main commit that a tag job already built is not built again.

### Where it reports

On GitHub, where every collaborator sees it without access to the Mac: a commit status with the context `yolo-builder` on the built commit (pending, then success or failure, with the TestFlight build numbers), and an issue when a job fails, with the log's last lines. The repository is public, so the issue carries no home path, team id, or key id from `Local.xcconfig`. Main keeps one open issue at a time, which later failures comment on and the next passing commit closes. The whole log stays in the home's `logs/`; `builder status` lists the last jobs and `builder retry <tag|main> [--apple]` builds one again.

### What it never does

It never deploys a Worker, restarts a node, or upgrades an instance: a release still reaches the maintainer's instance only by [`yolo-upgrade`](../../../../skills/yolo-upgrade/SKILL.md) with the maintainer's yes. It never builds a pull request, so code from a fork never runs on the Mac; what it runs is what a collaborator with write access pushed to main or tagged. Its statuses gate nothing: merging and releasing still wait for the maintainer, not for a check.

### Signing and the one sign-in

The builder signs with what `archive.sh` already uses. With an App Store Connect API key named in `Local.xcconfig` (its `.p8` in `~/.appstoreconnect/private_keys/`), uploads need no browser sign-in and the job waits until TestFlight's internal testers can install the build. Without one, Xcode's signed-in Apple ID signs and uploads, and the status says only "uploaded". Neither survives a new Apple Program License Agreement, which only the account holder accepts at developer.apple.com, and every upload fails at export until they do.

### Keeping the builder current

The LaunchAgent runs the home's copy of `builder.js`, since each job replaces the clone's `node_modules` and checks out other commits. After a main job passes, a changed `ops/builder/builder.js` on main replaces the copy and the loop exits for launchd to start it again. The builder uses only Node's own modules for the same reason.

## Alternatives considered

**A self-hosted GitHub Actions runner on the Mac**, as some maintainers do for private repositories. Collaborators would read logs and rerun jobs on GitHub. But this repository is public, and a pull request from a fork can change a workflow to run on a self-hosted runner; only the "require approval for outside contributors" setting would stand between it and the Mac that holds the signing identity. Polling needs nothing from GitHub to reach the Mac.

**Xcode Cloud or GitHub's macOS runners.** Both build away from the maintainer's machine, which needs the signing identity or a key in the cloud, and Xcode Cloud covers only the Apple apps, not `npm run check` or the GitHub Release. The maintainer asked for the release to stay on their own Mac.

**The Mac mini that serves Plex.** It never sleeps either, but it has no Xcode, 8 GB of memory, and little free disk; the MacBook already builds and signs both apps.

## Consequences

- A collaborator with write access ships by merging the release PR and pushing the tag; TestFlight and the GitHub Release follow within minutes, and the maintainer upgrades the instance when they choose.
- Every commit on main gets a `yolo-builder` status, so a broken `npm run check` or Apple build shows on GitHub within minutes of the merge.
- When the Mac is off, nothing builds; the next pass picks up every tag it missed and main's newest commit.
