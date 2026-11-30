const {test}=require('node:test');const assert=require('node:assert/strict');const f=require('../core/finance.js');
test('integer cents, symmetric rounding, and exact sums',()=>{assert.equal(f.cents(1.005),101);assert.equal(f.cents(-1.005),-101);assert.equal(f.sum([.1,.2]),.3);});
test('calendar periods and missing observations',()=>{assert.equal(f.monthDistance('2025-12','2026-01'),1);assert.deepEqual(f.seasonal([{id:'2024-01',spending:30},{id:'2025-01',spending:50},{id:'2025-02',spending:999}],'2026-01','spending'),{count:2,median:40});assert.equal(f.seasonal([],'2026-01','spending').median,null);});
test('inflation and stale dates',()=>{assert.equal(f.inflationAdjusted(100,'2025-01','2026-01',5),105);assert.equal(f.freshness('2026-01-01',new Date(2026,1,1)),31);assert.equal(f.freshness('',new Date()),null);});

test('published CPI uses exact monthly index ratios and refuses missing observations',()=>{assert.equal(F.cpiIndex('2026-10'),337.511);assert.equal(F.cpiIndex('2025-10'),null);assert.equal(F.cpiAdjusted(100,'2025-10','2026-10'),null);assert.equal(F.cpiAdjusted(100,'2024-01','2025-01'),103);assert.equal(F.cpiAdjusted(100,'2026-11','2026-10'),null);});
