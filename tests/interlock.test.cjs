const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const c = vm.createContext({});
for (const file of ['calc.js', 'pallet-data.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), c);
const container = { length: 12030, width: 2350, height: 2390 };
const limits = { containerWeightLimit: 17000 };

function verify(specs, box = container, cap = limits) {
    const before = c.calculateMixedContainer(specs, box, cap, 'auto');
    const after = c.calculateMixedContainer(specs, box, cap, 'interlock');
    assert.equal(after.valid, before.valid);
    if (!after.valid) return after;
    const ct = after.containerTotal;
    assert.equal(ct.actualPallets, before.containerTotal.actualPallets);
    assert.equal(ct.totalWeight, before.containerTotal.totalWeight);
    assert.equal(ct.spaceUtil, before.containerTotal.spaceUtil, 'Rearranging cannot invent volume');
    assert.deepEqual(Array.from(after.mixedBreakdown, p=>p.loaded), Array.from(before.mixedBreakdown, p=>p.loaded));
    const placed = ct.floorLayout.placements;
    const counts = specs.map(()=>0);
    for (let i=0; i<placed.length; i++) {
        const p = placed[i], spec=specs[p.specIndex];
        counts[p.specIndex] += p.stackCount;
        assert.ok(p.x >= -1e-7 && p.y >= -1e-7);
        assert.ok(p.x+p.l<=box.length+1e-7 && p.y+p.w<=box.width+1e-7);
        assert.ok((p.l===spec.length && p.w===spec.width)||(p.l===spec.width && p.w===spec.length));
        assert.ok(p.stackCount>=1 && p.stackCount<=3 && p.height<=box.height+1e-7);
        assert.equal(p.stackItems.length,p.stackCount);
        for (let j=0;j<i;j++) assert.equal(c.rectanglesOverlap(p,placed[j]),false);
    }
    assert.deepEqual(counts, Array.from(after.mixedBreakdown, p=>p.loaded));
    assert.ok(ct.interlock.straightExit);
    assert.equal(new Set(ct.interlock.unloadOrder).size, placed.length);
    const empty = ct.interlock.largestEmpty;
    assert.ok(placed.every(p=>!c.rectanglesOverlap(empty,p)), 'Reported void is actually empty');
    return after;
}

const light = { length:1240, width:985, height:1100, weight:1000, quantity:16 };
const result=verify([light]);
assert.equal(result.containerTotal.floorPallets,16);
assert.equal(result.containerTotal.upperPallets,0);
assert.equal(result.containerTotal.interlock.largestConnected,16);
assert.ok(result.containerTotal.interlock.staggerPairs>0);
assert.ok(result.containerTotal.interlock.complementaryPairs>0);
assert.ok(result.containerTotal.interlock.tailDepth < result.containerTotal.interlock.baselineTailDepth);
assert.ok(Math.abs(result.containerTotal.interlock.floorFill-16*1240*985/(12030*2350)*100)<1e-8);

verify([{...light,quantity:30}],container,{containerWeightLimit:8500});
verify([{...light,length:1560,width:990,quantity:14}]);
const sparse=verify([{...light,length:1000,width:1000,quantity:3}]);
assert.ok(sparse.containerTotal.interlock.tailDepth>8000, 'No isolated pallet planted at doors to fake coverage');
assert.equal(sparse.containerTotal.interlock.staggerPairs,0);
const stack=verify([{...light,length:1000,width:1000,height:700,quantity:3}],{length:1000,width:1000,height:2400});
assert.equal(stack.containerTotal.upperPallets,2);
verify([{...light,height:3000}]);

let seed=12;
function random(n) { seed=(1664525*seed+1013904223)>>>0; return seed%n; }
for(let k=0;k<12;k++) {
    const specs=Array.from({length:3},()=>({length:600+random(8)*100,width:600+random(5)*100,
        height:700+random(4)*300,weight:500+random(6)*100,quantity:1+random(5)}));
    verify(specs,{length:5900,width:2350,height:2390},{containerWeightLimit:8000});
}

const input={floor:{length:1210,width:183,thickness:4,padThickness:0,density:1.95},
    box:{length:1214,width:187,height:44,piecesPerBox:10,packingAllowance:4},
    pallet:{length:1220,width:985,height:160,selfWeight:30},container,
    limits:{boxWeightLimit:25,palletWeightLimit:1500,containerWeightLimit:17000,auxiliaryWeight:500},
    layoutMode:'auto',boxLayoutMode:'auto'};
const ordinary=c.calculateAll(input,false);
const interlock=c.calculateAll({...input,layoutMode:'interlock'},false);
assert.equal(interlock.valid,true);
for(const key of ['actualPallets','totalBoxes','totalArea','totalWeight','spaceUtil']) {
    assert.equal(interlock.containerTotal[key],ordinary.containerTotal[key]);
}
assert.equal(interlock.palletSummary.totalBoxes,ordinary.palletSummary.totalBoxes);
assert.equal(interlock.containerTotal.floorLayout.placements.reduce((sum,p)=>sum+p.stackCount,0),interlock.containerTotal.actualPallets);

const rows=vm.runInContext('PALLET_SIZE_DATA',c);
assert.equal(rows.length,106);
assert.equal(new Set(Array.from(rows,r=>r.sourceRow)).size,99);
assert.equal(rows.filter(r=>!r.palletCode).length,0);
assert.equal(new Set(Array.from(rows,r=>r.id)).size,106);
assert.ok(rows.some(r=>r.customerId==='009'));
const choices=c.findCustomerPallets({length:1220,width:180,thickness:5,padThickness:1},10)
    .filter(r=>r.customerId==='058' && r.exact);
assert.equal(choices.length,2);
assert.deepEqual(Array.from(choices,r=>r.palletWidth).sort(),[800,985]);
assert.ok(c.findCommonPalletSize({length:1220,width:180},10).entry.exact);
assert.deepEqual(Array.from(new Set(Array.from(rows.filter(r=>r.palletCode==='13#'),r=>r.palletLength))),[1560]);
console.log('Fixed cargo, contact layouts, void metrics, stacking, geometry, random cases, single-mode regression and customer records passed.');
