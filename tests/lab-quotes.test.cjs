const test = require('node:test');
const assert = require('node:assert/strict');
const {inspect}=require('../three_sport_market_health.js');
const now=Date.parse('2026-12-17T23:00Z');
const iso=t=>new Date(now+t).toISOString();
for (const [league,sport] of Object.entries({NBA:'basketball_nba',NFL:'americanfootball_nfl',NHL:'icehockey_nhl',NCAAB:'basketball_ncaab'})) {
  test(league+' separates game and player quotes and expires both',()=>{
    const quote={event_id:'one',event:'A @ B',bookmaker:'draftkings',market:'h2h',selection:'A',
      price:-108,commence_time:iso(3600000),updated_at:iso(-60000)};
    const prop={...quote,market:'player_points',player:'Player',team:'A',point:4.5,selection:'Over'};
    const games={sport,source:'sportsgameodds-v2',status:'ok',fetched_at:iso(0),odds:[quote,prop]};
    const props={...games,source:'sportsgameodds-v2-player-props'};
    assert.deepEqual(inspect(games,league,false,now).rows,[quote]);
    assert.deepEqual(inspect(props,league,true,now).rows,[prop]);
    for(const [feed,isProp] of [[games,false],[props,true]]) {
      for(const time of [now-1000,now+901000]) assert.equal(inspect(feed,league,isProp,time).rows.length,0);
      for(const fix of [{price:null},{price:-95},{price:Infinity},{bookmaker:'unknown'},
        {commence_time:iso(0)},{updated_at:iso(-901000)},{updated_at:iso(1000)},{sport:'wrong'},
        {selection:'Wrong'},{event:'A @ A'},isProp?{team:'C'}:{point:1}]) {
        const bad={...feed,odds:[{...(isProp?prop:quote),...fix}]};
        assert.equal(inspect(bad,league,isProp,now).rows.length,0);
      }
      assert.equal(inspect({...feed,sport:'other'},league,isProp,now).rows.length,0);
    }
  });
}
