import test from 'node:test';
import assert from 'node:assert/strict';
import { scope } from '../local/brief/scope.mjs';
const draft=opts=>scope({service:'web',pages:'5',items:'0',budget:'',deadline:'',target:'',client:'',need:'',...opts});
test('published website limits',()=>{
 for(const [pages,price] of [[5,'35,000'],[6,'65,000'],[10,'65,000'],[11,'95,000'],[15,'95,000']])
   assert.ok(draft({pages:String(pages)}).estimate.includes(price));
 assert.equal(draft({form:true}).title,'Business');
 assert.equal(draft({items:'50'}).title,'Trade');
});
test('custom or unclear requirements receive no fixed estimate',()=>{
 for(const opts of [{pages:''},{pages:16},{items:51},{custom:true},{form:true,items:5},{pages:1.5},{service:'assistant'},{service:'system'},{service:'unsure'}])
   assert.doesNotMatch(draft(opts).estimate,/KES/);
});
test('flags insufficient budget',()=>assert.match(JSON.stringify(draft({budget:'34000'})),/below the indicative/));
