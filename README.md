# All-or-None + Brain Rhythms

Two pages, one site:
- `/` is the **All-or-None** neuron game.
- `/brain/` is **Brain Rhythms**, a zoomable cortex with brain states, rhythms and five conditions (epilepsy, ADHD, Alzheimer's, schizophrenia, Parkinson's). About 28 MB, mostly the brain data.

# All-or-None: a neuron game

A 3D neuron you play. Guided tour, free sandbox and a three-round game for six conditions
(healthy, epilepsy, schizophrenia, Alzheimer's, Parkinson's, ADHD). No EEG, no server code:
it is plain HTML + JavaScript and needs only a browser with WebGL.

## Try it locally
Browsers block ES modules from file://, so serve the folder:

    cd neuron-game
    python3 -m http.server 8000      # then open http://localhost:8000

## Publish it (any static host, no backend)
Upload this whole folder as-is; the entry point is index.html.
- Netlify Drop: drag the folder onto app.netlify.com/drop. Live in seconds, free.
- Cloudflare Pages: Create project > Direct upload > drop the folder.
- GitHub Pages: push the folder to a repo, Settings > Pages > deploy from branch.
- Vercel: `npx vercel --prod` inside the folder.
Size is about 4 MB. Everything is served over HTTPS, which the audio needs.

## Controls
SPACE fires, B brakes, H replays the tutorial, S skips it. On touch screens, big FIRE / BRAKE buttons appear.
Share a condition directly: `?condition=parkinsons&mode=play`

## Credits
Background music: "Zelda style" (file big_reggie-zelda-style-343928) from Pixabay, used under the Pixabay Content License. Music starts on the first click; the ♪ button mutes it,, at a steady low volume.
Built with three.js (MIT). Narration clips were generated with ElevenLabs; check their terms for your plan before publishing commercially.
