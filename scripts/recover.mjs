import {access,mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import path from 'node:path';

// The public edition is a second copy of the retained history if an Actions cache expires.
export async function recoverHistory(cache, keep, fetcher = fetch) {
  const indexPath = path.join(cache,'index.json');
  const changesPath = path.join(cache,'changes.json');
  const directory = path.join(cache,'snapshots');
  const isDay = id => /^\d{4}-\d{2}-\d{2}$/.test(id);
  try {
    const index = JSON.parse(await readFile(indexPath,'utf8'));
    const changes = JSON.parse(await readFile(changesPath,'utf8'));
    if (Array.isArray(index) && index.length && Array.isArray(changes) && index.every(row=>isDay(row.id))) {
      await Promise.all(index.map(row=>access(path.join(directory,`${row.id}.json`))));
      return;
    }
  } catch (error) { if (!(error instanceof SyntaxError) && error.code !== 'ENOENT') throw error; }
  async function get(file) {
    const url = new URL(file,'https://coolcode.ca/rangeledger/data/');
    const response = await fetcher(url,{signal:AbortSignal.timeout(45000)});
    if (!response.ok) throw new Error(`Could not recover ${file} (HTTP ${response.status}).`);
    return response.json();
  }
  const index = await get('index.json');
  if (!Array.isArray(index.snapshots) || !index.snapshots.length || !index.snapshots.every(row=>isDay(row.id))) throw new Error('Invalid published history index');
  const entries = index.snapshots.slice(0,keep);
  const changes = await get('changes.json');
  if (!Array.isArray(changes)) throw new Error('Invalid published change history');
  await mkdir(directory,{recursive:true});
  for (const entry of entries) {
    const snapshot = await get(`snapshots/${entry.id}.json`);
    if (snapshot.id !== entry.id || !snapshot.providers || typeof snapshot.providers !== 'object') throw new Error(`Invalid published snapshot ${entry.id}`);
    const target = path.join(directory,`${entry.id}.json`);
    await writeFile(target+'.recover',JSON.stringify(snapshot));
    await rename(target+'.recover',target);
  }
  await writeFile(changesPath+'.recover',JSON.stringify(changes));
  await rename(changesPath+'.recover',changesPath);
  await writeFile(indexPath+'.recover',JSON.stringify(entries));
  await rename(indexPath+'.recover',indexPath);
  console.log(`Restored ${entries.length} snapshots from the published edition.`);
}
