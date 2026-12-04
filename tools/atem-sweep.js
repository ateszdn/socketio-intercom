// Drive the ATEM's Fairlight master gain like a hand on the panel, to test
// how the motor fader follows. Sends a new gain every 40 ms (the rate the
// ATEM reports a panel drag at) along a list of moves, then restores the
// original gain. Run while the host (npm start) is up, and watch its log.
//
//   node tools/atem-sweep.js [atem-ip] [slow]
//   (slow: only the very slow and crawl moves, for watching the knob)
//
// Positions are fader counts 0..1023, mapped with the host's own taper.
const { Atem } = require("atem-connection");
const { positionToGain, gainToPosition } = require("../utils/fader.js");

const IP = process.argv[2] || "169.254.52.125";
const TICK_MS = 40;

// [from, to, counts per second]; null from = start where the fader is
const MOVES = [
  [null, 200, 600],
  ["pause", 2000],
  [200, 400, 30],   // very slow
  ["pause", 2000],
  [400, 600, 80],   // slow
  ["pause", 2000],
  [600, 800, 200],  // medium
  ["pause", 2000],
  [800, 300, 500],  // fast
  ["pause", 2000],
  [300, 250, 15],   // crawl
  ["pause", 2000],
];

const SLOW_MOVES = [
  [null, 300, 600],
  ["pause", 2000],
  [300, 600, 30], // very slow
  ["pause", 2000],
  [600, 450, 15], // crawl
  ["pause", 1000],
];
const moves = process.argv[3] === "slow" ? SLOW_MOVES : MOVES;

const atem = new Atem();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 23);
const masterGain = () => atem.state?.fairlight?.master?.properties?.faderGain;
const setPos = (pos) =>
  atem.setFairlightAudioMixerMasterProps({ faderGain: positionToGain(Math.round(pos)) });

async function move(from, to, speed) {
  const steps = Math.max(1, Math.round((Math.abs(to - from) / speed) * (1000 / TICK_MS)));
  console.log(`${stamp()} MOVE ${from} -> ${to} at ${speed} counts/s (${steps} ticks)`);
  for (let i = 1; i <= steps; i++) {
    await setPos(from + ((to - from) * i) / steps);
    await sleep(TICK_MS);
  }
}

atem.on("connected", async () => {
  await sleep(500);
  const original = masterGain();
  let pos = gainToPosition(original);
  console.log(`${stamp()} connected, master gain ${original} (pos ${pos})`);
  try {
    for (const m of moves) {
      if (m[0] === "pause") {
        await sleep(m[1]);
        continue;
      }
      const from = m[0] ?? pos;
      await move(from, m[1], m[2]);
      pos = m[1];
    }
  } finally {
    await atem.setFairlightAudioMixerMasterProps({ faderGain: original });
    console.log(`${stamp()} restored master gain ${original}`);
    await sleep(500);
    await atem.disconnect();
    process.exit(0);
  }
});

atem.connect(IP);
