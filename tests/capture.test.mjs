import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, readdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rangeRequestOptions } from '../scripts/range-request.mjs';

test('only the fixed GitHub meta endpoint uses the Actions allowance', () => {
  const url = 'https://api.github.com/meta';
  const opts = rangeRequestOptions(url, 'test-credential');
  assert.equal(opts.headers.Authorization, 'Bearer test-credential');
  assert.equal(opts.redirect, 'error');
  assert.equal(rangeRequestOptions(url).headers.Authorization, undefined);
  for (const other of ['https://api.github.com/other', url + '?next=example', 'https://api.fastly.com/public-ip-list']) {
    assert.equal(rangeRequestOptions(other, 'test-credential').headers.Authorization, undefined);
  }
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests', 'fixtures');
const run = (args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'capture.mjs'), ...args], { encoding: 'utf8' });

test('daily snapshots record changes; a failed provider keeps its previous list as stale', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rl-'));
  const cache = path.join(dir, 'cache'), out = path.join(dir, 'out');
  const day3 = path.join(dir, 'day3');
  cpSync(path.join(FIX, 'day2'), day3, { recursive: true });
  unlinkSync(path.join(day3, 'fastly-0.txt'));                           // Fastly fails on day 3
  writeFileSync(path.join(day3, 'oracle-0.txt'), JSON.stringify({ regions: [] })); // Oracle returns nothing
  for (const [fx, now] of [[path.join(FIX, 'day1'), '2026-11-22T14:00:00Z'], [path.join(FIX, 'day2'), '2026-11-23T14:00:00Z'], [path.join(FIX, 'day2'), '2026-11-23T20:00:00Z'], [day3, '2026-11-24T14:00:00Z']]) {
    const r = run(['--fixtures', fx, '--cache', cache, '--out', out, '--now', now]);
    assert.equal(r.status, 0, r.stderr);
  }
  const index = JSON.parse(readFileSync(path.join(out, 'index.json'), 'utf8'));
  assert.deepEqual(index.snapshots.map((s) => s.id), ['2026-11-24', '2026-11-23', '2026-11-22']);
  const changes = JSON.parse(readFileSync(path.join(out, 'changes.json'), 'utf8'));
  assert.deepEqual(changes.filter((c) => c.date === '2026-11-23').map((c) => c.provider).sort(), ['aws', 'cloudflare', 'github'], 'same-day rerun does not double-count');
  const s3 = JSON.parse(readFileSync(path.join(out, 'snapshots', '2026-11-24.json'), 'utf8'));
  assert.match(s3.providers.fastly.status, /^stale: /);
  assert.equal(s3.providers.fastly.entries.length, 5);
  assert.match(s3.providers.oracle.status, /^stale: no prefixes/);
  assert.equal(readdirSync(path.join(out, 'snapshots')).length, 3);
});

test('too few providers refreshing publishes nothing and exits non-zero', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rl-'));
  const fx = path.join(dir, 'fx');
  cpSync(path.join(FIX, 'day1'), fx, { recursive: true });
  for (const f of ['aws-0.txt', 'google-cloud-0.txt', 'fastly-0.txt', 'oracle-0.txt', 'stripe-0.txt', 'atlassian-0.txt']) unlinkSync(path.join(fx, f));
  const out = path.join(dir, 'out');
  const r = run(['--fixtures', fx, '--cache', path.join(dir, 'cache'), '--out', out]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /keeping the last good deployment/);
  assert.throws(() => readdirSync(out));
});

test('same-day retries preserve the newest successful list, its true retrieval and first-capture baseline',()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'rl-retry-'));
  const fx=path.join(dir,'fx'),cache=path.join(dir,'cache'),out=path.join(dir,'out');
  cpSync(path.join(FIX,'day2'),fx,{recursive:true});
  const runAt=now=>{const r=run(['--fixtures',fx,'--cache',cache,'--out',out,'--now',now]);assert.equal(r.status,0,r.stderr);};
  const stripe=path.join(fx,'stripe-1.txt');
  unlinkSync(stripe);runAt('2026-11-21T14:00:00Z');
  writeFileSync(stripe,'{"WEBHOOKS":["192.0.2.9"]}');runAt('2026-11-22T14:00:00Z');
  unlinkSync(stripe);runAt('2026-11-22T15:00:00Z');
  const latest=JSON.parse(readFileSync(path.join(out,'snapshots','2026-11-22.json'),'utf8'));
  assert.match(latest.providers.stripe.status,/^stale/);assert.equal(latest.providers.stripe.retrieved,'2026-11-22T14:00:00.000Z');
  assert.equal(latest.providers.stripe.entries.length,3);
  assert.equal(JSON.parse(readFileSync(path.join(out,'changes.json'),'utf8')).some(c=>c.provider==='stripe'),false);
  assert.equal(JSON.parse(readFileSync(path.join(out,'providers.json'),'utf8')).stripe.retrieved,latest.providers.stripe.retrieved);
});

import {recoverHistory} from '../scripts/recover.mjs';
test('lost cache recovers a published edition; later runs can use it offline',async()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'rl-backup-'));
  const sample={id:'2026-11-23',providers:{stripe:{status:'ok',entries:[]}}};
  const contents={'index.json':{snapshots:[{id:sample.id}]},'changes.json':[],[`snapshots/${sample.id}.json`]:sample};
  const respond=async url=>({ok:true,json:async()=>contents[url.pathname.split('/data/')[1]]});
  await recoverHistory(dir,14,respond);
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir,'snapshots',sample.id+'.json'),'utf8')),sample);
  await recoverHistory(dir,14,()=>{throw Error('unexpected remote access');});
  const empty=mkdtempSync(path.join(tmpdir(),'rl-no-backup-'));
  await assert.rejects(recoverHistory(empty,14,async()=>({ok:false,status:503})),/HTTP 503/);
  assert.throws(()=>readFileSync(path.join(empty,'index.json')));
});
