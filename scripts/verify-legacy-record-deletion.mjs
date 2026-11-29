import assert from 'node:assert/strict';
import {freshState,startSession,setMode,advance,requestCompletion,deleteTodayRecord,hasCompleteDailyTimes,migrateState,validState,dayKey} from '../extension/session.js';
const fields=['focusMs','distractedMs','breakMs','unknownMs'];
function fixture(){let t=new Date(2026,10,28,23,59,58).getTime();const state=freshState(t);const yesterday=dayKey(t);
 const tick=(mode,ms)=>{setMode(state,mode);while(ms){const step=Math.min(1000,ms);assert.ok(advance(state,t,t+step,step));t+=step;ms-=step;}};
 startSession(state,'자정 넘긴 이전 작업',['작업'],t,'legacy');tick('related',300000);tick('unrelated',4000);tick('break',2000);tick('unknown',1000);requestCompletion(state,t);
 startSession(state,'오늘 다른 작업',['작업'],t,'other');tick('related',300000);tick('unrelated',3000);tick('break',1000);tick('unknown',2000);requestCompletion(state,t);
 return {state,yesterday,now:t};
}
const times=stats=>Object.fromEntries(fields.map(field=>[field,stats[field]]));
for(const ledger of [undefined,{}, {'2026-11-28':{focusMs:2000,distractedMs:0,breakMs:0,unknownMs:0}}]){
 const {state,yesterday,now}=fixture();const legacy=state.day.records.find(r=>r.sessionId==='legacy');if(ledger===undefined)delete legacy.dailyTimes;else legacy.dailyTimes=ledger;
 assert.equal(hasCompleteDailyTimes(legacy),false);
 const saved=JSON.parse(JSON.stringify(state));const restored=migrateState(saved,now);assert.deepEqual(saved,JSON.parse(JSON.stringify(state)),'migration leaves source untouched');
 const today=times(restored.day), prior=structuredClone(restored.archive[yesterday]);const other=structuredClone(restored.day.records[1]);const bowls=restored.day.bowls;
 assert.ok(deleteTodayRecord(restored,'legacy',now));assert.deepEqual(times(restored.day),today,'all today time fields preserved');assert.deepEqual(restored.archive[yesterday],prior,'yesterday unchanged');assert.deepEqual(restored.day.records,[other]);assert.equal(restored.day.bowls,bowls-legacy.bowls);assert.equal(restored.day.completedSessions,1);assert.ok(validState(restored));
 const after=JSON.stringify(restored);assert.equal(deleteTodayRecord(restored,'legacy',now),false);assert.equal(JSON.stringify(restored),after,'repeated deletion cannot change totals');
 assert.ok(deleteTodayRecord(restored,'other',now),'modern records remain deletable');for(const field of fields)assert.equal(restored.day[field],today[field]-other[field]);assert.ok(validState(migrateState(JSON.parse(JSON.stringify(restored)),now)));
}
{
 const {state,yesterday,now}=fixture();const legacy=state.day.records[0];assert.equal(hasCompleteDailyTimes(legacy),true);const other=state.day.records[1];
 assert.ok(deleteTodayRecord(state,'legacy',now));assert.deepEqual(times(state.day),Object.fromEntries(fields.map(f=>[f,other[f]])));assert.deepEqual(times(state.archive[yesterday]),Object.fromEntries(fields.map(f=>[f,0])));assert.ok(validState(state));
}
console.log('PASS legacy deletion: missing/empty/partial ledgers preserve every daily time field and other records; bowls/task counts update once; modern cross-midnight records still subtract exactly; persistence remains valid');
