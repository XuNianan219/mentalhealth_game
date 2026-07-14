/* Focus Break — the adaptive engine.
   Decides which hijacks to run, how hard, and how to reward.

   Design principle (from cognitive load theory): the more anxious you are,
   the LESS spare working memory you have, so we open with the games that
   grab attention with the least instruction — colour, rhythm, breath — and
   only fold in memory / challenge as the mind settles. As you perform well
   the engine nudges difficulty up (toward flow); as you slip it eases off. */
(function (global) {
  'use strict';
  const FB = global.FB;
  const { clamp } = FB;

  // Playlists keyed by self-reported anxiety (5 = most anxious).
  // Higher anxiety -> gentler, more automatic, more "grabby" games first.
  const PLAYLISTS = {
    5: ['colorHunter', 'rhythmTap', 'breathing', 'colorHunter', 'soundMemory'],
    4: ['colorHunter', 'numberSniper', 'rhythmTap', 'breathing', 'soundMemory'],
    3: ['colorHunter', 'numberSniper', 'soundMemory', 'breathing', 'spotDifference', 'speedSort'],
    2: ['numberSniper', 'soundMemory', 'speedSort', 'lightMaze', 'spotDifference', 'reverseDigits'],
    1: ['soundMemory', 'lightMaze', 'reverseDigits', 'speedSort', 'rhythmTap', 'numberSniper'],
  };

  const ALL_KEYS = [
    'colorHunter', 'numberSniper', 'soundMemory', 'breathing',
    'spotDifference', 'speedSort', 'reverseDigits', 'lightMaze', 'rhythmTap',
  ];

  // Star thresholds by continuous focus seconds.
  const STAR_STEPS = [15, 30, 45, 60];

  const engine = {
    // Starting difficulty (1..5) — inverse of anxiety, gently centred.
    challengeFor(anxiety) {
      return clamp(6 - anxiety, 1, 5) === 5 ? 4 : clamp(6 - anxiety, 1, 5);
    },
    planFor(anxiety) {
      return (PLAYLISTS[anxiety] || PLAYLISTS[3]).slice();
    },
    allKeys() { return ALL_KEYS.slice(); },
    // Adapt difficulty from the last game's normalized score (0..1).
    // Do well -> harder (toward flow); struggle -> easier (stay engaged).
    adapt(challenge, ratio) {
      if (ratio == null) return challenge;
      if (ratio >= 0.8) return clamp(challenge + 1, 1, 5);
      if (ratio < 0.4) return clamp(challenge - 1, 1, 5);
      return challenge;
    },
    stars(seconds) {
      let s = 1;
      for (const step of STAR_STEPS) if (seconds >= step) s++;
      return clamp(s, 1, 5);
    },
    nextStarAt(seconds) {
      for (const step of STAR_STEPS) if (seconds < step) return step;
      return null;
    },
  };

  FB.engine = engine;
})(window);
