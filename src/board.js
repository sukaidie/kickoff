import {attendanceRanking} from './rules.js';

export function createBoard(root,esc){
 let period='all', previous, data;
 root.innerHTML=`<div class="periods" role="group" aria-label="Ranking period">
 <button data-range="all" aria-pressed="true">All time</button>
 <button data-range="year" aria-pressed="false">This year</button>
 <button data-range="month" aria-pressed="false">This month</button></div>
 <div class="standings"></div>`;
 const board=root.querySelector('.standings');
 for(const button of root.querySelectorAll('button')){
  button.onclick=()=>{
   period=button.dataset.range;
   for(const b of root.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
   update(...data);
  };
 }
 function card({name,count,rank}){
  const initials=name.split(' ').slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
  return `<div class="leader medal-${rank}">
   <div class="crest">${rank===1?'<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M1 2l6 5 5-7 5 7 6-5-3 11H4zM4 14h16v2H4z"/></svg>':''}${esc(initials)}<b>${rank}</b></div>
   <div class="leader-name">${esc(name)}</div>
   <div class="score" data-total="${count}">${count}</div><small>${count===1?'MATCH':'MATCHES'}</small></div>`;
 }
 function row({rank,name,streak,recent,count}){
  const form=recent.map(hit=>hit?'Played':'Missed').join(', ');
  return `<tr><td><span class="ranking-position ${rank<=3?'ranking-top':''}">${rank}</span></td>
   <th scope="row">${esc(name)}</th>
   <td><span class="recent" role="img" aria-label="${form}" title="${form}">${recent.map(hit=>`<i class="${hit?'hit':''}"></i>`).join('')}</span></td>
   <td><span class="run ${streak>=5?'hot':''}">${streak>=3?'🔥':''}${streak||'–'}</span></td>
   <td><strong>${count}</strong></td></tr>`;
 }
 const observer=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting)continue;
   observer.unobserve(target);
   if(matchMedia('(prefers-reduced-motion: reduce)').matches)continue;
   target.classList.add('arrive');
   const scores=target.querySelectorAll('.score'),start=performance.now();
   function tick(now){
    const t=Math.min(1,Math.max(0,(now-start)/650));
    for(const score of scores)score.textContent=Math.round(score.dataset.total*(1-(1-t)**3));
    if(t<1&&target.isConnected)requestAnimationFrame(tick);
   }
   requestAnimationFrame(tick);
  }
 });
 function update(matches,players,ready){
  data=[matches,players,ready];
  const list=ready?attendanceRanking(matches,players,Date.now(),period):[];
  const key=JSON.stringify([ready,period,list]);
  if(previous===key)return;
  previous=key;
  observer.disconnect();
  if(!list.length){
   board.innerHTML=`<p class="ranking-empty">${ready?'No completed attendance records for this period.':'Loading attendance records…'}</p>`;
   return;
  }
  const leaders=list.filter(p=>p.rank<=3);
  if(leaders.length===3&&leaders[1].rank===2)leaders.unshift(leaders.splice(1,1)[0]);
  board.innerHTML=`<div class="pitch">${leaders.map(card).join('')}</div>
   <div class="ranking-scroll"><table class="ranking-table" aria-label="Historical attendance ranking">
   <thead><tr>${['Rank','Player','Last 5','Streak','Apps'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
   <tbody>${list.map(row).join('')}</tbody></table></div>
   <div class="form-key"><i class="hit"></i> Played <i></i> Missed · Latest on right · 🔥 3+ in a row</div>`;
  observer.observe(board.firstElementChild);
 }
 return update;
}
