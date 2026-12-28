const test=require('node:test'),assert=require('node:assert/strict');
require('../src/pet-catalog.js');
require('../src/pet-routine.js');
const date=h=>new Date(2026,11,25,h);
test('catalog exactly covers packaged animations',()=>{
 assert.deepEqual(petCatalog.map(c=>c.id+'.webm').sort(),Object.keys(require('../assets/pet/SHA256.json')).sort());
});
test('sleep chain wakes with daylight or music',()=>{
 const {next,id}=createRoutine(petCatalog);
 for(const [a,b,h] of [[61,48,2],[48,90,2],[90,91,2],[91,91,2],[91,92,9],[92,109,9]])assert.equal(next(id(a),date(h),false,.2),id(b));
 assert.equal(next(id(91),date(2),true),id(92));
});
test('holiday, lunch and persisted cooldown',()=>{
 const store={setItem(k,v){this[k]=v},getItem(k){return this[k]}};
 const {next,id}=createRoutine(petCatalog,store);
 assert.equal(next('idle',date(12),false,.17),id(107));
 assert.equal(next('idle',date(12),false,.27),id(29));
 assert.equal(createRoutine(petCatalog,store).next('idle',date(12),false,.27),'idle');
});
