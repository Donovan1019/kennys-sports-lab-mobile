'use strict';
const fs=require('node:fs');
function normalize(payload,asOf,season){
 const table=payload.resultSets?.find(t=>t.name==='LeagueDashPtStats');
 if(!table?.headers||!Array.isArray(table.rowSet))throw Error('Missing tracking table');
 const rows=[];
 for(const values of table.rowSet){
   const get=k=>values[table.headers.indexOf(k)];
   const id=get('PLAYER_ID'),team=get('TEAM_ABBREVIATION'),name=get('PLAYER_NAME'),n=get('GP'),chances=get('REB_CHANCES'),reb=get('REB');
   if(!Number.isInteger(id)||!name||!team||!Number.isInteger(n)||n<5||n>10||
      !Number.isFinite(chances)||chances<0||!Number.isFinite(reb)||reb<0)continue;
   rows.push({id,name,team,n,chances,reb});
 }
 if(!rows.length)throw Error('No valid chance samples');
 return {source:'NBA Stats • LeagueDashPtStats',asOf,season,rows};
}
module.exports=normalize;
async function main(){
 const now=new Date(),year=now.getUTCFullYear()-(now.getUTCMonth()<8?1:0);
 const season=year+'-'+String(year+1).slice(-2);
 const query=new URLSearchParams({College:'',Conference:'',Country:'',DateFrom:'',DateTo:'',Division:'',DraftPick:'',DraftYear:'',GameScope:'',Height:'',LastNGames:'10',LeagueID:'00',Location:'',Month:'0',OpponentTeamID:'0',Outcome:'',PORound:'0',PaceAdjust:'N',PerMode:'PerGame',PlayerExperience:'',PlayerOrTeam:'Player',PlayerPosition:'',PtMeasureType:'Rebounding',Season:season,SeasonSegment:'',SeasonType:'Regular Season',StarterBench:'',TeamID:'0',VsConference:'',VsDivision:'',Weight:''});
 const response=await fetch('https://stats.nba.com/stats/leaguedashptstats?'+query,{signal:AbortSignal.timeout(22000)});
 if(!response.ok)throw Error('NBA Stats HTTP '+response.status);
 const d=normalize(await response.json(),now.toISOString(),season);
 fs.writeFileSync('feed/rebound_chances.json',JSON.stringify(d)+'\n');
 console.log('Verified rebound samples',d.rows.length);
}
if(require.main===module)main().catch(e=>{console.log('::warning::Rebound opportunities unavailable. '+e.message);process.exitCode=1});
