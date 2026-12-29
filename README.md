# RiftPulse Mobile Showcase

Note: This is a public showcase, not the actual RiftPulse application. All match data, player statistics, and fantasy rankings are simulated mock data for demonstration purposes.

RiftPulse is a mobile-first League of Legends esports companion. Browse match dates, switch between games and team stats, follow play-by-play, and explore player performance and fantasy rankings by role.

This public showcase comes from the latest private beta. It runs on simulated matches without credentials or backend setup. Accounts, discussion writes, and release controls are available in the private beta.

| Match schedule | Fantasy rankings |
| --- | --- |
| ![Match schedule](matches-preview.png) | ![Fantasy rankings](fantasy-preview.png) |

[Try the live demo](https://tylersnow-dev.github.io/riftpulse-showcase/) in your browser.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm --prefix mobile ci
npm run dev
```

Open the local URL printed by Vite. To try the production build locally, run `npm run build` followed by `npm run preview`.

## Explore

- Open a completed match to see its games, team lineups, and play-by-play.
- Tap a player to view their performance for that game. Swipe right to return.
- Open **Fantasy** for rankings and role filters. The scoring model compares individual contributions against team averages without awarding points for winning.
- Tap a bookmark to save a match in your browser.

Built with React, TypeScript, Vite, and Capacitor. RiftPulse is an independent project. League of Legends and related marks belong to Riot Games.
