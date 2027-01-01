# Agent Note: A home that recommends from what was watched

Status: implemented

English | [中文](2027-01-01-home-recommendations.zh.md)

## Problem

The home screen was a stack of equal rows over a black page: what was being watched, then every movie and every show in the library's order. Nothing said what to watch next, what had just arrived, or why a title might suit the person looking, so a library of hundreds read as a folder. Netflix, Plex, and the Apple TV app open with one large picture and the facts a choice needs, then rows that each give a reason.

## Decision

The home opens with a large picture of one title at a time, and has rows drawn from the owner's libraries by what the profile watched in Yolo. The media node chooses them, and every screen draws the same answer.

### What the home shows

| Place | What it holds |
|---|---|
| The large picture | Up to five titles never started, in turn from what suits the profile and what was added in the last 30 days, each with its reason, facts, synopsis, **Play**, and **Details**. Only titles with a wide picture |
| Continue Watching | As before, right under the picture |
| Recently added | What came into the libraries in the last 120 days and was not started, the newest first |
| Recommended for you | The best scores. Only with a play to go by |
| Because you watched … | Up to two rows, for the titles played last that have at least four like them |
| A genre | Up to two rows, of the genres the profile watches most |
| Movies, TV Shows | As before, with See all |

A row needs four titles. A title stands in one of the large picture, the recommended row, the reasoned rows, and the genre rows, never two; what was just added may also be in one of them. **Play** on a show plays its first episode not watched.

### How a title scores

[`home.js`](../../../../service/node/src/home.js) gives each title a vector of its series (by the start of its name), genres, directors, and first ten cast members. A part weighs more the fewer titles in the library have it, up to a point, so that one actor in common does not outweigh the genres, and one no other title has is left out, since it can only make the title look unlike everything. The profile's taste is the sum of the vectors of what it played, each weighed by how much of it was played and halved every 60 days; a play counts past a fifth of the title or five minutes. What the library marks as watched, with no play in Yolo, counts a little. A title's score is its likeness to that taste (the cosine), with smaller parts for its rating, how lately it was added, and a number that changes each day, so the home is not the same five titles for a month; that number is small, or the home would be another one each day. Of titles nearly the same, such as the parts of a trilogy, the large picture shows one, and in the recommended and genre rows the others come after the rest. “Because you watched” needs a genre or the series in common. Started, watched, and dismissed titles are left out.

### Who does what

- **The source** puts what its listing already says about a movie or a show in `about` and says with `backdrop` whether it has a wide picture. The home asks for each title `full`, with every genre and its people, since a listing may say only a few: Plex's has two genres and three people of each, too few to find what is alike ([source plugin API](../architecture/2026-10-11-source-plugin-api.md)). A matched metadata work fills both in for a source that has neither.
- **The control plane** answers `GET /v1/home/rows`: it sends the profile's plays and dismissals to `POST /internal/v1/home/rows`, then lays history and the screen's language over the answer. An older node has no such route, and the home then has neither the picture nor the rows.
- **The node** reads at most the 1,000 newest titles of each movie and show library and keeps them for 10 minutes, after which it still answers at once and reads them again behind. It keeps nothing of the plays.
- **The web player** draws the answer in [`home-rows.js`](../../../../clients/player/src/home-rows.js) and keeps the last one on the device, so a start shows it before Yolo answers. The pictures take turns every nine seconds until the person touches them. They stand still in the car, where the in-car design rules out a page that moves by itself, and with reduced motion; a swipe or a dot turns them there.
- **The Apple apps** read the answer with [`Home.swift`](../../../../clients/apple/YoloKit/Sources/YoloKit/Home.swift) and draw the same order of rows. The iPhone and iPad picture runs under the status bar and a swipe turns it. The Apple TV has the rows without the large picture.

## Alternatives considered

- **A model picks the titles.** It costs the owner's quota on every home, answers in seconds rather than milliseconds, and leaves an instance without a model with no recommendations. The scores need neither, and a model's picks can join the same answer later ([living home](../../proposed/feature/2026-11-04-living-home-and-media-pool.md)).
- **What other people watched.** A private instance has one household's plays, too few to compare people by, and sending them to a service breaks the promise that they stay with the owner.
- **Plex's own hubs.** They cover one source, know nothing of what was played through Yolo or of profiles, and would put a provider's rows in the core.
- **Trailers playing in the large picture.** They need a second stream beside the one playing elsewhere, sound the person did not ask for, and a decoder in the car.
- **The scores in the control plane.** It would read whole libraries through the tunnel to draw a home.

## Consequences

- A library whose titles carry no genres or people gets Recently added and the rows it had before.
- A synopsis is in the library's language, whatever the screen's.
- The first home after the node starts waits for the libraries to be read once.
