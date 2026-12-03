# Snow Rescue

Snow Rescue is a free solo platformer. Follow lit checkpoints across endless procedurally generated ridges and reach each beacon to rescue the stranded hiker. Five ridge themes cycle through new seeded routes. You can generate a new route at any time. Ridge clears, found markers and the sound preference are saved on the current browser.

Start the 50-rescue challenge to earn 5 Balagan tokens after 50 consecutive rescues in one run. Returning to a lantern ends that run's reward eligibility.

The climbing and generation engine are adapted from the Cairn Ascent prototype in `../game-demo/recklessnow/grok-workspace`. The game runs locally in the browser and does not use Balagan credits or a database.

- Move with left/right arrow keys or A/D, and jump with Space, Up, or W. Jump again in the air for a double jump. Hold Down and jump to drop through a thin ledge.
- On touchscreens, use the arrow and Jump controls below the scene.

`npm run dev` starts the development preview. `npm run build` produces the Worker bundle. Run the global `wrangler deploy` after the build to deploy to `snow-rescue.balagan.live`.
