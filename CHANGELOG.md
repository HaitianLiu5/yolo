# Changelog

Each release of Yolo has one section here, newest first. The prose says what changed for an owner; the `yolo-upgrade` block is what `npm run yolo -- upgrade` reads before it asks the owner for approval: the internal protocol, the D1 migrations the release adds, new Worker secrets and node settings, new Cloudflare resources, whether the node restarts, whether a rollback needs the database restored, and the actions only a person can take. The format and the release procedure are in [versions and releases](.agents/notes/implemented/process/2026-10-13-versions-and-releases.md).

## v0.26.1 (2027-01-01)

Recommendations that suit what was watched.

- **"Because you watched …" rows appear.** Plex's listing says only two genres and three people of each title, too few to find what is alike, so the home now reads each title's full record: every genre, and the first twelve people.
- **A series is known as one,** by the start of its titles. The large picture shows one title of a series, and the recommended and genre rows put its others last.
- **The home is steady from day to day.** The daily shuffle had outweighed what was watched.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.26.0 (2027-01-01)

The new home comes to the iPhone, iPad, and Apple TV.

- **On the iPhone and iPad a large picture opens the home:** one title at a time from your own libraries, with its synopsis, rating, and why it is there. Swipe for the next, or press Play or Details.
- **Recently added, Recommended for you, Because you watched …, and your genres** are rows on all three, the Apple TV included, as on the web.
- **The badge on a new card** is right in Chinese.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.25.0 (2027-01-01)

Movies and TV shows put what is new and not watched yet first, the same on every screen.

- **One order across libraries.** Movies and TV Shows mixed nothing: each library followed the one before it, so a show added yesterday to the second library came after everything in the first. All libraries of a kind are now one list, newest first, on the web, in the car, and in the Apple apps, and on the See all pages.
- **A show is as new as its newest episode,** so one that gets an episode comes forward.
- **What you have watched goes to the end.** A show watched to its end comes back to the front when it gets another episode.
- **A show is marked watched only when all of its episodes are.** The Apple apps marked a Plex show after one episode. Shows in folders now count the episodes watched in Yolo.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.24.1 (2027-01-01)

A screen in Chinese shows Chinese, and in Simplified characters.

- **A show's details are in one language.** Its title and synopsis no longer stay in English above a second synopsis in Chinese. The large picture on the home reads the same way. English shows only where no database has Chinese.
- **Traditional Chinese is shown in Simplified**: titles, synopses, genres, and names, everywhere, for what is already in the library and history too. A film takes its mainland title where a database has one.
- **The details button on a poster is smaller** under a mouse, and so are the other buttons there.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.24.0 (2027-01-01)

A home with something to watch on it, on the web and in the car.

- **A large picture opens the home:** one title at a time from your own libraries, with its synopsis, rating, and why it is there, and Play and Details beside it. Play on a show starts its first episode you have not watched.
- **Recommended for you, Because you watched …, and your genres** are new rows, chosen on your own machine from what each profile watched in Yolo. No model is asked, and nothing about it leaves your instance.
- **Recently added** shows what just came into your libraries.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.23.0 (2027-01-01)

Every movie and every show on a page of its own, on the web and in the car.

- **See all** beside Movies and TV Shows opens all of them as a grid of posters, ordered by date added, title, year, unwatched, or at random. Press an order again to turn it around. Chinese titles sort by pinyin.
- **Back from a show or the player returns to that page**, where it was scrolled, when it was opened from there.
- **The Apple apps are tidier:** captions and labels that repeated what the screen already shows are gone.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.22.0 (2026-12-26)

Far from home, video takes the faster of Tailscale and the relay.

- **A slow Tailscale connection gives way to a faster relay.** When Tailscale carries less than 720p needs, a screen also times the relay through Cloudflare and plays through it while it is clearly faster, at up to 720p. Streams return to Tailscale once it is no slower. A relay turned off stays off.
- **The quality menu and Settings say so** when the relay plays because it is faster.
- **The Apple apps measure a slow connection too**, so a video there starts at what it carries.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.21.1 (2026-12-26)

The quality you choose stays chosen, and Tailscale is used as soon as it answers.

- **A chosen quality is kept on each screen**, for every video, after a reload or a relaunch, on the web, in the car, and in the Apple apps. Choose it once more after this upgrade.
- **The quality menu says what plays.** Auto and Highest show the picture's size, such as 720p or 4K, and when it is less than you asked for, a line says why.
- **Away from home over Tailscale**, a browser no longer plays through the relay for up to a minute after you allow local network access. The path row in Settings needs no Check for it.
- **On a connection too slow for the chosen quality**, a video plays at what the connection carries instead of stalling, returns toward your choice as it improves, and the menu says so.
- **Far from home**, the connection is measured for longer, so Auto no longer starts at the lowest picture on a fast one.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.21.0 (2026-12-26)

What an item is, before it plays, on every screen.

- **A detail page on Apple TV.** A card opens its picture, description, ratings, cast, and episodes, with Play or Resume. Continue Watching, games, and the rows Yolo fills still play at a press, and a long press opens the page.
- **Details on the web without playing.** A card's info button opens the same details the player's About shows, now with ratings and Play or Resume. It shows under a mouse, after a long press, and for a show beside its title.
- **Cards say the same everywhere:** a web video's site, runtime, and when it last played, and how much of a show was watched.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.20.0 (2026-12-26)

Titles follow the language each screen shows, everywhere it shows them.

- **Home, Continue Watching, search, episodes, the queue, and the player** show a film's or an episode's title in the screen's language, and the library's own where there is none. Yolo still keeps the library's title, so two screens can read the same item in two languages, and agents read it as before.
- **A title that has not been looked up yet** shows as the library has it, and in the screen's language the next time the list opens.
- **An upgrade asks doctor again before it fails.** A new Worker can take some seconds to reach every Cloudflare location, which rolled back the first upgrade to v0.18.5.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.19.0 (2026-12-26)

Films start at the best picture the screen can show, where the connection carries it.

- **Over Tailscale, from the first frame.** A screen now measures the connection before it plays, instead of starting at 720p and rising. On a fast one, a 4K film from Plex starts at 1440p or 4K, as the screen is.
- **The original where it fits.** When a screen can play a Plex item's own video and the path carries its bitrate, Plex sends it untouched, through the relay too. A 1080p episode at 4 Mbps no longer turns into 720p.
- **4K in HEVC** for browsers and Apple devices that decode it. Other 4K screens get 1440p of some films, where Plex made only 1080p. HDR films are still shown in SDR.
- **Without history**, a screen away from home starts at 4.8 Mbps instead of 4, except in a car. A slow connection may stall once before it steps down.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.5 (2026-12-26)

The details page reads in the language each screen shows, whatever language the library is in.

- **Titles, synopses, genres, and people's names** come in the screen's language when a database has them in it, and stay as the library has them when none does. A Chinese phone and an English car can open the same film.
- **Screens name their language** on each request; nothing keeps it. Agents, and screens on an older page or app, read details as before. Titles in lists and in the player are still the library's.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.4 (2026-12-26)

Works Yolo looked up before v0.18.3 gain their cast photos the next time their details open, not within a week.

- **Kept lookups have a format.** A release that needs more from a database looks a work up again when it is next asked for, and shows what it had until then, or while the database is away. A matched video also keeps its work's title when its lookup lapses.
- **The Apple apps name quality by its picture**, and hide an empty Up Next.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.3 (2026-12-26)

The details page says who is in it, with their photos, in the screen's own language.

- **Cast photos on the iPhone and iPad**, which drew only initials. The web player draws initials where there is no photo, instead of a film icon.
- **More of a library's cast has a photo.** A library that names people in English now finds the photos a database keeps under their Chinese names. An item looked up before the upgrade gains them within a week, as its cached lookup is renewed.
- **Genres and jobs in Chinese** on a screen that shows Chinese, whoever named them in English, and an anime's genres no longer list years, countries, and people.
- **A Plex audio track without a language** shows what is known of it, such as "AAC Stereo", not "Unknown (AAC Stereo)".
- **On the iPhone and iPad** a web video's channel has its own line instead of a place in the cast, and the databases' notices show, as on the web.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.2 (2026-12-26)

Adaptive quality follows one set of rules on the web and in the Apple apps, and code that several places had copied now lives once.

- **One adaptive quality on every screen.** The Apple apps now remember a lower quality only after it has played 90 seconds without a stall, as the web player does, and both wait two minutes after a step down before keeping a step up, and longer when the quality swings between two rungs. A quality an Apple app asks for applies to that stream alone, except one the owner chose. Raising quality while playing is as quick as in v0.18.0.
- **TMDB** sends Yolo's user agent, reports a refused key on a 403 too, and builds its 30-day cache afresh once.
- **AI subtitle tracks** end with one newline instead of a blank line.
- **For developers:** shared helpers moved into `@useyolo/plugin-api` (a new `@useyolo/plugin-api/node` entry) and `@useyolo/core`, and `npm run check` now fails on a function copied whole into another file, an undocumented environment variable, an import past a package's layer, browser storage outside the player's `stored.js`, or Apple quality numbers that differ from the player's.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.1 (2026-12-26)

Plex starts at 720p over Tailscale and away from home, and rises from there, as v0.18.0 meant it to.

- **Plex plays 720p at 4 Mbps.** With Plex's bitrate left at its default of 4.8 Mbps, the 4 Mbps start and the 720p choice in the quality menu gave 480p, and the quality then never rose while playing.
- **One Continue Watching row in the Apple apps too**, which names the screen an item plays on. Their player puts quality, speed, audio, and danmaku in one menu, with quality for the first time on the Apple TV, and the iPhone and iPad player's volume slider goes: the volume buttons do that.
- **Continue Watching starts at what was watched last.** When other screens' items were drawn before the history arrived, the row opened scrolled past the newest ones.
- **Upgrade order** is the usual one. There is no migration, and the protocols are unchanged. **Rollback** is the code alone.
- **The release builder can put a tag live** on the maintainer's own instance (`npm run yolo -- builder live on`).

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.18.0 (2026-12-26)

Yolo plays over Tailscale at the quality the connection carries, the web player has one menu with a quality choice, and the Apple apps show skeletons while they wait.

### For the owner

- **Direct play over Tailscale.** While Tailscale runs on the node's machine, a computer or phone on the same tailnet plays from it directly instead of through Cloudflare, with nothing to set up on an instance with a media DNS zone. Chrome asks for the local network permission first.
- **Sharper sooner.** Away from home, screens other than cars start at 4 Mbps, and a stream far below what the connection carries is replaced while it plays, not at the next item. Cars keep their start and their buffer.
- **Choose the quality in the web player.** One gear menu holds quality, speed, audio, danmaku, details, and share; the bottom row keeps subtitles, the gear, and full screen, and the settings sheet opens short.
- **One Continue Watching row on the web**, by when each item was watched, on whatever screen it was. A Plex item keeps its library's title once it plays, and the loading picture fills the screen.
- **Skeletons in the Apple apps** where they wait: at launch, on Home, on a show's page, and in search. A failed seek recovers.
- **Plex without burned-in subtitles.** `PLEX_BURN_SUBTITLES=0`, or Settings › Plugins, skips subtitles that must be drawn into the picture.

### For the operator

- **A local release builder** for the maintainer's Mac (`npm run yolo -- builder`) checks main, and builds and publishes each release tag ([local release builder](.agents/notes/implemented/process/2026-12-26-local-release-builder.md)). An instance does not need it.
- **Upgrade order** is the usual one: back up D1, run `npm ci`, restart the node, deploy the Worker, then run `doctor`. There is no migration. Where Tailscale runs on the node, the Worker names and certifies it within a few minutes; `TAILNET_PORT=0` turns that off. **The internal protocol stays 1**, and the client protocol stays 2. yt-dlp is now 2026.12.12 and Deno 2.9.10. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [
    { "name": "TAILNET_PORT", "required": false, "how": "Only to turn Tailscale direct play off (0) or move it from port 9445" },
    { "name": "TAILNET_MAX_VIDEO_KBPS", "required": false, "how": "Only to change the video bitrate ceiling over Tailscale (default 20000)" },
    { "name": "PLEX_BURN_SUBTITLES", "required": false, "how": "Only to skip Plex subtitles that must be burned into the picture: 0" }
  ],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": ["On each computer that uses Tailscale: open Settings on the Yolo page, press Check beside Home network, and allow the browser's local network permission"]
}
```

## v0.17.0 (2026-11-20)

The iPhone and iPad keep videos to watch offline, both Apple apps show what is on and what is new, and Tencent Sports signs in again.

### For the owner

- **Keep a video on the iPhone or iPad and watch it without a network.** Download beside Play copies the stream Yolo serves, with its subtitles, whatever its source, and the Downloads tab plays the copies. A copy changes no session, history, or progress.
- **Live now, New for you, and Replays on the Apple TV and iOS home**, as the web player's home has them; a long press says Not Interested or Stop Following.
- **Choose another episode from a video's own page** on the iPhone and iPad, to play or download it; a cast member's name no longer shows twice.
- **"Continue from another screen" keeps its title on the Apple apps**, with "Continued on …" on a line under it when another screen took this one's session, as the web player shows it.
- **Tencent Sports signs in again.** Its WeChat sign-in renamed its cookies, and `npm run yolo -- accounts login` failed right after the scan.
- **The player's details sheet** keeps its text under its picture, search results fill their grid, and an agent's shelf hides the row under it.

### For the operator

- **Changes are accepted by walking them, not by tests.** The unit, integration, and scripted end-to-end tests are gone; `npm run check` runs the documentation gates, the build, and rule checks in seconds, and `npm run stack` starts a whole local Yolo to walk a change on every screen ([agent acceptance](.agents/notes/implemented/testing/2026-11-20-agent-acceptance.md)). Nothing an instance runs changed because of it.
- **Upgrade order** is the usual one: back up D1, run `npm ci`, restart the node (for the Tencent sign-in), deploy the Worker, then run `doctor`. There is no migration. **The internal protocol stays 1**, and the client protocol stays 2. The yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.16.0 (2026-11-11)

Cards an agent places on a screen can be moved, and a picture on one shows.

### For the owner

- **Drag an agent's note or picture to where you want it.** A card on the player follows a finger or the mouse and lands at the nearest edge or corner, and stays there after a reload and on every screen it is on. The agent that placed it hears that it moved. The middle of the picture stays clear, and cards placed before this stay where they were.
- **A picture on a card shows, whole.** A card's picture was a broken image, since it loaded without the screen's credential, and it was cropped. It now loads as covers do and is never cropped, so a sign-in QR code can be scanned from the car.
- **A web address in a note opens with a tap**, and a long one wraps instead of running off the card.

### For the operator

- **Upgrade order** is the usual one: back up D1, run `npm ci`, restart the node, deploy the Worker, then run `doctor`. There is no migration. **The internal protocol stays 1**, and the client protocol stays 2: the new `PATCH /v1/canvas/objects/{id}` is only used by this release's player. The yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.15.0 (2026-11-10)

Tablets as their own kind of screen, Bilibili from more of its own mirrors, and fewer plays that fail or play the wrong thing.

### For the owner

- **Tablets are their own device type.** The iPad app pairs as a tablet, Safari on an iPad says "Safari on iPad" instead of a Mac, and an Android device that is not a phone is a tablet. The approval page offers six types. On the iPad, the detail page's picture stops at half the screen and subtitles end at the picture's bottom edge.
- **Hold the picture on the iPhone and iPad for 2× speed**, as in the web player. The chosen speed comes back when the finger lifts.
- **The Apple apps play what you pressed.** A pasted link or a tap could play something the screen played earlier, when that stream's answer came first. The app now waits for the press's own stream.
- **Back leaves a loading screen for home.** A car that woke into its last item showed its loading screen with nothing behind it, so Back left Yolo. Back now goes home, and the item waits in the now-playing bar.
- **Bilibili plays from more of its own mirrors and points of presence, never from its peer-to-peer hosts.** Nine measured hosts are probed instead of three, and a peer host or a redirect to one is only a last resort.
- **A YouTube video no longer fails its first plays.** YouTube refuses a new stream address for about two seconds; the node now waits for it instead of failing the play.
- **Each subtitle language is offered once.** A video's own machine translation in the AI translation's language no longer shows beside it.
- The Apple TV and iPhone and iPad apps build in Release again, so this version can reach TestFlight. The Apple app changes need a new build of the app from TestFlight.

### For the operator

- **Upgrade order** is the usual one: back up D1, run `npm ci`, apply migration `0019_device_kind_tablet`, restart the node, deploy the Worker, then run `doctor`. The migration rebuilds `devices` to allow the new type, as `0005` did; the previous release's code runs on it. **The internal protocol stays 1**, and the client protocol stays 2. The yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.

### For contributors

- Before tagging, a release archives both Apple apps in Release (`clients/apple/archive.sh … --no-upload`), and a change under `clients/apple/` builds both schemes in Release. With an App Store Connect API key in `Local.xcconfig`, `archive.sh` uploads with it and waits until TestFlight has processed the build.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0019_device_kind_tablet"],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.14.0 (2026-11-07)

A home that fills itself from what the owner watches, games as their own library, and Yolo in English and Simplified Chinese everywhere.

### For the owner

- **The home fills itself.** With no agent, sign-in, or model, Yolo reads what you watched and adds rows of what is live and what is new: "Live now" for streams on the channels you watch, and "For you" for their new videos, each naming where it is from. A channel is followed once you watched half of one of its videos, more than 30 minutes, or two of them. Long-press a card for "Not interested" or "Unfollow". The rows refresh while the home is open, every minute while something is live.
- **Games have a library of their own.** The new Tencent Sports plugin shows NBA games as one row: live games first, then the newest finished, then the coming ones. A tap plays the preferred version (the English channel while live, the English full game after), and the other versions are a long-press away. A card shows two team logos, the score only while live, and one game is one entry in Continue Watching whichever version you played. The plugin is off by default: turn it on in Settings › Plugins, or with `npm run yolo -- plugins on tencent-sports`.
- **One language for the whole account.** Settings has a language for the account, which every screen on Automatic follows unless it chose its own. The sign-in, pairing, consent, and account pages now show English or Simplified Chinese too, from the player's choice, then the account's, then the browser's.
- **The Apple TV and iPhone and iPad apps in English and Simplified Chinese**, with Automatic, English, and 简体中文 in Settings, and the account's language when on Automatic. **They also show the moment's picture while you scrub.** Both need a new build of the app from TestFlight.
- **Ask says when an agent lost its sign-in.** A screen names the agent and what to run on the node's machine, and a button asks another agent that can answer. A screen on Automatic moves to another agent by itself.
- **The car no longer stays at its lowest quality.** A step down's rate was kept as the start rate as soon as it was asked for, and nothing on live games or replays raised it again. It is kept now only after 90 seconds of play without a stall, and any stream can raise it. A rate already stuck low climbs back one rung every 90 seconds of play.
- **Quieter screens.** The plugin list is grouped, and secondary labels and descriptions are gone from every screen.

### For the operator

- **Upgrade order** is the usual one: back up D1, run `npm ci`, apply migrations `0017_language_settings` and `0018_feed`, restart the node, deploy the Worker, then run `doctor`. Both migrations only add tables the previous release never reads. **The internal protocol stays 1**: the node gains `/internal/v1/feed/*`, and a control plane on an older node shows no feed rows. The yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.
- **`CLAUDE_CODE_OAUTH_TOKEN`** is a new optional `.env` setting for the Claude Code agent: a token from `claude setup-token` that lasts a year, for a node no one signs in on again.
- The privacy policy names the `yolo-language` cookie the player sets for the owner's pages.

### For contributors

- GitHub Actions runs no checks any more: whoever merges runs `npm run check`, and for an Apple change `swift test` and both `xcodebuild` builds. A flaky agent test that read a pid before the CLI had started is fixed.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0017_language_settings", "0018_feed"],
  "secrets": [],
  "settings": [
    { "name": "CLAUDE_CODE_OAUTH_TOKEN", "required": false, "how": "Only for Ask with the Claude Code agent on a node whose saved login could expire while no one is home: the owner runs claude setup-token on the node's machine, puts the token it prints in .env, and the node is restarted with npm run yolo -- service restart node." }
  ],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.13.2 (2026-11-04)

A fix for live games that stop for good in the car and other browsers that use the canvas player.

### For the owner

- **A live game no longer stays stuck on its loading spinner.** A short stall at the newest part of a live stream could leave the canvas player waiting forever: it wanted more video before going on, but had stopped asking for any. It now keeps reading the stream and plays on. If nothing arrives for 20 seconds, it asks Yolo for a new stream. This reaches a screen when it reloads the player. It was tested in desktop Chrome with the car's browser profile, not yet in a car.

### For the operator

- **Upgrade order** is the usual one, with no migrations: back up D1, run `npm ci`, restart the node, deploy the Worker, then run `doctor`. **The internal protocol stays 1**, and the yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.13.1 (2026-11-04)

Fixes for video that keeps stopping on Apple devices.

### For the owner

- **Live games no longer freeze when their address renews.** Each time the node renewed a live stream's signed address, every segment reached the device at a new URL, and Apple's player stalled and jumped back 6 to 10 seconds. A segment now keeps its URL across a renewal, and a segment the site refuses makes the node read its playlist again before it retries. This reaches every player through the node, with no new app build.
- **The Apple TV and iPhone and iPad apps no longer freeze when quality rises.** A step up in quality rebuilt the whole stream, and the picture stopped for a second or two each time. A step up now waits for the next stream; a step down still rebuilds at once. These fixes need a new build of the app from TestFlight.
- **The Apple apps no longer restart a failing relay stream over and over.** A stream with no media origin now counts as the relay's, so a failure there shows the error.

### For the operator

- **Upgrade order** is the usual one, with no migrations: back up D1, run `npm ci`, restart the node, deploy the Worker, then run `doctor`. **The internal protocol stays 1**, and the yt-dlp and Deno pins are unchanged, already the newest. **Rollback** is the code alone.

### For contributors

- CI cancels a pull request's superseded runs, caches `node_modules`, moves documentation checks to their own workflow, and runs the Apple jobs side by side.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.13.0 (2026-11-02)

**Every screen plays on its own.** The family watches the living room TV while you watch on your phone, and neither one's play stops the other's. A tap plays on the screen you tapped, and **"Continue from another screen"** at the top of every home takes over another screen's item in one tap, at its position, with its subtitles, what plays next, and its queue; the other screen pauses. **Profiles** say who is watching: a TV set to Family writes Family's history and shows Family's Continue Watching, never yours.

A new home asks **"Where do you usually watch?"**, and **every plugin is your choice**, turned on from any screen without restarting the node. A new instance loads only web link playback, which is built in; Plex, agents, metadata, AI subtitles, and the rest load once you choose them, in the guide, in **Settings › Plugins**, with `npm run yolo -- plugins on`, or through an agent you approve with your passkey. Existing instances keep the plugins they run and never see the guide. The upgrade applies two migrations and restarts the node; screens play again with a tap after it.

### For the owner

- **Sessions per screen.** Each screen keeps its own item, position, previous and next, what plays next, and queue. The now-playing bar on home controls one screen's session at a time; its sheet lists every screen that plays, with Continue here, Move to, and Stop. Moving to a screen where someone else is watching asks first.
- **Continue from another screen.** The first row of home lists up to three other screens' items, a parked car's included, newest first; one tap continues it here as fast as a history item. The screen it came from pauses and says "Continued on …", with a tap to take it back.
- **Profiles.** The approval page asks who watches on a TV (Me, Family, or another profile). Settings › Your Yolo › Who watches adds, renames, and removes profiles, and a screen's editor sets who watches there. Your own history stays yours; Watch Later and other playlists are shared.
- **Agents.** A request without a screen goes to the screen that asked, else to the one screen of yours that is playing; with two in use, the agent asks which one. A pause from your agent never stops the family's film. `get_status` lists every screen's session, `transfer` continues one screen's session on another, and `history` takes a profile.
- **The Apple TV app** plays its own session beside the others: Home starts with "Continue from another screen", and Move to in the transport bar sends what plays to another screen, asking first when someone else is watching there. A build from an earlier release keeps playing on its own screen and pauses when another screen continues its item, but cannot continue other screens' items.
- **An iPhone and iPad app** (`clients/apple/iOS/`, built from the repository and installed through TestFlight, not on the App Store) pairs by Bonjour or your server's address, approved with your passkey on the phone itself, and plays your library and history in its own player with AirPlay, picture in picture, sound when locked, the lock screen, subtitles, audio tracks, quality, and danmaku. It has the same Continue from another screen and Move to as the Apple TV.
- **The cold start.** A paired screen whose home was never set up asks where you usually watch: your folders, Plex, sites as their plugins land, and "Just ask my agent". Choosing turns the place's plugins on, with the ones it brings along (Plex brings names and posters, each with a box to leave it off), then asks for what it needs, such as Plex's address and token. A phone or computer signs in with your passkey right there; the car and a TV show a QR code for your phone and follow along. **Skip for now** is remembered for every screen, and a quiet **Add where you watch** at the end of the home brings the guide back.
- **Settings › Plugins** lists agents' requests waiting for you, the places you watch, web links (always on), and every plugin with its switch, what it sends and to whom, and its options. A key or token is shown only as set.
- **Agents ask, you approve.** `list_plugins` shows the catalog. `change_plugin` turns a plugin off at once, but turning one on, or changing its options, gives the agent a link and a short code; nothing changes until you allow it with your passkey, on any device or in Settings, within 10 minutes.
- **No restart.** A plugin turned on loads in place; one turned off stops taking new streams at once and finishes the ones playing. The few that cannot load in place (the fixed proxy) wait for the node to restart itself once nothing plays.
- **Sound at its own speed in the car.** Tencent Video's sports replays, whose sound is HE-AAC, played in the car at half speed and an octave down, with the picture as it should be. The car now plays such sound at the rate it decodes to.
- **Your own files without Plex.** The folder source (in the catalog, the Folders place in the guide) lists the movies and shows under folders you name on the node's machine, a disk or a mounted NAS share, reads episodes from their names and folders, and plays them with the subtitle files beside them. Set the folders in Settings › Plugins or with `FOLDER_ROOTS`; the node plays a file only from inside them.
- **The agent's choices, notes, and pictures on a TV.** The Apple TV app draws them as a spotlight over Home or a shelf over the picture, with the Siri Remote's focus on them and Menu to dismiss. In the web player on a screen paired as a TV, the remote's arrows move among the choices, OK picks, and Back closes them.
- **Every failure leaves a way on.** A message that covers the screen carries Try again, and Home when it was not the home that failed; a failure that leaves playback going is a line that goes by itself. With the node offline, home says so and what still works. The Movies and Shows rows hold every library of their kind and load more as you reach their end.
- **A new icon:** yolo written in one line of light, on the Apple TV app, the player, and the website.
- The player's Tesla and browser layouts are now called **car mode** and **web mode**, since a profile is who is watching.
- A home with more than about 49 shows and seasons no longer fails to read their watched counts.
- The privacy policy names the profiles' names, history, and track choices, and the screen that played each item; the setup answer and agents' plugin requests your server keeps; and the plugin settings your node keeps.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, run `npm ci`, apply migrations `0015_screen_sessions` and `0016_home_setup`, restart the node, deploy the Worker, then run `doctor`. `0016_home_setup` marks every existing owner's home as set up.
- **Your plugins stay as they are.** `npm run yolo -- migrate` (which an upgrade runs) gives a node with no `yolo.config.json` that ran an earlier release one with the old default list, and marks an existing config's `source-ytdlp` entry `"builtIn": true`. A node that `npm run yolo -- service` runs restarts itself for a plugin that needs it: a newly installed service sets `YOLO_SERVICE`, and one installed before is recognized by its default launchd label or by systemd.
- **The node writes the plugin config** (`YOLO_CONFIG`, else `yolo.config.json`) when a screen changes a plugin, atomically and only the entry changed, and refuses when the file was edited by hand since it was read. Secret options go to `.yolo/plugin-options/` (mode 600). `npm run yolo -- plugins list | on | off | migrate` does the same from the terminal.
- **The client protocol is 2**, and the Hub still serves 1 for this release, so Apple TV builds of protocol 1 keep working. The next release drops protocol 1. **The internal protocol stays 1**: the node's `startTimes` on `/internal/v1/warm` and `others` on `/internal/v1/agent` are additive, and so is `/internal/v1/plugins`. `/v1/setup`, `/v1/owner/plugins`, `/v1/owner/places/:id`, `/v1/owner/approvals`, `/auth/approvals/:id`, and `/approve/:id` are new; a node of the release before answers 404 for the plugins, which screens show as no guide.
- **The Transocks proxy provider** (`proxy-transocks`, in the catalog, not loaded by default) signs in to a Transocks account, keeps its China lines, hands out the fastest one that tunnels, and renews or replaces it on its own, for `"proxies": { "cn": { "provider": "transocks" } }`. It takes the account in Settings › Plugins or `TRANSOCKS_ACCOUNT`, `TRANSOCKS_PASSWORD`, and `TRANSOCKS_COUNTRY_CODE`. The egress layer now tells a provider when its proxy failed.
- On its first start the Hub moves the one playing state of the release before to the screen that played it, with its queue.
- **Rollback** is the code alone: 0.12.0 runs on the migrated database. It shows nothing playing until a screen plays, reads every screen's queue as one queue, and does not see other profiles' history, which waits in `profile_history`; it ignores `home_setup` and `plugin_requests`.

### For contributors

- `HubCore` keeps `state:`, `walk:`, and `run:` per screen; `resolveScreen()` is the one default rule, and `transfer()` the takeover. Errors `screen_busy`, `device_ambiguous`, and `nothing_playing` are new.
- `store/profiles.js` keeps profiles; `profileScope()` in `store/rows.js` picks the owner's tables or the profile tables; the queue store takes a screen.
- `clients/apple/` speaks client protocol 2 through YoloKit's `Sessions.swift`; the app layer both Apple apps compile is in `clients/apple/Shared/`, and the conformance kit has protocol-2 scenarios (other screens' sessions, Continue here, a session continued elsewhere, Move to with `screen_busy`), which both apps pass in the Simulator.
- The screen-sessions note is implemented, and the Hub, `/v1`, MCP, D1, client protocol, Yolo Web, progress, up-next, and agent notes describe sessions per screen.
- Plugin manifests carry `title`, `summary`, `kinds`, `place`, `connect`, `options`, `privacy`, `hosts`, and `reload`; `plugins/official.json` gains `catalog` and `with`. `service/node/src/plugin-manager.js` owns the catalog and changes, `plugins.js`'s `apply()` applies them in place, and `changePluginConfig()` in `@useyolo/plugin-api/host` writes the config.
- Still to come from the cold start proposal: account plugins and their connect step (site sign-ins on the node), Tencent Sports as its own plugin, the phone hand-off link bound to a screen, the realtime approval banner, and plugins an agent builds.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0015_screen_sessions", "0016_home_setup"],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.12.0 (2026-10-31)

Tencent Sports games **play live**, and Yolo **signs in to Tencent itself**. A game page that is being played plays its live channel, the English commentary first, and a paid game plays with a sign-in Yolo keeps and renews on its own; `npm run yolo -- accounts login tencent` signs it in with a WeChat QR code in the terminal. Full replays play with the same sign-in, not a 94-second preview. The upgrade restarts the node; it needs nothing else from you.

### For the owner

- **Live games.** A Tencent Sports game page plays its live channel while the game is on, in English commentary when it has one, at the screen's height. A page whose `vid` names a replay plays that replay; a game not started yet says so. When the game ends, its replays play as before.
- **Yolo's own Tencent sign-in.** `npm run yolo -- accounts login tencent` shows a WeChat QR code; once you scan and confirm it on your phone, Yolo keeps the sign-in in the node's plugin state and renews its Tencent Video session before it ends. `accounts status` shows it and `accounts logout tencent` removes it, also from a running node. Without one, a WeChat sign-in already in `YTDLP_COOKIES_FILE` starts it. A paid game without a sign-in says how to sign in.
- **Tencent Video pages** get 45 seconds to resolve, not 30, since they come through the egress proxy; a run that times out says so.
- The live games and the sign-in live in `source-ytdlp` for now; how the plugin system splits them into a plugin the owner chooses is still to be decided.
- The privacy policy names the video site sign-in Yolo keeps on the node.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, run `npm ci`, restart the node, deploy the Worker, then run `doctor`. No migrations.
- **Pinned tools** stay yt-dlp 2026.10.26 and Deno v2.9.8, the latest releases.
- **The internal protocol stays 1**, and so does the client protocol. A live game is an `hls` Input with `isLive`, which the node already plays.
- **Rollback** is the code alone. The 0.11.0 node ignores the sign-in in its plugin state and plays Tencent with the cookies file again.

### For contributors

- `plugins/source-ytdlp/src/tencent-live.js` asks Tencent's live API (with yt-dlp's cKey), `tencent-account.js` keeps the sign-in, and `setup.js` is the plugin's `accounts` setup entry; `ops/commands/accounts.js` runs it, drawing the QR code with `uqr`.
- The Tencent Sports note covers live games and signing in.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": [
    "Only for paid Tencent Sports games and full replays: the owner runs npm run yolo -- accounts login tencent on the node's machine and scans the QR code with WeChat on their phone. A WeChat sign-in already in YTDLP_COOKIES_FILE is picked up without this."
  ]
}
```

## v0.11.0 (2026-10-28)

Yolo goes on by itself and reaches more screens. When the queue runs out, the **next episode plays**, a card names it in an item's last seconds, and an item that stops at its end lists what would have played next. **Continue Watching** on every screen keeps one card per show, and library listings show what you watched in Yolo. Each screen chooses **English or Simplified Chinese**, Ask can use **Codex** as well as Claude Code, and a spoken request goes when you tap, never on a pause. The player opens on **Samsung TVs** and follows the remote. **Metadata plugins** give every item a poster, a synopsis, and its cast, and say which episode a web upload is; an agent can **offer choices** on the screen you asked from; and voice input hears **the languages you speak**. The node can send the hosts you list **through a proxy**, plays Bilibili season pages and Tencent Sports replays, and pins its own yt-dlp and Deno. The upgrade applies three migrations and restarts the node; it needs nothing else from you.

### For the owner

- **What plays next.** When the queue is empty, Yolo plays on through the run the item is in: a show's next episode, a Bilibili video's next part, a playlist's next video, or a Bilibili season's next episode. In an item's last seconds a card names what is next. An item that stops at its end, because you watched it through, dims and lists what next would have played, each card playing here, with Play again. A press that plays something else answers at once with that item's picture and title.
- **Continue Watching, one card per show.** History on the player, the Samsung TV, and the Apple TV shows a show once, at its newest episode; once that episode is finished, the card plays the next one. Removing the card removes the whole show from history. The `history` tool still lists every item. Library listings count the episodes of a show or season you watched in Yolo.
- **Language.** Settings › This screen › Language offers Automatic, English, and 简体中文; a voice request is transcribed with that language as its hint.
- **Ask.** Codex (`plugins/agent-codex`, loaded by default) answers as Claude Code does; each screen chooses its agent in Settings. A request tells the agent what plays now, and when several things fit, the agent names a few and asks. Spoken words show as they are said; a second tap, Send, or letting go of the held microphone sends them, and a pause only stops listening. The microphone is also beside Back on a show's page and beside the title over the player.
- **Posters, synopses, and cast for every item.** Metadata plugins, loaded by default, say which work an item is and describe it: your own files' tags, Wikidata and Wikipedia, Bangumi, and TVmaze need no key, and TMDB adds more with a key of your own (`TMDB_API_KEY`). A language model on your own subscription reads a web upload's title to name the show and episode; `model-subscriptions` borrows the sign-in of the Codex or Claude Code already on the node, and `npm run yolo -- models` shows it. The player shows the details in a sheet, and you correct a wrong match with the `match_item` and `search_metadata` tools.
- **Agents offer on the screen.** When several things fit, an agent puts them on the screen you asked from, as a spotlight over home or a shelf over the picture, and a pick plays or queues at once. It can also leave a note or a picture in a corner. The Apple TV and Samsung TV do not show these yet, and the agent asks in words there.
- **Voice languages.** Settings › Your Yolo › Voice languages lists the languages you speak, first first, for every screen. Voice input hears only those, so Chinese comes back in simplified characters and noise no longer comes back as another language.
- **Samsung TVs.** `clients/tizen/` is a Tizen web app that opens your instance's player; the arrows move focus, Back goes back, and the player is built to run on engines as old as Chromium 85. It pairs as a TV. It is built and signed from the repository (proposed, being built).
- **Egress proxies** (optional). yolo.config.json's `egress` section sends only the hosts its rules list through a named proxy, every other host direct. Proxy providers are plugins; `plugins/proxy-url`, not loaded by default, reads a fixed proxy from an environment variable. Bilibili through such a proxy plays from its upos hosts, which answer from anywhere.
- **More of the web.** A Bilibili season page plays its first episode and names episodes by show and number; a Tencent Sports game page plays its replay, the English commentary first, in H.264 for the car.
- **useyolo.app** has a home page that plays four requests on four screens, and black-and-white privacy and support pages.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, apply `0012_history_parents`, `0013_item_matches`, and `0014_voice_settings`, run `npm ci` (which installs the pinned yt-dlp and Deno), restart the node, deploy the Worker, then run `doctor`.
- **Pinned tools.** `tools.json` pins yt-dlp 2026.10.26 and Deno v2.9.8. `npm install` downloads them into a cache shared by every checkout and links them in `.tools/bin`, which the node puts first on its PATH. `YOLO_TOOLS=skip` skips the step and `YOLO_TOOLS_CACHE` moves the cache; both are read from the environment of `npm install`.
- **The internal protocol stays 1.** `/internal/v1` gains `/sequence`, `/metadata/search`, a stream's `parents`, the health's `egress`, and metadata in the library's and an item's answers, and changes nothing. A 0.11.0 node serves a 0.10.0 Worker. A 0.10.0 node behind a 0.11.0 Worker plays as before, with nothing played next from a run, a finished episode's card not moving on, and no metadata or voice languages, until it restarts. The client protocol stays 1.
- **Migrations.** `0013_item_matches` keeps your corrections of metadata matches and `0014_voice_settings` your voice languages, two new tables the previous release never reads. `0012_history_parents` adds `history.show_key` and `history.season_key` and their indexes. 0.10.0's code reads `SELECT *`, never names them, and leaves them as they are. Entries recorded before the upgrade have no show until they play again or a listing names them.
- **New optional node settings**: the Codex agent's `CODEX_COMMAND`, `CODEX_YOLO_SERVER`, and `CODEX_MODEL`; metadata's `TMDB_API_KEY`, `YOLO_METADATA_LANGUAGE`, and `FFPROBE_PATH`; the models' `MODEL_CALLS_PER_DAY` and `MODEL_CUSTOM_API_KEY`; and the proxy variable a `proxy-url` proxy's `options.env` names; `.env.example` describes each. No new Worker secrets or Cloudflare resources.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. The 0.10.0 Worker ignores the new columns and tables: history lists every item again, nothing plays on after the queue, and metadata matches and voice languages stay in D1 unread.

### For contributors

- `player.js` is split into `player-screens.js`, `stream-recovery.js`, `seek.js`, `tracks.js`, `telemetry/`, `unheard.js`, `quality-monitor.js`, and `page-faults.js`, and `store.js` redraws every view of the Hub's state from one place; `i18n.js` and `locales/zh-Hans.js` translate the player.
- The web E2E journeys set up and sign in with a real passkey.
- New notes: up next, metadata plugins, models for plugins, the canvas's first step, connecting a home agent from a signed-in screen (proposed), the smart TV web client (proposed), the node's egress proxy, and Bilibili through the egress rule; the canvas proposal is fitted to every client.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0012_history_parents", "0013_item_matches", "0014_voice_settings"],
  "secrets": [],
  "settings": [
    { "name": "CODEX_COMMAND", "required": false, "how": "Only for Ask with the Codex agent when codex is not on the node's PATH: its absolute path in .env. The owner signs in to the Codex CLI on the node's machine and adds Yolo's MCP server (codex mcp add yolo --url …, then codex mcp login yolo), as skills/yolo-connect-agent says; CODEX_YOLO_SERVER and CODEX_MODEL are optional too." },
    { "name": "TMDB_API_KEY", "required": false, "how": "Only for TMDB's films, backdrops, and posters on top of the keyless metadata plugins: the owner registers a free key at https://www.themoviedb.org/settings/api, puts it in .env, and the node is restarted with npm run yolo -- service restart node." },
    { "name": "MODEL_CALLS_PER_DAY", "required": false, "how": "The daily cap on each plugin's model calls, 500 by default, in .env. The model-subscriptions plugin borrows the Codex or Claude Code sign-in already on the node; with neither, the owner runs npm run yolo -- models login. MODEL_CUSTOM_API_KEY is only for a custom model server that wants a key." },
    { "name": "YOLO_TOOLS_CACHE", "required": false, "how": "Only to move the cache of the pinned yt-dlp and Deno: set it in the environment of npm ci, not in .env. YOLO_TOOLS=skip skips installing them, and the node then uses yt-dlp and deno from its PATH." }
  ],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.10.0 (2026-10-22)

Yolo reaches new screens and new people. A native **Apple TV app** plays your library and history with the Siri Remote, and a **share link** plays one video in a friend's browser for 7 days without giving them your library. Every screen can **ask your own agent**, by typing or by voice, in conversations Yolo keeps. **AI subtitles** can be made from an item's sound through optional speech plugins. Playback in the car is **smoother**: a quality change or a decoding error no longer throws the buffer away. Yolo now **keeps an item watched** when you play it again. The upgrade applies three migrations and restarts the node; it needs nothing else from you.

### For the owner

- **Apple TV.** `clients/apple/` is a tvOS app: it finds Yolo on the home network (Bonjour) or by its address, pairs by the QR code and your passkey, and plays with AVPlayer over LAN direct play, remote direct play, or the relay. It has Home (history, movies, shows), Search, episodes, text subtitles, audio tracks, speed, danmaku, adaptive quality, an Ask tab, and a share link's QR code. It resumes where history left off. It is built from the repository and installed with Xcode or through TestFlight (`clients/apple/archive.sh`); it is not on the App Store.
- **Share one video.** Share in the player or the `share` tool makes `/s/<token>`, which plays that one item in any browser for 7 days, never through your Hub: nothing reaches your playback state, history, queue, or devices. Settings lists the links and revokes them.
- **Ask your agent.** The home screen's Ask hands a request to your own Claude Code on the node's machine (`plugins/agent-claude-code`), with only Yolo's MCP tools, web search, and page reads, so Yolo holds no model key. Conversations are kept, with history on every screen, and a microphone button turns speech into the request when a transcriber plugin is loaded. In the car, Ask sits beside the Yolo mark, within the driver's reach.
- **AI subtitles** (optional). The `subtitles-openai` plugin, not loaded by default, transcribes and translates an item's sound into a growing subtitle track while it plays, through a speech server that speaks OpenAI's interfaces, with a glossary for names.
- **Smoother playback.** Each screen starts each path at the rate that worked there last; a step up never replaces the playing stream, and a quality change keeps the last picture and your place. A canvas decoder error recovers in place from the buffer before it asks for a new stream. While a stream loads, the controls stay down under a quiet loading ring, and a screen starts at once from what it showed last, without "Connecting…".
- **The player's controls.** A YouTube-style bottom bar, a speed slider from 0.5x to 5x (3x in the car), a picture that controls no longer dim, previous and next that walk back and forward through history, bilingual subtitles one line per language, and danmaku drawn as Bilibili draws them.
- **Watched stays watched.** Yolo keeps whether you watched an item to the end; playing it again from the start no longer clears its check, while its progress shows how far you are. Items already at their end are marked by the migration.
- **The home network.** Every screen except the car tries LAN direct play by default; in the car it stays off until you turn it on, since a car plays away from home.
- **Library rescans.** An item its source gives a new id plays again: Yolo finds it by title and duration and moves its history.
- **Text subtitles are never burned in.** An embedded text track reaches the player as a growing WebVTT track, so Plex copies the video instead of transcoding it.
- **Reload screens that stay open** to get the player's changes; Settings > About shows its version.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, apply `0009_agent_conversations`, `0010_share_links`, and `0011_history_watched`, restart the node, deploy the Worker, then run `doctor`.
- **The internal protocol stays 1.** `/internal/v1` gains endpoints and fields (the agent and voice input, a share link's sessions and revoking them, timed comments for agents) and changes none: a 0.10.0 node serves a 0.9.3 Worker. A 0.9.3 node behind a 0.10.0 Worker plays as before, but Ask, voice input, and share links fail until it restarts.
- **The client protocol starts at 1.** Screens send it in `hello` and the `yolo-protocol` header, and `/.well-known/yolo` lists `clientProtocols`. The node advertises the control plane's origin as `_yolo._tcp` over Bonjour (dns-sd on macOS, avahi-publish on Linux), for TV apps at home; `BONJOUR=0` turns it off.
- **Migrations.** `0009` adds `agent_conversations` and `agent_messages`, `0010` adds `share_links`, and `0011` adds `history.watched_at`, marking rows already at their end. Each works with 0.9.3's code, which never reads the new tables or column.
- **New optional node settings**: `BONJOUR`, the Claude Code agent's `CLAUDE_CODE_COMMAND`, `CLAUDE_CODE_YOLO_SERVER`, and `CLAUDE_CODE_MODEL`, and the AI subtitles plugin's `SUBTITLES_OPENAI_API_KEY`; `.env.example` describes each. No new Worker secrets or Cloudflare resources.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. The 0.9.3 Worker ignores the new tables and column: share links stop working, conversations stay in D1 unread, and history shows a watched check only by position again. A 0.9.3 Hub does not list `clientProtocols`, so the Apple TV app cannot pair with it.

### For contributors

- The client protocol has a conformance kit, `test/conformance/`, a scripted control plane a real client is proven against (`npm run test:conformance` with `YOLO_CONFORMANCE_LAUNCH`); the Apple TV app passes its 26 scenarios. `clients/apple/YoloKit` is the protocol in Swift with its own tests (`swift test --package-path clients/apple/YoloKit`), and CI builds the tvOS app.
- The test suite was cut from 776 tests to about 100, one owner test per contract, with the `yolo-testing` and `yolo-test-audit` skills.
- New notes: the client protocol, the Apple TV client (proposed), share links, the agent from the screen and its conversations, AI subtitles, moved library items, and smooth playback first.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0009_agent_conversations", "0010_share_links", "0011_history_watched"],
  "secrets": [],
  "settings": [
    { "name": "BONJOUR", "required": false, "how": "On by default: the node advertises the control plane's origin as _yolo._tcp on the home network for TV apps to pair with. To turn it off, the owner sets BONJOUR=0 in .env and the node is restarted with npm run yolo -- service restart node." },
    { "name": "CLAUDE_CODE_COMMAND", "required": false, "how": "Only for Ask with the Claude Code agent when claude is not on the node's PATH: its absolute path in .env. The owner signs in to Claude Code on the node's machine and adds Yolo's MCP server with user scope, as skills/yolo-connect-agent says; CLAUDE_CODE_YOLO_SERVER and CLAUDE_CODE_MODEL are optional too." },
    { "name": "SUBTITLES_OPENAI_API_KEY", "required": false, "how": "Only for AI subtitles, which are off by default: add plugins/subtitles-openai to yolo.config.json with the url of a speech server that speaks OpenAI's interfaces, set this key in .env only if that server wants one, then restart the node and deploy." }
  ],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.9.3 (2026-10-17)

Two fixes for the web player, reported on an iPad in Safari. When the connection could not keep up, the player paused instead of showing that it was buffering, and after a stall it often played on muted, with "Tap for sound". Now a stall shows the spinner and plays on by itself once the data is back, and the player keeps its sound across the new streams that a stall, a recovery, or a seek brings. The car's player does not change. The upgrade needs nothing from you; a screen gets these fixes when its page loads again.

### For the owner

- **A stall is a stall, not a pause.** A browser can pause the video itself when the data runs out. The web player took that for your own pause: it stopped with no spinner and stayed paused when the data came back. Now a pause that the browser makes while nothing is left to play shows the spinner, and playback goes on when the data is back. A pause from Yolo's controls, the system's player, or an agent still pauses.
- **The sound stays on after a stall.** After a stall the player can switch to a lower quality, and a seek or a recovery can also start a new stream. Each new stream used to play in a new video element. Safari lets an element play sound without a tap only once a tap has started it, so the new element played muted with "Tap for sound". Now every stream plays in the element the last stream played in, so the sound carries over. This is inferred from Safari's rules and checked in Chromium; it was not yet checked in Safari itself.
- **Reload the page.** A screen keeps the player it loaded, so a browser left open gets these fixes only when its page loads again. Settings > About shows the player's version on the row named Yolo.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply.
- **The node restarts, though no node code changed.** Since v0.9.2 only the player, its tests, an Agent Note, and this changelog changed; this release also sets 0.9.3 on every package. Deploying the Worker brings the new player, which its static assets carry. The node reads its version when it starts, and `upgrade` requires `doctor` to find 0.9.3 on both the Worker and the node.
- **The internal protocol stays 1.** Nothing in `/internal/v1` changed, and the player's requests and device events keep their shape. A 0.9.2 Worker with a 0.9.3 node, and the reverse, play as before.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. A 0.9.3 player page left open after a rollback keeps working until it loads again.

### For contributors

- `native-video-player.js`: a `pause` event while the engine wants playback and the element is starved (`readyState` below `HAVE_FUTURE_DATA`, or a stall under way) enters `buffering` with reason `paused-by-browser` instead of an external pause, and the engine plays on at `canplay` or on its watch once data is back (`pausedByStall`, `resumeAfterStall()`).
- Every new engine takes the element the last one played in (`reusableVideo()`): `destroy()` hands the element on, and the next engine resets `muted`, `playbackRate`, and `crossOrigin` on it. Text tracks added with `addTextTrack` cannot be removed, so a destroyed engine empties and disables its caption tracks, and the next engine reuses one with the same label and language. What it gives up: disabled tracks can accumulate on the element, and the iPhone system player's subtitle menu lists them.
- [Two playback engines](.agents/notes/implemented/architecture/2026-10-12-two-playback-engines.md) says so in both languages.
- New tests: unit tests for a browser-made pause during a stall and for a new stream in the same element with its caption tracks reused; web e2e tests for the spinner and sound after a browser-made pause, and for the element a seek's new stream plays in.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

None: no new Worker secrets, node `.env` settings, or Cloudflare resources.

### Human actions

None for the upgrade. Reloading the pages of screens that stay open is recommended, not required.

### Names

This release renames and removes no names.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.9.2 (2026-10-16)

Fixes for the car's player. Near the end of a video, the car no longer pauses to switch to a lower quality, and it no longer lowers the quality because of a measurement of its connection that is minutes old. On a long video it downloads less of the video twice. One problem is not fixed yet: on 2026-10-16 a car's read-ahead stopped downloading before the end of a video, and the cause is not yet reproduced. The car's logs now record where its read-ahead stands, so that the next time it happens they show why. The upgrade needs nothing from you; the car gets these fixes when its page loads again.

### For the owner

- **No pause for a quality change near the end.** When the car's connection cannot keep up, the car lowers the quality, which means a new stream and a short pause while that stream loads. On 2026-10-16 a car did that 11 seconds before the end of a 30-minute video. Now the car makes no quality change with less than 20 seconds of the video left, or when the rest of the video is already downloaded: at that point a new stream costs more of the video than it can save. The 20-second rule holds in the web player too.
- **No quality drop on an old measurement.** That car judged its connection by a measurement from 3½ minutes earlier, while it was downloading nothing at all. A lower quality cannot refill a buffer that runs down because nothing is being downloaded. Now the car changes quality, down or up, only when a download finished in the last 30 seconds or one is under way.
- **Less of a long video downloaded twice.** A video streams in short pieces, called segments, and the car's read-ahead downloads up to 3½ minutes of them ahead of playback. On a long video the car's buffer can fill up. When it was full and held no segment already played, each segment the read-ahead downloaded pushed out one that playback needed sooner, which the read-ahead then downloaded again. Now it makes room only from segments playback has passed, or from segments that playback needs later than the new one, and otherwise waits for playback to move on. It also downloads the audio and the picture in step, so that neither runs ahead while the other falls behind. In a test run with a full buffer, the segments downloaded more than once fell from 22 to 3.
- **The stall of 2026-10-16 is not yet explained.** That car's read-ahead stopped downloading about 3½ minutes before the end of the video, short of its last audio segment, and the buffer ahead ran out. This release does not claim to fix that, because the cause is not yet reproduced; three possible causes were ruled out. Each health heartbeat from the car now records, for each part of the stream it downloads (such as the audio and the picture), where playback is, how many segments there are, where the read-ahead window ends, how many seconds are downloaded ahead, and its downloads by state. It also counts the segments that the full buffer pushed out, and their size. Those fields are there to catch the stall if it happens again. If the read-ahead stops again, the car no longer lowers the quality on a measurement that no download has renewed.
- **Reload the car's page.** A screen keeps the player it loaded, so the car, and any other screen that stays open, gets these fixes only when its page loads again. Settings > About shows the player's version on the row named Yolo.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply.
- **The node restarts, though no node code changed.** Since v0.9.1 only the player, its tests, Agent Notes, and this changelog changed; this release also sets 0.9.2 on every package. The Worker's own code did not change either; deploying it brings the new player, which its static assets carry. The node reads its version when it starts, and `upgrade` waits for it to report 0.9.2, then requires `doctor` to find 0.9.2 on both the Worker and the node.
- **The internal protocol stays 1.** Nothing in `/internal/v1` changed. The player's requests to `/v1`, `/m/*`, and the realtime channel keep their shape; only its device events carry new fields (below). A 0.9.1 Worker with a 0.9.2 node, and the reverse, play as before.
- **The heartbeat's new fields.** Each `health_heartbeat` from the canvas engine now carries `buffer.hlsPlaylists`, each HLS playlist's read-ahead (`name`, `current`, `segments`, `scheduledThrough`, `ahead`, and jobs by state: `queued`, `pending`, `retry`, `failed`); `buffer.hlsEvictions` (`behind`, `ahead`, `bytes`); and `buffer.hlsOrphanJobs`: about 350 bytes more. `quality_change_requested` carries `sampleAgeMs`, `downloading`, and `remainingSeconds`. The Worker's device-event limits, which did not change, keep these fields whole: their nesting, their number of keys, and 8 KiB per event. The fields are in [device telemetry](.agents/notes/implemented/feature/2026-10-11-device-telemetry.md).
- **Mixed versions work.** A 0.9.1 player page left open keeps 0.9.1's read-ahead and quality rules, and sends heartbeats without the new fields, until it loads again.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. A 0.9.2 player page left open after a rollback keeps working: its requests keep 0.9.1's shape, and the 0.9.1 Worker, whose code is the same, keeps the page's new heartbeat fields whole. When the page loads again, it gets the 0.9.1 player.

### For contributors

- `clients/player/src/quality.js` exports `qualitySample()`, which builds what the controller observes from an engine's stats, and adds `staleSampleMs` and `minRemainingSeconds` to `QUALITY_POLICY`. The HLS prefetcher's stats report `throughputSampleAgeMs`, and the canvas engine's stats `hlsThroughputSampleAgeMs` and `hlsAllRemainingSegmentsCached`. The `<video>` engine reports no sample age, so its stale estimates still count. `quality_change_requested` carries `sampleAgeMs`, `downloading`, and `remainingSeconds`.
- The HLS prefetcher's stats add `playlists` (each playlist's `name`, `current`, `segments`, `scheduledThrough`, `ahead`, and jobs by state), `evictions` (`behind`, `ahead`, `bytes`), and `orphanJobs`; the canvas engine reports them as `hlsPlaylists`, `hlsEvictions`, and `hlsOrphanJobs`, and the player's buffer state carries them.
- `secondsAhead()` measures how far a segment lies ahead of its own playlist's read position, in seconds. At the byte cap, `evictReadyCache()` makes room for a job (`makingRoomFor`) only from history or from segments that lie farther ahead than the job's, and only when they can make all of it; the queue runs in that order, and a job reserves `estimateFor()`, the largest of its playlist's last eight segments. Each pump reads the clock once, a retry within 5 ms of its time counts as due (`RETRY_DUE_SLACK_MS`), and no job ends a pump in `retry_wait` without a start or a timer: the timer is for the earliest retry not yet due, and a due retry that the cap or the download slot held back is looked at again a second later (`heldRetryCheckMs`). In 0.9.1, a pump that returned early at the cap armed no timer. Cached segments follow a live playlist's new indexes. `allRemainingSegmentsCached` counts from the segment after the one being read, and counts the segment being read as missing while its download is queued, under way, or waiting to be retried.
- [A refused read-ahead is not the end of a stream](.agents/notes/implemented/bug-fix/2026-10-16-refused-read-ahead.md) now names the `draining` downgrade, not a seek, as what started the session that failed, records the logs of 2026-10-16, and says that why the read-ahead stopped is not yet reproduced, with what was ruled out.
- New tests: the quality controller with a stale estimate, near the end, and with the rest buffered, and `qualitySample()`; the HLS prefetcher's sample age, its per-playlist stats and evictions within the device-event limits, its room at the cap (all of it or none), its order by seconds ahead and per-playlist sizes, its retry timers (early timers, a retry that comes due during a pump, and a due retry the cap holds back), a live playlist that slides, and the rest of an ended playlist with the segment being read still downloading.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

None: no new Worker secrets, node `.env` settings, or Cloudflare resources.

### Human actions

None for the upgrade. Reloading the car's page, and those of other screens that stay open, is recommended, not required.

### Names

This release renames and removes no names.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.9.1 (2026-10-16)

Three fixes. The car no longer shows "This video can't play right now." near the end of a video whose links Yolo had to renew on the way. YouTube currently limits the captions that the home's public address may download, and it limits its machine-translated captions long before the others; Yolo now waits when YouTube refuses a caption instead of asking again and again, and the notice names the subtitles that did not load. And Bilibili's subtitles now appear when the node has a cookies file of a signed-in Bilibili account (`YTDLP_COOKIES_FILE`). The upgrade needs nothing from you.

### For the owner

- **The end of a video in the car.** After a seek near the end, YouTube can refuse the links Yolo saved for the video, and Yolo renews them. The car reads up to 3½ minutes ahead, and a segment refused during that renewal stayed refused: when playback reached it, the car showed the error panel instead of ending the video and playing the queue's next item. Now the node asks again with the renewed links, and the car asks again for a segment that was refused while it read ahead, so the video plays to its end. When the source refuses the segment that playback itself asks for, the car still shows the error.
- **YouTube's caption limit.** YouTube currently limits how many captions the home's public address may download, and it limits its machine-translated captions, such as Chinese for an English video, long before its other captions. This release does not lift that limit: while it lasts, the limited subtitles do not show. What changes is that Yolo stops making it worse. Before, Yolo asked again at once, nine requests for each refused caption on every new stream, and that kept the limit going until YouTube refused every caption from the home's address. Now, after a site refuses a subtitle this way, the node does not ask the site for that subtitle again until the site's wait is over; when the site names no wait, the node waits a minute, and doubles the wait with each refusal in a row, up to 15 minutes. The player asks once more after that wait, in the background, when the wait is 2 minutes or less. A subtitle that loads on that try shows without a notice. A limited subtitle no longer delays the start of the video.
- **Which subtitle failed.** The notice now names the subtitles that did not load, such as "Chinese (Simplified) (auto) subtitles could not be loaded", instead of "A subtitle could not be loaded" while the other subtitles show. It comes once the player has stopped trying. A Plex subtitle that the node is still taking out of the video file gets the same second try, 5 seconds later; before, the player gave up on it after about a second.
- **Bilibili's subtitles.** yt-dlp lists Bilibili's subtitles only when it is asked for them, and Yolo did not ask, so no Bilibili video had subtitles in Yolo. Yolo now asks. Bilibili's AI subtitles count as automatic captions in their language, so a saved Chinese preference now matches them. Bilibili gives its subtitles only to a signed-in account: to get them, set `YTDLP_COOKIES_FILE` in the node's `.env` (or the yt-dlp plugin's `cookiesFile` option in `yolo.config.json`) to a cookies file of a signed-in Bilibili account, and restart the node (`npm run yolo -- service restart node`). A cookies file takes the place of `YTDLP_COOKIES_FROM_BROWSER` for every site that yt-dlp opens, so if you use that setting, put the other sites' cookies in the same file. Without a signed-in account's cookies, Bilibili videos still have no subtitles, and the node's log says that Bilibili's subtitles need a login. A video whose title says 中字 may have its Chinese subtitles in the picture instead.
- **Reload screens that stay open.** A screen keeps the player it loaded. The node's half of the end-of-video fix, and its wait for a limited subtitle, work without a reload. The car's half of the fix, the player's second try, and the notice that names subtitles come when the page loads again. Settings > About shows the player's version on the row named Yolo.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply.
- **The node restarts, and its code changed**: the media pipeline and the yt-dlp plugin. The Worker's own code did not change; deploying it brings the new player, which its static assets carry. `upgrade` waits for the node to report 0.9.1, then requires `doctor` to find 0.9.1 on both the Worker and the node.
- **The internal protocol stays 1.** No request or response shape in `/internal/v1` changed. The node's new `429` with `Retry-After` is on `/m/*`, the media path between the node and the screen, which the Worker's relay passes through unchanged. One `/internal/v1` answer changes its code: when the site limits a subtitle, `/internal/v1/transcript` now answers `rate_limited` (429) with `details.retryAfter`, where 0.9.0 answered `internal` (500). The error body keeps its shape, and the 0.9.0 Worker already knows `rate_limited`, so with either Worker an agent's transcript gets a retryable `rate_limited` that says when to try again.
- **Mixed versions work.** A 0.9.0 player with the 0.9.1 node gets `429` with `Retry-After` for a subtitle the site limits. It retries twice at once, as before, and the node answers those retries from its wait without asking the site; the page then shows "A subtitle could not be loaded". A 0.9.1 player with a 0.9.0 node gets `500` for such a subtitle, as before, and names the subtitle in its notice; the 0.9.0 node still asks the site nine times for it. A `425` with `Retry-After`, which both nodes send for a subtitle still being prepared, gets the 0.9.1 player's second try.
- **Every Bilibili play now starts a second yt-dlp run**, the one that asks for subtitles, alongside the formats' run; before, only the danmaku started it. The danmaku shares that run, and its warnings about subtitles go to the node's log.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. The 0.9.0 node lists no Bilibili subtitles and asks the site again at once for a limited subtitle.

### For contributors

- `createYtdlp()`'s `danmaku(url)` is now `subtitled(url, { onWarning })`, the run that asks for subtitles, shared by the danmaku and Bilibili's subtitle list. `requestBytes()` takes `retryStatus`. `clients/player/src/subtitle-loading.js` decides the second round and the notice. A subtitle source may throw `rate_limited` with `details.retryAfter`, which the node answers `429` with `Retry-After`; the plugin API's JSDoc says so.
- [A refused read-ahead is not the end of a stream](.agents/notes/implemented/bug-fix/2026-10-16-refused-read-ahead.md) records why only playback's own refused request ends a stream in the car.
- New tests: the node asks again with links a refresh replaced, a subtitle limit answers `429` with `Retry-After`, the yt-dlp plugin's subtitle wait and Bilibili's subtitles, the HLS prefetcher's refused read-ahead, the subtitle notice, and `test/e2e/ytdlp-playback.test.js`, which plays separate audio and video files to their end in the car and the web profile, with and without a queue item, with refused links in the car, and with a limited subtitle. The Bilibili test runs a stand-in for yt-dlp; nothing calls YouTube or Bilibili.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

None: no new Worker secrets, node `.env` settings, or Cloudflare resources. Bilibili's subtitles use `YTDLP_COOKIES_FILE`, an optional setting that 0.9.0's `.env.example` already lists, so the block does not list it; `.env.example` now names Bilibili's subtitles beside it.

### Human actions

None for the upgrade. A cookies file of a signed-in Bilibili account is optional, and only for Bilibili's subtitles. Reloading screens that stay open is recommended, not required.

### Names

This release renames and removes no names. `createYtdlp()`'s `danmaku` → `subtitled` is inside the yt-dlp plugin, which upgrades with the node.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.9.0 (2026-10-14)

A screen whose connection to Yolo died without either side noticing now catches up when it reconnects: a pause, resume, seek, subtitle switch, or danmaku change that went into the dead connection takes effect then, once. A missed resume does not overrule your own pause or Back on the screen meanwhile, and a missed seek or danmaku change does not overrule your own seek or danmaku setting there. A pause or Back that you made on such a screen also holds when the page loads again before it reconnects, and a page that loads again keeps an item paused at its end paused instead of starting the queue's next item. `doctor` now knows Workers Paid. This release also removes old names that earlier releases kept after renaming them. If your instance uses a domain and its Worker still holds the DNS token only under its name from before 0.5.0, `LAN_DNS_TOKEN`, store it as `MEDIA_DNS_TOKEN` before you upgrade (see Names). Otherwise you need to do nothing.

### For the owner

- **Commands reach the screen after a reconnect.** A screen's connection to Yolo can die without the screen or Yolo noticing, for example when a car loses signal or sleeps. An agent's or a remote's pause, resume, or seek, a switch of text subtitles, or an agent's danmaku change sent then went into that connection: Yolo said it worked, and the screen went on as before. Now the screen does what it missed when it reconnects, once. A missed resume or seek does not overrule what you did on the screen after its connection died: a missed resume does not start playback when you paused there or went Back, and a missed seek does not undo a seek you made there. A missed pause always goes, since it starts nothing. A danmaku change that Yolo sends again does not undo a danmaku setting you changed there, unless the page was loaded again since.
- **An agent's play, then its resume.** When an agent's play of another item went into a dead connection and the agent's resume came over the new one, the screen no longer plays the item still on screen while it switches to the agent's item.
- **A pause you made stays.** When you pause on a screen whose connection has died, and the page loads again before it reconnects, as after a reload or a car's wake, the item now comes back paused where you paused it. Before, Yolo still had the item playing, and the page played it on.
- **The queue and Back.** When the screen's own "ended", or its Back from a player it could not keep, went into a dead connection, Yolo now hears it after the reconnect: the queue plays its next item, or the item you left stays paused in the now-playing bar. Before, the queue stopped there, or the item played on. When the dead connection also took a pause or a seek from Yolo, the screen does that instead, and the next item does not play. An item you left with Back stays paused also when the page loads again in the same tab before it reconnects.
- **An item paused at its end stays paused.** When a page that loads again finds its item paused within the last second, it now loads the item paused 3 seconds before the end. Before, it told Yolo the item had ended, and the queue's next item started playing. An item that was playing to its end still goes on to the next. What this gives up: when the screen's own "ended" went into a dead connection and the page loads again before it reconnects, Yolo has the item paused at its end, so the queue's next item now waits for you.
- **An item Yolo loads paused stays paused.** When Yolo loads an item paused, such as one a page brings back paused, and the connection drops before the screen reports, the item now stays paused when the screen comes back. Before, Yolo counted it as playing, and the screen played it.
- **`doctor` knows Workers Paid.** It reads the account's plan from the account's entitlements. On Workers Paid, which has no daily limits, `cloudflare.limits` is now information instead of a warning against Workers Free's limits. When `doctor` cannot read the plan, the warning stays, and its fix says why and how to let `doctor` read the plan, instead of telling you to ignore it on Workers Paid.
- **Reload screens that stay open.** A screen keeps the player it loaded, so a screen left open, such as the car's browser, gets most of these fixes only after it loads the page again. A page loaded with 0.7.0 or later keeps working until then. Two fixes need no reload, because Yolo makes them: an item Yolo loads paused stays paused, and an agent's danmaku change that the screen never acknowledged comes again after a reconnect. An older page applies that change whole, so it can undo a danmaku setting you changed on that screen meanwhile. A page loaded before 0.7.0, or before 0.5.0, loses more until it loads again: see Names. Settings > About shows the player's version on the row named Yolo.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply. On an instance on a domain whose Worker holds the DNS token only as `LAN_DNS_TOKEN`, first store it as `MEDIA_DNS_TOKEN` (Names).
- **The node restarts, and its code changed.** Its LAN listener no longer answers `/lan/probe`, the probe's path before 0.5.0. `upgrade` waits for the node to report 0.9.0, then requires `doctor` to find 0.9.0 on both the Worker and the node.
- **The internal protocol stays 1.** Nothing in `/internal/v1` changed. `/lan/probe` was on the node's LAN media listener, not in `/internal/v1`, and only player pages from before 0.5.0 asked for it: the 0.8.0 Worker's outside check of the remote listener and the 0.8.0 player's probes use `/edge/probe`, which both nodes answer. Both Workers send the node the path names `lan`, `wan`, and `relay`, and the node still takes any other name as the relay. A 0.8.0 Worker with a 0.9.0 node, and the reverse, play as before.
- **The realtime messages gain fields.** The welcome carries `commands`, `{ sessionId, playback?: { id, action }, seek?: { id, position } }`: the last pause or resume and the last seek the Hub sent the screen for the stream its `state` names. `pause`, `resume`, and `seek` carry `sessionId`, the stream they are for. A danmaku change that the Hub sends again right after a welcome, because the screen never acknowledged it, carries `again: true`. The Hub takes the next queue item once per stream: an `ended` that arrives while it is still taking the next item for the same stream is ignored. A `load` with `autoplay: false` now sets the state `paused` from the start; before, it was `loading` until the screen's first report. The welcome no longer carries `lan`, and neither it nor the `media` message carries the boolean `relay` (Names).
- **Two new entries per device in the Hub's Durable Object storage**: `commands:<deviceId>`, the last pause or resume and seek for the device's current stream, and `danmaku:<deviceId>`, the agents' danmaku changes the screen has not acknowledged, removed on its `ack`. Both are deleted when the device is removed. There are no new bindings.
- **A 0.8.0 player page left open keeps working with the 0.9.0 Hub.** It ignores `commands`, `sessionId`, and `again`, so it does what 0.8.0 did when a dead connection took a command: nothing. It acknowledges every command as before, so the Hub sends a danmaku change again only when the acknowledgement was lost, and the page then applies it whole. `paused` is a status it already reads: for a stream loaded paused, its now-playing bar shows the item paused, and a reconnect before the screen reports keeps the item paused, where `loading` made it play. Reloading the page brings the rest.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. The 0.8.0 Hub reads its Durable Object storage only by the keys it knows and never lists it, so it ignores `commands:` and `danmaku:`. They stay; if the instance upgrades again later, a danmaku change that was unacknowledged at the rollback goes to its screen once more. `paused` is a status 0.8.0 reads, so the states 0.9.0 wrote need nothing. The 0.8.0 Worker reads `MEDIA_DNS_TOKEN` first, so a token stored under that name keeps working.
- **A 0.9.0 player page left open after a rollback** ignores the 0.8.0 welcome's `lan` and `relay` and reads `media.paths` and `relayMode`, which 0.8.0 sends. After a reconnect it still follows text subtitles and says `ended` and `idle` again, but makes up for no missed pause, resume, or seek, because the 0.8.0 welcome names none. A reload loads the 0.8.0 player, which does not read the pause or Back that the 0.9.0 page kept in the tab. The 0.8.0 Hub takes every `ended` it gets: it takes two queue items only when the first `ended` reached it but the answer to the page's ping after it was lost, and the page's second `ended` arrived while the Hub was still starting the next item. It also counts a stream loaded paused as playing until the screen reports, as 0.8.0 always did.

### For contributors

- `clients/player/src/missed-commands.js` decides what a welcome says the screen never heard, and `realtime.confirm()` pings over the welcomed connection and calls back on the answer; the heartbeat still sends `HEARTBEAT_PING` exactly. "What a dead connection takes" in the [Hub and realtime channel](.agents/notes/implemented/architecture/2026-10-07-hub-and-realtime-channel.md) note has the rules.
- New tests. Car e2e tests lose a pause, a resume, a seek, a kept player's resume and seek, a subtitle switch, a danmaku change, an `ended`, and a plain `idle` in a dead socket, hold a new connection's welcome while the owner pauses, and reload pages that paused or went Back unheard or whose item is paused at its end; a web e2e test, in Chromium and WebKit, loses a pause and a seek. Unit tests cover the Hub's `commands`, the danmaku changes sent again, one `ended` per stream, `missed-commands.js`, `realtime.confirm()`, the resume decision, the plan read from the entitlements, and the removed names. Nothing calls Cloudflare.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

- No new Worker secrets. The block lists `MEDIA_DNS_TOKEN`, the DNS token's name since v0.5.0, for one case only: an instance on a domain whose Worker holds the token only as `LAN_DNS_TOKEN` (Names). `npm run wrangler -- secret list` shows the Worker's secret names. The 0.8.0 `doctor` does not warn about this case; the 0.9.0 `doctor` does (`cloudflare.media-dns`).
- No new node `.env` settings and no new Cloudflare resources.

### Human actions

None for the upgrade, unless the Worker holds the DNS token only as `LAN_DNS_TOKEN`: then storing it as `MEDIA_DNS_TOKEN` needs the owner to paste the token in their own terminal, or, for a new token, possibly to approve `cf`'s sign-in page (Names). Reloading screens that stay open is recommended, not required.

### Names

This release renames nothing. It removes old names that earlier releases kept after renaming them. v0.6.0 should have removed the names that v0.5.0 renamed, and v0.8.0 the relay's switch that v0.7.0 replaced with modes, but v0.8.0 still accepted them all:

- `LAN_DNS_TOKEN` → `MEDIA_DNS_TOKEN`. The Worker reads only `MEDIA_DNS_TOKEN`. On an instance on a domain whose Worker has the token only as `LAN_DNS_TOKEN`, the 0.9.0 Worker stops looking after the node's media names: it renews no certificate and moves no record when the node's LAN address or the home's public address changes, settings show LAN and remote direct play as off, and `doctor` warns. Screens keep direct play by name only until a certificate expires or an address changes. Before the upgrade, store the token as `MEDIA_DNS_TOKEN`: the same token with `npm run wrangler -- secret put MEDIA_DNS_TOKEN`, or a new one with `npm run yolo -- provision media-dns`. The 0.8.0 Worker already reads `MEDIA_DNS_TOKEN` first. Then delete the old name with `npm run wrangler -- secret delete LAN_DNS_TOKEN`.
- The welcome's `lan` → `media.paths`; `/lan/probe` → `/edge/probe`; the path name `tunnel` → `relay`; `/v1/owner/lan` and `/v1/owner/lan/check` → `/v1/owner/media` and `/v1/owner/media/check`. Only a player page loaded before v0.5.0 and never reloaded since used these names. Such a page now finds no LAN path and plays through the relay, or, with the relay Off, gets `media_unreachable`. Its settings no longer show LAN direct play's state. Reloading the page ends this.
- The relay's switch from before v0.7.0: the boolean `relay` in the welcome and the `media` message → `relayMode`, and `relay: true` or `false` in `PATCH /v1/owner/media` → `"on"` or `"off"`, which is now refused with `invalid_request`. Only a player page loaded before v0.7.0 and never reloaded since used these forms. Such a page now takes the relay as on: with the relay Off, the Hub still refuses its relay streams with `media_unreachable`. Its settings can no longer change the relay. Reloading the page ends this. `GET /v1/owner/media` keeps `relay.on`, and D1 keeps the `relay` column, which 0.8.0 reads after a rollback.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [
    { "name": "MEDIA_DNS_TOKEN", "required": false, "how": "Only for an instance on a domain whose Worker holds the zone's DNS token only as LAN_DNS_TOKEN, its name before 0.5.0; npm run wrangler -- secret list shows the Worker's secret names. Every other instance skips this. Before the upgrade, store the token as MEDIA_DNS_TOKEN, which the 0.8.0 Worker already reads first: the same token with npm run wrangler -- secret put MEDIA_DNS_TOKEN, which the owner pastes in their own terminal and never into a chat, or a new one with npm run yolo -- provision media-dns. Then npm run wrangler -- secret delete LAN_DNS_TOKEN. Without it, the 0.9.0 Worker renews no certificate for the media names and follows no address change, so LAN and remote direct play by name end when a certificate expires or an address changes; the 0.9.0 doctor then warns on cloudflare.media-dns." }
  ],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.8.0 (2026-10-14)

The home screen and search look ready sooner. A screen whose connection to Yolo drops now gets back the quality changes and agents' plays that the drop lost, and of several seeks in a row, the last one wins. An instance without a domain can now take a free name from deSEC for direct play at home and away. If your instance uses a domain at Cloudflare, you need to do nothing.

### For the owner

- **Home and search look ready sooner.** While a cover loads, its card shows a placeholder in the card's shape instead of an empty box, and the picture fades in over it. The home screen's first load, a search, and a show's episodes show placeholder cards of the real cards' size while their rows load, and the items replace them in place. Before, the home screen said "Connecting…" until every row had its items. The placeholder cards pulse gently, except in the car and where the system asks for reduced motion. Until Yolo welcomes the screen, it still says "Connecting…".
- **Plays recover after a dropped connection.** When a screen's connection to Yolo drops and comes back, the screen now compares the stream it plays with the one Yolo has for it. If a quality change, a recovery, or an agent's play on that screen was lost with the old connection, the screen asks for that stream again and keeps its picture under the spinner meanwhile. Before, it played on into a stream the home node had already stopped, and an agent's new item never showed; 0.7.1 fixed this for seeks only. When Yolo turns down a screen's request because another stream won, the screen also checks its connection at once, since the winning stream comes over it; a dead connection is then replaced within seconds instead of after 70 seconds without traffic.
- **The last seek wins.** Seeking again while an earlier seek's stream is loading now ends where you, or an agent, sought last. Before, playback could start at the first seek's place, or jump back to it.
- **Two windows of one screen.** When two windows of the same screen reconnect at the same moment, only one of them plays, and the other shows "Yolo is open in another window" with a button to take over. Before, both could act: one could rebuild the stream the other played, or go home with an error.
- **With a domain at Cloudflare, you need to do nothing.** Your media names stay in your zone with `MEDIA_DNS_TOKEN`, as before. The same is true on workers.dev if you do not choose deSEC.
- **Reload screens that stay open.** A screen keeps the player it loaded, so a screen left open, such as the car's browser, gets the placeholders and these recoveries only after it loads the page again. Until then it keeps working. Settings > About shows the player's version on the row named Yolo.

### A free deSEC name instead of a domain (optional)

An instance on workers.dev can now put the home node's media names under a free `<name>.dedyn.io` from deSEC (desec.io). That gives it what a domain gives: LAN direct play in every browser, and remote direct play by name without the router's port 80. Yolo's own address stays on workers.dev, and a domain at Cloudflare stays the recommended path.

If you choose deSEC, your agent walks you through it with the [`yolo-deploy`](skills/yolo-deploy/SKILL.md) skill, but these steps are yours:

1. Sign up at desec.io with a free `<name>.dedyn.io`, and confirm the email deSEC sends.
2. Create a token in deSEC's Token Management and copy it at once: deSEC shows it only once.
3. Run `npm run yolo -- provision media-dns --token-stdin` in your own terminal and paste the token there, never into a chat. Yolo checks it with deSEC and stores it without showing it.
4. As with a domain, turn on "Play over the home network" on each screen and allow the browser's Local Network prompt. If your router blocks DNS answers that hold private addresses (DNS rebinding protection), allow `<name>.dedyn.io` there.

What you accept with it: your direct play then depends on deSEC, because each certificate renewal and each change of your home's address goes through deSEC's API. The token can change every record in your deSEC account. The node's private address and your home's public address become public in DNS under your name. Each certificate takes about 4 minutes, and only the cron run every 5 minutes orders one, so the LAN name gets its certificate within about 10 minutes of the deploy, and the remote name 5 minutes later. Until then, "Check now" in settings shows them as pending.

**Not yet verified with a real deSEC account.** The deSEC plugin has been tested only against a stand-in for deSEC's API, built from deSEC's documentation and source. Signing up, the token check, the records, and a Let's Encrypt certificate through deSEC's nameservers have not been tried end to end. deSEC also does not say whether it limits requests from Cloudflare Workers' addresses.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply.
- **The node restarts, though no node code changed.** The changes are in the player, the Worker, the operator's commands, and a new plugin. The node reads its version when it starts, and `upgrade` waits for it to report 0.8.0, then requires `doctor` to find 0.8.0 on both the Worker and the node. The deSEC plugin has only a control entry, so the node loads the same plugins whether or not an instance chooses it.
- **The internal protocol stays 1.** Nothing in `/internal/v1` changed: the Worker sends the node the same requests, and a name under deSEC is just another name to the node. A 0.7.1 Worker with a 0.8.0 node, and the reverse, play as before.
- **The realtime messages are unchanged, but their order can differ.** The Hub now sets its state as soon as a `load` goes out, and makes a connection the device's before it reads the welcome. The welcome therefore names every `load` sent before, and a `load` or `state` sent after can reach the screen just before its welcome. A window that another window of the same device replaces while its hello is answered gets no welcome, only `deactivate`. A hello that fails after the connection became the device's closes it with 1011, and the page reconnects with its backoff.
- **A 0.7.1 player page left open keeps working with the 0.8.0 Hub.** It acts on a `load` or `state` without waiting for the welcome, shows "Yolo is open in another window" on `deactivate`, and reconnects after any close but 4003. Its realtime connection code is the same as 0.8.0's, and it still sends `HEARTBEAT_PING` exactly. One case costs a little: when a `load` arrives just before the welcome while the page's old player is still going away, the 0.7.1 page asks Yolo for that stream once more, so the node prepares it twice and the screen restarts it once, without an error. The 0.7.1 Hub lost such a `load` altogether. Reloading the page ends this.
- **One certificate order per cron run, on every instance.** The cron run now orders at most one certificate and holds a lease in KV, `yolo:edge:lease`, while it does. The lease is written only when an order starts, deleted when the run ends, and expires by itself after 15 minutes: one KV write and one delete per order. While another run holds it, a run chooses no new name and orders nothing, but still applies the remote-access switch and keeps existing records current. When both names need a certificate in the same run, as on a first setup, the remote name now gets its certificate one run, 5 minutes, after the LAN name. This holds for Cloudflare zones too.
- **Turning remote access off closes the node's remote listener first**, then removes the remote name's DNS records at best effort. A failed removal no longer keeps the listener open: the logs show `records_left`, and a later run tries again after 30 minutes, doubling up to a day. This holds for Cloudflare zones too.
- **A play whose history entry cannot be written now plays**, and the Hub logs `history_write_failed`; the item is then missing from history. Before, the play failed although its stream had already gone to the screen.
- **New Worker vars**, `MEDIA_DNS_PROVIDER` (default `cloudflare`) and `MEDIA_DNS_ZONE` (default empty), which `npm run yolo -- deploy` renders from the instance file's new `media.dns` (`{ "provider": "cloudflare", "zone": null }` by default). An instance file without `media.dns` gets these defaults and keeps its media names as before, so nothing needs to be added. When `media.dns` names a DNS provider plugin, `media.wan.certificate` defaults to `name`, also on workers.dev; set it to `ip` to keep the remote listener on the home's address.
- **Setting up deSEC.** `npm run yolo -- provision media-dns --provider desec --zone <name>.dedyn.io` records `media.dns` and prints the owner's steps. On an instance that loads the official plugin list, it writes a `yolo.config.json` with the official plugins and then `./plugins/dns-desec`. It never changes an owner's own `yolo.config.json`; it names the entry to add there instead. From then on the instance loads its plugins from that file, so an official plugin that a later release adds reaches it only once it is listed there too. `--token-stdin` reads the token without echo, checks it with one read at deSEC, and stores it as the Worker secret `DESEC_TOKEN` without printing it; `--rotate --token-stdin` replaces it. Then `npm run yolo -- deploy` bundles the plugin and sets the vars. New `doctor` checks run only when `media.dns` names a plugin's provider: `config.media-dns`, `cloudflare.media-dns`, `dns.delegation`, and `worker.media-dns`. [DNS provider plugins](.agents/notes/implemented/architecture/2026-10-14-dns-provider-plugins.md) has the design.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. The 0.7.1 Worker never reads `yolo:edge:lease`, which expires within 15 minutes. On an instance with a Cloudflare domain, the LAN and remote state in KV (`yolo:lan`, `yolo:wan`) keeps the shape 0.7.1 reads: 0.8.0 writes no `dns` field there, and 0.7.1 ignores the only new fields, the retry of records left behind. On an instance that chose deSEC, 0.7.1 ignores the `dns` field in that state and has no DNS provider plugins, so nothing renews the deSEC names' certificates or updates their records. Screens keep LAN direct play by the deSEC name until that certificate expires or the node's LAN address changes. On workers.dev, remote direct play goes back to a certificate for the home's address, with its port 80 check. The records stay at deSEC. 0.7.1's node and `doctor` report `./plugins/dns-desec` in `yolo.config.json` as a failed plugin; the node runs on, and removing that entry clears the report.

### For contributors

- A control entry can register a DNS provider with `yolo.registerDnsProvider(id, { title, secret, create })`, and a DNS provider plugin's `package.json` may name a `yolo.setup` module, which `provision media-dns` and `doctor` import on the owner's machine. The secret's name must start with the provider's id and be none of the Worker's own names. `@useyolo/dns-desec` is the first such plugin; it is official but not in `plugins/official.json`.
- `scripts/provider-names.test.js`: a provider name spelled with a hyphen or underscore between its letters (`yt-dlp`, `YT_DLP_PATH`) now counts only as a whole word; a name spelled whole still counts anywhere in a line. Without this, `desec` matched the `DE_SEC` inside `NODE_SECRET`.
- The lockfile resolves `proxy-addr` 2.0.8 for GHSA-jqcg-44mw-7w3h. Yolo was not exposed: `proxy-addr` comes in only through `express`, which the MCP SDK 1.x needs; it is not bundled into the Worker, and nothing in Yolo loads it at runtime.
- A new proposal, [showing what Spotify plays, with lyrics](.agents/notes/proposed/feature/2026-10-14-spotify-now-playing.md), records its policy and technical limits. It changes no code.
- New tests. Car and web e2e tests lose the `load` of a quality change and of an agent's play with the realtime socket, seek again while a seek's stream loads, deliver a welcome right behind the `load` it names, and rewrite a welcome to name an older stream. Hub unit tests answer a hello during a play, and a hello whose connection another window replaces. Edge tests run a stand-in DNS provider plugin, the lease, and the one-order runs. The deSEC plugin's tests run against a stand-in for deSEC's API. Nothing calls deSEC, Let's Encrypt, or Cloudflare.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

- `DESEC_TOKEN`, a new optional Worker secret, only for an instance that chooses a deSEC name. The owner stores it from their own terminal with `npm run yolo -- provision media-dns --token-stdin`.
- New Worker vars, `MEDIA_DNS_PROVIDER` and `MEDIA_DNS_ZONE`, which `deploy` renders from `media.dns`. Existing instances need nothing for them.
- No new node `.env` settings and no new Cloudflare resources. The lease is a key in the existing KV namespace.

### Human actions

None for the upgrade. Choosing a deSEC name is optional; its steps at desec.io and the token are the owner's, as listed above. Reloading screens that stay open is recommended, not required.

### Names

This release renames and removes no names. The names renamed in v0.5.0 (`LAN_DNS_TOKEN`, the welcome's `lan`, `/lan/probe`, the path name `tunnel`, and `/v1/owner/lan`) are still accepted; a later release removes them.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [
    { "name": "DESEC_TOKEN", "required": false, "how": "Only for an instance that chooses a free deSEC name for its media listeners (media.dns.provider \"desec\"); an instance on a Cloudflare domain, or one that stays on workers.dev without deSEC, skips it. The agent runs npm run yolo -- provision media-dns --provider desec --zone <name>.dedyn.io, which prints the owner's steps at desec.io. The owner creates the token in deSEC's Token Management and runs npm run yolo -- provision media-dns --token-stdin in their own terminal, pasting the token there and never into a chat; it is checked with deSEC and stored without being shown. Then the agent runs npm run yolo -- deploy and npm run yolo -- doctor." }
  ],
  "settings": [],
  "resources": [
    "Two Worker vars, MEDIA_DNS_PROVIDER (default \"cloudflare\") and MEDIA_DNS_ZONE (default empty), which npm run yolo -- deploy renders from the instance file's media.dns. An instance file without media.dns gets the defaults and keeps its media names as before, so nothing needs to be provisioned or set."
  ],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.7.1 (2026-10-14)

Two fixes in the player. After a seek, a track change, or a quality change, the progress bar no longer stays marked as seeking while the video plays, so the controls hide again. And a seek no longer waits forever when the screen's connection to Yolo drops while Yolo prepares the stream for it.

### For the owner

- **The controls hide again after a seek, a track change, or a quality change.** Some seeks, track changes, and quality changes make the player load a new stream of the same video. Until that stream shows its first picture, a pulsing ring around the progress bar's dot takes the place of the spinner. Before this release, the new stream kept that ring for as long as it played: each time it paused to load more video, the ring came back instead of the spinner and stayed after the video played on, and the controls, which stay up while a seek is in progress, never hid. This lasted until the player loaded another stream. Now, once the first picture shows, the stream behaves like any other: a pause to load shows the spinner, which goes away when the video plays on, and the controls hide as usual. It happened in the car and in browsers. Quality changes can happen without a tap, because the player changes the quality by itself, for example lowering it after a stall on a slow connection.
- **A seek no longer gets stuck when the connection drops.** A seek to a point before where the current stream begins, such as before the start of a transcode that began part way through the video, pauses the player while Yolo prepares a new stream. If the screen's connection to Yolo dropped during that time, the new stream never reached the screen, and the screen stayed paused with the seek ring and its controls up, with no end. Now the screen asks for that stream again when it reconnects. If the stream has not arrived 10 seconds after Yolo prepared it, the screen checks its connection and, if the connection is dead, replaces it and asks again; while the connection is down, the seek waits. If the connection answers and the stream still does not arrive within another 10 seconds, the seek ends with "Couldn't skip there. Try again." This covers seeks only: a quality change, a track change, or an agent's play whose stream is lost the same way is not fixed yet.
- A screen keeps the player it loaded, so it gets these fixes the next time it loads the page. Settings > About shows the player's version on the row named Yolo.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, restart the node, deploy the Worker, then run `doctor`. There are no migrations to apply.
- **The node restarts, though no node code changed.** The fixes are in the player, which the Worker serves. The node reads its version when it starts, and `upgrade` waits for it to report 0.7.1, then requires `doctor` to find 0.7.1 on both the Worker and the node.
- **The internal protocol stays 1.** Nothing in the node's internal API changed, so a 0.7.0 Worker with a 0.7.1 node, and the reverse, play as before. The realtime messages did not change either: a screen asks again for a seek's stream with the stream request it already uses.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore.

### For contributors

- `npm run check`, and CI's `check:core`, now fail when a tracked file under `service/` names a provider. `scripts/provider-names.test.js` takes the names from the plugins under `plugins/`; only the 0001 and 0003 migrations and the migration test that converts 0.1 rows may name one. AGENTS.md stated the rule before, but nothing enforced it.
- The device-login test in `ops/test/auth.test.js` no longer fails now and then with "Unexpected end of JSON input": its fake `cf` now writes its state to a new file and renames it into place.
- New e2e tests, in the car and in the web profile's `<video>` engine: one holds a stream's video fragments after a seek built it and checks that the stall shows the spinner and that no seek mark stays once the video plays on; another drops the `load` of a seek's stream, closes the realtime socket (in the car, also leaves one silent as a connection that died unnoticed), and checks that the seek's stream plays after the reconnect.

### Migrations

None. Rolling back needs no D1 restore.

### New secrets and settings

None: no new Worker secrets, node `.env` settings, or Cloudflare resources.

### Human actions

None.

### Names

This release renames and removes no names. The names renamed in v0.5.0 (`LAN_DNS_TOKEN`, the welcome's `lan`, `/lan/probe`, the path name `tunnel`, and `/v1/owner/lan`) are still accepted; a later release removes them.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": [],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.7.0 (2026-10-14)

Videos start sooner, the player works like the YouTube app on a touch screen, and Back keeps a video ready to go on where it stopped. A screen that cannot reach the home node directly now plays through the relay instead of showing an error, unless the owner turned the relay off.

### For the owner

- **The relay is now the automatic fallback.** Settings > Your Yolo > Media paths > Relay through Cloudflare has three choices. Automatic, the default, sends a screen's media through your Cloudflare account only when no direct path from the home node works for that screen. On keeps the relay as the last path, as the old switch did. Off never relays. The upgrade keeps the relay On where it was on and Off where you turned it off yourself, and sets everyone else to Automatic. So if you never turned the relay on, media can now go through your Cloudflare account when no direct path works: look at the setting after the upgrade, and choose Off if you do not want that. A change of mode no longer asks for confirmation, and connected screens follow it at once. The card also shows the path each screen used last and how many streams took the relay in the last 7 days. With the relay Off, a screen that no path reaches says why and what fixes it, with a button that sets the relay to Automatic.
- **Faster starts.** The car's player starts once 3 seconds of video are buffered, instead of 15. Unless the relay is Off, a play no longer waits out checks of media paths that do not answer: a screen remembers what worked on each network, and on a new network it waits at most a second. For web links (the yt-dlp plugin), the home screen has the node look up its first three history items ahead, and the plugin reuses a lookup while its links stay valid, so a replay, a retry, or a recovery does not run yt-dlp again. In the maintainers' measurements, a Bilibili video tapped from history played after about 4 seconds instead of 12 on the web, and about 6 instead of 21 in the car. The costs: up to three yt-dlp lookups on the home machine for each home screen whose items are not looked up yet, and, on a connection that barely carries the stream, one early stall before the quality steps down.
- **While a video loads**, the screen shows its picture under a small spinner. Only after 8 seconds does one line say "Connecting to the home server…" or "Still loading…".
- **Touch controls like the YouTube app**, in the car and on phones. A tap shows the controls; another tap, or 3 seconds of playing, hides them; a tap never pauses by itself. Double-tap the left or right third of the picture to seek 10 seconds, swipe down to go back, and use the new previous and next buttons (previous when history has an earlier item, next when the queue has one). Outside the car, press and hold plays at twice the speed; in the car, a long press stays a tap. With a keyboard, Space or K, J and L, the arrow keys, F, and M work as on YouTube. The controls now fade after a tap on a menu or a button, and the audio button shows only when there is more than one track to choose.
- **Back keeps the video.** Back pauses and hides the player instead of stopping it. A tap on the now-playing bar, or a resume from a remote or an agent, goes on at once from the same place without loading again, and the bar shows the paused frame. The home node keeps that video's stream open until another video plays, the video is stopped or moved to another screen, or the page closes.
- **Danmaku looks and moves like Bilibili's own player:** in the top quarter of the picture, in smaller text with a thin outline, with comments entering one at a time, and, at normal density, without the comments Bilibili ranks low. A screen that never changed its danmaku settings takes the new defaults; settings chosen on a screen stay.
- **iPhone.** The fullscreen button opens the iPhone's own fullscreen player, with the selected subtitles; danmaku does not show there. Add to Home Screen opens Yolo without the browser's bars. It pairs as a screen of its own, because iOS keeps a home-screen app's storage apart from Safari's.
- Agents' `get_frame` and `get_storyboard` now read HLS videos on a node whose ffmpeg is older than 7, such as Ubuntu 24.04's 6.1, where they answered "No frame could be read". In the car, the picture and sound of fMP4 HLS, such as the node's own transcodes, now play in sync; they were up to 45 ms apart.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, apply migration 0008, restart the node, deploy the Worker, then run `doctor`. Between the migration and the deploy, the 0.6 Worker already relays for owners the migration made Automatic, as the last path their screens try.
- **The internal protocol stays 1.** The node's internal API gains one endpoint, `POST /internal/v1/warm`, and optional fields (the router mapping's `requestedPort` and a timed comment's `weight`). No request or response that 0.6 sends or reads changed shape, and no endpoint was removed. A 0.6 Worker with a 0.7 node plays as before. A 0.7 Worker with a 0.6 node also plays as before: the node answers `/warm` with 404, which the Hub ignores, so only the look-ahead of history items waits for the node's restart.
- **Rollback** runs the Worker first, then the node, and needs no D1 restore. After a rollback, 0.6's settings show the relay On for owners the upgrade made Automatic, and 0.6's `doctor` warns about it; the owner turns it off there if they want it off. A relay turned off under 0.6 stays Off after the next upgrade.
- **`npm run yolo -- auth`** is new and optional. It signs in to Cloudflare with `cf`'s device login, which the owner approves on any device, a phone included, and stores one account API token in `.yolo/cloudflare-token.json` (mode 600), which every wrangler that the operator's commands start then uses. Without it, wrangler keeps its own login (`wrangler login`), so an existing instance needs nothing new. Whoever can read that file can deploy and change D1, KV, the tunnel, and the zone's DNS. `doctor` now names the credential wrangler uses and whether it grants each operation.
- `doctor` reports the relay's mode and its streams of the last 7 days as information, and fails only when the relay is Off and no direct path works. `deploy` ends by naming the media path that works and, when remote direct play is not reachable, the router step; neither fails the deploy.

### For contributors

- The plugin API gains an optional source method, `warm(source, context)`, which resolves an item ahead for a device; the node runs one at a time, in the background, and ignores failures. A timed comment may carry `weight`, the provider's rank from 0 to 10; screens hide those below 3 at normal density.
- The MCP SDK is 2.3.1, and agents 0.28.1. The 34 tools, their input schemas, and the negotiated protocol versions are unchanged, so no agent reconnects; only the descriptions of `get_status` and of two `set_danmaku` fields changed. The SDK packages are now Apache-2.0.
- CI uses `actions/checkout` and `setup-node` v7 and runs on any branch with `gh workflow run CI --ref <branch>`. Also updated: mediabunny 1.61.3, Playwright 1.64.0, Vite 8.3.4, and better-sqlite3 13.0.3.

### Migrations

D1 `0008_relay_mode` adds the column `relay_mode` (`auto`, `on`, or `off`) beside `relay` in `media_settings`. A row with `relay = 1` becomes `on`. A row with `relay = 0` becomes `off` only where the owner chose it: they had accepted the relay's warning before, or their user predates migration 0006, which gave them the relay on. Every other row becomes `auto`, and its `relay` becomes 1. The previous release reads only `relay`, so it keeps working and relays for `auto` owners as the last path. Rolling back needs no D1 restore.

### New secrets and settings

None: no new Worker secrets, node `.env` settings, or Cloudflare resources. The token file of `npm run yolo -- auth` is optional.

### Human actions

None. An owner who does not want media to go through Cloudflare when no direct path works sets the relay to Off, as described above.

### Names

This release changes these names without keeping the old ones:

- `get_playback_health`: the media path's `relayOn` (true or false) is now `relayMode` (`auto`, `on`, or `off`).
- `/v1/owner/media`: `relay` takes `auto`, `on`, or `off` (true and false still mean on and off), and `acceptRelayWarning` is no longer needed. The answer drops `warning` and `relay.acceptedAt`, and adds `relay.mode`, `relay.note`, `screens`, and `streams`.

The names renamed in v0.5.0 are still accepted; a later release removes them, so move to the new names now:

- `LAN_DNS_TOKEN` → `MEDIA_DNS_TOKEN`
- The welcome's `lan` → `media.paths`; `/lan/probe` → `/edge/probe`; the path name `tunnel` → `relay`; `/v1/owner/lan` → `/v1/owner/media`

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0008_relay_mode"],
  "secrets": [],
  "settings": [],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": []
}
```

## v0.6.0 (2026-10-13)

An instance no longer needs a domain, and agents can now look at and understand what plays. Without a domain, Yolo runs on the account's workers.dev subdomain and the node plays from the home's public address under its own certificate ([no-domain deployment](.agents/notes/implemented/feature/2026-10-13-no-domain-deployment.md)). Agents get frames, storyboards, transcripts, chapters, details, playback health, and viewers' timed comments; covers show in their chats; Bilibili's danmaku plays over the picture; and a browser gets the resolution its screen and media path carry instead of 720p.

### For the owner

- **No domain needed.** `npm run yolo -- init` without `--domain` serves a new instance on the account's workers.dev subdomain, at zero cost. Registering a subdomain stops for the owner's approval, because its name is public for good. Without a domain, remote direct play certifies the home's public IPv4 address on the node with a Let's Encrypt short-lived certificate and serves `https://<address>:9444`; the address enters Certificate Transparency logs. The node asks the router for port 80 only while a certificate order runs; a router that refuses needs one forward, which Settings > Media paths names. At home, a screen plays from that address only where the router loops back to it, and its settings say whether it does; a domain adds LAN direct play. An existing instance keeps its domain: its instance file is read as the domain tier without change.
- **Fewer KV writes**, which matters on Workers Free's 1,000 a day. Realtime tickets live in the user's Hub instead of KV, so a reconnecting screen costs no KV write, and the cron run writes a media name's state when it changes and otherwise once an hour, instead of on every 5-minute run. During the Worker deploy, a ticket from the previous Worker fails once and the screen asks for a new one.
- **Agents see what plays.** `get_frame` returns one JPEG of a video at a moment, by default the item playing now at its position; `get_storyboard` returns one labelled grid of evenly spaced frames (12 by default, at most 30). The node reads them with ffmpeg, or from the source's own storyboard images when its plugin offers them; no screen is involved. Each agent may take 20 frames and 20 storyboards a minute.
- **Agents understand what plays.** `get_transcript` and `search_transcript` read the item's text subtitles or captions (an item without them has no transcript, and search matches words, not meaning); `get_chapters` lists chapters and intro and credits markers, and `skip` seeks past the intro or to the next or previous chapter; `get_item` gives the source's details, the tracks, the owner's progress, and the cover; `get_playback_health` gives a screen's stream, cap, media path, buffer, throughput, stalls, and short hints.
- Existing agent grants cover every new tool: `skip` and `set_danmaku` need the control scope and the others need read, so no agent reconnects. The consent page now says that read includes pictures from your videos.
- **Covers show in agents' chats.** MCP results carry each thumbnail as a signed link on the instance's address, `/i/<token>`, which loads without a credential and never expires, so covers keep working in old chats. Anyone who holds a link sees that one cover until the owner resets image links; a reset makes every earlier link answer 410 within 30 seconds. A copy that a client already cached outlives the reset.
- **Danmaku.** Bilibili videos play with their viewers' timed comments, drawn over the picture in both engines without overlapping. A button in the controls, shown while the item has comments, turns them on and off; Settings > This screen holds density, opacity, area, and text size. Agents read the comments around a moment with `get_comments` and change a screen's danmaku with `set_danmaku`.
- **Vimeo links play without a Vimeo account**: when Vimeo's page asks for a sign-in, the yt-dlp plugin asks Vimeo's embed player instead. Vimeo's subtitles load, and its automatic captions are marked as such. A video whose HLS needs a DRM key is refused at once as DRM-protected, instead of failing on the screen or retrying without end.
- **The picture a browser can carry.** A browser asks for its screen's short side in physical pixels, rounded to 720, 1080, 1440, or 2160 lines; the car stays at 720p H.264. For web video, the yt-dlp plugin takes the best format up to that height (fast motion at most 1440p), H.264 first and then the other codecs the browser announced, so Chrome on a 1440p screen gets YouTube's 1440p60 AV1 and Safari without AV1 keeps 1080p H.264. Plex gives a browser its picture size wherever the path's ceiling carries more than 720p (1080p from 8 Mbps, 1440p from 12, 2160p from 20); the car, and any path under 8 Mbps such as the relay at its default 4,800 kbps, keep Plex's 720p ladder. The node also drops HLS variants taller than the device asks for. A screen under 900 physical pixels on its short side now direct-plays originals only up to 720p.
- **Each media path has its own ceiling.** On the LAN, `LAN_MAX_VIDEO_KBPS` (200,000, unchanged); on remote direct play, the new `WAN_MAX_VIDEO_KBPS` (20,000), where 0.5 used the relay's 4,800; on the relay, `STREAM_MAX_VIDEO_BITRATE_KBPS` (4,800). Adaptive quality gains rungs at 6,000, 9,000, and 13,000 kbps, so a stall on a direct path need not drop to 4 Mbps.

### For the operator

- **Upgrade order**, which `npm run yolo -- upgrade` follows: back up D1, apply migration 0007, restart the node, deploy the Worker, then run `doctor`. Every change in this release agrees with that order. Migration 0007 adds a table that 0.5 never reads. The node goes before the Worker, because the 0.6 Worker asks the node for frames, storyboards, transcripts, chapters, details, and comments, and, on an instance without a domain, for the address certificate, which a 0.5 node answers with an error. The Worker deploy brings the two new rate-limit bindings. A rollback runs the other way, the Worker first and then the node, and needs no D1 restore.
- **The internal protocol stays 1.** Every change to the node's internal API adds an endpoint (`/internal/v1/frame`, `/storyboard`, `/details`, `/chapters`, `/transcript`, `/comments`) or an optional field; no request or response that 0.5 sends or reads changed shape, and no endpoint was removed. A 0.5 Worker with a 0.6 node plays as before. A 0.6 Worker with a 0.5 node also plays as before, but the new tools that need the node fail: `get_frame`, `get_storyboard`, and `get_comments` answer that the media node runs a release without them and must be upgraded, and `get_item`, `get_transcript`, `search_transcript`, `get_chapters`, and `skip` answer `not_found` ("No such endpoint") until the node restarts. `get_playback_health` and `set_danmaku` need only the Worker; a screen applies `set_danmaku` only once it runs the 0.6 player.
- **New Worker bindings:** the rate limits `FRAME_LIMIT` (namespace 4203: 20 frames and 20 storyboards a minute per agent) and `IMAGE_LIMIT` (namespace 4204: 120 image-link requests a minute per address). `npm run yolo -- deploy` creates both from the config; nothing needs to be provisioned. The rendered config also routes `/i/*` to the Worker, turns preview URLs off on both tiers so the Worker answers on one origin, and sets the var `WAN_CERTIFICATE` from the instance file's `media.wan.certificate` (`name` with a domain, `ip` without one).
- **Image links** are sealed with keys derived from `NODE_SECRET`, so rotating `NODE_SECRET` also ends every image link. After a rollback to 0.5, the links that agents got from 0.6 do not load; they work again after the upgrade is repeated, because the key version stays in D1.
- **`npm run yolo -- provision media-dns`** creates `MEDIA_DNS_TOKEN` with Cloudflare's CLI `cf`, under a profile of its own that the owner signs in with one browser consent, and stores it with `wrangler secret put` on stdin without printing it. Run again, it keeps the Worker secret that exists; `--rotate` replaces it. Without `cf`, it prints a pre-filled dashboard page.
- **New `doctor` checks:** the account's workers.dev subdomain against the instance's host, whether the player's page is cross-origin isolated, and the account's busiest day of yesterday and today (UTC) against Workers Free's daily limits, which warns from half of a limit and never fails, because doctor cannot tell the account's plan and Workers Paid has no such limits. The KV writes that 0.5 made before the upgrade count, so the first `doctor` after the upgrade can warn on `cloudflare.limits` for up to two days. Reading the account's usage needs a token with Account Analytics Read: `CLOUDFLARE_API_TOKEN`, or wrangler's login.
- Playback health costs some Durable Object storage writes: about one every 15 seconds for each playing screen, and two for each stream load.

### For contributors

- The plugin API gains five optional source methods: `subtitle(source, trackId)` for WebVTT text, `chapters(source)`, `details(source)`, `storyboard(source)`, and `comments(source, { start, end })`. The core normalizes their answers and names no provider. `plugins/source-example` shows all but `storyboard` from its options; the yt-dlp plugin offers a site's storyboard sprites.
- The README's Mermaid diagram is replaced by a designed one. Its source is `.github/readme/architecture.html`, and `node scripts/render-readme-diagram.js` renders it with Chrome through Playwright.
- The two test files that create scratch git repositories drop every `GIT_*` variable first, so tests under a hook or `git rebase --exec` no longer change the real repository's config.

### Migrations

D1 `0007_image_links`: one row per user with the key version that image links are sealed with; a reset adds one. The previous release never reads it. Rolling back needs no D1 restore.

### New secrets and settings

- No new Worker secrets. `MEDIA_DNS_TOKEN` stays optional and applies only to an instance with a domain, for LAN and remote direct play by name; `provision media-dns` now creates it.
- New node settings in `.env`, all optional: `WAN_MAX_VIDEO_KBPS` (default 20000, at least 500); and, only without a domain, `WAN_CHALLENGE_PORT` (default 9480; 0 leaves only TLS-ALPN-01, which needs `WAN_EXTERNAL_PORT=443`) and `WAN_CHALLENGE_MAPPING` (`auto` or `manual`; default `WAN_MAPPING`'s value).

### Human actions

- Image links: if a cover link reached someone it should not, the owner resets image links in Settings > Your Yolo > Image links > Reset, or the operator runs `npm run yolo -- image-links reset`.
- On a home upload slower than about 20 Mbps, the owner lowers `WAN_MAX_VIDEO_KBPS` in `.env` below the upload and restarts the node, because remote direct play now uses up to 20 Mbps.

### Names renamed in v0.5.0, still accepted

The v0.5.0 entry said the next release would remove these names; v0.6.0 still accepts them. A later release removes them, so move to the new names now.

- `LAN_DNS_TOKEN` → `MEDIA_DNS_TOKEN`
- The welcome's `lan` → `media.paths`; `/lan/probe` → `/edge/probe`; the path name `tunnel` → `relay`; `/v1/owner/lan` → `/v1/owner/media`

This release renames and removes no names.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0007_image_links"],
  "secrets": [],
  "settings": [
    { "name": "WAN_MAX_VIDEO_KBPS", "required": false, "how": "The video bitrate ceiling on remote direct play: 20000 by default (at least 500), where 0.5 used the relay's 4800. When the home's upload is slower than about 20 Mbps, the owner sets it below the upload in .env (for example WAN_MAX_VIDEO_KBPS=8000) and the node is restarted with npm run yolo -- service restart node." },
    { "name": "WAN_CHALLENGE_PORT", "required": false, "how": "Only on an instance without a domain: the node's port for the CA's HTTP-01 check, which the router's port 80 reaches while a certificate order runs (default 9480). 0 leaves only TLS-ALPN-01, which needs WAN_EXTERNAL_PORT=443." },
    { "name": "WAN_CHALLENGE_MAPPING", "required": false, "how": "Only on an instance without a domain whose router will not map port 80: the owner forwards TCP port 80 to the node's WAN_CHALLENGE_PORT and sets WAN_CHALLENGE_MAPPING=manual in .env. The default is WAN_MAPPING's value." }
  ],
  "resources": [
    "Two Workers rate-limit bindings, FRAME_LIMIT (namespace 4203: 20 frames and 20 storyboards a minute per agent) and IMAGE_LIMIT (namespace 4204: 120 image-link requests a minute per address), which npm run yolo -- deploy creates from the config; nothing needs to be provisioned."
  ],
  "node": "restart",
  "rollback": "code",
  "human": [
    "Image links: covers in agents' chats are now links that anyone holding one can open, and they never expire. If one reached someone it should not, the owner resets them in Settings > Your Yolo > Image links > Reset (or the operator runs npm run yolo -- image-links reset); every earlier link stops working within 30 seconds, and agents get new links on their next call.",
    "Remote direct play's ceiling rises from 4800 to 20000 kbps, so a browser away from home can draw up to 20 Mbps from the home's upload. If the upload is slower than about 20 Mbps, the owner lowers WAN_MAX_VIDEO_KBPS in .env below it and restarts the node."
  ]
}
```

## v0.5.0 (2026-10-13)

Media leaves the Worker. Relaying video through the Cloudflare Worker is most likely outside Cloudflare's terms on Free, Pro, and Business zones, so screens now play straight from the media node, at home over the LAN and away through a router port, and the Worker relays media only while the owner has the relay on ([media off the Worker](.agents/notes/implemented/architecture/2026-10-13-media-off-the-worker.md)). The player also stops loading anything from other hosts.

### For the owner

- **Remote direct play.** With remote access on in Settings > Media paths, a screen anywhere, the car on LTE included, plays from the node through one port of the home router, under its own DNS-only name with its own certificate. The node asks the router for that port by PCP, NAT-PMP, or UPnP IGD, renews it, and removes it when it stops or remote access goes off; a router without those protocols needs a port forward and `WAN_MAPPING=manual`. The node detects carrier-grade NAT, where remote direct play cannot work, and the Worker checks from outside the home that the port answers.
- **Each screen picks its path:** the home network, then remote direct play, then the relay if it is on. A stream that fails on its path continues on the next one at the same position. Settings show each screen's path and why the others failed, and device telemetry records it (`media_probe`, `media_path`, `media_path_fallback`).
- **The relay is off on a new instance.** Turning it on in Settings > Media paths shows a warning about Cloudflare's terms that the owner must accept. With no path and the relay off, playing says what each path needs (`media_unreachable`), to agents too.
- **The relay stays on after this upgrade** for an existing instance, so a car that plays away from home through the relay keeps working until remote direct play works. Turn it off in Settings > Media paths once Remote direct play says "Ready"; `yolo doctor` warns while it is on.
- The remote listener faces the internet with nothing in front: it serves only token-authorized media and its probe under its own name, limits each address, and logs no URL. Turning remote access off closes it.
- **Nothing loads from another host.** The Japanese and Korean subtitle fonts come from Yolo's own origin instead of Google Fonts, and web-video thumbnails come through `/v1/thumbnail` and the node instead of the source's image server. The node fetches only public http(s) addresses, checked again on each redirect, and only raster images of at most 4 MiB, so a thumbnail on a private address shows a placeholder; a source whose images are on the home network needs artwork variants.

### For the operator

- Upgrade in the usual order, which `npm run yolo -- upgrade` follows: back up D1, apply migration 0006, restart the node, deploy the Worker, then run `doctor`.
- The internal protocol stays 1: each half keeps working with the other half's previous release, so neither refuses the other during the upgrade or a rollback. A 0.4 Worker with a 0.5 node plays as before, but the node no longer answers `/internal/v1/renderers`, so the old Worker logs `renderers_failed` and, while no screen is online, refuses with `node_offline` instead of `device_offline`. A 0.5 Worker with a 0.4 node plays over the LAN and the relay; thumbnails show placeholders and remote direct play cannot start until the node restarts.
- The zone token is now the Worker secret `MEDIA_DNS_TOKEN`. `LAN_DNS_TOKEN` keeps working until the next release; to move, store the same token under the new name and delete the old one.
- New node settings, all optional: `WAN_PORT` (9444; 0 turns remote direct play off on the node), `WAN_MAPPING` (`auto` or `manual`), `WAN_EXTERNAL_PORT`, `WAN_GATEWAY`, `WAN_ADDRESS`, and `WAN_IPV6`.
- `doctor` reports the remote listener, its router port, carrier-grade NAT, the check from outside, and whether the relay is on; `get_status` reports the relay and remote access.

### For contributors

- The README is new: it leads with what the owner controls and who sees what.
- The end-to-end suite keeps only the journeys that unit tests cannot prove (23 tests in about 280 s, from 32 in 579 s), and the LAN fallback test no longer flakes. A new test fails when the player's build or an owner page references another host.

### Migrations

D1 `0006_media_settings`: the owner's media path switches. It gives the users that exist when it runs the relay on. Rolling back needs no D1 restore.

### New secrets and settings

- `MEDIA_DNS_TOKEN`, optional: replaces `LAN_DNS_TOKEN` for LAN and remote direct play.
- `WAN_*` in `.env`, optional: see `.env.example`.

### Human actions

- To play away from home without the relay: turn on Remote direct play in Settings > Media paths; forward TCP 9444 to the node only if the card says the router made no mapping.
- Once Remote direct play says "Ready", turn the relay off in Settings > Media paths.

### Removed names

- The names renamed in v0.4.0: the node no longer reads the `X-Drive-In-Prefetch` header or writes `#EXT-X-DRIVE-IN-*` tags, and nothing reads `DRIVEIN_ENV_FILE`. A car tab still running a player from before v0.4.0 must reload.
- Node renderers, which never shipped: the node's `/internal/v1/renderers` and `/internal/v1/sessions/:id/control`, the prepare body's `renderer`, and the `nodeOnline` and `via` fields of device lists (`list_devices`, `/v1/devices`, settings). `get_status` still reports the node.

### Renamed names, accepted until the next release

- `LAN_DNS_TOKEN` → `MEDIA_DNS_TOKEN`
- The welcome's `lan` → `media.paths`; `/lan/probe` → `/edge/probe`; the path name `tunnel` → `relay`; `/v1/owner/lan` → `/v1/owner/media`

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0006_media_settings"],
  "secrets": [
    { "name": "MEDIA_DNS_TOKEN", "required": false, "how": "Only for LAN or remote direct play. An instance with LAN_DNS_TOKEN keeps working until the next release removes that name; before then the owner stores the same token with npm run wrangler -- secret put MEDIA_DNS_TOKEN and deletes the old one with npm run wrangler -- secret delete LAN_DNS_TOKEN. Otherwise the owner creates a Cloudflare API token with Zone Read and DNS Edit on the hostname's zone and stores it the same way (skills/yolo-deploy)." }
  ],
  "settings": [
    { "name": "WAN_MAPPING", "required": false, "how": "Only on a router without PCP, NAT-PMP, or UPnP IGD: the owner forwards TCP 9444 to the node and sets WAN_MAPPING=manual in .env (.env.example lists WAN_PORT, WAN_EXTERNAL_PORT, WAN_GATEWAY, WAN_ADDRESS, and WAN_IPV6)." }
  ],
  "resources": [],
  "node": "restart",
  "rollback": "code",
  "human": [
    "Remote direct play, to play away from home without the relay: the owner turns it on in Settings > Media paths (it exposes one port of the home that serves only token-authorized media); the node maps the router port itself, and a router without PCP, NAT-PMP, or UPnP IGD needs a forward of TCP 9444 and WAN_MAPPING=manual.",
    "The relay stays on for this existing instance after the upgrade: once Settings > Media paths says Remote direct play is Ready, the owner turns the relay off there, because relaying video through the Worker is likely outside Cloudflare's terms."
  ]
}
```

## v0.4.0 (2026-10-13)

The first tagged release. It covers everything since the project became Yolo, and an owner's agent can now deploy, upgrade, and roll back an instance from release tags.

### For the owner

- One player at the site root. The player (car profile) decodes to a `<canvas>` in the Tesla browser; in any other browser, iPhone included, the web profile plays through the browser's `<video>` with Picture-in-Picture and lock-screen controls and is a remote for whichever screen is playing.
- Agents search, play, and control playback over MCP once the owner approves them with a passkey. Screens pair by scanning a QR code.
- Yolo keeps one history with resume, a queue, and playlists for every screen, and resumes after a wake with sound when the browser allows it.
- Plex and web video (yt-dlp) are source plugins. At home, screens can play straight from the node (LAN direct play), where Plex originals play as they are. Quality adapts to the connection.
- Security: a passkey sign-in returns only to a path on Yolo's own origin; media tokens, tickets, and pairing codes stay out of Workers Logs; unauthenticated routes are rate-limited per address; and the canvas engine no longer retries a failing segment forever.

### For the operator

- `service/control/wrangler.jsonc` is a template. An instance's domain, D1 and KV ids, and Workers VPC service live in the ignored `yolo.instance.json`, and deploys use the rendered `service/control/wrangler.instance.jsonc`.
- `npm run yolo -- <command>` sets up (`init`, `provision`, `migrate`, `deploy`, `service`), checks (`doctor`), upgrades, and rolls back an instance; the skills in [`skills/`](skills/) walk an agent through each task.
- Every package is 0.4.0. The Worker reports its version, internal protocol, and migration level at `/.well-known/yolo`, and the node accepts the control plane's protocol and the one before.
- `npm run owner-code` works from checkouts with long paths, and the node explains a missing `NODE_SECRET`.
- An instance deployed before v0.4.0 kept its values in `service/control/wrangler.jsonc`. Before upgrading, write them to `yolo.instance.json` with `npm run yolo -- init --import-wrangler <a copy of the old wrangler.jsonc>` ([`skills/yolo-upgrade`](skills/yolo-upgrade/SKILL.md)).

### Migrations

D1 `0001_init` through `0005_device_kind_other`. Rolling back needs no D1 restore.

### New secrets

- `NODE_SECRET`, required: shared by the Worker and the node. `npm run yolo -- init` writes it to `.env`, and `npm run yolo -- deploy` uploads it to the Worker.
- `LAN_DNS_TOKEN`, optional: turns on LAN direct play. The owner creates a Cloudflare API token that can edit the zone's DNS and stores it with `npm run wrangler -- secret put LAN_DNS_TOKEN`.

### Human actions

- Approve the Cloudflare login (`npx wrangler login`).
- On a new instance, create the tunnel in the Cloudflare dashboard and hand over only its token.
- On a new instance, or to reset passkeys, create the owner's passkey with the 6-digit code from `npm run owner-code`; the code replaces every existing passkey.
- On the Workers Paid plan, set a budget alert in the Cloudflare dashboard.

### Renamed names, accepted until the next release

v0.4.0 uses the new names and still accepts the old ones; 0.5 removes the old ones.

- `X-Drive-In-Prefetch` → `?prefetch=1`
- `#EXT-X-DRIVE-IN-*` → `#EXT-X-YOLO-*`
- `DRIVEIN_ENV_FILE` → `YOLO_ENV_FILE`

The node no longer reads `DRIVEIN_RUNTIME_DIR`; set `YOLO_RUNTIME_DIR` instead.

```yolo-upgrade
{
  "protocol": 1,
  "migrations": ["0001_init", "0002_drop_init_codes_used", "0003_plugin_sources", "0004_device_pairing", "0005_device_kind_other"],
  "secrets": [
    { "name": "NODE_SECRET", "required": true, "how": "npm run yolo -- init writes it to .env; npm run yolo -- deploy uploads the same value to the Worker." },
    { "name": "LAN_DNS_TOKEN", "required": false, "how": "Only for LAN direct play: the owner creates a Cloudflare API token with Zone Read and DNS Edit on the hostname's zone and runs npm run wrangler -- secret put LAN_DNS_TOKEN (skills/yolo-deploy)." }
  ],
  "settings": [],
  "resources": [
    "A D1 database, a KV namespace, a tunnel, and a Workers VPC service, which npm run yolo -- provision creates; the Hub Durable Object, a 5-minute cron trigger, and two Workers rate-limit bindings, which npm run yolo -- deploy creates from the config."
  ],
  "node": "restart",
  "rollback": "code",
  "human": [
    "Cloudflare login: the owner approves `npx wrangler login`, or gives the agent an API token (skills/yolo-deploy).",
    "Tunnel, only on a new instance: the owner creates it in the Cloudflare dashboard (Workers VPC > Tunnels > Create) and hands over only its token for `npm run yolo -- provision tunnel --token-file <file>`.",
    "Passkey, only on a new instance or for a reset the owner asks for: the owner creates it at /login with the 6-digit code from `npm run owner-code`, which replaces every existing passkey.",
    "Budget alert, only on the Workers Paid plan: the owner sets one in the Cloudflare dashboard (Manage Account > Billing > Billable Usage > Set Budget Alert)."
  ]
}
```
