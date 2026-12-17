const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({});
for (const file of ['pallet-data.js', 'calc.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
}
const records = vm.runInContext('PALLET_SIZE_DATA', context);
const rows = vm.runInContext('PALLET_SOURCE_ROWS', context);
assert.equal(rows.length, 99);
assert.equal(records.length, 106);
assert.equal(records.filter(r => r.hasFloor).length, 53);
assert.equal(new Set(Array.from(records, r => r.id)).size, records.length);
assert.equal(new Set(Array.from(records, r => r.palletLength + 'x' + r.palletWidth)).size, 46);
for (const row of rows) {
    const variants = records.filter(r => r.sourceRow === row[0]);
    assert.deepEqual(Array.from(variants, r => r.palletWidth), String(row[3]).split('/').map(Number));
    for (const record of variants) {
        assert.equal(record.palletCode, row[1]);
        assert.equal(record.palletLength, Number(row[2]));
        assert.equal(record.customerId, row[4] || '');
        assert.equal(record.floorLength, row[5]);
        assert.equal(record.floorWidth, row[6]);
        assert.equal(record.boxesPerPallet, undefined);
    }
}
assert.ok(records.some(r => r.customerIds.includes('Y088')));
assert.ok(records.some(r => r.customerIds.includes('100-1')));
assert.ok(records.some(r => r.customerIds.includes('001')));
// Retain historical geometry fixtures using explicit, manually specified cartons.
// New automatic packaging defaults are covered in packaging.test.cjs.
const recommend = (length, width, options) => context.findCustomerPallets({ length, width }, 10,
    { box: { length: length + 4, width: width + 4 }, ...options });
const distinctSizes = list => [...new Set(Array.from(list, r => r.sizeKey))];
assert.deepEqual(distinctSizes(recommend(1220, 180)).slice(0, 3), ['1240x965', '1240x985', '1240x800']);
assert.equal(recommend(625, 125)[0].sizeKey, '1285x790');
assert.equal(recommend(625, 125)[0].fit.count, 12);
assert.equal(recommend(609.6, 304.8)[0].sizeKey, '1260x960');
assert.equal(recommend(609.6, 304.8)[0].fit.count, 6);
assert.equal(recommend(1225, 182)[0].matchType, 'similar');
assert.deepEqual(distinctSizes(recommend(180, 1220)), distinctSizes(recommend(1220, 180)));
assert.equal(recommend(1220, 184.5)[0].matchType, 'exact');
assert.equal(recommend(1220, 180, { customerId: '058' })[0].customerId, '058');
assert.equal(recommend(1220, 180, { customerId: '058' })[0].sizeKey, '1240x985');
assert.equal(recommend(625, 125, { customerId: '044' })[0].sizeKey, '1100x640');
assert.ok(recommend(1220, 180).every(r => r.hasFloor || r.matchType === 'geometry'));
assert.equal(recommend(3000, 600).length, 0);
for (const pair of [[NaN, 180], [0, 180], [-1, 180], [Infinity, 180], [1, 1]]) {
    assert.equal(recommend(...pair).length, 0);
}
assert.equal(recommend(1220, 180, { box: { length: 1219, width: 184 } }).length, 0);
assert.equal(recommend(1220, 180, { box: { length: NaN, width: 184 } }).length, 0);
assert.equal(recommend(1220, 180, { box: { length: 3000, width: 184 } }).length, 0);
assert.equal(recommend(1220, 180, { box: { length: 1241, width: 184 } }).some(r => r.palletLength === 1240 && r.palletWidth < 1241), false);

// All complete source specifications retain feasible exact evidence. Independently
// check the returned layer geometry for boundaries, overlaps and fill consistency.
const floors = new Map(Array.from(records.filter(r => r.hasFloor), r => [r.floorLength + 'x' + r.floorWidth, r]));
for (const entry of floors.values()) {
    const list = recommend(entry.floorLength, entry.floorWidth);
    assert.ok(list.some(r => r.matchType === 'exact'));
    for (const candidate of list.filter((r, i) => !i || r.sizeKey !== list[i - 1].sizeKey).slice(0, 3)) {
        const layout = context.packRectangles(candidate.palletLength, candidate.palletWidth,
            entry.floorLength + 4, entry.floorWidth + 4, 'auto');
        assert.equal(candidate.fit.count, layout.count);
        assert.ok(candidate.fit.utilization > 0 && candidate.fit.utilization <= 1 + 1e-9);
        for (const [i, p] of layout.placements.entries()) {
            assert.ok(p.x >= 0 && p.y >= 0);
            assert.ok(p.x + p.l <= candidate.palletLength + 1e-7);
            assert.ok(p.y + p.w <= candidate.palletWidth + 1e-7);
            for (const q of layout.placements.slice(0, i)) assert.equal(context.rectanglesOverlap(p, q), false);
        }
    }
}
// Fixed direction and alternating layers must honor the same modes as calculation.
for (const boxLayoutMode of ['H', 'V', 'mixed', 'cross']) {
    for (const candidate of recommend(625, 125, { boxLayoutMode })) {
        assert.ok(candidate.fit.counts.every(n => n > 0));
        if (boxLayoutMode === 'cross') assert.equal(candidate.fit.counts.length, 2);
        else if (boxLayoutMode !== 'mixed') assert.equal(candidate.fit.orientation, boxLayoutMode);
    }
}
console.log('Pallet source, variants, historical ranking, customer preference, orientation, geometry and invalid inputs passed.');
