import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function localDB(path=':memory:'){
 const db=typeof path==='string'?new DatabaseSync(path):path;db.exec('PRAGMA foreign_keys=ON');
 if(!db.prepare("SELECT name FROM sqlite_master WHERE name='workspaces'").get())db.exec(readFileSync(new URL('../drizzle/0000_bision.sql',import.meta.url),'utf8'));
 const adapter={prepare(sql){let params=[];return {bind(...a){params=a;return this},async all(){return {results:db.prepare(sql).all(...params)}},async first(){return db.prepare(sql).get(...params)||null},async run(){const r=db.prepare(sql).run(...params);return {meta:{changes:Number(r.changes)}}}}},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out;}catch(err){db.exec('ROLLBACK');throw err}}};
 return adapter;
}
