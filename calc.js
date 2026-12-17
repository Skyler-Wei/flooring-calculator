const CONTAINER_PRESETS = {
    '20GP': { length: 5900, width: 2350, height: 2390, weightLimit: 27000 },
    '40GP': { length: 12030, width: 2350, height: 2390, weightLimit: 27000 },
    '40HQ': { length: 12030, width: 2350, height: 2690, weightLimit: 27000 },
    '45HQ': { length: 13560, width: 2350, height: 2690, weightLimit: 27000 },
};

function round2(value) { return Math.round(value * 100) / 100; }
function round4(value) { return Math.round(value * 10000) / 10000; }
function fitCount(space, size) { return Math.max(0, Math.floor(space / size + 1e-10)); }

function boxDimensionDefaults(floor) {
    return { length: floor.type === 'chevron' ? 24 : floor.length <= 700 ? 15 : 18,
        width: floor.type === 'chevron' ? 8 : 13, height: 3 };
}

// Chevron length is the base length, not its rectangular bounding length.
function floorPackingEnvelope(floor) {
    return { length: floor.length + (floor.type === 'chevron' ? floor.width : 0), width: floor.width };
}

function calcBoxDimensions(floor, pieces, allowances = {}) {
    const defaults = boxDimensionDefaults(floor);
    const envelope = floorPackingEnvelope(floor);
    return {
        length: round4(envelope.length + (allowances.length ?? defaults.length)),
        width: round4(envelope.width + (allowances.width ?? defaults.width)),
        height: round4((floor.thickness + (floor.padThickness ?? 0)) * pieces + (allowances.height ?? defaults.height)),
    };
}

function calcPieceWeight(floor) {
    return floor.length * floor.width * floor.thickness * floor.density / 1_000_000;
}

function calcBoxParams(floor, box) {
    const pieceWeight = calcPieceWeight(floor);
    const pieceArea = floor.length * floor.width / 1_000_000;
    return {
        pieceWeight, pieceArea,
        totalThickness: floor.thickness + floor.padThickness,
        boxWeight: pieceWeight * box.piecesPerBox,
        boxArea: pieceArea * box.piecesPerBox,
        calculatedBoxHeight: (floor.thickness + floor.padThickness) * box.piecesPerBox + box.packingAllowance,
        boxHeight: box.height,
        boxLength: box.length, boxWidth: box.width,
    };
}

function gridLayout(length, width, itemLength, itemWidth, orientation) {
    const placements = [];
    for (let rowIndex = 0; rowIndex < fitCount(width, itemWidth); rowIndex++) {
        for (let columnIndex = 0; columnIndex < fitCount(length, itemLength); columnIndex++) {
            placements.push({ x: columnIndex * itemLength, y: rowIndex * itemWidth,
                l: itemLength, w: itemWidth, orientation });
        }
    }
    return placements;
}

function rectanglesOverlap(first, second) {
    return first.x < second.x + second.l - 1e-7 && second.x < first.x + first.l - 1e-7
        && first.y < second.y + second.w - 1e-7 && second.y < first.y + first.w - 1e-7;
}

function splitFreeRectangles(freeRectangles, placed) {
    const next = [];
    for (const free of freeRectangles) {
        if (!rectanglesOverlap(free, placed)) {
            next.push(free);
            continue;
        }
        if (placed.x > free.x) next.push({ x: free.x, y: free.y, l: placed.x - free.x, w: free.w });
        if (placed.x + placed.l < free.x + free.l) next.push({ x: placed.x + placed.l, y: free.y,
            l: free.x + free.l - placed.x - placed.l, w: free.w });
        if (placed.y > free.y) next.push({ x: free.x, y: free.y, l: free.l, w: placed.y - free.y });
        if (placed.y + placed.w < free.y + free.w) next.push({ x: free.x, y: placed.y + placed.w,
            l: free.l, w: free.y + free.w - placed.y - placed.w });
    }
    return next.filter((rectangle, index) => rectangle.l > 1e-7 && rectangle.w > 1e-7
        && !next.some((other, otherIndex) => otherIndex !== index
            && other.x <= rectangle.x && other.y <= rectangle.y
            && other.x + other.l >= rectangle.x + rectangle.l - 1e-7
            && other.y + other.w >= rectangle.y + rectangle.w - 1e-7
            && (otherIndex < index || other.l * other.w > rectangle.l * rectangle.w + 1e-7)));
}

function compareScores(first, second) {
    for (let index = 0; index < first.length; index++) {
        if (first[index] !== second[index]) return first[index] - second[index];
    }
    return 0;
}

function sharedEdgeLength(first, second) {
    const verticalTouch = Math.abs(first.x + first.l - second.x) < 1e-7
        || Math.abs(second.x + second.l - first.x) < 1e-7;
    if (verticalTouch) {
        return Math.max(0, Math.min(first.y + first.w, second.y + second.w)
            - Math.max(first.y, second.y));
    }
    const horizontalTouch = Math.abs(first.y + first.w - second.y) < 1e-7
        || Math.abs(second.y + second.w - first.y) < 1e-7;
    if (horizontalTouch) {
        return Math.max(0, Math.min(first.x + first.l, second.x + second.l)
            - Math.max(first.x, second.x));
    }
    return 0;
}

function placementContactLength(placed, placements, length, width) {
    let contact = Math.abs(placed.x) < 1e-7 ? placed.w : 0;
    if (Math.abs(placed.y) < 1e-7) contact += placed.l;
    if (Math.abs(placed.y + placed.w - width) < 1e-7) contact += placed.l;
    for (const other of placements) contact += sharedEdgeLength(placed, other);
    return contact;
}

function analyzeTightStructure(placements, length, width) {
    if (!placements.length) return {
        largestConnected: 0, isolated: 0, internalContactLength: 0,
        internalVoidArea: 0, internalVoidRate: 0, rearFlatness: 0,
        boundaryAnchors: 0, closedAcrossWidth: false,
    };
    const adjacency = placements.map(() => []);
    let internalContactLength = 0;
    for (let first = 0; first < placements.length; first++) {
        for (let second = first + 1; second < placements.length; second++) {
            const contact = sharedEdgeLength(placements[first], placements[second]);
            if (contact > 1e-7) {
                adjacency[first].push(second);
                adjacency[second].push(first);
                internalContactLength += contact;
            }
        }
    }
    const visited = new Set();
    let largestConnected = 0;
    let boundaryAnchors = 0;
    let closedAcrossWidth = false;
    for (let start = 0; start < placements.length; start++) {
        if (visited.has(start)) continue;
        const stack = [start];
        visited.add(start);
        const component = [];
        while (stack.length) {
            const current = stack.pop();
            component.push(current);
            for (const neighbor of adjacency[current]) if (!visited.has(neighbor)) {
                visited.add(neighbor);
                stack.push(neighbor);
            }
        }
        const touchesFront = component.some(index => Math.abs(placements[index].x) < 1e-7);
        const touchesLeft = component.some(index => Math.abs(placements[index].y) < 1e-7);
        const touchesRight = component.some(index => Math.abs(placements[index].y + placements[index].w - width) < 1e-7);
        const anchors = Number(touchesFront) + Number(touchesLeft) + Number(touchesRight);
        if (component.length > largestConnected
            || (component.length === largestConnected && anchors > boundaryAnchors)) {
            largestConnected = component.length;
            boundaryAnchors = anchors;
        }
        if (touchesFront && touchesLeft && touchesRight) closedAcrossWidth = true;
    }
    const minX = Math.min(...placements.map(placed => placed.x));
    const maxX = Math.max(...placements.map(placed => placed.x + placed.l));
    const minY = Math.min(...placements.map(placed => placed.y));
    const maxY = Math.max(...placements.map(placed => placed.y + placed.w));
    const occupiedArea = placements.reduce((sum, placed) => sum + placed.l * placed.w, 0);
    const envelopeArea = (maxX - minX) * (maxY - minY);
    const internalVoidArea = Math.max(0, envelopeArea - occupiedArea);
    const yEdges = [...new Set(placements.flatMap(placed => [placed.y, placed.y + placed.w]))]
        .sort((a, b) => a - b);
    const rearEnds = [];
    for (let index = 0; index < yEdges.length - 1; index++) {
        const y0 = yEdges[index], y1 = yEdges[index + 1];
        const end = placements.filter(placed => placed.y < y1 - 1e-7 && placed.y + placed.w > y0 + 1e-7)
            .reduce((maximum, placed) => Math.max(maximum, placed.x + placed.l), -Infinity);
        if (Number.isFinite(end)) rearEnds.push(end);
    }
    const rearFlatness = rearEnds.length ? Math.max(...rearEnds) - Math.min(...rearEnds) : 0;
    return {
        largestConnected,
        isolated: adjacency.filter(neighbors => !neighbors.length).length,
        internalContactLength,
        internalVoidArea,
        internalVoidRate: envelopeArea ? internalVoidArea / envelopeArea * 100 : 0,
        rearFlatness,
        boundaryAnchors,
        closedAcrossWidth,
    };
}

function tightStructureScore(count, volume, structure, floorPositions) {
    return [count, volume, structure.closedAcrossWidth ? 1 : 0,
        structure.largestConnected, -structure.isolated, structure.boundaryAnchors,
        -structure.internalVoidArea, structure.internalContactLength,
        -structure.rearFlatness, -floorPositions];
}

function packRectangles(length, width, itemLength, itemWidth, mode = 'auto') {
    const horizontal = gridLayout(length, width, itemLength, itemWidth, 'H');
    const vertical = gridLayout(length, width, itemWidth, itemLength, 'V');
    const upperBound = fitCount(length * width, itemLength * itemWidth);
    if (mode === 'H' || mode === 'V') {
        const placements = mode === 'H' ? horizontal : vertical;
        return { count: placements.length, placements, proven: true, mode };
    }
    let best = horizontal.length >= vertical.length ? horizontal : vertical;
    const consider = placements => {
        if (placements.length > best.length) best = placements;
        else if (mode === 'tight' && placements.length === best.length) {
            const candidateStructure = analyzeTightStructure(placements, length, width);
            const bestStructure = analyzeTightStructure(best, length, width);
            if (compareScores(tightStructureScore(placements.length, 0, candidateStructure, placements.length),
                tightStructureScore(best.length, 0, bestStructure, best.length)) > 0) best = placements;
        }
    };
    for (const transposed of [false, true]) {
        const span = transposed ? width : length;
        const cross = transposed ? length : width;
        for (let strips = 0; strips <= fitCount(span, itemLength); strips++) {
            const first = gridLayout(strips * itemLength, cross, itemLength, itemWidth, 'H');
            const second = gridLayout(span - strips * itemLength, cross, itemWidth, itemLength, 'V')
                .map(placed => ({ ...placed, x: placed.x + strips * itemLength }));
            consider([...first, ...second].map(placed => transposed
                ? { x: placed.y, y: placed.x, l: placed.w, w: placed.l,
                    orientation: placed.orientation === 'H' ? 'V' : 'H' } : placed));
        }
    }
    if (best.length < upperBound) {
        for (let strategy = 0; strategy < (mode === 'tight' ? 6 : 4); strategy++) {
            for (const preferred of ['H', 'V', 'alternate']) {
                let freeRectangles = [{ x: 0, y: 0, l: length, w: width }];
                const placements = [];
                while (placements.length < upperBound) {
                    let choice = null;
                    for (const free of freeRectangles) {
                        for (const orientation of ['H', 'V']) {
                            const boxLength = orientation === 'H' ? itemLength : itemWidth;
                            const boxWidth = orientation === 'H' ? itemWidth : itemLength;
                            if (boxLength > free.l + 1e-7 || boxWidth > free.w + 1e-7) continue;
                            const remainingLength = free.l - boxLength;
                            const remainingWidth = free.w - boxWidth;
                            const preferredOrientation = preferred === 'alternate'
                                ? (placements.length % 2 ? 'V' : 'H') : preferred;
                            const scores = [Math.min(remainingLength, remainingWidth),
                                free.l * free.w - boxLength * boxWidth, free.y + boxWidth, free.x + boxLength];
                            const placed = { x: free.x, y: free.y, l: boxLength, w: boxWidth, orientation };
                            const contact = placementContactLength(placed, placements, length, width);
                            const score = strategy === 4
                                ? [-contact, free.x + boxLength, free.y, free.x]
                                : strategy === 5
                                    ? [Math.max(free.x + boxLength,
                                        placements.reduce((max, item) => Math.max(max, item.x + item.l), 0)),
                                    -contact, free.y, free.x]
                                    : [scores[strategy], orientation === preferredOrientation ? 0 : 1,
                                        free.y, free.x];
                            if (!choice || compareScores(score, choice.score) < 0) {
                                choice = { score, placed };
                            }
                        }
                    }
                    if (!choice) break;
                    placements.push(choice.placed);
                    freeRectangles = splitFreeRectangles(freeRectangles, choice.placed);
                }
                consider(placements);
            }
        }
    }
    return { count: best.length, placements: best, proven: best.length === upperBound, mode,
        tightStructure: mode === 'tight' ? analyzeTightStructure(best, length, width) : null };
}

function validateInput(input) {
    const positive = [
        ['floor.length', 'floor_length'], ['floor.width', 'floor_width'],
        ['floor.thickness', 'floor_thickness'], ['floor.density', 'floor_density'],
        ['box.length', 'box_length'], ['box.width', 'box_width'], ['box.height', 'box_height'],
        ['box.piecesPerBox', 'pieces_per_box'],
        ['pallet.length', 'pallet_length'], ['pallet.width', 'pallet_width'], ['pallet.height', 'pallet_height'],
        ['limits.boxWeightLimit', 'box_weight_limit'], ['limits.palletWeightLimit', 'pallet_weight_limit'],
        ['limits.containerWeightLimit', 'container_weight_limit'],
        ['container.length', 'container_l'], ['container.width', 'container_w'], ['container.height', 'container_h'],
    ];
    const nonnegative = [['floor.padThickness', 'pad_thickness'], ['box.packingAllowance', 'packing_allowance'],
        ['pallet.selfWeight', 'pallet_self_weight'], ['limits.auxiliaryWeight', 'auxiliary_weight']];
    for (const property of ['lengthAllowance', 'widthAllowance']) {
        if (Object.hasOwn(input.box || {}, property)) nonnegative.push(['box.' + property,
            property === 'lengthAllowance' ? 'box_length_allowance' : 'box_width_allowance']);
    }
    const errors = [];
    for (const [path, field] of [...positive, ...nonnegative]) {
        const [group, property] = path.split('.');
        const value = input[group]?.[property];
        if (!Number.isFinite(value) || (positive.some(entry => entry[0] === path) ? value <= 0 : value < 0)) {
            errors.push({ key: 'invalid_number', field });
        }
    }
    if (!Number.isSafeInteger(input.box?.piecesPerBox)) errors.push({ key: 'invalid_pieces' });
    if (!['rectangle', 'chevron'].includes(input.floor?.type ?? 'rectangle')) errors.push({ key: 'invalid_floor_type' });
    if (!['auto', 'mixed', 'tight', 'interlock', 'H', 'V'].includes(input.layoutMode)) errors.push({ key: 'invalid_layout' });
    if (!['auto', 'mixed', 'cross', 'H', 'V'].includes(input.boxLayoutMode ?? 'auto')) errors.push({ key: 'invalid_box_layout' });
    if (errors.length) return errors;
    const boxParams = calcBoxParams(input.floor, input.box);
    const derived = [boxParams.pieceWeight, boxParams.boxWeight, boxParams.boxArea, boxParams.boxHeight,
        input.pallet.length * input.pallet.width,
        input.container.length * input.container.width * input.container.height];
    if (derived.some(value => !Number.isFinite(value) || value <= 0)) {
        return [{ key: 'numeric_range' }];
    }
    const envelope = floorPackingEnvelope(input.floor);
    if (input.box.length < envelope.length || input.box.width < envelope.width) {
        errors.push({ key: 'box_too_small' });
    }
    if (input.box.height + 1e-8 < (input.floor.thickness + input.floor.padThickness) * input.box.piecesPerBox) {
        errors.push({ key: 'box_height_too_small' });
    }
    if (input.pallet.length * input.pallet.width / (input.box.length * input.box.width) > 2000
        || input.container.length * input.container.width / (input.pallet.length * input.pallet.width) > 2000
        || input.container.length / Math.min(input.pallet.length, input.pallet.width) > 2000
        || input.container.width / Math.min(input.pallet.length, input.pallet.width) > 2000
        || input.pallet.length / Math.min(input.box.length, input.box.width) > 2000
        || input.pallet.width / Math.min(input.box.length, input.box.width) > 2000) {
        errors.push({ key: 'calculation_too_large' });
    }
    return errors;
}

function boxesForLayers(layerInfo, layers) {
    if (!layerInfo.cross) return layerInfo.count * layers;
    return Math.ceil(layers / 2) * layerInfo.variants[0].count
        + Math.floor(layers / 2) * layerInfo.variants[1].count;
}

function createBoxLayerInfo(input) {
    const { pallet, box } = input;
    if (input.boxLayoutMode === 'cross') {
        const horizontal = packRectangles(pallet.length, pallet.width, box.length, box.width, 'H');
        const vertical = packRectangles(pallet.length, pallet.width, box.length, box.width, 'V');
        return {
            count: horizontal.count, cross: true, proven: horizontal.proven && vertical.proven,
            variants: [horizontal, vertical].map(layout => ({ ...layout,
                placements: layout.placements.map(placed => ({ ...placed, z: placed.y })) })),
            placements: horizontal.placements.map(placed => ({ ...placed, z: placed.y })),
        };
    }
    const packed = packRectangles(pallet.length, pallet.width, box.length, box.width, input.boxLayoutMode ?? 'auto');
    return { ...packed, cross: false,
        variants: [{ ...packed, placements: packed.placements.map(placed => ({ ...placed, z: placed.y })) }],
        placements: packed.placements.map(placed => ({ ...placed, z: placed.y })) };
}

function optimizeUniformPallets(input, boxParams, layerInfo, floorLayout) {
    const { pallet, container, limits } = input;
    if (!layerInfo.count || (layerInfo.cross && !layerInfo.variants[1].count) || !floorLayout.count
        || boxParams.boxWeight > limits.boxWeightLimit + 1e-9) return null;
    let best = null;
    for (const stackLimit of [1, 2, 3]) {
        const heightLayers = fitCount(container.height / stackLimit - pallet.height, boxParams.boxHeight);
        for (let layers = 1; layers <= heightLayers; layers++) {
            const boxesPerPallet = boxesForLayers(layerInfo, layers);
            const palletWeight = pallet.selfWeight + boxesPerPallet * boxParams.boxWeight;
            if (palletWeight > limits.palletWeightLimit + 1e-8) break;
            const weightCapacity = fitCount(limits.containerWeightLimit - limits.auxiliaryWeight, palletWeight);
            const palletCount = Math.min(floorLayout.count * stackLimit, weightCapacity);
            if (palletCount < 1) continue;
            const boxes = palletCount * boxesPerPallet;
            if (!Number.isSafeInteger(boxes * input.box.piecesPerBox)) continue;
            const verticalLayers = Math.ceil(palletCount / floorLayout.count);
            if (!best || boxes > best.boxes || (boxes === best.boxes && palletCount < best.palletCount)
                || (boxes === best.boxes && palletCount === best.palletCount && verticalLayers < best.verticalLayers)) {
                best = { boxes, boxesPerPallet, layers, palletCount, verticalLayers };
            }
        }
    }
    return best;
}

function calculateAll(input, includeSuggestions = true) {
    if (input.layoutMode === 'interlock') {
        // Fix the ordinary calculation's cargo before optimizing positions.
        const result = calculateAll({ ...input, layoutMode: 'auto' }, includeSuggestions);
        result.input = input;
        if (!result.valid) return result;
        const ct = result.containerTotal, ps = result.palletSummary;
        const original = ct.floorLayout.placements.map((p, index) => {
            const count = Math.floor((ct.actualPallets - 1 - index) / ct.floorPallets) + 1;
            const item = { specIndex: 0, l: input.pallet.length, w: input.pallet.width,
                height: ps.totalHeight, weight: ps.totalWeight };
            return { ...p, specIndex: 0, stackCount: count, height: ps.totalHeight * count,
                stackItems: Array.from({ length: count }, () => ({ ...item })) };
        });
        const optimized = rearrangeInterlocked(original, input.container);
        ct.floorLayout = { ...ct.floorLayout, placements: optimized.placements, count: optimized.placements.length };
        ct.floorPallets = optimized.placements.length;
        ct.upperPallets = ct.actualPallets - ct.floorPallets;
        ct.verticalLayers = Math.max(...optimized.placements.map(p => p.stackCount));
        ct.interlock = optimized.analysis;
        return result;
    }
    const errors = validateInput(input);
    if (errors.length) return { input, valid: false, errors, suggestions: [] };
    const { floor, box, pallet, limits, container } = input;
    const boxParams = calcBoxParams(floor, box);
    const layerInfo = createBoxLayerInfo(input);
    const layouts = {
        H: packRectangles(container.length, container.width, pallet.length, pallet.width, 'H'),
        V: packRectangles(container.length, container.width, pallet.length, pallet.width, 'V'),
        mixed: packRectangles(container.length, container.width, pallet.length, pallet.width, 'mixed'),
        tight: packRectangles(container.length, container.width, pallet.length, pallet.width, 'tight'),
    };
    const floorLayout = layouts[input.layoutMode === 'auto' ? 'mixed' : input.layoutMode];
    const solution = optimizeUniformPallets(input, boxParams, layerInfo, floorLayout);
    if (boxParams.boxWeight > limits.boxWeightLimit + 1e-9) {
        errors.push({ key: 'box_overweight', params: { max: fitCount(limits.boxWeightLimit, boxParams.pieceWeight) } });
    }
    if (!layerInfo.count || (layerInfo.cross && !layerInfo.variants[1].count)) errors.push({ key: 'box_does_not_fit' });
    if (!floorLayout.count) errors.push({ key: 'pallet_does_not_fit' });
    if (limits.auxiliaryWeight >= limits.containerWeightLimit) errors.push({ key: 'auxiliary_overweight' });
    if (!solution && !errors.length) errors.push({ key: 'no_solution' });
    const suggestions = includeSuggestions ? buildSuggestions(input, boxParams, layerInfo, layouts, solution) : [];
    if (!solution || errors.length) return { input, valid: false, errors, boxParams, suggestions };
    const totalBoxes = solution.boxesPerPallet;
    const palletSummary = {
        layers: solution.layers, boxesPerLayer: layerInfo.count, totalBoxes,
        totalPieces: totalBoxes * box.piecesPerBox, totalArea: totalBoxes * boxParams.boxArea,
        cargoHeight: solution.layers * boxParams.boxHeight,
        totalHeight: pallet.height + solution.layers * boxParams.boxHeight,
        totalWeight: pallet.selfWeight + totalBoxes * boxParams.boxWeight,
    };
    const floorPallets = Math.min(solution.palletCount, floorLayout.count);
    const actualFloorLayout = { ...floorLayout, count: floorPallets, placements: floorLayout.placements.slice(0, floorPallets) };
    const cargoWeight = solution.palletCount * palletSummary.totalWeight;
    const containerTotal = {
        floorLayout: actualFloorLayout, floorCapacity: floorLayout.count, floorPallets,
        actualPallets: solution.palletCount, verticalLayers: solution.verticalLayers,
        upperPallets: solution.palletCount - floorPallets,
        totalBoxes: solution.boxes, totalPieces: solution.boxes * box.piecesPerBox,
        totalArea: solution.boxes * boxParams.boxArea,
        cargoWeight, auxiliaryWeight: limits.auxiliaryWeight,
        totalWeight: cargoWeight + limits.auxiliaryWeight,
        spaceUtil: solution.palletCount * pallet.length * pallet.width * palletSummary.totalHeight
            / (container.length * container.width * container.height) * 100,
        weightUtil: (cargoWeight + limits.auxiliaryWeight) / limits.containerWeightLimit * 100,
        tightStructure: input.layoutMode === 'tight'
            ? analyzeTightStructure(actualFloorLayout.placements, container.length, container.width) : null,
    };
    return { input, valid: true, errors: [], boxParams, layerInfo, palletSummary, containerTotal, suggestions,
        packingProven: layerInfo.proven && floorLayout.proven };
}

function calculatePalletUnit(input) {
    const errors = validateInput(input);
    if (errors.length) return { valid: false, errors };
    const boxParams = calcBoxParams(input.floor, input.box);
    const layerInfo = createBoxLayerInfo(input);
    if (boxParams.boxWeight > input.limits.boxWeightLimit + 1e-9) return { valid: false, errors: [{ key: 'box_overweight',
        params: { max: fitCount(input.limits.boxWeightLimit, boxParams.pieceWeight) } }] };
    if (!layerInfo.count || (layerInfo.cross && !layerInfo.variants[1].count)) {
        return { valid: false, errors: [{ key: 'box_does_not_fit' }] };
    }
    const maxLayers = fitCount(input.container.height - input.pallet.height, boxParams.boxHeight);
    let layers = 0;
    for (let candidate = 1; candidate <= maxLayers; candidate++) {
        const boxes = boxesForLayers(layerInfo, candidate);
        if (input.pallet.selfWeight + boxes * boxParams.boxWeight <= input.limits.palletWeightLimit + 1e-8) layers = candidate;
        else break;
    }
    if (!layers) return { valid: false, errors: [{ key: 'no_solution' }] };
    const totalBoxes = boxesForLayers(layerInfo, layers);
    return { valid: true, input, boxParams, layerInfo, palletSummary: {
        layers, boxesPerLayer: layerInfo.count, totalBoxes,
        totalPieces: totalBoxes * input.box.piecesPerBox,
        totalArea: totalBoxes * boxParams.boxArea,
        cargoHeight: layers * boxParams.boxHeight,
        totalHeight: input.pallet.height + layers * boxParams.boxHeight,
        totalWeight: input.pallet.selfWeight + totalBoxes * boxParams.boxWeight,
    } };
}

function mixedOrderKey(items) {
    return items.map(item => item.specIndex).join(',');
}

function buildMixedItemOrders(allItems, specs) {
    const maxOrders = 120;
    const orders = [];
    const seen = new Set();
    const add = items => {
        if (orders.length >= maxOrders) return;
        const key = mixedOrderKey(items);
        if (!seen.has(key)) {
            seen.add(key);
            orders.push(items);
        }
    };
    const sorters = [
        (a, b) => b.l * b.w - a.l * a.w,
        (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w),
        (a, b) => a.weight - b.weight,
        (a, b) => a.l * a.w - b.l * b.w,
        (a, b) => b.l * b.w * b.height - a.l * a.w * a.height,
        (a, b) => Math.min(b.l, b.w) - Math.min(a.l, a.w),
        (a, b) => b.height - a.height,
        (a, b) => (Math.max(b.l, b.w) / Math.min(b.l, b.w))
            - (Math.max(a.l, a.w) / Math.min(a.l, a.w)),
    ];
    add([...allItems]);
    for (const sorter of sorters) {
        const sorted = [...allItems].sort(sorter);
        add(sorted);
        add([...sorted].reverse());
    }

    const groupedOrder = specOrder => specOrder.flatMap(specIndex =>
        allItems.filter(item => item.specIndex === specIndex));
    const indices = specs.map((_, index) => index);
    if (indices.length <= 5) {
        const permute = (prefix, remaining) => {
            if (!remaining.length) {
                add(groupedOrder(prefix));
                return;
            }
            for (let index = 0; index < remaining.length; index++) {
                permute([...prefix, remaining[index]], [
                    ...remaining.slice(0, index), ...remaining.slice(index + 1),
                ]);
            }
        };
        permute([], indices);
    } else {
        const specSorters = [
            (a, b) => b.length * b.width - a.length * a.width,
            (a, b) => a.length * a.width - b.length * b.width,
            (a, b) => a.weight - b.weight,
            (a, b) => b.length * b.width * b.height - a.length * a.width * a.height,
            (a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width),
            (a, b) => Math.min(b.length, b.width) - Math.min(a.length, a.width),
        ];
        for (const sorter of specSorters) {
            const order = [...indices].sort((a, b) => sorter(specs[a], specs[b]));
            for (let shift = 0; shift < order.length; shift++) {
                const rotated = [...order.slice(shift), ...order.slice(0, shift)];
                add(groupedOrder(rotated));
                add(groupedOrder([...rotated].reverse()));
            }
        }
    }
    return orders;
}

function packMixedPallets(specs, container, limits, layoutMode = 'auto', floorFirst = false) {
    const allItems = specs.flatMap((spec, specIndex) => Array.from({ length: spec.quantity }, (_, copyIndex) => ({
        specIndex, copyIndex, l: spec.length, w: spec.width,
        height: spec.height, weight: spec.weight,
    })));
    let best = null;
    const tightMode = layoutMode === 'tight';
    const itemOrders = buildMixedItemOrders(allItems, specs);
    const searchedOrders = tightMode && specs.length > 5 ? itemOrders.slice(0, 80) : itemOrders;
    const strategies = tightMode
        ? ['shortSide', 'longSide', 'area', 'bottomLeft', 'contact', 'compact']
        : ['shortSide', 'longSide', 'area', 'bottomLeft'];
    const searches = searchedOrders.flatMap(items => ['H', 'V'].flatMap(preferred =>
        strategies.map(strategy => ({ items, preferred, strategy }))));
    for (const { items, preferred, strategy } of searches) {
        let free = [{ x: 0, y: 0, l: container.length, w: container.width }];
        const placements = [];
        const loaded = [];
        let totalWeight = 0;
        for (const item of items) {
            if (totalWeight + item.weight > limits.containerWeightLimit + 1e-8) continue;
            const stackTarget = placements.find(placed => placed.specIndex === item.specIndex && placed.stackCount < 3
                && placed.height + item.height <= container.height + 1e-8);
            if (stackTarget && !floorFirst) {
                stackTarget.stackCount += 1;
                stackTarget.stackItems.push(item);
                stackTarget.height += item.height;
                loaded.push(item);
                totalWeight += item.weight;
                continue;
            }
            let choice = null;
            const orientations = layoutMode === 'H' ? [[item.l, item.w, 'H']]
                : layoutMode === 'V' ? [[item.w, item.l, 'V']]
                    : [[item.l, item.w, 'H'], [item.w, item.l, 'V']];
            for (const rectangle of free) {
                for (const [length, width, orientation] of orientations) {
                    if (length > rectangle.l + 1e-8 || width > rectangle.w + 1e-8 || item.height > container.height + 1e-8) continue;
                    const remainingLength = rectangle.l - length;
                    const remainingWidth = rectangle.w - width;
                    const shortSide = Math.min(remainingLength, remainingWidth);
                    const longSide = Math.max(remainingLength, remainingWidth);
                    const primary = strategy === 'area' ? rectangle.l * rectangle.w - length * width
                        : strategy === 'bottomLeft' ? rectangle.y + width
                            : strategy === 'longSide' ? longSide : shortSide;
                    const secondary = strategy === 'shortSide' ? longSide
                        : strategy === 'longSide' ? shortSide : Math.min(remainingLength, remainingWidth);
                    let score;
                    if (strategy === 'contact' || strategy === 'compact') {
                        const candidate = { x: rectangle.x, y: rectangle.y, l: length, w: width, orientation };
                        const contact = placementContactLength(candidate, placements, container.length, container.width);
                        const maximumEnd = Math.max(rectangle.x + length,
                            placements.reduce((maximum, placed) => Math.max(maximum, placed.x + placed.l), 0));
                        score = strategy === 'contact'
                            ? [-contact, maximumEnd, rectangle.y, rectangle.x]
                            : [maximumEnd, -contact, rectangle.y, rectangle.x];
                    } else {
                        score = [primary, secondary, orientation === preferred ? 0 : 1,
                            rectangle.y, rectangle.x];
                    }
                    if (!choice || compareScores(score, choice.score) < 0) choice = { rectangle, length, width, orientation, score };
                }
            }
            if (!choice) {
                if (stackTarget && floorFirst) {
                    stackTarget.stackCount++;
                    stackTarget.height += item.height;
                    stackTarget.stackItems.push(item);
                    loaded.push(item);
                    totalWeight += item.weight;
                }
                continue;
            }
            const placed = { x: choice.rectangle.x, y: choice.rectangle.y, l: choice.length, w: choice.width,
                orientation: choice.orientation, specIndex: item.specIndex, stackCount: 1, stackItems: [item], height: item.height };
            placements.push(placed);
            free = splitFreeRectangles(free, placed);
            loaded.push(item);
            totalWeight += item.weight;
        }
        const usedVolume = loaded.reduce((sum, item) => sum + item.l * item.w * item.height, 0);
        if (tightMode && best && (loaded.length < best.score[0]
            || (loaded.length === best.score[0] && usedVolume < best.score[1] - 1e-7))) continue;
        const tightStructure = tightMode
            ? analyzeTightStructure(placements, container.length, container.width) : null;
        const score = tightMode
            ? tightStructureScore(loaded.length, usedVolume, tightStructure, placements.length)
            : [loaded.length, usedVolume, floorFirst ? placements.length : -placements.length];
        if (!best || compareScores(score, best.score) > 0) {
            best = { score, placements, loaded, totalWeight, tightStructure };
        }
    }
    return best;
}

function calculateMixedContainer(specs, container, limits, layoutMode = 'auto') {
    const errors = [];
    for (const [property, field] of [['length', 'container_l'], ['width', 'container_w'], ['height', 'container_h']]) {
        if (!Number.isFinite(container[property]) || container[property] <= 0) errors.push({ key: 'invalid_number', field });
    }
    if (!Number.isFinite(limits.containerWeightLimit) || limits.containerWeightLimit <= 0) {
        errors.push({ key: 'invalid_number', field: 'container_weight_limit' });
    }
    if (!errors.length && !Number.isFinite(container.length * container.width * container.height)) {
        errors.push({ key: 'numeric_range' });
    }
    if (!['auto', 'mixed', 'tight', 'interlock', 'H', 'V'].includes(layoutMode)) errors.push({ key: 'invalid_layout' });
    for (const spec of specs) errors.push(...validateLoadedPallet(spec));
    if (errors.length) return { multi: true, valid: false, errors };
    if (!specs.length) return { multi: true, valid: false, errors: [{ key: 'mixed_empty_error' }] };
    if (specs.some(spec => !Number.isSafeInteger(spec.quantity) || spec.quantity < 1)) {
        return { multi: true, valid: false, errors: [{ key: 'mixed_invalid_quantity' }] };
    }
    if (specs.reduce((sum, spec) => sum + spec.quantity, 0) > 200) {
        return { multi: true, valid: false, errors: [{ key: 'mixed_too_many' }] };
    }
    const packed = packMixedPallets(specs, container, limits, layoutMode === 'interlock' ? 'auto' : layoutMode);
    if (!packed || !packed.loaded.length) return { multi: true, valid: false, errors: [{ key: 'loaded_no_fit' }] };
    if (layoutMode === 'interlock') {
        const optimized = rearrangeInterlocked(packed.placements, container);
        packed.placements = optimized.placements;
        packed.interlock = optimized.analysis;
    }
    const breakdown = specs.map((spec, specIndex) => {
        const loaded = packed.loaded.filter(item => item.specIndex === specIndex).length;
        return { specIndex, requested: spec.quantity, loaded, spec };
    });
    const cargoWeight = packed.totalWeight;
    const usedVolume = packed.loaded.reduce((sum, item) => sum + item.l * item.w * item.height, 0);
    return { multi: true, valid: true, errors: [], specs, mixedBreakdown: breakdown,
        container: { ...container }, limits: { ...limits },
        containerTotal: {
            floorLayout: { placements: packed.placements, count: packed.placements.length },
            floorPallets: packed.placements.length, actualPallets: packed.loaded.length,
            verticalLayers: packed.placements.reduce((max, placed) => Math.max(max, placed.stackCount), 1),
            upperPallets: packed.loaded.length - packed.placements.length,
            totalBoxes: null, totalPieces: null, totalArea: null, cargoWeight, auxiliaryWeight: 0,
            totalWeight: packed.totalWeight,
            spaceUtil: usedVolume / (container.length * container.width * container.height) * 100,
            weightUtil: packed.totalWeight / limits.containerWeightLimit * 100,
            tightStructure: packed.tightStructure,
            interlock: packed.interlock,
        },
        hasUnloaded: breakdown.some(row => row.loaded < row.requested), layoutMode,
    };
}

// Geometry only: contacts do not certify restraint, friction, or package strength.
function analyzeInterlock(placements, container) {
    const structure = analyzeTightStructure(placements, container.length, container.width);
    let free = [{ x: 0, y: 0, l: container.length, w: container.width }];
    let endContact = 0, sideContact = 0, staggerPairs = 0, complementaryPairs = 0;
    let complementaryExample = null;
    let totalWeight = 0, momentX = 0, momentY = 0;
    for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        free = splitFreeRectangles(free, p);
        const weight = p.stackItems.reduce((sum, item) => sum + item.weight, 0);
        totalWeight += weight;
        momentX += weight * (p.x + p.l / 2);
        momentY += weight * (p.y + p.w / 2);
        for (let j = 0; j < i; j++) {
            const q = placements[j], contact = sharedEdgeLength(p, q);
            if (contact <= 1e-7) continue;
            if (Math.abs(p.x + p.l - q.x) < 1e-7 || Math.abs(q.x + q.l - p.x) < 1e-7) {
                endContact += contact;
            } else {
                sideContact += contact;
                if (Math.abs(p.x - q.x) > 1e-7 || Math.abs(p.x + p.l - q.x - q.l) > 1e-7) staggerPairs++;
                if (p.orientation !== q.orientation && Math.abs(p.w - q.w) > 1e-7) {
                    complementaryPairs++;
                    complementaryExample ||= { first: i, second: j, firstWidth: p.w, secondWidth: q.w, overlap: contact };
                }
            }
        }
    }
    const area = placements.reduce((sum, p) => sum + p.l * p.w, 0);
    const maxEnd = Math.max(0, ...placements.map(p => p.x + p.l));
    const yEdges = [...new Set([0, container.width, ...placements.flatMap(p => [p.y, p.y + p.w])])].sort((a,b) => a-b);
    let rearArea = 0;
    for (let i = 1; i < yEdges.length; i++) {
        const end = placements.filter(p => p.y < yEdges[i] - 1e-7 && p.y + p.w > yEdges[i-1] + 1e-7)
            .reduce((max, p) => Math.max(max, p.x + p.l), 0);
        rearArea += (container.length - end) * (yEdges[i] - yEdges[i-1]);
    }
    const largestEmpty = free.reduce((best, r) => r.l * r.w > best.l * best.w ? r : best,
        { x: 0, y: 0, l: 0, w: 0 });
    const centerX = totalWeight ? momentX / totalWeight : 0;
    const centerY = totalWeight ? momentY / totalWeight : 0;
    // A straight pull toward +X is checked in this order. Fork access/turning are unknown.
    const unloadOrder = placements.map((p, index) => ({ p, index }))
        .sort((a,b) => b.p.x + b.p.l - a.p.x - a.p.l || a.p.y - b.p.y).map(item => item.index);
    const remaining = new Set(unloadOrder);
    const straightExit = unloadOrder.every(index => {
        remaining.delete(index);
        const p = placements[index];
        return ![...remaining].some(other => {
            const q = placements[other];
            return q.x >= p.x + p.l - 1e-7 && q.y < p.y + p.w - 1e-7 && q.y + q.w > p.y + 1e-7;
        });
    });
    return { ...structure, floorFill: area / (container.length * container.width) * 100,
        lengthCoverage: maxEnd / container.length * 100, tailDepth: container.length - maxEnd,
        rearArea, largestEmpty, centerX, centerY, endContact, sideContact, staggerPairs,
        complementaryPairs, complementaryExample, unloadOrder, straightExit,
        orientations: [...new Set(placements.map(p => p.orientation))],
    };
}

function interlockScore(placements, analysis, container) {
    const area = container.length * container.width;
    const empty = analysis.largestEmpty.l * analysis.largestEmpty.w;
    const imbalance = Math.abs(analysis.centerY / container.width - 0.5)
        + Math.abs(analysis.centerX / container.length - 0.5);
    return [placements.length, analysis.largestConnected / placements.length,
        -(2 * analysis.rearArea / area + 2 * empty / area + imbalance),
        analysis.staggerPairs, analysis.endContact + analysis.sideContact];
}

function growInterlock(blocks, container, preferred, pace, side) {
    const placed = [];
    const totalArea = blocks.reduce((sum, b) => sum + b.l * b.w, 0);
    let usedArea = 0, maxEnd = 0;
    for (const block of blocks) {
        let best = null;
        const target = Math.min(container.length,
            container.length * (usedArea + block.l * block.w) / totalArea * pace);
        for (const orientation of ['H', 'V']) {
            const item = block.stackItems[0];
            const l = orientation === 'H' ? item.l : item.w;
            const w = orientation === 'H' ? item.w : item.l;
            if (l > container.length || w > container.width) continue;
            const anchors = placed.length ? [] : [[0, side ? container.width - w : 0]];
            // Bounded frontier keeps large manifests responsive.
            for (const q of placed.slice(-12)) {
                for (const x of [q.x, q.x + q.l - l, q.x + q.l / 2, q.x - l / 2]) {
                    anchors.push([x, q.y + q.w], [x, q.y - w]);
                }
                for (const y of [q.y, q.y + q.w - w, 0, container.width - w]) {
                    anchors.push([q.x + q.l, y]);
                }
            }
            const seen = new Set();
            for (let [x,y] of anchors) {
                x = Math.max(0, Math.min(container.length - l, x));
                y = Math.max(0, Math.min(container.width - w, y));
                const key = x + '|' + y;
                if (seen.has(key)) continue;
                seen.add(key);
                const p = { ...block, x, y, l, w, orientation };
                if (placed.some(q => rectanglesOverlap(p,q))) continue;
                const contact = placed.reduce((sum,q) => sum + sharedEdgeLength(p,q), 0);
                if (placed.length && contact <= 1e-7) continue;
                const sideNeighbors = placed.filter(q => sharedEdgeLength(p,q) > 1e-7
                    && (Math.abs(p.y + p.w - q.y) < 1e-7 || Math.abs(q.y + q.w - p.y) < 1e-7));
                const stagger = sideNeighbors.some(q => Math.abs(p.x-q.x)>1e-7);
                const score = [Math.abs(Math.max(maxEnd, x+l)-target) / container.length
                    + 0.12 * Math.abs((y+w/2)/container.width - 0.5)
                    - 0.1 * contact / (l+w) - (stagger ? 0.035 : 0),
                    orientation === preferred ? 0 : 1, x, y];
                if (!best || compareScores(score,best.score)<0) best = { p, score };
            }
        }
        if (!best) return null; // Never drop cargo to improve a geometry score.
        placed.push(best.p);
        usedArea += best.p.l * best.p.w;
        maxEnd = Math.max(maxEnd, best.p.x + best.p.l);
    }
    return placed;
}

function rearrangeInterlocked(original, container) {
    const baseline = analyzeInterlock(original, container);
    let best = original, analysis = baseline;
    let score = interlockScore(best, analysis, container);
    const consider = candidate => {
        if (!candidate) return;
        const report = analyzeInterlock(candidate, container);
        if (!report.straightExit) return;
        const next = interlockScore(candidate, report, container);
        if (compareScores(next,score)>0) { best = candidate; analysis = report; score = next; }
    };
    const cargo = original.flatMap(p => p.stackItems);
    if (cargo.length > 200) return { placements: original, analysis: { ...baseline,
        baselineTailDepth: baseline.tailDepth, baselineFloorFill: baseline.floorFill,
        baselineRearArea: baseline.rearArea, cargoCount: cargo.length, boundedSearch: true, searchSkipped: true } };
    const groups = new Map();
    for (const item of cargo) {
        if (!groups.has(item.specIndex)) groups.set(item.specIndex, { length: item.l, width: item.w,
            height: item.height, weight: item.weight, quantity: 0, originalIndex: item.specIndex });
        groups.get(item.specIndex).quantity++;
    }
    const specs = [...groups.values()];
    let floorFirst = original;
    if (cargo.length <= 200) {
        const packed = packMixedPallets(specs, container,
            { containerWeightLimit: cargo.reduce((sum,p)=>sum+p.weight,0) + 1e-6 }, 'auto', true);
        if (packed && packed.loaded.length === cargo.length) {
            floorFirst = packed.placements.map(p => ({ ...p, specIndex: specs[p.specIndex].originalIndex,
                stackItems: p.stackItems.map(item=>({ ...item, specIndex: specs[item.specIndex].originalIndex })) }));
            consider(floorFirst);
        }
    }
    const flat = cargo.map(item => ({ x: 0, y: 0, l: item.l, w: item.w, orientation: 'H',
        specIndex: item.specIndex, height: item.height, stackCount: 1, stackItems: [item] }));
    const sets = [floorFirst];
    if (floorFirst.some(p=>p.stackCount>1) && flat.length <= 200
        && flat.reduce((sum,p)=>sum+p.l*p.w,0) <= container.length*container.width + 1e-7) sets.push(flat);
    for (const blocks of sets) {
        if (blocks.length > 200) continue;
        const orders = blocks.length > 48 ? [blocks] : [blocks, [...blocks].sort((a,b)=>b.l*b.w-a.l*a.w)];
        for (const order of orders) for (const preferred of ['H','V']) {
            for (const pace of (blocks.length > 48 ? [1] : [0.85,1,1.15])) for (const side of (blocks.length > 48 ? [0] : [0,1])) {
                consider(growInterlock(order,container,preferred,pace,side));
            }
        }
    }
    return { placements: best, analysis: { ...analysis, baselineTailDepth: baseline.tailDepth,
        baselineFloorFill: baseline.floorFill, baselineRearArea: baseline.rearArea,
        cargoCount: cargo.length, boundedSearch: true } };
}

function validateLoadedPallet(spec) {
    const errors = [];
    for (const [property, field] of [['length', 'pallet_length'], ['width', 'pallet_width'],
        ['height', 'loaded_height'], ['weight', 'loaded_weight']]) {
        if (!Number.isFinite(spec[property]) || spec[property] <= 0) errors.push({ key: 'invalid_number', field });
    }
    if (!errors.length && !Number.isFinite(spec.length * spec.width * spec.height)) errors.push({ key: 'numeric_range' });
    return errors;
}

function buildSuggestions(input, boxParams, layerInfo, layouts, current) {
    const suggestions = [];
    const selected = layouts[input.layoutMode === 'auto' ? 'mixed' : input.layoutMode];
    const currentPieces = current ? current.boxes * input.box.piecesPerBox : 0;
    if (input.layoutMode === 'H' || input.layoutMode === 'V') {
        const mixed = optimizeUniformPallets(input, boxParams, layerInfo, layouts.mixed);
        if (mixed && mixed.boxes * input.box.piecesPerBox > currentPieces) {
            suggestions.push({ key: 'suggest_layout', params: { area: round4(mixed.boxes * boxParams.boxArea) } });
        }
    }
    const maxPieces = Math.min(fitCount(input.limits.boxWeightLimit, boxParams.pieceWeight),
        fitCount(input.container.height - input.pallet.height - input.box.packingAllowance,
            boxParams.totalThickness));
    let best = null;
    const searchLimit = Math.min(maxPieces, 1000);
    for (let pieces = 1; pieces <= searchLimit; pieces++) {
        if (pieces === input.box.piecesPerBox) continue;
        const candidateInput = { ...input, box: { ...input.box, piecesPerBox: pieces } };
        const candidateBox = calcBoxParams(input.floor, candidateInput.box);
        const candidate = optimizeUniformPallets(candidateInput, candidateBox, layerInfo, selected);
        if (!candidate) continue;
        const totalPieces = candidate.boxes * pieces;
        if (totalPieces > currentPieces && (!best || totalPieces > best.totalPieces
            || (totalPieces === best.totalPieces && Math.abs(pieces - input.box.piecesPerBox)
                < Math.abs(best.pieces - input.box.piecesPerBox)))) {
            best = { pieces, totalPieces, layers: candidate.layers, pallets: candidate.palletCount };
        }
    }
    if (best) suggestions.push({ key: 'suggest_pieces', params: { ...best,
        area: round4(best.totalPieces * boxParams.pieceArea) } });
    if (maxPieces > searchLimit) suggestions.push({ key: 'suggest_search_limit', params: { max: searchLimit } });
    return suggestions;
}
