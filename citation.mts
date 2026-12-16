import { SessionSearchEngine } from './src/session-flow/search.ts';
import assert from 'node:assert/strict';
const title='Fix deployment in our staging environment after ECONNRESET';
const body='The deploy fails, fix it';
const timestamp='2026-01-01T00:00:03.000Z';
const sessions=[{sessionName:'fixture',author:'fixture',session:{
  sessionId:'session-2500',title,cwd:'/project',platform:'claude-code',
  createdAt:'2026-01-01T00:00:00.000Z',updatedAt:timestamp,
  messages:[{role:'user',content:[{type:'text',text:body}],timestamp}]
}}];
const engine = new SessionSearchEngine();
for(const q of ['ECONNRESET','fails']){
 const [hit] = await engine.search(sessions,q,{enableDecay:false});
 const expected = q==='fails'?[{role:'user',snippet:body,timestamp}]:[];
 assert.deepEqual(hit.matchedMessages,expected);
 console.log(q, JSON.stringify(hit.matchedMessages));
}
