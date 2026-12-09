"use strict";
const {analyze}=require("./joint_event_research.js");
function evaluatePair(team,player){
 if(!team||!player||!team.gameId||team.gameId!==player.gameId||!team.teamId||team.teamId!==player.teamId||team.market!=="moneyline"||player.market!=="milestone")return {status:"UNAVAILABLE",reason:"Matching team and player milestone required"};
 const result=analyze([team,player]);
 if(result.status!=="COMPLETE")return result;
 const history=Array.isArray(player.history)?player.history:null;
 const hitRate=n=>history&&history.length>=n&&history.slice(0,n).every(x=>x===0||x===1)?history.slice(0,n).reduce((a,b)=>a+b,0)/n:null;
 return {...result,gameId:team.gameId,teamId:team.teamId,playerId:player.playerId,marketLabel:player.marketLabel,hitRates:{last5:hitRate(5),last10:hitRate(10),last20:hitRate(20)}};
}
module.exports={evaluatePair};
