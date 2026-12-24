'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lookUp, companyName } = require('../src/shared/company');

const answer = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });
const claim = (value, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value } } });
function fake(search, entities) {
  const asked = [];
  const fetcher = async (url) => { asked.push(new URL(url)); return answer(url.includes('wbsearchentities') ? { search } : { entities }); };
  return { asked, fetcher };
}

test('sends only the company name, to Wikidata, then only the ids it got back', async () => {
  const { asked, fetcher } = fake([{ id: 'Q1', label: 'Lumen', description: 'print studio' }], { Q1: { claims: {} } });
  await lookUp(fetcher, '  Lumen\u202e   Print\nStudio ');
  assert.equal(asked.length, 2);
  for (const u of asked) assert.equal(u.origin, 'https://www.wikidata.org');
  assert.equal(asked[0].searchParams.get('search'), 'Lumen Print Studio');
  assert.equal(asked[1].searchParams.get('ids'), 'Q1');
});

test('puts those with a website first, upgrades http and leaves out bad addresses', async () => {
  const { fetcher } = fake(
    [{ id: 'Q1', label: 'A' }, { id: 'Q2', label: 'B' }, { id: 'Q3', label: 'C' }, { id: 'bad', label: 'D' }, { id: 'Q4', label: 'E', description: 'Wikinews article' }],
    { Q1: { claims: { P856: [claim('javascript:alert(1)')] } }, Q2: { claims: { P856: [claim('https://old.example/', 'deprecated'), claim('http://b.example/')] } }, Q3: {} });
  const list = await lookUp(fetcher, 'x');
  assert.deepEqual(list.map((c) => [c.name, c.website]), [['B', 'https://b.example/'], ['A', ''], ['C', '']]);
  assert.equal(list[0].page, 'https://www.wikidata.org/wiki/Q2');
});

test('says so plainly when there is no name, nothing found or no answer', async () => {
  await assert.rejects(lookUp(async () => answer({}), '   '), /no company name/);
  assert.deepEqual(await lookUp(async () => answer({ search: [] }), 'Nobody'), []);
  await assert.rejects(lookUp(async () => answer({}, false, 429), 'x'), /did not answer \(429\)/);
  await assert.rejects(lookUp(async () => { throw new Error('offline'); }, 'x'), /could not be reached/);
  assert.equal(companyName('x'.repeat(500)).length, 120);
});
