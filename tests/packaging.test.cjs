const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = vm.createContext({});
for (const file of ['pallet-data.js', 'calc.js', 'i18n.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
}
const floor = { type: 'rectangle', length: 1220, width: 180, thickness: 4, padThickness: 0, density: 2.05 };
const dimensions = (overrides = {}, pieces = 10, allowances) => JSON.parse(JSON.stringify(
    context.calcBoxDimensions({ ...floor, ...overrides }, pieces, allowances)));
assert.deepEqual(dimensions(), { length: 1238, width: 193, height: 43 });
assert.equal(dimensions({ length: 700 }).length, 715);
assert.equal(dimensions({ length: 700.1 }).length, 718.1);
assert.equal(dimensions({ length: 625 }).length, 640);
assert.deepEqual(dimensions({ type: 'chevron', length: 625, width: 125 }), { length: 774, width: 133, height: 43 });
assert.equal(dimensions({ padThickness: 1.5 }, 8).height, 47);
assert.deepEqual(dimensions({}, 10, { length: 15, width: 10, height: 4 }), { length: 1235, width: 190, height: 44 });
assert.deepEqual(dimensions({}, 10, { length: 0, width: 0, height: 0 }), { length: 1220, width: 180, height: 40 });
assert.ok(Number.isNaN(context.calcBoxDimensions({ ...floor, width: NaN, type: 'chevron' }, 10).length));

const input = {
    floor, box: { ...dimensions(), piecesPerBox: 10, packingAllowance: 3, lengthAllowance: 18, widthAllowance: 13 },
    pallet: { length: 1240, width: 965, height: 160, selfWeight: 30 },
    limits: { boxWeightLimit: 25, palletWeightLimit: 1500, containerWeightLimit: 27000, auxiliaryWeight: 500 },
    container: { length: 5900, width: 2350, height: 2390 }, layoutMode: 'auto', boxLayoutMode: 'auto',
};
assert.equal(context.validateInput(input).length, 0);
const chevron = { ...floor, type: 'chevron', length: 625, width: 125 };
assert.ok(context.validateInput({ ...input, floor: chevron, box: { ...input.box, length: 700 } })
    .some(error => error.key === 'box_too_small'));
assert.equal(context.validateInput({ ...input, floor: chevron, box: { ...input.box, ...dimensions(chevron) } }).length, 0);
assert.ok(context.validateInput({ ...input, box: { ...input.box, lengthAllowance: -1 } }).length);
assert.ok(context.validateInput({ ...input, floor: { ...floor, type: 'unknown' } }).some(error => error.key === 'invalid_floor_type'));
assert.equal(context.calcBoxParams(floor, { ...input.box, length: 1240 }).boxLength, 1240, 'Manual box dimensions remain authoritative');

// Automatic recommendation and explicit UI-sized cartons use identical geometry.
for (const spec of [floor, { ...floor, length: 625, width: 125 }, chevron, { ...floor, length: 1228 }]) {
    const automatic = context.findCustomerPallets(spec, 10);
    const explicit = context.findCustomerPallets(spec, 10, { box: context.calcBoxDimensions(spec, 10) });
    assert.equal(JSON.stringify(automatic), JSON.stringify(explicit));
    const box = context.calcBoxDimensions(spec, 10);
    for (const candidate of automatic) {
        const fit = context.packRectangles(candidate.palletLength, candidate.palletWidth, box.length, box.width, 'auto');
        assert.equal(candidate.fit.count, fit.count);
    }
}
assert.equal(context.findCustomerPallets(floor, 10)[0].sizeKey, '1240x965');
assert.equal(context.findCustomerPallets(chevron, 10, { box: { length: 700, width: 133 } }).length, 0);
assert.ok(context.findCustomerPallets({ ...floor, length: 1228 }, 10).every(r => r.palletLength !== 1240));
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
for (const [id, value] of Object.entries({ floor_length: 1220, floor_width: 180, floor_density: 2.05,
    floor_thickness: 4, pad_thickness: 0, pieces_per_box: 10, packing_allowance: 3 })) {
    assert.match(html, new RegExp('id="' + id + '" value="' + value + '"'));
}
for (const language of ['zh', 'en', 'vi']) {
    vm.runInContext('currentLang = "' + language + '"', context);
    for (const key of ['floor_type', 'floor_rectangle', 'floor_chevron', 'box_length_allowance', 'box_width_allowance',
        'box_length_rule', 'box_width_rule', 'box_chevron_length_rule', 'box_chevron_note', 'invalid_floor_type']) {
        assert.notEqual(context.t(key), key);
    }
}
console.log('Packaging formulas, 700 mm boundary, defaults, chevron envelope, validation and pallet geometry passed.');
