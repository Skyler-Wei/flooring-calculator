/**
 * Source: 优胜美托盘清单.xlsx / 托盘信息表, rows 2–100 (2026-11-18).
 * Preserve customer IDs, missing floor dimensions and slash-separated variants.
 * No packaging quantities, weights or structural approvals are inferred.
 * Columns: sourceRow, palletCode, palletLength, palletWidths, customers, floorL, floorW.
 */
const PALLET_SOURCE_ROWS = [
    [2,"1#",1240,985,"100",1219,178],
    [3,"1#",1240,985,"100",1219,229],
    [4,"1#",1240,985,"088",1210,176.6],
    [5,"1#",1240,985,"088",1219.2,184.1],
    [6,"1#",1240,985,"088",1220,180],
    [7,"1#",1240,985,"088",1227,187],
    [8,"1#",1240,985,"001、017",null,null],
    [9,"1-2#",1240,"985","030、035、058",null,null],
    [10,"1-3#",1240,"980","047",null,null],
    [11,"1-4#",1240,"1010","030",null,null],
    [12,"1-5#",1240,"985","058",1220,180],
    [13,"1-5#",1240,"985","103",1228,188],
    [14,"1-5#",1240,"985","108",1220,180],
    [15,"1-5#",1240,"985","035",null,null],
    [16,"1-6#",1280,"965","030",null,null],
    [17,"1-7#",1240,"800",null,null,null],
    [18,"3#",1010,"950","009",935,150],
    [19,"5#",1560,"990","044",1524,228],
    [20,"5#",1560,"990","058",1524,235],
    [21,"5#",1560,"990","058",1524,228],
    [22,"5#",1560,"990","061",1524,180],
    [23,"5#",1560,"990","061",1524,228],
    [24,"5#",1560,"990","100",1530,183],
    [25,"5#",1560,"990","100",1530,228],
    [26,"5#",1560,"990","100",1524,182],
    [27,"5#",1560,"990","103",1524,235],
    [28,"5-1#",1560,"990","052",null,null],
    [29,"6#",950,"950","088",914.4,457.2],
    [30,"6#",950,"950","017、020、001",null,null],
    [31,"7#",2460,"1240","020",null,null],
    [32,"7-1#",2460,"1240","027",null,null],
    [33,"8#",1850,"990","058",1828,228],
    [34,"8#",1850,"990","100",1830,230],
    [35,"8#",1850,"990","100",1830,183],
    [36,"8#",1850,"990","088",null,null],
    [37,"10#",1100,"640","009",625,125],
    [38,"11#",980,"950","035",null,null],
    [39,"12#",1240,"985/1000/965","100",1219,229],
    [40,"12#",1240,"985/1000/965","029、010",null,null],
    [41,"13#",1560,"985","081",1524,228],
    [42,"13#",1560,"985","088",1500,228],
    [43,"13#",1560,"985","001、017、029、030",null,null],
    [44,"15#",1270,"1240","020",null,null],
    [45,"17#",1850,"1250","020",null,null],
    [46,"18#",1280,"930","035",null,null],
    [47,"19#",1260,"985","030",null,null],
    [48,"20#",1100,"640","044",625,125],
    [49,"20#",1100,"640","058",625,125],
    [50,"20#",1100,"640","035",null,null],
    [51,"21#",1240,"1000","001",null,null],
    [52,"22#",1270,"1260",null,null,null],
    [53,"23#",1260,"980",null,null,null],
    [54,"24#",1240,"985/965","100",1227,187],
    [55,"24#",1240,"985/965","088",1220,180],
    [56,"25#",1240,"1000","088",1220,150],
    [57,"26#",1260,"960","088",609.6,304.8],
    [58,"27#",1140,"765","088",730,146],
    [59,"27-1#",1140,"785","100",750,150],
    [60,"27-1#",1140,"785","Y088",null,null],
    [61,"28#",1850,"990","035",null,null],
    [62,"29#",1630,"875","088",635,127],
    [63,"30#",1010,"825/800","058",660,132],
    [64,"31#",1260,"630","058",609.6,609.6],
    [65,"32#",1240,"985","088",1210,176.6],
    [66,"32#",1240,"985","088",1219.2,184.1],
    [67,"33#",1240,"960","088",600,300],
    [68,"34#",1240,"930","Y088",null,null],
    [69,"35#",1010,"700",null,null,null],
    [70,"36#",1240,"920","Y035",null,null],
    [71,"37#",1850,"990","Y035",null,null],
    [72,"38#",1850,"990","100-1",1830,230],
    [73,"38#",1850,"990","100-1",1830,183],
    [74,"39#",1240,"800","058",1220,180],
    [75,"39#",1240,"800","058",1228,188],
    [76,"40#",1285,"790","058",625,125],
    [77,"41#",1355,"820","Y058",null,null],
    [78,"42#",1010,"815","Y088、066",null,null],
    [79,"43#",1540,"985","Y088",null,null],
    [80,"44#",1020,"785","Y066",null,null],
    [81,"45#",1560,"990","100-1",1524,182],
    [82,"46#",1140,"785","100-1",750,150],
    [83,"47#",1285,"825",null,null,null],
    [84,"JT-1",1240,"800",null,null,null],
    [85,"JT-2",1240,"800",null,null,null],
    [86,"JT-3",1240,"740",null,null,null],
    [87,"JT-4",1260,"720",null,null,null],
    [88,"JT-5",1250,"830",null,null,null],
    [89,"JT-6",1260,"960",null,null,null],
    [90,"JT-7",1250,"930",null,null,null],
    [91,"JT-8",1240,"980",null,null,null],
    [92,"JT-9",990,"930",null,null,null],
    [93,"JT-10",1240,"980",null,null,null],
    [94,"JT-11",1540,"1000",null,null,null],
    [95,"JT-12",1240,"800",null,null,null],
    [96,"JT-13",1230,"960",null,null,null],
    [97,"JT-14",1240,"800",null,null,null],
    [98,"JT-15",1230,"930",null,null,null],
    [99,"JT-16",1240,"740",null,null,null],
    [100,"JT-17",1240,"800",null,null,null]
];

const PALLET_SIZE_DATA = PALLET_SOURCE_ROWS.flatMap(([sourceRow, palletCode, length, widths,
    customers, floorLength, floorWidth]) => {
    const variants = String(widths).split('/').map(Number);
    const customerIds = customers ? customers.split(/[、,，/]/).map(id => id.trim()).filter(Boolean) : [];
    return variants.map(palletWidth => ({
        id: 'ysm-20261118-' + sourceRow + '-' + palletWidth,
        sourceRow, sourceSheet: '托盘信息表', sourceFile: '优胜美托盘清单.xlsx',
        customerId: customerIds.join('、'), customerIds, palletCode,
        palletLength: Number(length), palletWidth,
        floorLength, floorWidth, hasFloor: floorLength > 0 && floorWidth > 0,
        widthVariant: variants.length > 1,
    }));
});

function palletValueEquals(first, second) {
    return Number.isFinite(first) && Number.isFinite(second) && Math.abs(first - second) < 1e-7;
}

// Exact means dimensions within 1 mm, not approval of a packaging specification.
function palletFloorMatch(entry, floor) {
    if (!entry.hasFloor) return { matchType: 'geometry', distance: Infinity };
    const [l, w] = [floor.length, floor.width].sort((a, b) => b - a);
    const [el, ew] = [entry.floorLength, entry.floorWidth].sort((a, b) => b - a);
    const dl = Math.abs(l - el), dw = Math.abs(w - ew);
    const distance = 0.6 * dl / el + 0.4 * dw / ew;
    const exact = dl <= 1 + 1e-7 && dw <= 1 + 1e-7;
    const similar = dl <= Math.max(30, l * 0.02) && dw <= Math.max(15, w * 0.08);
    return { matchType: exact ? 'exact' : similar ? 'similar' : 'geometry', distance };
}

const palletLayerCache = new Map();
function palletLayerFit(entry, box, mode) {
    const key = [entry.palletLength, entry.palletWidth, box.length, box.width, mode].join(':');
    if (palletLayerCache.has(key)) return palletLayerCache.get(key);
    // Bound work for partially typed / tiny inputs.
    const areaRatio = entry.palletLength * entry.palletWidth / (box.length * box.width);
    if (!Number.isFinite(areaRatio) || areaRatio > 200
        || Math.max(entry.palletLength, entry.palletWidth) / Math.min(box.length, box.width) > 200) return null;
    const layer = createBoxLayerInfo({ pallet: { length: entry.palletLength, width: entry.palletWidth },
        box, boxLayoutMode: mode });
    const counts = layer.variants.map(variant => variant.count);
    const minimumCount = Math.min(...counts);
    const count = counts.reduce((sum, n) => sum + n, 0) / counts.length;
    const fit = minimumCount ? {
        count, counts, cross: layer.cross === true,
        utilization: count * box.length * box.width / (entry.palletLength * entry.palletWidth),
        orientation: new Set(layer.placements.map(p => p.orientation)).size > 1 ? 'mixed'
            : layer.placements[0].orientation,
    } : null;
    if (palletLayerCache.size >= 256) palletLayerCache.clear();
    palletLayerCache.set(key, fit);
    return fit;
}

/**
 * Rank feasible existing sizes. Historical tier precedes geometric utilization.
 * Within a tier: explicit customer, similarity, utilization, distinct historical
 * floor coverage, smaller area, stable source order. Different pallet IDs survive.
 * Repeated customer/code/size records use the best matching row for display.
 */
function findCustomerPallets(floor, piecesPerBox, options = {}) {
    if (![floor.length, floor.width].every(n => Number.isFinite(n) && n > 0)) return [];
    const box = options.box || calcBoxDimensions(floor, piecesPerBox);
    const envelope = floorPackingEnvelope(floor);
    if (![box.length, box.width].every(n => Number.isFinite(n) && n > 0)
        || box.length < envelope.length || box.width < envelope.width) return [];
    const mode = ['auto', 'mixed', 'cross', 'H', 'V'].includes(options.boxLayoutMode) ? options.boxLayoutMode : 'auto';
    const tier = { exact: 0, similar: 1, geometry: 2 };
    const evidence = new Map();
    for (const entry of PALLET_SIZE_DATA) {
        const size = entry.palletLength + 'x' + entry.palletWidth;
        if (!evidence.has(size)) evidence.set(size, new Set());
        if (entry.hasFloor) evidence.get(size).add(entry.floorLength + 'x' + entry.floorWidth);
    }
    const candidates = PALLET_SIZE_DATA.flatMap(entry => {
        const fit = palletLayerFit(entry, box, mode);
        if (!fit) return [];
        const match = palletFloorMatch(entry, floor);
        return [{ ...entry, ...match, fit, exact: match.matchType === 'exact',
            customerMatch: !!options.customerId && entry.customerIds.includes(options.customerId),
            sizeKey: entry.palletLength + 'x' + entry.palletWidth,
        }];
    });
    const compare = (a, b) => tier[a.matchType] - tier[b.matchType]
        || Number(b.customerMatch) - Number(a.customerMatch)
        || (a.matchType !== 'geometry' ? a.distance - b.distance : 0)
        || b.fit.utilization - a.fit.utilization
        || evidence.get(b.sizeKey).size - evidence.get(a.sizeKey).size
        || a.palletLength * a.palletWidth - b.palletLength * b.palletWidth
        || a.sourceRow - b.sourceRow || a.palletWidth - b.palletWidth;
    candidates.sort(compare);
    const unique = new Map();
    for (const entry of candidates) {
        const key = [entry.customerId, entry.palletCode, entry.sizeKey].join('|');
        if (!unique.has(key)) unique.set(key, entry);
    }
    const groups = new Map();
    for (const entry of unique.values()) {
        if (!groups.has(entry.sizeKey)) groups.set(entry.sizeKey, []);
        groups.get(entry.sizeKey).push(entry);
    }
    return [...groups.values()].flatMap((entries, sizeRank) => entries.map(entry => ({ ...entry, sizeRank })));
}

function findCommonPalletSize(floor, piecesPerBox, options) {
    const entry = findCustomerPallets(floor, piecesPerBox, options)[0];
    return entry ? { entry, exact: entry.exact, rotated: false } : null;
}
