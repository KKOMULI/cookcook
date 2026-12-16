import assert from 'node:assert/strict';
import {freshState,startSession,setMode,advance,requestCompletion,migrateState,recover,validState,deleteTodayRecord,interactWithCat,dayKey} from '../extension/session.js';
let n=0;
function fixture(t=new Date(2026,10,29,12).getTime()){const s=freshState(t);startSession(s,'논문 읽기',['논문'],t,`audit-${++n}`);return {s,t};}
function tick(c,ms){while(ms){const step=Math.min(1000,ms);assert.ok(advance(c.s,c.t,c.t+step,step));c.t+=step;ms-=step;}}
{
 const c=fixture();setMode(c.s,'related');tick(c,59000);assert.equal(c.s.session.panCount,0);tick(c,1000);assert.equal(c.s.session.panCount,1);
 setMode(c.s,'unrelated');tick(c,29999);assert.equal(c.s.session.catState,'home');tick(c,1);assert.equal(c.s.session.catState,'runaway');
 assert.ok(interactWithCat(c.s,'catch-cat',c.s.session.id,1));assert.ok(interactWithCat(c.s,'return-cat',c.s.session.id,1));tick(c,30000);assert.equal(c.s.session.warningCount,2);assert.equal(c.s.session.catState,'caught');assert.equal(c.s.session.panCount,1);
 setMode(c.s,'break');const counts=[c.s.session.focusMs,c.s.session.distractedMs,c.s.session.roundMs];tick(c,120000);assert.deepEqual([c.s.session.focusMs,c.s.session.distractedMs,c.s.session.roundMs],counts);
 setMode(c.s,'unrelated');assert.equal(c.s.session.roundMs,60000);setMode(c.s,'related');assert.equal(c.s.session.catState,'home');assert.equal(c.s.session.roundMs,0);
 assert.ok(validState(c.s));const restored=recover(migrateState(c.s,c.t));assert.ok(validState(restored));assert.equal(restored.session.focusMs,60000);
}
{
 const c=fixture(new Date(2026,10,28,23,59,58).getTime());const yesterday=dayKey(c.t);setMode(c.s,'related');tick(c,4000);const today=dayKey(c.t);requestCompletion(c.s,c.t);
 assert.equal(c.s.day.focusMs,2000);assert.equal(c.s.archive[yesterday].focusMs,2000);assert.equal(c.s.day.records[0].dailyTimes[yesterday].focusMs,2000);assert.equal(c.s.day.records[0].dailyTimes[today].focusMs,2000);
 assert.ok(deleteTodayRecord(c.s,c.s.lastResult.sessionId,c.t));assert.equal(c.s.day.focusMs,0);assert.equal(c.s.archive[yesterday].focusMs,0);assert.ok(validState(c.s));
}
{
 const c=fixture();setMode(c.s,'related');tick(c,120000);requestCompletion(c.s,c.t);assert.equal(requestCompletion(c.s,c.t),false);
 startSession(c.s,'자료 정리',['자료'],c.t,'new');assert.equal(c.s.day.bowls,2);tick(c,1);setMode(c.s,'related');tick(c,60000);requestCompletion(c.s,c.t);assert.equal(c.s.day.bowls,3);assert.equal(c.s.day.records.length,2);
 const r=migrateState(JSON.parse(JSON.stringify(c.s)),c.t);assert.ok(validState(r));assert.equal(r.day.bowls,3);assert.ok(deleteTodayRecord(r,'new',c.t));assert.equal(r.day.bowls,2);assert.equal(r.day.focusMs,120000);
 const bad=structuredClone(r);bad.day.records[0].dailyTimes={'bad-date':{focusMs:0,distractedMs:0,breakMs:0,unknownMs:0}};assert.throws(()=>migrateState(bad,c.t));
}
{
 const c=fixture();setMode(c.s,'related');assert.equal(advance(c.s,c.t,c.t+60000,60000),false);assert.equal(c.s.session.focusMs,0);
 setMode(c.s,'unknown');tick(c,3000);assert.equal(c.s.session.unknownMs,3000);assert.equal(c.s.session.focusMs,0);assert.equal(c.s.session.distractedMs,0);
 for(const mode of ['excluded','away','idle','error']){setMode(c.s,mode);tick(c,1000);assert.equal(c.s.session.focusMs,0);assert.equal(c.s.session.distractedMs,0);}
 assert.ok(validState(c.s));
}
console.log('PASS full session audit: timer/award boundaries, escape/catch/repeat, pause, focus return, migration, cross-midnight ledger/deletion, multi-session totals, duplicate completion, restart preservation, invalid data and unknown/sleep/excluded intervals');

{
 const c=fixture();setMode(c.s,'unrelated');tick(c,15000);setMode(c.s,'related');tick(c,10000);setMode(c.s,'unrelated');tick(c,15000);
 assert.equal(c.s.session.distractedMs,30000);assert.equal(c.s.session.roundMs,15000);assert.equal(c.s.session.catState,'home');assert.equal(c.s.session.warningCount,0);
 tick(c,15000);assert.equal(c.s.session.distractedMs,45000);assert.equal(c.s.session.roundMs,30000);assert.equal(c.s.session.catState,'runaway');
 interactWithCat(c.s,'catch-cat',c.s.session.id,1);interactWithCat(c.s,'return-cat',c.s.session.id,1);tick(c,29999);assert.equal(c.s.session.warningCount,1);tick(c,1);assert.equal(c.s.session.warningCount,2);
 assert.equal(c.s.session.focusMs,10000);assert.equal(c.s.session.distractedMs,75000);assert.equal(c.s.session.roundMs,60000);
 console.log('PASS cumulative distraction survives focus return; escape and repeat remain based on uninterrupted distraction');
}

{
 const old=freshState();delete old.wizardOpen;assert.equal(migrateState(old).wizardOpen,false);const setup=freshState();setup.wizardOpen=true;assert.equal(migrateState(JSON.parse(JSON.stringify(setup))).wizardOpen,true);assert.ok(validState(setup));
 console.log('PASS start-screen state survives persistence and old saves migrate safely');
}

{
 const c=fixture();
 delete c.s.session.focusIntervalMs;delete c.s.session.timingProfile;
 setMode(c.s,'related');tick(c,300000);requestCompletion(c.s,c.t);
 delete c.s.day.records[0].focusIntervalMs;delete c.s.lastResult.focusIntervalMs;
 assert.equal(c.s.day.bowls,1);
 startSession(c.s,'테스트 진행',['테스트'],c.t,'quick');setMode(c.s,'related');tick(c,65000);
 setMode(c.s,'unrelated');tick(c,45000);
 delete c.s.session.focusIntervalMs;delete c.s.session.timingProfile;
 c.s.session.focusAwards=0;c.s.session.panCount=0;c.s.session.warningCount=0;c.s.session.nextWarningMs=60000;c.s.session.catState='home';
 const migrated=migrateState(c.s,c.t);
 assert.ok(validState(migrated));assert.equal(migrated.session.focusIntervalMs,60000);assert.equal(migrated.session.panCount,1);
 assert.equal(migrated.session.warningCount,1);assert.equal(migrated.session.nextWarningMs,60000);assert.equal(migrated.session.catState,'runaway');
 assert.equal(migrated.day.bowls,1);assert.equal(migrated.day.records[0].bowls,1);assert.equal(migrated.lastResult.bowls,1);
 requestCompletion(migrated,c.t);const restored=migrateState(migrated,c.t);
 assert.equal(restored.day.bowls,2);assert.equal(restored.day.records[1].focusIntervalMs,60000);
 console.log('PASS active legacy session adopts 1-minute/30-second test timing; historical 5-minute records and new test records retain their own bowl counts');
}
