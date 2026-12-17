let boxLengthManual = false;
let boxWidthManual = false;
let boxHeightManual = false;
let boxLengthAllowanceManual = false;
let boxWidthAllowanceManual = false;
let viewersAvailable = false;
const containerDimensionCache = Object.create(null);
let mixedSpecs = [];
const customerSelection = { single: '', multi: '' };
const customerPalletOptions = { single: [], multi: [] };
let palletCandidates = [];
let palletRecommendationKey = '';
let palletRecommendationTimer = null;

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function customerPalletLabel(entry, showFit = false) {
    if (!entry) return t('customer_unnumbered');
    const label = entry.palletLength + ' × ' + entry.palletWidth + ' mm';
    const customers = entry.customerIds.length ? entry.customerIds.join('/') : t('customer_unspecified');
    if (!showFit) return label + ' · ' + customers;
    return label + ' · ' + t('pallet_layer_fit', {
        count: entry.fit ? (entry.fit.cross ? entry.fit.counts.join('/') : entry.fit.count) : '—',
        percent: entry.fit ? round2(entry.fit.utilization * 100) : '—',
    }) + ' · ' + customers;
}

function mergePalletSizes(candidates) {
    const sizes = new Map();
    for (const entry of candidates) {
        const id = 'size-' + entry.palletLength + 'x' + entry.palletWidth;
        if (!sizes.has(id)) sizes.set(id, { ...entry, id, customerIds: [], sourceRecordIds: [] });
        const merged = sizes.get(id);
        for (const customer of entry.customerIds) {
            if (!merged.customerIds.includes(customer)) merged.customerIds.push(customer);
        }
        merged.sourceRecordIds.push(entry.id);
    }
    return [...sizes.values()].map(entry => {
        entry.customerIds.sort((a, b) => a.localeCompare(b, 'en'));
        entry.customerId = entry.customerIds.join('/');
        return entry;
    });
}

function refreshCustomerSelect(mode, candidates, applySize = false, inputChanged = false) {
    candidates = mergePalletSizes(candidates);
    customerPalletOptions[mode] = candidates;
    const id = mode === 'single' ? 'customer_pallet' : 'loaded_customer_pallet';
    const select = document.getElementById(id);
    const previous = customerSelection[mode];
    if (previous && previous !== 'custom' && !candidates.some(entry => entry.id === previous)) customerSelection[mode] = '';
    if (applySize && previous !== 'custom' && (inputChanged || !customerSelection[mode])) {
        customerSelection[mode] = candidates[0]?.id || '';
    }
    const option = entry => '<option value="' + escapeHtml(entry.id) + '">'
        + escapeHtml(customerPalletLabel(entry, true)) + '</option>';
    const options = candidates.map(option).join('');
    select.innerHTML = '<option value="">' + t('customer_choose') + '</option><option value="custom">'
        + t('customer_custom') + '</option>' + options;
    select.value = customerSelection[mode];
    if (applySize && customerSelection[mode] && customerSelection[mode] !== 'custom') applyCustomerPallet(mode, false);
}

function applyCustomerPallet(mode, dirty = true) {
    const select = document.getElementById(mode === 'single' ? 'customer_pallet' : 'loaded_customer_pallet');
    customerSelection[mode] = select.value;
    const entry = customerPalletOptions[mode].find(entry => entry.id === select.value);
    if (mode === 'single' && dirty) {
        if (palletRecommendationTimer !== null) clearTimeout(palletRecommendationTimer);
        palletRecommendationTimer = null;
    }
    if (entry) {
        document.getElementById(mode === 'single' ? 'pallet_length' : 'loaded_length').value = entry.palletLength;
        document.getElementById(mode === 'single' ? 'pallet_width' : 'loaded_width').value = entry.palletWidth;
    }
    if (mode === 'single' && dirty && entry) autoMatchPallet(true, true);
    if (dirty) markDirty();
}

window.addEventListener('DOMContentLoaded', () => {
    setupLinkage();
    setLanguage(savedLanguage(), false);
    try {
        initViewers();
        viewersAvailable = true;
    } catch (error) {
        console.warn('3D preview unavailable:', error);
        document.querySelectorAll('#pallet_viewer, #container_viewer').forEach(element => {
            element.innerHTML = '<p class="hint-text" style="padding:1rem" data-i18n="viewer_unavailable">' + t('viewer_unavailable') + '</p>';
        });
    }
    doCalculate();
});

function valueOf(id) {
    const raw = document.getElementById(id).value.trim();
    return raw === '' ? NaN : Number(raw);
}

function updateBoxLinkage() {
    const floor = { type: document.getElementById('floor_type').value,
        length: valueOf('floor_length'), width: valueOf('floor_width'),
        thickness: valueOf('floor_thickness'), padThickness: valueOf('pad_thickness') };
    const defaults = boxDimensionDefaults(floor);
    if (!boxLengthAllowanceManual) document.getElementById('box_length_allowance').value = defaults.length;
    if (!boxWidthAllowanceManual) document.getElementById('box_width_allowance').value = defaults.width;
    const allowances = { length: valueOf('box_length_allowance'), width: valueOf('box_width_allowance'),
        height: valueOf('packing_allowance') };
    const calculated = calcBoxDimensions(floor, valueOf('pieces_per_box'), allowances);
    for (const [axis, manual] of [['length', boxLengthManual], ['width', boxWidthManual], ['height', boxHeightManual]]) {
        if (!manual) document.getElementById('box_' + axis).value = Number.isFinite(calculated[axis]) ? calculated[axis] : '';
    }
    document.getElementById('box_length_rule').textContent = t(floor.type === 'chevron' ? 'box_chevron_length_rule' : 'box_length_rule', { allowance: Number.isFinite(allowances.length) ? allowances.length : '—' });
    document.getElementById('box_width_rule').textContent = t('box_width_rule', { allowance: Number.isFinite(allowances.width) ? allowances.width : '—' });
    document.getElementById('box_chevron_note').hidden = floor.type !== 'chevron';
}

function autoMatchPallet(applySize = true, preserveSelection = false) {
    const floor = { type: document.getElementById('floor_type').value, length: valueOf('floor_length'), width: valueOf('floor_width'),
        thickness: valueOf('floor_thickness'), padThickness: valueOf('pad_thickness') };
    const options = { box: { length: valueOf('box_length'), width: valueOf('box_width') },
        boxLayoutMode: document.getElementById('box_layout_mode').value };
    const key = JSON.stringify([floor.type, floor.length, floor.width, options.box.length, options.box.width, options.boxLayoutMode]);
    const changed = key !== palletRecommendationKey;
    palletCandidates = findCustomerPallets(floor, valueOf('pieces_per_box'), options);
    refreshCustomerSelect('single', palletCandidates, applySize, changed && !preserveSelection);
    if (applySize) palletRecommendationKey = key;
    refreshCustomerSelect('multi', PALLET_SIZE_DATA);
}

function schedulePalletRecommendation() {
    if (palletRecommendationTimer !== null) clearTimeout(palletRecommendationTimer);
    palletRecommendationTimer = setTimeout(flushPalletRecommendation, 180);
}

function flushPalletRecommendation() {
    if (palletRecommendationTimer === null) return;
    clearTimeout(palletRecommendationTimer);
    palletRecommendationTimer = null;
    autoMatchPallet();
}

function setupLinkage() {
    restoreContainerDimensions();
    setupWeightLimitMemory();
    for (const mode of ['single', 'multi']) {
        const selectId = mode === 'single' ? 'customer_pallet' : 'loaded_customer_pallet';
        document.getElementById(selectId).addEventListener('change', () => applyCustomerPallet(mode));
        for (const id of mode === 'single' ? ['pallet_length','pallet_width'] : ['loaded_length','loaded_width']) {
            document.getElementById(id).addEventListener('input', () => {
                customerSelection[mode] = 'custom';
                document.getElementById(selectId).value = 'custom';
            });
        }
    }
    document.querySelectorAll('.field').forEach(field => {
        const control = field.querySelector('input, select');
        const label = field.querySelector('label');
        if (control && label) label.htmlFor = control.id;
    });
    for (const id of ['floor_length', 'floor_width', 'floor_thickness', 'pad_thickness', 'pieces_per_box']) {
        document.getElementById(id).addEventListener('input', () => {
            // A manual box dimension applies to the current floor dimension only.
            // Editing its source restores automatic sizing for that axis.
            if (id === 'floor_length') boxLengthManual = false;
            if (id === 'floor_width') {
                boxWidthManual = false;
                if (document.getElementById('floor_type').value === 'chevron') boxLengthManual = false;
            }
            if (['floor_thickness', 'pad_thickness', 'pieces_per_box'].includes(id)) boxHeightManual = false;
            updateBoxLinkage();
            schedulePalletRecommendation();
        });
    }
    document.getElementById('floor_type').addEventListener('change', () => {
        boxLengthManual = boxWidthManual = false;
        boxLengthAllowanceManual = boxWidthAllowanceManual = false;
        updateBoxLinkage();
        schedulePalletRecommendation();
        markDirty();
    });
    for (const axis of ['length', 'width']) {
        document.getElementById('box_' + axis + '_allowance').addEventListener('input', () => {
            if (axis === 'length') { boxLengthAllowanceManual = true; boxLengthManual = false; }
            else { boxWidthAllowanceManual = true; boxWidthManual = false; }
            updateBoxLinkage();
            schedulePalletRecommendation();
        });
    }
    document.getElementById('packing_allowance').addEventListener('input', () => {
        boxHeightManual = false;
        updateBoxLinkage();
    });
    document.getElementById('box_length').addEventListener('input', () => { boxLengthManual = true; schedulePalletRecommendation(); });
    document.getElementById('box_width').addEventListener('input', () => { boxWidthManual = true; schedulePalletRecommendation(); });
    document.getElementById('box_height').addEventListener('input', () => { boxHeightManual = true; });
    document.getElementById('box_layout_mode').addEventListener('change', () => autoMatchPallet());
    document.querySelectorAll('input[name="calculation_mode"]').forEach(control => control.addEventListener('change', updateCalculationMode));
    document.getElementById('add_mix_spec').addEventListener('click', addCurrentSpec);
    document.getElementById('container_type').addEventListener('change', () => {
        restoreContainerDimensions();
        markDirty();
    });
    for (const [id, dimension] of [['container_l', 'length'], ['container_w', 'width'], ['container_h', 'height']]) {
        document.getElementById(id).addEventListener('input', () => {
            const value = valueOf(id);
            if (!Number.isFinite(value) || value <= 0) return;
            const type = document.getElementById('container_type').value;
            const dimensions = getContainerDimensions(type);
            dimensions[dimension] = value;
            try {
                localStorage.setItem('flooring-container-dimensions-' + type, JSON.stringify(dimensions));
            } catch {}
        });
    }
    document.querySelectorAll('input, select:not(#language_select)').forEach(control => {
        control.addEventListener('input', () => {
            updateFloorMetrics();
            markDirty();
        });
    });
    updateBoxLinkage();
    autoMatchPallet();
    updateCalculationMode();
}

function setupWeightLimitMemory() {
    for (const id of ['box_weight_limit', 'pallet_weight_limit', 'container_weight_limit']) {
        const control = document.getElementById(id);
        const storageKey = 'flooring-last-' + id;
        try {
            const saved = Number(localStorage.getItem(storageKey));
            if (Number.isFinite(saved) && saved > 0) control.value = saved;
        } catch {}
        control.addEventListener('input', () => {
            const value = valueOf(id);
            if (!Number.isFinite(value) || value <= 0) return;
            try {
                localStorage.setItem(storageKey, String(value));
            } catch {}
        });
    }
}

function getContainerDimensions(type) {
    if (containerDimensionCache[type]) return containerDimensionCache[type];
    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem('flooring-container-dimensions-' + type));
    } catch {}
    const dimensions = {};
    for (const dimension of ['length', 'width', 'height']) {
        const value = saved?.[dimension];
        dimensions[dimension] = Number.isFinite(value) && value > 0 ? value : CONTAINER_PRESETS[type][dimension];
    }
    containerDimensionCache[type] = dimensions;
    return dimensions;
}

function restoreContainerDimensions() {
    const dimensions = getContainerDimensions(document.getElementById('container_type').value);
    document.getElementById('container_l').value = dimensions.length;
    document.getElementById('container_w').value = dimensions.width;
    document.getElementById('container_h').value = dimensions.height;
}

function markDirty() {
    window._lastResult = null;
    clearResults();
    document.getElementById('warnings_area').innerHTML = '<div class="warning-box warning" data-i18n="recalculate">' + t('recalculate') + '</div>';
}

function resetBoxDefaults() {
    boxLengthManual = false;
    boxWidthManual = false;
    boxHeightManual = false;
    boxLengthAllowanceManual = boxWidthAllowanceManual = false;
    document.getElementById('packing_allowance').value = 3;
    updateBoxLinkage();
    if (palletRecommendationTimer !== null) clearTimeout(palletRecommendationTimer);
    palletRecommendationTimer = null;
    autoMatchPallet();
    markDirty();
}

function readInputs() {
    return {
        floor: { type: document.getElementById('floor_type').value, length: valueOf('floor_length'), width: valueOf('floor_width'), thickness: valueOf('floor_thickness'),
            padThickness: valueOf('pad_thickness'), density: valueOf('floor_density') },
        box: { length: valueOf('box_length'), width: valueOf('box_width'), piecesPerBox: valueOf('pieces_per_box'),
            packingAllowance: valueOf('packing_allowance'), height: valueOf('box_height'),
            lengthAllowance: valueOf('box_length_allowance'), widthAllowance: valueOf('box_width_allowance') },
        pallet: { length: valueOf('pallet_length'), width: valueOf('pallet_width'),
            height: valueOf('pallet_height'), selfWeight: valueOf('pallet_self_weight') },
        limits: { boxWeightLimit: valueOf('box_weight_limit'), palletWeightLimit: valueOf('pallet_weight_limit'),
            containerWeightLimit: valueOf('container_weight_limit'), auxiliaryWeight: valueOf('auxiliary_weight') },
        container: { length: valueOf('container_l'), width: valueOf('container_w'), height: valueOf('container_h') },
        layoutMode: document.getElementById('layout_mode').value,
        boxLayoutMode: document.getElementById('box_layout_mode').value,
    };
}

function updateFloorMetrics() {
    updateBoxLinkage();
}

function calculationMode() {
    return document.querySelector('input[name="calculation_mode"]:checked')?.value || 'single';
}

function updateCalculationMode() {
    refreshModeUI();
    markDirty();
}

function refreshModeUI() {
    const multi = calculationMode() === 'multi';
    document.querySelectorAll('[data-single-only]').forEach(element => { element.hidden = multi; });
    document.querySelectorAll('[data-multi-only]').forEach(element => { element.hidden = !multi; });
    document.querySelector('#result_box .result-title').textContent = t(multi ? 'loaded_breakdown' : 'result_box');
    document.querySelector('#result_pallet .result-title').textContent = t(multi ? 'loaded_details' : 'result_pallet');
    document.getElementById('pallet_viewer').closest('.viewer-box').hidden = multi;
    document.getElementById('container_viewer').closest('.viewer-box').style.gridColumn = multi ? '1 / -1' : '';
}

function addCurrentSpec() {
    const spec = { length: valueOf('loaded_length'), width: valueOf('loaded_width'),
        height: valueOf('loaded_height'), weight: valueOf('loaded_weight'),
        customerRecordId: customerSelection.multi };
    const errors = validateLoadedPallet(spec);
    const message = document.getElementById('mixed_entry_message');
    if (errors.length) {
        message.innerHTML = errors.map(error => '<div class="warning-box error">'
            + t(error.key, { ...error.params, field: error.field ? t(error.field) : '' }) + '</div>').join('');
        return;
    }
    if (mixedSpecs.reduce((sum, item) => sum + item.quantity, 0) >= 200) {
        message.textContent = t('mixed_too_many');
        return;
    }
    const key = [spec.length, spec.width, spec.height, spec.weight, spec.customerRecordId].join('|');
    const existing = mixedSpecs.find(spec => spec.key === key);
    if (existing) existing.quantity++;
    else mixedSpecs.push({ ...spec, key, quantity: 1 });
    renderMixedSpecs();
    markDirty();
    message.textContent = t('loaded_added');
}

function renderMixedSpecs() {
    const body = document.getElementById('mixed_specs_body');
    body.innerHTML = mixedSpecs.map((spec, index) => `<tr>
        <td>P${index + 1}<br>${formatLoadedSize(spec)}${spec.customerRecordId && spec.customerRecordId !== 'custom'
            ? '<br>' + escapeHtml(customerPalletLabel(customerPalletOptions.multi.find(entry => entry.id === spec.customerRecordId)
                || PALLET_SIZE_DATA.find(entry => entry.id === spec.customerRecordId))) : ''}</td>
        <td>${formatNumber(spec.weight, 2)}</td>
        <td><input type="number" min="1" step="1" value="${spec.quantity}" data-mix-quantity="${index}" aria-label="${t('mixed_quantity')}"></td>
        <td><button type="button" class="btn-sm" data-remove-spec="${index}">${t('remove')}</button></td>
    </tr>`).join('');
    document.getElementById('mixed_empty').hidden = mixedSpecs.length > 0;
    body.querySelectorAll('[data-mix-quantity]').forEach(control => control.addEventListener('input', () => {
        mixedSpecs[Number(control.dataset.mixQuantity)].quantity = Number(control.value);
        markDirty();
    }));
    body.querySelectorAll('[data-remove-spec]').forEach(control => control.addEventListener('click', () => {
        mixedSpecs.splice(Number(control.dataset.removeSpec), 1);
        renderMixedSpecs();
        markDirty();
    }));
}

function clearResults() {
    document.getElementById('interlock_details').hidden = true;
    document.getElementById('interlock_content').innerHTML = '';
    for (const id of ['result_box_content', 'result_pallet_content', 'result_container_content']) {
        document.getElementById(id).textContent = '—';
    }
    clearViewerGroups();
}

function doCalculate() {
    flushPalletRecommendation();
    updateFloorMetrics();
    const input = readInputs();
    const result = calculationMode() === 'multi'
        ? calculateMixedContainer(mixedSpecs, input.container, { containerWeightLimit: input.limits.containerWeightLimit }, input.layoutMode)
        : calculateAll(input, false);
    window._lastResult = result;
    renderResults(result);
    if (result.valid && viewersAvailable) {
        if (!result.multi) renderPallet3D(result);
        renderContainer3D(result);
    }
}

function renderResults(result) {
    clearResults();
    const { boxParams, layerInfo, palletSummary, containerTotal, input } = result;
    const warnings = document.getElementById('warnings_area');
    warnings.innerHTML = result.valid
        ? '<div class="warning-box success">' + t(result.multi ? 'loaded_constraints_pass' : 'constraints_pass') + '</div>'
        : result.errors.map(error => '<div class="warning-box error">'
            + t(error.key, { ...error.params, field: error.field ? t(error.field) : '' }) + '</div>').join('');
    if (result.multi && result.valid) {
        const incomplete = result.hasUnloaded ? '<div class="warning-box warning">' + t('mixed_partial') + '</div>' : '';
        warnings.innerHTML = incomplete || '<div class="warning-box success">' + t('loaded_constraints_pass') + '</div>';
        warnings.innerHTML += '<p class="hint-text">' + t(result.layoutMode === 'interlock' ? 'interlock_search_note' : 'loaded_search_note') + '</p>';
        document.getElementById('result_box_content').innerHTML = result.mixedBreakdown.map(item =>
            row('P' + (item.specIndex + 1) + ' · ' + formatLoadedSize(item.spec),
                t('mixed_loaded_count', { loaded: item.loaded, requested: item.requested }))).join('');
        document.getElementById('result_pallet_content').innerHTML = result.mixedBreakdown.map(item =>
            row('P' + (item.specIndex + 1) + ' · ' + formatLoadedSize(item.spec),
                formatNumber(item.spec.weight, 2) + ' kg')).join('');
        renderContainerSummary(containerTotal, true);
        return;
    }
    if (boxParams) {
        document.getElementById('result_box_content').innerHTML =
            row(t('r_piece_weight'), formatNumber(boxParams.pieceWeight, 4) + ' kg')
            + row(t('r_box_weight'), formatNumber(boxParams.boxWeight, 4) + ' kg')
            + row(t('r_box_area'), formatNumber(boxParams.boxArea, 4) + ' m²')
            + row(t('r_box_size'), [boxParams.boxLength, boxParams.boxWidth, boxParams.boxHeight]
                .map(value => formatNumber(value, 2)).join(' × ') + ' mm')
            + row(t('r_box_limit_check'), boxParams.boxWeight <= input.limits.boxWeightLimit + 1e-9 ? t('r_pass') : t('r_over'));
    }
    if (!result.valid) return;
    document.getElementById('result_pallet_content').innerHTML =
        row(t('r_layer_layout'), layerInfo.cross
            ? t('cross_layer_count', { first: layerInfo.variants[0].count, second: layerInfo.variants[1].count })
            : t('box_layer_count', { count: layerInfo.count }))
        + row(t('r_layers'), palletSummary.layers + ' ' + t('r_layers_unit'))
        + row(t('r_pallet_total_boxes'), palletSummary.totalBoxes + ' ' + t('r_boxes_unit'))
        + row(t('r_pallet_total_pieces'), palletSummary.totalPieces + ' ' + t('r_pieces_unit'))
        + row(t('r_pallet_total_area'), formatNumber(palletSummary.totalArea, 4) + ' m²')
        + row(t('r_cargo_height'), formatNumber(palletSummary.cargoHeight, 2) + ' mm')
        + row(t('r_pallet_total_height'), formatNumber(palletSummary.totalHeight, 2) + ' mm')
        + row(t('r_pallet_total_weight'), formatNumber(palletSummary.totalWeight, 2) + ' kg');
    renderContainerSummary(containerTotal, false);
}

function renderContainerSummary(containerTotal, multi) {
    renderInterlockDetails(containerTotal);
    document.getElementById('result_container_content').innerHTML =
        row(t('r_floor_layout'), multi ? t('mixed_floor_count', { count: containerTotal.floorPallets }) : formatFloorLayout(containerTotal))
        + row(t('r_vertical_layers'), containerTotal.verticalLayers + ' ' + t('r_layers_unit'))
        + row(t('upper_pallets'), containerTotal.upperPallets)
        + row(t('r_total_pallets'), containerTotal.actualPallets + ' ' + t('r_pallets_unit'))
        + (multi ? '' : row(t('r_container_total_boxes'), containerTotal.totalBoxes + ' ' + t('r_boxes_unit'))
        + row(t('r_container_total_pieces'), containerTotal.totalPieces + ' ' + t('r_pieces_unit'))
        + row(t('r_container_total_area'), formatNumber(containerTotal.totalArea, 4) + ' m²')
        + row(t('cargo_weight'), formatNumber(containerTotal.cargoWeight, 2) + ' kg')
        + row(t('auxiliary_weight_result'), formatNumber(containerTotal.auxiliaryWeight, 2) + ' kg'))
        + row(t('r_container_total_weight'), formatNumber(containerTotal.totalWeight, 2) + ' kg')
        + row(t('r_space_util'), formatNumber(containerTotal.spaceUtil, 2) + '%')
        + row(t('r_weight_util'), formatNumber(containerTotal.weightUtil, 2) + '%');
}

function renderInterlockDetails(ct) {
    const a = ct.interlock;
    const details = document.getElementById('interlock_details');
    details.hidden = !a;
    if (!a) return;
    const result = window._lastResult;
    const container = result.multi ? result.container : result.input.container;
    const placements = ct.floorLayout.placements;
    const order = new Map(a.unloadOrder.map((index, rank) => [index, rank + 1]));
    const svg = '<svg viewBox="-180 -250 ' + (container.length+360) + ' ' + (container.width+600)
        + '" role="img" aria-label="' + escapeHtml(t('interlock_plan')) + '" style="width:100%;display:block">'
        + '<rect width="' + container.length + '" height="' + container.width + '" fill="#f8fafc" stroke="#64748b" stroke-width="12"/>'
        + '<text x="0" y="-70" font-size="170">' + t('interlock_front') + '</text>'
        + '<text x="' + container.length + '" y="-70" text-anchor="end" font-size="170">' + t('interlock_door') + '</text>'
        + placements.map((p,index) => '<g><title>' + escapeHtml('P' + (p.specIndex+1) + ' · ' + p.l + ' × ' + p.w + ' mm')
            + '</title><rect x="' + p.x + '" y="' + p.y + '" width="' + p.l + '" height="' + p.w
            + '" fill="' + (p.orientation === 'H' ? '#93c5fd' : '#fcd34d') + '" stroke="#334155" stroke-width="8"/>'
            + '<text x="' + (p.x+p.l/2) + '" y="' + (p.y+p.w/2) + '" text-anchor="middle" dominant-baseline="middle" font-size="'
            + Math.min(p.l,p.w)*0.25 + '">' + order.get(index) + (p.stackCount>1 ? ' ×'+p.stackCount : '') + '</text></g>').join('') + '</svg>';
    document.getElementById('interlock_content').innerHTML = svg
        + '<p class="hint-text">' + t(a.searchSkipped ? 'interlock_search_skipped'
            : a.staggerPairs ? 'interlock_found' : 'interlock_not_found') + '</p>'
        + (a.complementaryExample ? '<p class="hint-text">' + t('interlock_example', {
            first: order.get(a.complementaryExample.first), second: order.get(a.complementaryExample.second),
            firstWidth: a.complementaryExample.firstWidth, secondWidth: a.complementaryExample.secondWidth,
            overlap: a.complementaryExample.overlap,
            remainder: round2(container.width - a.complementaryExample.firstWidth - a.complementaryExample.secondWidth),
        }) + '</p>' : '')
        + row(t('interlock_rotated'), a.orientations.join(' / '))
        + row(t('interlock_pairs'), a.staggerPairs + ' / ' + a.complementaryPairs)
        + row(t('interlock_fill'), formatNumber(a.floorFill,2) + '%')
        + row(t('interlock_coverage'), formatNumber(a.lengthCoverage,2) + '%')
        + row(t('interlock_tail'), formatNumber(a.baselineTailDepth,0) + ' → ' + formatNumber(a.tailDepth,0) + ' mm')
        + row(t('interlock_rear'), formatNumber(a.baselineRearArea/1e6,2) + ' → ' + formatNumber(a.rearArea/1e6,2) + ' m²')
        + row(t('interlock_empty'), formatNumber(a.largestEmpty.l,0) + ' × ' + formatNumber(a.largestEmpty.w,0) + ' mm')
        + row(t('interlock_contact'), formatNumber(a.endContact,0) + ' / ' + formatNumber(a.sideContact,0) + ' mm')
        + row(t('interlock_connected'), a.largestConnected + ' / ' + placements.length)
        + row(t('interlock_center'), formatNumber(a.centerX,0) + ' / ' + formatNumber(a.centerY,0) + ' mm')
        + '<p class="hint-text">' + t('interlock_geometry_note') + '</p><p class="hint-text">' + t('interlock_unload_note') + '</p>';
}

function formatLoadedSize(spec) {
    return [spec.length, spec.width, spec.height].map(value => formatNumber(value, 2)).join(' × ') + ' mm';
}

function formatNumber(value, decimals) {
    return Number.isFinite(value) ? value.toLocaleString(LANGUAGE_LOCALES[currentLang],
        { maximumFractionDigits: decimals }) : '—';
}

function row(label, value) {
    return `<div class="result-row"><span class="label">${label}</span><span class="value">${value}</span></div>`;
}

function formatFloorLayout(containerTotal) {
    const horizontal = containerTotal.floorLayout.placements.filter(placed => placed.orientation === 'H').length;
    return t('floor_layout_count', { horizontal, vertical: containerTotal.floorPallets - horizontal });
}
