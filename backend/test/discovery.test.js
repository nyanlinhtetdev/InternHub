const test = require("node:test");
const assert = require("node:assert/strict");
const { active, availability } = require("../src/routes/discovery.routes");
test("feed only allows approved future deadlines",()=>{
 const now=new Date("2026-12-13T00:00:00Z");
 assert.deepEqual(active(now),{status:"APPROVED",deadline:{gt:now}});
});
test("unavailable internships are not actionable",()=>{
 const future=new Date(Date.now()+86400000);
 for(const status of ["CLOSED","PENDING","REMOVED","REJECTED"]) assert.equal(availability({status,deadline:future}).available,false);
 assert.equal(availability({status:"APPROVED",deadline:new Date(0)}).available,false);
 assert.equal(availability({status:"APPROVED",deadline:future}).available,true);
});
