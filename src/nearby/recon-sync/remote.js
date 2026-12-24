'use strict';
// The sync conversation (talk.js), and a whole-folder sync for computers built on it.

const { apply } = require('./folder.js');
const { compare } = require('./compare.js');
const { serve, remote } = require('./talk.js');

// Compare, let the app show the plan and gather choices, then carry it out.
// choose(plan) -> choices, or null to stop without changing anything.
async function syncFolder({ here, there, base = {}, choose = () => ({}) }) {
  const [mine, theirs] = [await here.scan(), await there.scan()];
  const plan = compare(mine.files, theirs.files, base);
  const choices = await choose(plan);
  if (!choices) return null;
  const result = await apply(plan, here, there, { base, choices });
  await there.remember?.(result.base);
  return { ...result, skipped: [...mine.skipped, ...theirs.skipped] };
}

module.exports = { serve, remote, syncFolder };
