// Test application integration without a live browser or WebGL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const values = {
    floor_type: 'rectangle', floor_length: '1220', floor_width: '180', floor_thickness: '4', pad_thickness: '0', floor_density: '2.05',
    box_length: '1238', box_width: '193', box_height: '43', pieces_per_box: '10', packing_allowance: '3',
    box_length_allowance: '18', box_width_allowance: '13',
    pallet_length: '1220', pallet_width: '985', pallet_height: '160', pallet_self_weight: '30',
    box_weight_limit: '25', pallet_weight_limit: '1500', container_weight_limit: '27000', auxiliary_weight: '500',
    container_l: '5900', container_w: '2350', container_h: '2390', layout_mode: 'auto', box_layout_mode: 'auto',
    loaded_length: '1200', loaded_width: '800', loaded_height: '1100', loaded_weight: '900',
};
const elements = new Map();
function element(id) {
    if (!elements.has(id)) elements.set(id, {
        _value: values[id] || '',
        get value() { return this._value; }, set value(next) { this._value = String(next); },
        textContent: '', innerHTML: '', hidden: false, style: {},
        listeners: {},
        addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); },
        dispatch(type) { for (const listener of this.listeners[type] || []) listener(); },
        querySelectorAll: () => [], closest() { return this; },
    });
    return elements.get(id);
}
const singleSections = [{ hidden: false }, { hidden: false }];
const multiSections = [{ hidden: true }, { hidden: true }];
let mode = 'multi';
const timers = new Map();
let nextTimer = 0;
const context = vm.createContext({
    setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    window: { addEventListener() {} },
    document: {
        documentElement: {}, title: '',
        getElementById: element,
        querySelector: selector => selector.includes(':checked') ? { value: mode } : element(selector),
        querySelectorAll: selector => selector === '[data-single-only]' ? singleSections
            : selector === '[data-multi-only]' ? multiSections : [],
    },
});
for (const filename of ['pallet-data.js', 'calc.js', 'i18n.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', filename), 'utf8'), context);
}
vm.runInContext('currentLang = "zh";', context);
context.clearViewerGroups = () => {};
context.updateCalculationMode();
assert.ok(singleSections.every(section => section.hidden));
assert.ok(multiSections.every(section => !section.hidden));
context.addCurrentSpec();
context.addCurrentSpec();
assert.equal(vm.runInContext('mixedSpecs.length', context), 1);
assert.equal(vm.runInContext('mixedSpecs[0].quantity', context), 2);
element('loaded_weight').value = '950';
context.addCurrentSpec();
assert.equal(vm.runInContext('mixedSpecs.length', context), 2, 'Different loaded weights must remain separate');
element('loaded_height').value = '';
context.addCurrentSpec();
assert.equal(vm.runInContext('mixedSpecs.length', context), 2, 'Missing height must not add a pallet');

// Blank hidden single-size fields do not block mixed calculation.
element('floor_length').value = '';
element('floor_density').value = '';
element('box_weight_limit').value = '';
element('pallet_weight_limit').value = '';
element('auxiliary_weight').value = '999999';
element('layout_mode').value = 'tight';
context.doCalculate();
assert.equal(context.window._lastResult.valid, true);
assert.equal(context.window._lastResult.containerTotal.actualPallets, 3);
assert.equal(context.window._lastResult.containerTotal.totalWeight, 2750);
assert.ok(element('result_box_content').innerHTML.includes('实装'));
assert.ok(!element('result_container_content').innerHTML.includes('m²'));
assert.ok(!element('result_container_content').innerHTML.includes('预估辅材'));
assert.ok(element('result_container_content').innerHTML.includes('2,750'));
assert.ok(context.window._lastResult.containerTotal.tightStructure);
assert.ok(!element('result_container_content').innerHTML.includes('最大连通底层位置'));
assert.ok(!element('result_container_content').innerHTML.includes('载荷块内部空洞率'));

context.setLanguage('en', false);
assert.equal(context.window._lastResult.valid, true);
assert.ok(element('result_box_content').innerHTML.includes('loaded'));
assert.ok(element('result_container_content').innerHTML.includes('Total Weight'));
assert.ok(!element('result_container_content').innerHTML.includes('Largest Connected Floor Group'));
assert.equal(element('loaded_weight').value, '950');
context.setLanguage('vi', false);
assert.ok(element('result_box_content').innerHTML.includes('Đã xếp'));
assert.ok(element('result_container_content').innerHTML.includes('Tổng khối lượng'));
assert.ok(!element('result_container_content').innerHTML.includes('Nhóm vị trí đáy liên thông lớn nhất'));
mode = 'single';
context.updateCalculationMode();
assert.ok(singleSections.every(section => !section.hidden));
assert.ok(multiSections.every(section => section.hidden));
assert.equal(element('pallet_height').value, '160');
assert.equal(element('pallet_self_weight').value, '30');
assert.equal(vm.runInContext('mixedSpecs.length', context), 2);
// Interlock details are isolated from the original summary cards and clear with stale results.
mode = 'multi';
element('layout_mode').value = 'interlock';
context.doCalculate();
assert.equal(context.window._lastResult.containerTotal.actualPallets, 3);
assert.equal(context.window._lastResult.containerTotal.upperPallets, 0);
assert.equal(element('interlock_details').hidden, false);
assert.ok(element('interlock_content').innerHTML.includes('<svg'));
for (const language of ['zh', 'en', 'vi']) {
    context.setLanguage(language, false);
    assert.ok(!element('interlock_content').innerHTML.includes('interlock_'));
    assert.ok(!element('result_container_content').innerHTML.includes('<svg'));
}
context.markDirty();
assert.equal(element('interlock_details').hidden, true);
assert.equal(element('interlock_content').innerHTML, '');

// Floor dimensions automatically choose a size and expose distinct alternatives.
element('floor_length').value = 1220;
element('floor_width').value = 180;
element('floor_thickness').value = 5;
element('pad_thickness').value = 1;
element('pieces_per_box').value = 10;
context.updateBoxLinkage();
context.autoMatchPallet();
assert.ok(element('customer_pallet').innerHTML.includes('size-1240x800'));
assert.ok(element('customer_pallet').innerHTML.includes('size-1240x985'));
assert.equal(element('customer_pallet').value, 'size-1240x965');
assert.ok(!element('customer_pallet').innerHTML.includes('<optgroup'));
assert.equal((element('customer_pallet').innerHTML.match(/value="size-1240x985"/g) || []).length, 1);
assert.equal((element('loaded_customer_pallet').innerHTML.match(/value="size-/g) || []).length, 46);
assert.equal(element('pallet_width').value, '965');
element('customer_pallet').value = 'size-1240x800';
context.applyCustomerPallet('single');
assert.equal(element('pallet_length').value, '1240');
assert.equal(element('pallet_width').value, '800');
assert.equal(element('pallet_height').value, '160');
context.setLanguage('zh', false);
assert.equal(element('customer_pallet').value, 'size-1240x800');
assert.ok(element('customer_pallet').innerHTML.includes('1240 × 800 mm · 4 盒/层 · 平面利用率 96.34% · 058'));
assert.ok(element('customer_pallet').innerHTML.includes('1240 × 965 mm · 5 盒/层 · 平面利用率 99.84% · 010/029/088/100'));
assert.ok(!element('customer_pallet').innerHTML.includes('39#'));
assert.ok(!element('customer_pallet').innerHTML.includes('历史'));
element('customer_pallet').value = 'size-1240x985';
context.applyCustomerPallet('single');
assert.equal(element('pallet_width').value, '985');
assert.equal(element('pieces_per_box').value, '10');
element('floor_length').value = 1524;
element('floor_width').value = 235;
context.updateBoxLinkage();
context.autoMatchPallet();
assert.equal(element('pallet_length').value, '1560', 'New floor size must replace previous auto/record size');
assert.equal(element('pallet_width').value, '990');
assert.equal(element('customer_pallet').value, 'size-1560x990');
element('box_length').value = '3000';
context.autoMatchPallet();
assert.equal(element('customer_pallet').value, '');
assert.ok(!element('customer_pallet').innerHTML.includes('<optgroup'));
element('box_length').value = '1528';
context.autoMatchPallet();
assert.equal(element('pallet_length').value, '1560');
element('customer_pallet').value = 'custom';
context.applyCustomerPallet('single');
element('pallet_width').value = '970';
context.setLanguage('en', false);
context.autoMatchPallet();
assert.equal(element('pallet_width').value, '970', 'Manual dimensions survive refresh and language switching');
element('loaded_height').value = '1100';
element('loaded_customer_pallet').value = 'size-1240x985';
context.applyCustomerPallet('multi');
context.addCurrentSpec();
element('loaded_customer_pallet').value = 'size-1240x985';
context.applyCustomerPallet('multi');
context.addCurrentSpec();
assert.equal(vm.runInContext('mixedSpecs.length', context), 3, 'Repeated identical size options merge when height and weight also match');
assert.equal(vm.runInContext('mixedSpecs[2].customerRecordId', context), 'size-1240x985');
assert.equal(vm.runInContext('mixedSpecs[2].quantity', context), 2);
// Exercise actual event registration and rapid typing, not just helper calls.
mode = 'single';
element('container_type').value = '20GP';
element('floor_density').value = '1.95';
element('box_weight_limit').value = '25';
element('pallet_weight_limit').value = '1500';
element('auxiliary_weight').value = '500';
context.setupLinkage();
element('customer_pallet').value = 'size-1560x990';
element('customer_pallet').dispatch('change');
for (const value of ['6', '62', '625']) {
    element('floor_length').value = value;
    element('floor_length').dispatch('input');
}
element('floor_width').value = '125';
element('floor_width').dispatch('input');
assert.equal(timers.size, 1, 'Rapid input should schedule only one recommendation');
context.doCalculate();
assert.equal(timers.size, 0, 'Calculate must flush pending recommendations');
assert.equal(element('pallet_length').value, '1285');
assert.equal(element('pallet_width').value, '790');
assert.equal(context.window._lastResult.valid, true);
for (const language of ['zh', 'en', 'vi']) {
    context.setLanguage(language, false);
    assert.ok(!element('customer_pallet').innerHTML.includes('undefined'));
    assert.ok(!element('customer_pallet').innerHTML.includes('pallet_match_'));
    assert.equal(element('pallet_length').value, '1285');
}
element('floor_length').value = '626';
element('floor_length').dispatch('input');
element('customer_pallet').value = 'size-1100x640';
element('customer_pallet').dispatch('change');
assert.equal(timers.size, 0, 'Explicit choice must cancel stale pending auto-selection');
assert.equal(element('pallet_length').value, '1100');
element('pallet_width').value = '650';
element('pallet_width').dispatch('input');
element('floor_length').value = '625';
element('floor_length').dispatch('input');
context.flushPalletRecommendation();
assert.equal(element('customer_pallet').value, 'custom');
assert.equal(element('pallet_width').value, '650');
// Manual box sizes survive recalculation, but changing the corresponding floor
// dimension restores rule-based sizing and updates the pallet recommendation.
element('customer_pallet').value = 'size-1100x640';
element('customer_pallet').dispatch('change');
element('box_length').value = '640';
element('box_length').dispatch('input');
element('box_width').value = '140';
element('box_width').dispatch('input');
context.doCalculate();
assert.equal(element('box_length').value, '640');
assert.equal(element('box_width').value, '140');
context.setLanguage('zh', false);
assert.equal(element('box_length').value, '640');
element('floor_length').value = '1524';
element('floor_length').dispatch('input');
assert.equal(element('box_length').value, '1542');
assert.equal(element('box_width').value, '140', 'Unchanged axis retains its manual box size');
element('floor_width').value = '235';
element('floor_width').dispatch('input');
assert.equal(element('box_width').value, '248');
element('pieces_per_box').value = '6';
element('pieces_per_box').dispatch('input');
context.doCalculate();
assert.equal(context.window._lastResult.valid, true);
assert.equal(element('customer_pallet').value, 'size-1560x990');
element('box_length').value = '1540';
element('box_length').dispatch('input');
element('floor_length').value = '';
element('floor_length').dispatch('input');
assert.equal(element('box_length').value, '', 'Clearing the floor length must not leave a stale box length');
element('floor_length').value = '1530';
element('floor_length').dispatch('input');
assert.equal(element('box_length').value, '1548');
context.flushPalletRecommendation();
// New packaging controls: threshold, manual margins, chevron dependencies and reset.
function edit(id, value, event = 'input') {
    element(id).value = value;
    element(id).dispatch(event);
}
edit('floor_length', 700);
assert.equal(element('box_length').value, '715');
edit('floor_length', 701);
assert.equal(element('box_length').value, '719');
edit('box_length_allowance', 16);
assert.equal(element('box_length').value, '717');
edit('floor_length', 625);
assert.equal(element('box_length').value, '641', 'Explicit margin persists in the same floor type');
edit('floor_width', 125);
edit('floor_type', 'chevron', 'change');
assert.equal(element('box_length_allowance').value, '24');
assert.equal(element('box_width_allowance').value, '8');
assert.equal(element('box_length').value, '774');
assert.equal(element('box_width').value, '133');
assert.equal(element('box_chevron_note').hidden, false);
edit('box_length', 800);
edit('box_width', 140);
context.updateFloorMetrics();
assert.equal(element('box_length').value, '800');
edit('floor_width', 130);
assert.equal(element('box_length').value, '779', 'Chevron width drives both carton axes');
assert.equal(element('box_width').value, '138');
edit('box_height', 100);
context.updateFloorMetrics();
assert.equal(element('box_height').value, '100');
edit('pieces_per_box', 8);
assert.equal(element('box_height').value, '51');
edit('packing_allowance', 4);
assert.equal(element('box_height').value, '52');
edit('box_width_allowance', 10);
assert.equal(element('box_width').value, '140');
edit('floor_width', '');
assert.equal(element('box_length').value, '');
assert.equal(element('box_width').value, '');
edit('floor_width', 125);
context.resetBoxDefaults();
assert.equal(timers.size, 0);
assert.equal(element('packing_allowance').value, '3');
assert.equal(element('box_length').value, '774');
assert.equal(element('box_width').value, '133');
assert.equal(element('box_height').value, '51');
assert.ok(element('customer_pallet').value.startsWith('size-'));
edit('floor_type', 'rectangle', 'change');
assert.equal(element('box_length').value, '640');
assert.equal(element('box_width').value, '138');
assert.equal(element('box_chevron_note').hidden, true);
edit('box_height', 100);
edit('floor_thickness', 4);
assert.equal(element('box_height').value, '43');
edit('pad_thickness', 0);
assert.equal(element('box_height').value, '35');
for (const language of ['zh', 'en', 'vi']) {
    context.setLanguage(language, false);
    assert.ok(!element('box_length_rule').textContent.includes('box_length_rule'));
    assert.ok(!element('box_width_rule').textContent.includes('box_width_rule'));
    assert.equal(element('box_length').value, '640');
}
context.flushPalletRecommendation();
console.log('Mode visibility, direct input, deduplication, hidden-field isolation, result rendering and language switching passed.');
