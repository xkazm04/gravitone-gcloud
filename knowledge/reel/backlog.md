# Reel backlog

Ideas for `/reel`. Each passed the continuity gate **on paper**: the step counts, lead changes and licences
below were written from memory on 2026-11-17 and are unverified until `pipeline/reel.mts data` has measured
the real table and the source's terms have been read. The gate (registry `data-video-virality`,
`continuity-gate`): about 60 real steps, five entities on screen, two lead changes, fifteen overtakes, 5 to
15 dated events.

A measured line is added under an idea when a table for it has been through `data`.

## Open data, passes on paper

| # | Reel | Steps | What moves | Source and licence to confirm |
|---|---|---|---|---|
| 1 | Most-viewed person on Wikipedia, day by day, 2015-2026 | ~4,000 daily | The leader changes constantly; deaths, elections and finals are the event cards | Wikimedia pageviews API (CC0) |
| 2 | US electricity by source, monthly, 1973-2026 | ~640 | Gas passes coal, wind passes hydro, solar climbs from zero | EIA (US public domain) |
| 3 | Orbital launches by country and company, launch by launch, 1957-2026 | ~6,800 events | USSR and USA trade the lead; SpaceX goes from nothing to first | GCAT (CC BY) |
| 4 | F1 all-time wins, race by race, 1950-2026 | ~1,150 | Fangio, Clark, Stewart, Prost, Schumacher, Hamilton | f1db (CC BY 4.0) for a published cut |
| 5 | Premier League all-time table, matchday by matchday, 1992-2026 | ~1,300 | The chase under Man Utd; Man City's climb | openfootball (public domain) |
| 6 | US airlines by monthly passengers, 1990-2026 | ~430 | Mergers, Southwest's rise, the 2020 collapse and recovery | BTS T-100 (US public domain) |
| 7 | Stack Overflow questions per language, monthly, 2008-2026 | ~215 | Python passes Java and JavaScript, then every bar falls after Nov 2022 | Stack Exchange dump (CC BY-SA) |
| 8 | US baby names, yearly, 1880-2025 | 145 yearly | Constant turnover in the top 10; passes only on the long-series rule | SSA (US public domain) |
| 9 | GitHub stars of AI projects, daily, 2022-2026 | ~1,400 | Spikes and overtakes among projects that did not exist a year earlier | GH Archive |
| 10 | Windows versions' share, monthly, 2009-2026 | ~200 | XP, 7, 10, 11 crossing; a share stream, not a race | StatCounter (CC BY-SA) |

**4, measured 2026-11-17** (`foundry-out/reels/f1-wins`, Jolpica-F1 cache, 1950-2025): 1,149 race steps, 40
entities, 10 on screen, 8 lead changes (Farina, Fangio, Ascari, Fangio, Clark 1968, Stewart 1973, Prost
1987, Schumacher 2001, Hamilton 2020), 96 overtakes, 12 events. Passes. Jolpica's terms were not confirmed
for commercial use, so that table is a proof only; a published cut rebuilds it from f1db.

## Measured 2026-11-23

| # | Reel | Steps | What moves | Source and licence |
|---|---|---|---|---|
| 21 | World Cup goals by nation, match by match, 1930-2026 | 1,068 matches | Brazil lead from 1950 until Germany pass during the 7-1 of 2014; four more swaps to 2026 | openfootball/worldcup.json (CC0, read) |
| 22 | Eurovision points in grand finals, final by final, 1957-2026 | 69 finals | UK leads 1968-2015 until Sweden pass; Italy returns to second, Ukraine climbs 22nd to 6th | EurovisionAPI dataset (no licence stated; public contest results, publishable) |

**21, measured 2026-11-23** (`foundry-out/reels/world-cup-goals`): 1,068 steps, 26 entities, 10 on screen, 10 lead
changes (France, Yugoslavia, Argentina 1930; Italy 1938; Brazil/Italy/Brazil 1950; Germany 8 Jul 2014; Brazil
2 Jul 2018; Germany 14 Jun 2026; Brazil 19 Jun 2026), 106 overtakes, 11 events. Passes. Publishable (CC0).
West Germany is counted as Germany; ending totals match Wikipedia's records page as of 2026.

**22, measured 2026-11-23** (`foundry-out/reels/eurovision-points`): 69 steps (1956 had no points, 2020 no
contest), 22 entities, 10 on screen, 3 lead changes (Netherlands 1957, France 1958, UK 1968, Sweden 2015),
111 overtakes, 9 events (rule changes as causes). Passes. Publishable: the points are public contest results;
points are raw as awarded, so the post-2016 two-set era weighs heavily.

**23-25, measured 2026-11-23**, trend-paired (Wikipedia pageviews, CC0, English Wikipedia, agent=user):
- 23 `game-lookups`, the game the world looked up (rides GTA VI's launch): 137 monthly steps Jul 2015 - 1-22 Nov 2026,
  30 games, 54 lead changes, 206 overtakes, 15 events. GTA VI first leads Dec 2023 and holds from Sep 2026.
- 24 `marvel-lookups`, Marvel's most looked-up character (rides Avengers: Doomsday, 18 Dec 2026): 137 steps, 18
  characters, 47 lead changes, 208 overtakes, 14 events. Doctor Doom leads from Jul 2024 on and off.
- 25 `ai-lookups`, the AI company the world looks up (rides the Anthropic IPO): 255 weekly steps 2022-2026, 16
  companies, 26 lead changes, 109 overtakes, 12 events (incl. the Hugging Face breach and Nvidia purchase).

**26 `war-ledger`, measured 2026-11-24** (the owner's idea: a world map of conflicts, the dead on one side, the
economies on the other, early history to today). Soldiers killed in battle per state, war by war, 1816-2014
(Correlates of War; no licence stated, citation asked): 608 steps, 20 states, 10 on screen, 6 lead changes (United
Kingdom, Spain, United Kingdom, Ottoman Empire 1818; United States May 1865; China Dec 1873; Russia Nov 1918), 37
overtakes, 15 cause cards. Passes. Beside it, not in the gate: output per head across 95 inter-state wars (Maddison,
CC BY 4.0) and 8,694 located battles from 1468 BC (HCED, CC0). Limits: soldiers only, no civilian toll by country
before 1989; no toll or economy at all before 1400. SIPRI's arms data needs a commercial licence. At STOP 1.
Owner's rework, same day: "broader research ... estimate based on known literature ... accepting the license risks
... approx 5 minutes ... larger time jumps, focusing on details more we are in present". Second table: estimated
war deaths by area, war by war, 13,000 years ago to 2026 (115 researched wars, 100 with a toll, published estimates
with their quoted sources): 100 steps, 15 areas, 10 on screen, 5 lead changes (North Africa, Middle East, Eastern
Europe & Balkans 449 BC, Middle East 323 BC, Western Europe 146 BC, China AD 763), 23 overtakes, 15 cards. Passes
(eight regions gave 13 overtakes and were refused). The 294.8 s track is over the long cut's 240 s, so it is a film.
Look, in two triage rounds on the reel's own artifact page: the owner picked a generated concept (The War Table), then
its hand-made descendant on the Empires plate ("The Atlas with Stacks": one counter to a million dead), with "Mix
geographical area/background color for location of war for the winner, with ability to zoom and unzoom per need".
Film cut 2026-11-24: desktop 1920x1080, 8,843 frames, 294.8 s with the owner's track, 40 wars staged in full and 75
passing; rendered in four parts side by side (about 30 min). Owner on the proof: "looking great, lets continue to
full film". No phone face yet; rendered outside the film record.
Owner on that film: "It is beautiful, very well executed", then three orders: the size ("lets try 200MB floor"), the
words ("gainers are badly readable with small typography. Quotes almost impossible to read"), and the Dolby master
for the bed. Three approaches to the words were shot for desktop and phone; the owner picked "Plaque and receipts".
Final cut the same day: desktop 294.8 s at 199 MB, and the first phone face (the same timeline at 2x, 147.4 s).
Owner on the 2x phone film: "Lets change the phone to be same length and speed as desktop, but with in its mobile
layout"; rendered again at 1x (8,843 frames, 294.8 s). Too long for a Short, so: "Lets consider mobile experience for
TikTok only". The landscape copy went to @Gravitonetest as a private draft; the method is in the skill, section 8.
The phone copy was then cut to 120 MB ("we will not need such high quality for small devices"). Owner's close,
2026-11-24: "all published, good job".

## Passes on paper, source terms to check first

| # | Reel | Steps | What moves | Source to verify |
|---|---|---|---|---|
| 11 | Europe's top 10 clubs by Elo rating, daily, 1960-2026 | thousands | Real, Milan, Barcelona, Bayern and City trade the lead | clubelo.com |
| 12 | FIFA men's ranking top 10, monthly, 1993-2026 | ~390 | Brazil, France, Spain, Germany, Belgium, Argentina | FIFA tables via Wikipedia |
| 13 | The race for second place behind Bitcoin, daily, 2013-2026 | ~4,700 | XRP, Ethereum, Dogecoin, Terra's collapse | CoinGecko |
| 14 | Steam's most-played games, monthly peaks, 2012-2026 | ~170 | Dota 2 and CS; PUBG in 2017; Palworld | SteamCharts / SteamDB |
| 15 | Best language model by lab, weekly, 2023-2026 | ~180 | Frequent lead changes between labs; DeepSeek's arrival | LMArena history |
| 16 | NBA all-time points, game by game, 1946-2026 | thousands | Wilt, Kareem, LeBron | balldontlie |
| 17 | Weeks at world No. 1 in men's tennis, weekly, 1973-2026 | ~2,700 | Connors, Lendl, Sampras, Federer, Djokovic | Wikipedia tables (the usual dataset is non-commercial) |
| 18 | Console lifetime sales, quarterly, 1994-2026 | ~125 | PS2, DS, Switch closing on the record | company reports, assembled by hand |
| 19 | The ten biggest films' first 60 days, overlaid day by day | 60 | Front-loaded openers get passed by films with long legs | Box Office Mojo / The Numbers |
| 20 | Smartphone shipments by maker, quarterly, 2007-2026 | ~76 | Nokia's collapse, Samsung and Apple trading, Huawei's rise and fall | IDC / Counterpoint releases |

## Notes for choosing

- **Channel fit.** D1 Came From Nowhere: 3, 9, 13, 14, 15. D2 The What-If Machine takes a real line from any
  row here and one stated assumption; keep what-ifs a minority.
- **The leader rarely changes** in 5 and 13: frame the race on the places below first.
- **Left out as flooded:** YouTube subscriber races, largest companies by market cap, country GDP and
  population, browser share, Messi against Ronaldo.
- **Series.** 1 repeats per country and per topic, 2 per country (Ember), 4 per statistic (poles, podiums,
  constructors), 5 per league, 8 by sex and by decade.

## Cuts made 2026-11-23/24 (verdicts exchanged on the Reel Desk artifact)

- **ai-lookups** (split-flap board, dark after the owner's "not well readable" rework): long cut 120 s and Short 39 s
  rendered, all gates passed; owner Go on both proofs and on the long cut. Silent.
- **marvel-lookups** (comic page): long 120 s and Short 30 s rendered, all gates passed; owner Go. Long judged busy
  mid-slide; the Short was made calmer. Silent.
- **hulu-tv-share** (Google Trends race, rental shelf, R.I.P. Hulu outro): owner "Target shorts only, together with
  audio track"; Short 60.3 s with a Suno bed (06 City evening, take A) rendered with final.mp4; first render failed
  the safe-box gate on sliding cards, fixed with fades. Long cut also rendered.
- **intl-goals** (World Cup + continental cups, chalkboard): long 240 s rendered and passed; owner Rework: "too many
  stale parts ... temporary preview windows ... goal leaders of the tournaments" - a per-tournament team-sheet was
  added (cast widened to 57: overall top 14 + each edition's top nation); at STOP 2 again.
- **game-sales** (copies sold): three data rounds; owner asked for weekly steps with an estimated launch-and-tail
  shape between published figures (a modelled table, labelled; the skill's no-interpolation rule waived for this
  reel on the owner's instruction). Look reworked twice (Ocean Drive hotels with GPT backdrops per leader, then three
  identity-driven alternatives). Not cut yet.
- **eurovision-points**: dropped ("Too little of steps and changes").

**2026-11-24, round closed.** Owner Go on every remaining cut:
- hulu-tv-share Short with the owner's song "The Ledger Owed" (0:00-0:58, fade 0:55-0:58); the generated City-evening takes were rejected.
- intl-goals long (229 s) with a per-tournament team-sheet and the owner's song "Wordless Rhodes"; six generated takes rejected.
- game-sales long (240 s, Game District, generated key-art poster per leader: Duck Hunt, Mario, Wii Sports, Minecraft, GTA VI ending) on a weekly modelled table; the owner asked for "only 2x faster variant for mobile" - final-2x.mp4 (120 s) with the Chiptune-lofi bed.
- Owner's standing notes this round: beds start as two Suno pairs for triage; appeal over licensing for game art ("Our channel has 0 subscribers ... We need to use any trick to be more attractive"); the war-ledger reel is handled elsewhere.

## Trend round 2026-11-25 (look triage first, then data; verdicts on the Reel Desk)

Ten trend-paired ideas filed; the owner kept six for a look round (3 hand-made + 3 Codex frames each), then picked one
look per reel and dropped yusho ("I don't see any quality idea here"). Measured and cut the same day, long cuts only,
silent, all gates passed; owner's verdict on the cuts pending.
- **touchdown-arms** (Blimp Shot): NFL career TD passes, per season 1960-98 then weekly to week 11 of 2026; 514 steps,
  30 QBs, 11 lead changes (Brady and Brees trade it three times Oct-Nov 2020), 112 overtakes, 13 events. 216 s.
- **stream-crown** (From the Crowd, a Codex frame rebuilt in three.js): Spotify global weekly top-200 streams by lead
  artist, Dec 2016 - Nov 2026; 517 steps, 34 artists, 6 lead changes, 125 overtakes, 15 events. 217 s.
- **trade-gap** (Pacific Arcs): US goods deficit by partner, rolling 12 months 1985-2026 (Census); 490 steps, 23
  countries, 3 lead changes, 126 overtakes, 15 events; owner's second dimension as a table layer (exports to the US as
  % of partner GDP: Vietnam 37.7%, China 1.6%). 206 s.
- **elo-crown** (Flick-Football Table): ClubElo monthly 1960 - Jul 2026 (API relaunched on a new scale in Aug 2026);
  owner chose a flat 10-point margin: 799 steps, 27 clubs, 88 lead changes, 961 overtakes, 15 events. 240 s.
- **triple-doubles** (Box Score, halftone leader photos per the owner's note): 1950-51 to 22 Nov 2026, Chamberlain 109,
  bbref licence risk accepted by the owner; 1,227 steps, 53 players, 3 lead changes, 85 overtakes, 15 events. 240 s.
- Dropped at idea: frontier-race, holiday-airlines, page-to-screen; disaster-bill measured (NOAA state dollars exist
  only in bins, so a count race with one real lead change) then put out of scope by the owner.
