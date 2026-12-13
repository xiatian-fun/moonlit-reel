// The lake's twelve residents. rarity 0 common .. 4 legendary.
// fight = how hard it pulls in the reel game, value = coins at 1.0 kg.
export const SPECIES = [
  { id:'minnow',   name:'Puddle Minnow',    rarity:0, kg:[0.05,0.3],  value:6,   fight:0.25, body:'#9fd8e8', fin:'#5aa7c4', belly:'#e8fbff', depth:[0.15,0.45], when:'any' },
  { id:'perch',    name:'Striped Perch',    rarity:0, kg:[0.3,1.2],   value:14,  fight:0.4,  body:'#7fc46a', fin:'#3e7d46', belly:'#eef7c8', depth:[0.25,0.6],  when:'day' },
  { id:'carp',     name:'Honey Carp',       rarity:1, kg:[0.8,3.5],   value:22,  fight:0.55, body:'#e8a94e', fin:'#b96f26', belly:'#ffe9bd', depth:[0.45,0.85], when:'any' },
  { id:'trout',    name:'Rainbow Trout',    rarity:1, kg:[0.5,2.4],   value:34,  fight:0.65, body:'#8fb6d9', fin:'#e58bb1', belly:'#ffe3ee', depth:[0.2,0.55],  when:'rain' },
  { id:'catfish',  name:'Whisker Catfish',  rarity:1, kg:[1.5,6],     value:30,  fight:0.7,  body:'#6b7fa3', fin:'#43536e', belly:'#c9d4e8', depth:[0.7,0.95],  when:'night' },
  { id:'pike',     name:'Glass Pike',       rarity:2, kg:[1.2,5],     value:55,  fight:0.85, body:'#57b8a2', fin:'#256f5f', belly:'#d9fff2', depth:[0.3,0.7],  when:'day' },
  { id:'koi',      name:'Lantern Koi',      rarity:2, kg:[0.9,3.2],   value:80,  fight:0.6,  body:'#f6f0e6', fin:'#e2543e', belly:'#ffffff', depth:[0.25,0.6],  when:'dusk' },
  { id:'eel',      name:'Storm Eel',        rarity:2, kg:[0.7,2.8],   value:72,  fight:0.95, body:'#4a4e8f', fin:'#8f7fe8', belly:'#b9b3ff', depth:[0.6,0.95],  when:'rain' },
  { id:'sturgeon', name:'Old Sturgeon',     rarity:3, kg:[6,18],      value:140, fight:1.1,  body:'#7a8b99', fin:'#46545f', belly:'#e3ebf0', depth:[0.75,0.98], when:'any' },
  { id:'moonfish', name:'Moonfish',         rarity:3, kg:[0.4,1.4],   value:190, fight:0.8,  body:'#dfe9ff', fin:'#93a7e8', belly:'#ffffff', depth:[0.15,0.5],  when:'night' },
  { id:'ember',    name:'Ember Salmon',     rarity:3, kg:[2,7],       value:210, fight:1.2,  body:'#e86a4e', fin:'#8f2f1d', belly:'#ffd9b0', depth:[0.35,0.75], when:'dusk' },
  { id:'levi',     name:'The Pale Leviathan', rarity:4, kg:[18,42],   value:900, fight:1.6,  body:'#eef6f2', fin:'#7fb8a8', belly:'#ffffff', depth:[0.8,1.0],   when:'night' },
];
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
export const RARITY_COLOR = ['#b8c7d9', '#7fe0a8', '#6ec3ff', '#d99aff', '#ffd76a'];

// Pick a species for a bite: weights fall with rarity, boosted by matching
// time/weather, cast distance (far = deeper water) and lure level.
export function pickSpecies(rng, ctx) {
  const pool = SPECIES.map((s) => {
    let w = [100, 55, 24, 8, 1.1][s.rarity];
    if (s.when === ctx.phase) w *= 3.2;
    if (s.when === 'rain' && ctx.weather === 'rain') w *= 3.5;
    if (s.when !== 'any' && s.when !== ctx.phase && !(s.when === 'rain' && ctx.weather === 'rain')) w *= 0.25;
    const midDepth = (s.depth[0] + s.depth[1]) / 2;
    w *= 0.35 + 1.3 * Math.max(0, 1 - Math.abs(midDepth - ctx.distance));
    if (s.rarity >= 2) w *= 1 + ctx.lure * 0.45;
    return { s, w };
  });
  let total = pool.reduce((a, p) => a + p.w, 0);
  let roll = rng() * total;
  for (const p of pool) { roll -= p.w; if (roll <= 0) return p.s; }
  return pool[0].s;
}

export function rollWeight(rng, species) {
  const [lo, hi] = species.kg;
  const t = Math.pow(rng(), 1.6); // most fish are modest, a few are trophies
  return lo + (hi - lo) * t;
}
