import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEFAULT_TITLE,DEFAULT_DESCRIPTION,FAQ,DESCRIPTIONS} from '../src/seo.js';

const landing=await readFile(new URL('../src/views/Landing.vue',import.meta.url),'utf8');
const discover=await readFile(new URL('../src/views/Discover.vue',import.meta.url),'utf8');
const auth=await readFile(new URL('../src/views/Auth.vue',import.meta.url),'utf8');

test('public positioning leads with the primary tagline and keeps other intentions available',()=>{
 assert.match(landing,/<h1>Find someone who shares your <em>pace<\/em><\/h1>/);
 assert.match(landing,/Meet through sport, friendship, or a spark/);
 assert.match(auth,/signup: "Meet someone who shares your pace\."/);
 assert.match(DESCRIPTIONS['/signup'],/meet dates through shared sports/i);
});

test('activities are presented as ways to meet, not a prerequisite for dating',()=>{
 assert.match(landing,/Or meet at a group session first/);
 assert.match(landing,/to="\/sessions">All sessions/);
 assert.doesNotMatch(landing,/attendance|required to match/i);
});

test('search metadata uses the primary tagline and mentions sessions',()=>{
 assert.equal(DEFAULT_TITLE,"Find someone who shares your pace");
 assert.match(DEFAULT_DESCRIPTION,/local sessions/);
 assert.match(DEFAULT_DESCRIPTION,/shared sports/);
 assert.match(DEFAULT_DESCRIPTION,/friendship and training partners/);
 assert.match(FAQ.find(item=>item.q==='What is Pacemate?').a,/sports dating app/i);
});

test('discovery orders Date first without enabling it for members who have not chosen it',()=>{
 assert.match(discover,/id:'date'.*id:'play'.*id:'friend'/);
 assert.match(discover,/preferredDiscoveryIntention\(enabledIntentions\(\)\.map\(i=>i\.id\)\)/);
});
