# Snow Rescue

Snow Rescue is a free solo platformer. Follow lit checkpoints across five seeded ridges and reach the beacon to rescue the stranded hiker. You can generate a new route at any time. Ridge clears, found markers and the sound preference are saved on the current browser.

The climbing and generation engine are adapted from the Cairn Ascent prototype in `../game-demo/recklessnow/grok-workspace`. The game runs locally in the browser and does not use Balagan credits or a database.

- Move with left/right arrow keys or A/D, and jump with Space, Up, or W. Jump again in the air for a double jump. Hold Down and jump to drop through a thin ledge.
- On touchscreens, use the arrow and Jump controls below the scene.

`npm run dev` starts the development preview. `npm run build` produces the Worker bundle. Run the global `wrangler deploy` after the build to deploy to `snow-rescue.balagan.live`.
