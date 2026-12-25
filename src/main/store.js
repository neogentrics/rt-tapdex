'use strict';
// Where cards live: one folder for each card (card.json, and its pictures later) inside the app's data folder, plus a small settings
// file. Nothing leaves this computer. Every write goes to a temporary file first and is renamed into place, so a crash or a full disk
// can't leave half a card. Names are never taken from the window: ids are checked against a fixed pattern before they touch a path.
const fs = require('node:fs');
const path = require('node:path');
const { cleanCard, newId, ID } = require('../shared/card');

const SETTING_KEYS = { theme: 40, look: 40, crystal: 5, mode: 5, font: 60, pageUrl: 300, motion: 10, textSize: 3, mainCardId: 16, seenVersion: 40, companyLookup: 5 };

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function createStore(dir) {
  const cardsDir = path.join(dir, 'cards');
  const settingsFile = path.join(dir, 'settings.json');
  const cardFile = (id) => { if (!ID.test(id ?? '')) throw new Error('That is not a card.'); return path.join(cardsDir, id, 'card.json'); };

  function readCard(id) {
    try { return cleanCard({ ...JSON.parse(fs.readFileSync(cardFile(id), 'utf8')), id }); } catch { return null; }
  }
  function settings() {
    try { const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8')); return s && typeof s === 'object' ? s : {}; } catch { return {}; }
  }
  return {
    dir,
    list() {
      let ids = [];
      try { ids = fs.readdirSync(cardsDir).filter((n) => ID.test(n)); } catch { /* none yet */ }
      const main = settings().mainCardId;
      const cards = ids.map(readCard).filter(Boolean).map((c) => ({ id: c.id, label: c.label, name: c.person.name, updated: c.updated, finish: c.design.finish, main: c.id === main }));
      return cards.sort((a, b) => (b.main - a.main) || (b.updated - a.updated));
    },
    get: readCard,
    /** Saves a card (a new id is made when it has none) and gives back what was stored. */
    save(card) {
      const c = cleanCard(card);
      const saved = { ...c, id: c.id || newId(), updated: Date.now() };
      writeAtomic(cardFile(saved.id), JSON.stringify(saved, null, 2));
      if (!settings().mainCardId) this.setSettings({ mainCardId: saved.id });
      return saved;
    },
    /** For sync: stores a card as it is, keeping the time it was last changed. */
    put(card) {
      const c = cleanCard(card);
      writeAtomic(cardFile(c.id), JSON.stringify(c, null, 2));
      if (!settings().mainCardId) this.setSettings({ mainCardId: c.id });
    },
    remove(id) {
      cardFile(id);
      fs.rmSync(path.join(cardsDir, id), { recursive: true, force: true });
      if (settings().mainCardId === id) { const next = this.list()[0]; this.setSettings({ mainCardId: next?.id ?? '' }); }
    },
    setMain(id) { if (!readCard(id)) throw new Error('That card is not here.'); this.setSettings({ mainCardId: id }); },
    settings,
    setSettings(patch) {
      const now = settings();
      for (const [k, v] of Object.entries(patch ?? {})) {
        if (!(k in SETTING_KEYS)) continue;
        if (typeof v === 'boolean') now[k] = v;
        else if (typeof v === 'string' && v.length <= SETTING_KEYS[k]) now[k] = v;
      }
      writeAtomic(settingsFile, JSON.stringify(now, null, 2));
      return now;
    },
  };
}

module.exports = { createStore };
