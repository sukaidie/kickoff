import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duration,holiday,quote,cosmoHours,validateCosmoTime,shares,voucherPercent,berlinInstant,timeRange,scheduleView,paymentTrackingAvailable,attendanceRanking,orderSquad} from '../src/rules.js';
import {minutesFromEnd,validateCosmoDuration} from '../src/rules.js';
test('duration stays fixed at every player count',()=>{assert.equal(duration(14),90);assert.equal(duration(15),90);assert.equal(duration(16),90);assert.equal(quote('Cosmo','2026-10-30','18:00',14),12000);assert.equal(quote('Cosmo','2026-10-30','18:00',15),12000);});
test('Cosmo bands and partial hours',()=>{assert.equal(quote('Cosmo','2026-10-30','10:00',1),6000);assert.equal(quote('Cosmo','2026-10-30','13:30',1),8400);assert.equal(quote('Cosmo','2026-10-30','16:30',1),11200);assert.equal(quote('Cosmo','2026-10-30','18:00',16),12000);});
test('weekends and NRW fixed and movable public holidays',()=>{for(const date of ['2026-04-03','2026-04-06','2026-05-14','2026-05-25','2026-06-04','2026-11-01','2026-12-25']){assert.equal(holiday(date),true,date);assert.equal(quote('Cosmo',date,'10:00',1),11400);}assert.equal(holiday('2026-10-31'),false);assert.equal(quote('Cosmo','2026-10-31','10:00',16),11400);});
test('free Merkur matches and Cosmo opening bounds',()=>{assert.equal(quote('Merkur Spiel-Arena','2026-10-30','18:00',1),0);assert.equal(quote('Cosmo','2026-10-30','21:00',1),null);assert.throws(()=>validateCosmoTime('2026-10-30','09:00'));assert.equal(quote('Cosmo','2026-10-30','20:00',16),12000);});
test('shares sum exactly to the invoice',()=>{for(const count of [1,3,7,15,16,23]){const values=shares(11400,count);assert.equal(values.reduce((a,b)=>a+b,0),11400);assert.ok(Math.max(...values)-Math.min(...values)<=1);}assert.deepEqual(shares(12000,0),[]);});
test('voucher boundaries',()=>{const now=Date.parse('2026-10-30T12:00:00Z');for(const [hours,result] of [[49,100],[48,50],[24,50],[23.99,0],[-1,0]])assert.equal(voucherPercent(new Date(now+hours*3600000),now),result);});
test('venue timezone is independent of browser and observes DST',()=>{assert.equal(berlinInstant('2026-07-01','18:00'),'2026-07-01T16:00:00.000Z');assert.equal(berlinInstant('2026-12-01','18:00'),'2026-12-01T17:00:00.000Z');});

test('display start and end times using live player count and venue timezone',()=>{
 assert.equal(timeRange('2026-10-30T17:00:00Z',14),'18:00–19:30');
 assert.equal(timeRange('2026-10-30T17:00:00Z',15),'18:00–19:30');
 assert.equal(timeRange('2026-07-01T16:00:00Z',1),'18:00–19:30');
 assert.equal(timeRange('2026-10-30T22:00:00Z',15),'23:00–00:30 (+1 day)');
});

test('Merkur stays free for every duration and late kick-offs',()=>{for(const count of [0,1,14,15,20]){assert.equal(quote('Merkur Spiel-Arena','2026-10-31','23:30',count),0);assert.deepEqual(shares(0,count),Array(count).fill(0));}});

test('schedule defaults to future open games; history contains past and cancelled games in reverse order',()=>{
 const now=Date.parse('2026-10-30T12:00:00Z');
 const games=[{id:'later',starts_at:'2026-11-01T12:00:00Z'},{id:'old',starts_at:'2026-10-28T12:00:00Z'},{id:'cancelled',starts_at:'2026-11-02T12:00:00Z',cancelled:true},{id:'soon',starts_at:'2026-10-30T13:00:00Z'},{id:'starting',starts_at:'2026-10-30T12:00:00Z'}];
 assert.deepEqual(scheduleView(games,'Upcoming matches',now).map(m=>m.id),['soon','later']);
 assert.deepEqual(scheduleView(games,'Past matches',now).map(m=>m.id),['cancelled','starting','old']);assert.equal(games[0].id,'later');
});

test('Cosmo payment tracking is available before, during and after a game',()=>{
 const m={venue:'Cosmo',starts_at:'2026-10-30T17:00:00Z',cancelled:false};
 const now=Date.parse(m.starts_at);assert.equal(paymentTrackingAvailable(m,14,now-60000),true);
 assert.equal(paymentTrackingAvailable(m,14,now+89*60000),true);
 assert.equal(paymentTrackingAvailable(m,14,now+90*60000),true);
 assert.equal(paymentTrackingAvailable(m,15,now+105*60000),true);
 assert.equal(paymentTrackingAvailable(m,15,now+120*60000),true);
 assert.equal(paymentTrackingAvailable({...m,venue:'Merkur Spiel-Arena'},14,now+200*60000),false);
 assert.equal(paymentTrackingAvailable({...m,cancelled:true},14,now+200*60000),false);
});

test('attendance ranking counts completed rosters once per name per match, filters Merkur and excludes tests',()=>{
 const now=Date.parse('2026-10-31T12:00:00Z');const past={starts_at:'2026-10-29T17:00:00Z',venue:'Cosmo'};
 const matches=[{...past,id:'a'},{...past,id:'b',venue:'Merkur Spiel-Arena'},{...past,id:'c',cancelled:true},{...past,id:'d',title:'TEST · Cosmo payment status'},{...past,id:'e',starts_at:'2026-10-31T13:00:00Z'},{...past,id:'f',starts_at:'2026-10-31T10:45:00Z'}];
 const players=[{match_id:'a',name:' Alice '},{match_id:'a',name:'ALICE'},{match_id:'a',name:'Bob',paid:false},{match_id:'b',name:'alice',confirmed:true},{match_id:'b',name:'Bob',confirmed:false},{match_id:'b',name:'Charlie',confirmed:true},{match_id:'c',name:'Nobody'},{match_id:'d',name:'Test host'},{match_id:'e',name:'Future'}];
 for(let i=0;i<15;i++)players.push({match_id:'f',name:'In progress '+i});
 const result=attendanceRanking(matches,players,now);assert.deepEqual(result,[{name:'Alice',count:2,rank:1},{name:'Bob',count:1,rank:2},{name:'Charlie',count:1,rank:2}]);assert.deepEqual(attendanceRanking([],[],now),[]);
 assert.equal(attendanceRanking([{...past,id:'x'}],[{match_id:'x',name:'  Ａlice  Smith '},{match_id:'x',name:'alice   smith'}],now)[0].count,1);
});

test('current host appears first without mutating signup timestamps or input order',()=>{
 const team=[{id:'a',user_id:'old',created_at:'2026-10-01T12:00:00Z'},{id:'b',user_id:null,created_at:'2026-10-01T12:01:00Z'},{id:'c',user_id:'new',created_at:'2026-10-01T12:02:00Z'}];
 assert.deepEqual(orderSquad(team,'new').map(p=>p.id),['c','a','b']);assert.deepEqual(team.map(p=>p.id),['a','b','c']);assert.equal(team[2].created_at,'2026-10-01T12:02:00Z');
});

test('Cosmo opening hours follow the match weekday with room for 120 minutes',()=>{
 for(const [date,open,last] of [['2026-11-09','10:00','21:00'],['2026-11-10','10:00','21:00'],['2026-11-11','10:00','21:00'],['2026-11-12','10:00','21:00'],['2026-11-13','10:00','23:00'],['2026-11-14','09:00','23:00'],['2026-11-15','09:00','20:00']]){validateCosmoTime(date,open);validateCosmoTime(date,last);assert.throws(()=>validateCosmoTime(date,'08:59'));assert.throws(()=>validateCosmoTime(date,'23:01'));}
 assert.equal(quote('Cosmo','2026-11-14','09:00',15),11400);assert.equal(quote('Cosmo','2026-11-14','23:00',15),11400);assert.equal(quote('Cosmo','2026-11-13','23:00',15),null);
});

test('manual duration controls end time, pricing and ranking instead of the 15-player threshold',()=>{
 assert.equal(duration(15,90),90);assert.equal(duration(30,90),90);assert.equal(duration(14,null),90);assert.equal(duration(15,null),90);
 assert.equal(timeRange('2026-11-20T17:00:00Z',15,90),'18:00–19:30');assert.equal(quote('Cosmo','2026-11-20','18:00',15,90),12000);assert.equal(quote('Cosmo','2026-11-20','18:00',15,null),12000);
 assert.equal(minutesFromEnd('2026-11-20T17:00:00Z','19:30'),90);assert.equal(minutesFromEnd('2026-11-20T22:00:00Z','00:30'),90);
 const match={id:'manual',title:'Manual timing',venue:'Cosmo',starts_at:'2026-11-20T17:00:00Z',duration_override_minutes:90};const team=Array.from({length:15},(_,i)=>({id:String(i),match_id:'manual',name:'Player '+i}));assert.equal(attendanceRanking([match],team,Date.parse('2026-11-20T18:31:00Z')).length,15);assert.equal(attendanceRanking([{...match,duration_override_minutes:null}],team,Date.parse('2026-11-20T18:31:00Z')).length,15);
});

test('manual durations respect weekday closing hours and Saturday overnight rates',()=>{
 assert.doesNotThrow(()=>validateCosmoDuration('2026-11-21','23:00',90));assert.equal(quote('Cosmo','2026-11-21','23:00',15,90),11400);
 assert.throws(()=>validateCosmoDuration('2026-11-22','21:00',90),/opening hours/);
 assert.doesNotThrow(()=>validateCosmoDuration('2026-11-23','21:00',90));assert.equal(quote('Cosmo','2026-11-23','21:00',15,90),null);
});

test('waiting list does not count toward attendance',()=>{const m={id:'w',venue:'Cosmo',starts_at:'2026-10-01T10:00:00Z'};assert.deepEqual(attendanceRanking([m],[{match_id:'w',name:'Active'},{match_id:'w',name:'Waiting',waitlisted:true}],Date.parse('2026-10-02T10:00:00Z')),[{name:'Active',count:1,rank:1}]);});

test('Berlin month boundary, recent form and current streak',()=>{
 const now=Date.parse('2026-04-10T12:00Z');
 const games=['2026-03-31T21:00Z','2026-03-31T22:00Z','2026-04-02T10:00Z','2026-04-03T10:00Z','2026-04-04T10:00Z','2026-04-05T10:00Z'].map((starts_at,id)=>({id,starts_at}));
 const players=[0,1,3,4,5].map(match_id=>({match_id,name:'Alex'}));
 const [entry]=attendanceRanking(games,players,now,'month');
 assert.equal(entry.count,4);
 assert.equal(entry.streak,3);
 assert.deepEqual(entry.recent,[true,false,true,true,true]);
 assert.equal(attendanceRanking(games,players,now,'year')[0].count,5);
});

test('Cageball package prices follow active players and NRW holidays',()=>{
 for(const [index,minutes] of [60,90,120,180].entries()){
  for(const [date,small,large] of [
   ['2026-03-02',[80,115,150,220],[90,130,170,240]],
   ['2026-05-01',[75,110,140,200],[85,125,160,225]],
   ['2026-03-01',[75,110,140,200],[85,125,160,225]]
  ]){
   for(const count of [1,9,10,11,12,20])
    assert.equal(quote('Cageball Düsseldorf',date,'18:00',count,minutes),(count>10?large:small)[index]*100);
  }
 }
 assert.equal(quote('Cageball Düsseldorf','2026-03-02','18:00',10),11500);
 assert.equal(quote('Cageball Düsseldorf','2026-03-02','18:00',10,75),null);
});
