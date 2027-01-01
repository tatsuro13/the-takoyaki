# THE TAKOYAKI

Make takoyaki in your browser from a first-person view. Fill a 24-well griddle with batter and octopus, turn each ball with two picks, and serve up to eight in a boat-shaped wooden tray. There's no time limit, but the griddle stays hot.

[![Watch THE TAKOYAKI gameplay. Two picks hold a golden takoyaki ball above the griddle.](public/og-image.jpg)](videos/THE-TAKOYAKI-16x9.mp4)

**[Watch 30 seconds of gameplay](videos/THE-TAKOYAKI-16x9.mp4)** · [Square video with music](videos/THE-TAKOYAKI-X.mp4) · [Square video with game audio](videos/THE-TAKOYAKI-X-game-audio.mp4)

## Play locally

With Node.js 24 and npm installed, run these commands from the project root.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:8310](http://127.0.0.1:8310/) or the address printed in the terminal. The interface is in Japanese. Select **Start cooking** (焼き始める) to begin.

**To play offline**, run `npm run build` once, then open `takoyaki.html` in Chrome or Safari. The file includes the game, textures, and fonts. The browser synthesizes the sound effects as you play.

## Your first boat

### 1. Fill the griddle

| Pouring | Octopus | Bubbles |
| :---: | :---: | :---: |
| [![A pitcher pouring batter into an empty well](art/screenshots/pour.jpg)](art/screenshots/pour.jpg) | [![A piece of octopus ready to drop into the batter](art/screenshots/octopus.jpg)](art/screenshots/octopus.jpg) | [![Bubbles opening around scallions and red ginger](art/screenshots/bubbles.jpg)](art/screenshots/bubbles.jpg) |

- **Oil the bottom and rim.** Hold the brush down and circle each well. More pressure spreads the cotton tip. Moving slowly releases more oil. Hover over a well to check the amount and coverage. Select **Refill** (補充) or the oil pot at the top left to reload the brush.
- **Pour for about a second per well.** The stream trails the pitcher, so pause over the well to catch the last drop. Spilled batter keeps cooking wherever it lands.
- **Add the filling.** On medium heat, wait 30–60 seconds before releasing the octopus over each well. Drag to scatter tempura crumbs, scallions, and pickled ginger. Push stray pieces back with a pick.

### 2. Turn and serve

| Lift | Turn | Plate |
| :---: | :---: | :---: |
| [![Two picks lifting a pale shell from the surrounding batter](art/screenshots/peel.jpg)](art/screenshots/peel.jpg) | [![The browned side turning up between two pick tips](art/screenshots/turn.jpg)](art/screenshots/turn.jpg) | [![Carrying the eighth ball toward the wooden boat](art/screenshots/lift.jpg)](art/screenshots/lift.jpg) |

**Catch the rim to turn. Grab the center to serve.**

1. After about 2½–3½ minutes on medium heat, look for a firm edge and small holes where bubbles have popped. Run a pick between wells to separate the shells.
2. Press at the gold ring on the rim. When it turns white, pull slightly inward in a slow arc. The other pick braces the opposite edge. Release, then lift from the same side again to round the ball.
3. Once a double ring appears, flick the rim inward to roll a pale patch onto the hot iron. A faster flick gives the ball more momentum. Hold and sweep across a row to turn several balls in one pass. Lift the picks before starting another pass.
4. Press the center of a round ball with both picks equipped. Drag it to the upper-right boat and release when the frame lights up. Release outside the boat to return it to its well.

Empty wells are ready for another pour. The ninth ball starts a second boat. The remaining balls keep cooking while you move each one. You can also use the serving tool (`8`).

### 3. Add toppings and check the score

| Sauce | Mayo | Score |
| :---: | :---: | :---: |
| [![Glossy brown sauce spreading over the front row](art/screenshots/sauce.jpg)](art/screenshots/sauce.jpg) | [![A three-tip bottle drawing parallel lines of mayonnaise](art/screenshots/mayo.jpg)](art/screenshots/mayo.jpg) | [![Eight finished takoyaki topped with bonito flakes and a score of 90](art/screenshots/score.jpg)](art/screenshots/score.jpg) |

Select **Add toppings** (仕上げへ) to pause the griddle. You can finish a partially filled boat.

- **Sauce** — One quick pass leaves the browning visible. To see a drip fall, set the flow to 70–80% and squeeze just below the center of a front-row ball for a second. Watch the drops pool on the wood.
- **Mayonnaise** — Enable **Straight lines** (直線) and sweep across a row. Release, move over by three line spacings, then sweep back. For freehand patterns, turn off the guide and tap **Three tips** (3本口) to switch to a single tip.
- **Seaweed and bonito** — Shake the toppings over the boat. Slower passes leave more behind. The bonito flakes flutter as they settle on the mayo. Use **Undo** (戻す) to remove the last stroke, including all three mayo lines.

Select **Serve** (できあがり) for a score out of 100. Roundness, browning, texture, and filling each contribute up to 25 points. Select any ball to inspect the center and see where the octopus settled.

Choose **Next boat** (次の舟へ) to finish the next batch or **Keep cooking** (続けて焼く) to return to the griddle. Drag the cleaning tool over excess oil, spills, and burnt scraps.

## Controls

| Input | Action |
| --- | --- |
| `1`–`3` on the griddle | Oil brush, batter, octopus |
| `4`–`6` on the griddle | Tempura crumbs, scallions, pickled ginger |
| `7`–`9` on the griddle | Picks, serving tool, cleaning tool |
| `1`–`4` while finishing | Sauce, mayonnaise, seaweed, bonito flakes |
| Arrow keys | Move the tip or switch balls in the cutaway view |
| Hold `Enter` | Use the tool while moving with the arrow keys |
| Hold `Space` | Cook at 4× speed until you release or use a tool |
| Right-click, `Shift` + click, or `Shift` + `Enter` | Pin one pick to the rim |
| `Ctrl` + `Z` or `⌘` + `Z` | Undo the last topping stroke |
| `Esc` | Pause, dismiss a dialog, or leave the cutaway view |

### Getting a feel for the picks

- **Two picks** work together by default. To set your own pivot, pin one tip and drag from the opposite side of the same ball. Choose **Release pivot** (支点を解除) to restore automatic support or **One hand** (片手) to use one pick.
- **On a touchscreen**, drag with one finger and place a second finger to brace the other side. Touch opposite sides of a round ball to pinch it, then guide it with the first finger. With a mouse, holding both tips still on opposite rims for about a third of a second also lifts the ball.
- **If the shell sticks**, cut any bridges between wells and ease the edge up in two short pulls. A hard tug can tear a soft shell. If the pick slips through liquid batter, wait a little longer.
- **To see the batter stretch**, dip a pick about two minutes into cooking on medium heat. Release and move sideways slowly to draw a strand. A quick pull snaps it sooner.

## Deploy to Cloudflare Workers

[Wrangler](wrangler.jsonc) serves the game as [static assets](https://developers.cloudflare.com/workers/static-assets/) from `dist/`. The README screenshots, gameplay videos, tests, and standalone HTML stay outside the deployment.

### Connect GitHub

Upload the project with `package.json`, `package-lock.json`, and `wrangler.jsonc` at the repository root. Keep `art/` and `videos/` for the README links. Leave out `node_modules/`, `dist/`, `.wrangler/`, and local environment files.

In **Workers & Pages**, choose **Create application**, select **GitHub**, and import the repository. Use these [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

| Setting | Value |
| --- | --- |
| Worker name | `the-takoyaki` |
| Production branch | Your default branch, usually `main` |
| Root directory | Repository root |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

The [Worker name must match](https://developers.cloudflare.com/workers/ci-cd/builds/) the `name` in `wrangler.jsonc`. Select **Save and Deploy**. Open the assigned `workers.dev` URL and start a game to check the deployment.

### Preview or deploy from a terminal

Run `npm ci` first in a fresh checkout. Use `npm run deploy:check` to build and run Wrangler's dry run without uploading. Run `npx wrangler dev --local` after the build to test the static site locally.

For a manual release, sign in with `npx wrangler login` and run `npm run deploy`. This command builds the game before publishing. The GitHub workflow above has its own build step.

### Set the public URL for link previews

Set `SITE_URL` to the public HTTPS root URL under **Settings → Build → Build variables and secrets** and rebuild. Use the assigned `workers.dev` address or a custom domain. The value is read during the build. For a local build, replace the example URL below.

```sh
SITE_URL=https://example.com/ npm run build
npm run preview
```

The build writes the canonical link, `og:url`, and absolute Open Graph and X image URLs into the HTML. If `SITE_URL` is unset, [the Vite configuration](vite.config.mjs) checks Vercel, Netlify, and Cloudflare Pages environment variables. With no public URL, it omits the canonical link and `og:url` and uses `/og-image.jpg` for the image.

To regenerate the icons and the [1200 × 630 share image](public/og-image.jpg), start the dev server and run `npm run art:brand` in another terminal. The script uses Chrome. Set `BASE_URL` if the server uses a different address.

## Tests

- `npm test` runs the simulation tests. They cover oil coverage, batter and sauce conservation, bubbles, tearing, turning, plating, topping placement, undo, and scoring.
- `npm run test:browser` requires the dev server and an installed copy of Chrome with WebGPU. It checks the controls at several screen sizes, cooks ten balls, fills two boats, refills a well, inspects a cutaway, and resumes cooking. Allow about 2–3 minutes. Screenshots go to `test-results/`. Set `BASE_URL` to change the test server.

## How the simulation works

Three.js uses `WebGPURenderer` with a WebGL 2 fallback. Open **How to play** (遊び方) or pause the game to see the active renderer. The simulation favors readable motion and responsive controls. Cooking times and oil volumes are in-game estimates.

- **Heat and spills.** [The griddle](src/iron.ts) tracks liquid batter, set crust, oil, and heat on a 160 × 124 grid. [The simulation](src/simulation.ts) advances heat and bulk flow at 30 Hz and tracks browning in six directions. [Bubbles](src/boil.ts) and [surface deformation](src/foam.ts) share the heights used to place ingredients and pick tips.
- **Contact and turning.** [The scene](src/scene.ts) tests the viewing ray against the [deformed surface](src/pick-surface.ts). [Pick input](src/pick.ts) keeps the starting contact as a reference so a rising shell cannot move a stationary hand. [Dough motion](src/dough.ts) resolves leverage, tearing, and landing at 120 Hz.
- **Strands and drops.** [Batter flow](src/flow.ts) tracks the amount on the spout, picks, crust, and iron, including batter still in the air. [The stream renderer](src/streams.ts) draws the narrowing strands and falling drops.
- **Finishing.** [The dispenser](src/drizzle.ts) samples each nozzle by time and distance. [The topping mesh](src/finish.ts) follows the curved surface. [Sauce](src/sauce.ts) flows across a 160 × 80 spherical grid per ball at 30 Hz for up to three seconds after a stroke. [Runoff](src/runoff.ts) feeds [drops](src/drops.ts) that land and spread on the tray. [Garnishes](src/seasoning.ts) settle on the layers below.
- **Input and playback.** [The game loop](src/main.ts) tracks the active pointer throughout a drag, cancels interrupted gestures, and pauses when the tab is hidden. Keyboard controls, native dialogs, and slider values for screen readers support play without a mouse.

## Credits

Cooking references include [Nisshin Seifun Group](https://www.nisshin.com/entertainment/kisotokotsu/takoyaki.html) and [Otafuku Sauce](https://www.otafuku.co.jp/takoyaki/howto/flour/). See the [artwork, original prompts, and font notes](art/README.md), [Three.js license](public/Three-LICENSE.txt), and [Yuji font license](public/Yuji-LICENSE.txt).
