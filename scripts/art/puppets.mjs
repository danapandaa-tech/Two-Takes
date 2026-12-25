// Four original characters, drawn in code for Two Takes. They depict nobody real.
// puppet(id, pose) returns a 1280x720 SVG. The face sits in the middle 640px so both
// split-screen crops work.
const lerp = (a, b, t) => a + (b - a) * t;

const SHELF = (() => {
  const colours = ["#7A2E1D", "#2F4858", "#B98B3E", "#40543A", "#8C5A3C", "#5A2A3A", "#C9B48A"];
  let out = '<rect width="1280" height="720" fill="#3B2418"/>';
  let n = 7;
  const rnd = () => ((n = (n * 73 + 41) % 997) / 997);
  for (const y of [-40, 170, 380, 590]) {
    let x = -10;
    while (x < 1290) {
      const w = 22 + rnd() * 34, h = 128 + rnd() * 50;
      out += `<rect x="${x.toFixed(0)}" y="${(y + 186 - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${colours[Math.floor(rnd() * 7)]}"/>`;
      if (w > 34) out += `<rect x="${(x + 5).toFixed(0)}" y="${(y + 206 - h).toFixed(0)}" width="${(w - 10).toFixed(0)}" height="6" fill="#E9D5A3" opacity=".55"/>`;
      x += w + 3;
    }
    out += `<rect y="${y + 186}" width="1280" height="20" fill="#5D3A25"/><rect y="${y + 202}" width="1280" height="6" fill="#24140C"/>`;
  }
  return `${out}<rect width="1280" height="720" fill="#2A150C" opacity=".38"/>`;
})();

const CITY = (() => {
  let n = 11;
  const rnd = () => ((n = (n * 61 + 17) % 991) / 991);
  let out = '<rect width="1280" height="720" fill="#2C1A47"/><circle cx="1010" cy="150" r="74" fill="#F5D98B"/><circle cx="984" cy="134" r="66" fill="#2C1A47"/>';
  for (const [base, fill] of [[330, "#3E2763"], [440, "#1C1030"]]) {
    for (let x = -20; x < 1300; ) {
      const w = 70 + rnd() * 90, y = base - rnd() * 150;
      out += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="720" fill="${fill}"/>`;
      if (base > 400)
        for (let wy = y + 22; wy < 700; wy += 36)
          for (let wx = x + 14; wx < x + w - 20; wx += 28)
            if (rnd() > 0.62) out += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="12" height="17" fill="#F5C15C" opacity="${(0.45 + rnd() * 0.5).toFixed(2)}"/>`;
      x += w + 6;
    }
  }
  return `${out}<g fill="#120A1F"><rect x="196" width="20" height="720"/><rect x="1064" width="20" height="720"/><rect y="0" width="1280" height="26"/></g>`;
})();

const PEGBOARD = (() => {
  let dots = "";
  for (let y = 26; y < 720; y += 46) for (let x = 24; x < 1280; x += 46) dots += `<circle cx="${x}" cy="${y}" r="4"/>`;
  return `<rect width="1280" height="720" fill="#1F7A6D"/><g fill="#12564C">${dots}</g>
  <g stroke-linecap="round" fill="none">
    <path d="M150 90v190" stroke="#F2C14E" stroke-width="26"/><path d="M96 92h108" stroke="#D7DEE0" stroke-width="44" stroke-linecap="butt"/>
    <path d="M330 80v150" stroke="#D7DEE0" stroke-width="12"/><path d="M330 230v90" stroke="#E4572E" stroke-width="32"/>
    <circle cx="1130" cy="170" r="70" stroke="#F2C14E" stroke-width="22"/>
    <path d="M960 90l0 190" stroke="#D7DEE0" stroke-width="22"/><path d="M930 72a34 34 0 1 0 60 0" stroke="#D7DEE0" stroke-width="20"/>
    <path d="M110 420h130" stroke="#E4572E" stroke-width="30"/><path d="M240 420h110" stroke="#D7DEE0" stroke-width="12"/>
  </g>`;
})();

const STUDIO = `<rect width="1280" height="720" fill="#152A5C"/>
  <g fill="#1D3A7A">${Array.from({ length: 14 }, (_, i) => `<path d="M${i * 100 - 40} 0h50l-50 720h-50z"/>`).join("")}</g>
  <rect x="902" y="70" width="250" height="92" rx="14" fill="#0C1838"/><rect x="914" y="82" width="226" height="68" rx="8" fill="#F0433A"/>
  <text x="1027" y="131" font-family="Liberation Sans, Arial, sans-serif" font-weight="700" font-size="42" fill="#FFF3DC" text-anchor="middle" letter-spacing="3">ON AIR</text>
  <g fill="#F2B632" opacity=".95"><circle cx="150" cy="150" r="82"/></g><circle cx="150" cy="150" r="30" fill="#152A5C"/><circle cx="150" cy="150" r="58" fill="none" stroke="#C98B12" stroke-width="5"/>`;

const CAST = {
  juno: {
    set: STUDIO, skin: "#8A5132", shade: "#6B3A22", lip: "#B23A48", brow: "#1B1014", iris: "#2A1710",
    body: `<path d="M352 720c8-122 84-176 190-196h196c106 20 182 74 190 196z" fill="#F2B632"/><path d="M540 522c20 66 180 66 200 0l30 10c-20 104-240 104-260 0z" fill="#D98E14"/>
      <path d="M430 720c4-50 10-84 26-116M850 720c-4-50-10-84-26-116" stroke="#C97F0E" stroke-width="7" fill="none"/>`,
    back: `<path d="M640 62c-176 0-244 118-236 262 6 104 40 176 92 206h288c52-30 86-102 92-206 8-144-60-262-236-262z" fill="#1B1014"/>
      ${[[430,170,66],[404,268,62],[414,370,58],[850,170,66],[876,268,62],[866,370,58],[520,96,66],[640,74,72],[760,96,66],[446,452,50],[834,452,50]].map(([x,y,r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1B1014"/>`).join("")}`,
    front: `<path d="M498 262c8-74 62-118 142-118s134 44 142 118c-42-44-88-62-142-62s-100 18-142 62z" fill="#1B1014"/>
      <path d="M452 300c0-150 74-236 188-236s188 86 188 236" fill="none" stroke="#F0433A" stroke-width="24"/>
      <rect x="430" y="270" width="54" height="112" rx="26" fill="#F0433A"/><rect x="796" y="270" width="54" height="112" rx="26" fill="#F0433A"/><rect x="442" y="286" width="16" height="80" rx="8" fill="#B62A23"/><rect x="822" y="286" width="16" height="80" rx="8" fill="#B62A23"/>`,
    extra: `<g><path d="M930 720l-66-150" stroke="#0C1838" stroke-width="20"/><rect x="808" y="506" width="78" height="112" rx="39" fill="#C9D2E6" transform="rotate(-24 847 562)"/><path d="M812 556l70-31M822 580l70-31" stroke="#7F8CAB" stroke-width="6"/></g>`,
    jaw: 0,
  },
  rafferty: {
    set: SHELF, skin: "#EDB996", shade: "#CF8F6B", lip: "#B4604F", brow: "#D9D4CC", iris: "#3E6A74",
    body: `<path d="M326 720c6-130 92-180 208-206h212c116 26 202 76 208 206z" fill="#7E6A43"/>
      <clipPath id="tw"><path d="M326 720c6-130 92-180 208-206h212c116 26 202 76 208 206z"/></clipPath><g clip-path="url(#tw)"><g stroke="#5F4E2E" stroke-width="5" opacity=".8">${Array.from({ length: 16 }, (_, i) => `<path d="M${340 + i * 40} 720l34-190"/>`).join("")}</g><g stroke="#A58B58" stroke-width="4" opacity=".6"><path d="M300 640h680M300 590h680M300 690h680"/></g></g>
      <path d="M560 512l80 92 80-92 0 208h-160z" fill="#F4EBDA"/><path d="M534 512l66 208h-84l-52-150z" fill="#6A5836"/><path d="M746 512l-66 208h84l52-150z" fill="#6A5836"/>
      <path d="M640 590l-62-34v68zM640 590l62-34v68z" fill="#8E2F2B"/><circle cx="640" cy="590" r="15" fill="#6E211E"/>`,
    back: `<path d="M462 300c-34-20-44-74-22-116 10 6 16 10 18 16 0-40 26-76 64-92l236 0c38 16 64 52 64 92 2-6 8-10 18-16 22 42 12 96-22 116z" fill="#E4DFD6"/>`,
    front: `<path d="M498 236c-6-66 34-116 90-128-14 16-18 26-16 40 40-46 122-58 172-18 32 26 44 62 38 106-14-34-34-56-62-64-60 20-150 18-186-2-20 14-32 34-36 66z" fill="#F1EDE5"/>
      <g fill="none" stroke="#2C1A12" stroke-width="9"><circle cx="566" cy="312" r="47"/><circle cx="714" cy="312" r="47"/><path d="M613 306c16-12 38-12 54 0M519 302l-36-10M761 302l36-10"/></g>`,
    extra: "", jaw: 6, beard: "#F1EDE5",
  },
  bex: {
    set: PEGBOARD, skin: "#F6CBA6", shade: "#DD9E78", lip: "#CC5A50", brow: "#9A3412", iris: "#3F7D3A",
    body: `<path d="M348 720c8-124 86-176 192-198h200c106 22 184 74 192 198z" fill="#F7F1E3"/><clipPath id="bx"><path d="M348 720c8-124 86-176 192-198h200c106 22 184 74 192 198z"/></clipPath><g fill="#E4572E" clip-path="url(#bx)">${[0,1,2,3].map((i) => `<rect x="330" y="${560 + i * 44}" width="620" height="16"/>`).join("")}</g>
      <path d="M470 720l22-176 52-14 14 100h164l14-100 52 14 22 176z" fill="#2F4F8F"/><path d="M558 630h164v90h-164z" fill="#294680"/><circle cx="520" cy="596" r="13" fill="#F2C14E"/><circle cx="760" cy="596" r="13" fill="#F2C14E"/>`,
    back: `<circle cx="640" cy="76" r="66" fill="#C2481B"/><path d="M640 92c-122 0-186 84-180 204 2 48 12 88 26 116h308c14-28 24-68 26-116 6-120-58-204-180-204z" fill="#C2481B"/>`,
    front: `<path d="M494 288c-10-96 48-160 146-160s156 64 146 160c-16-52-44-84-84-98-48 40-134 58-190 48-10 12-16 28-18 50z" fill="#D9591F"/>
      <path d="M470 196c36-68 96-104 170-104s134 36 170 104l-16 30c-40-52-92-78-154-78s-114 26-154 78z" fill="#F2C14E"/><g fill="#FFF7DD">${[[520,168],[578,136],[640,124],[702,136],[760,168]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="9"/>`).join("")}</g>
      <g fill="#D88B63" opacity=".8">${[[536,364],[554,376],[572,364],[708,364],[726,376],[744,364]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="4.5"/>`).join("")}</g>`,
    extra: `<g transform="rotate(20 812 236)"><rect x="786" y="196" width="104" height="13" rx="3" fill="#F2C14E"/><path d="M890 196l20 6.500-20 6.500z" fill="#3A2A1A"/></g>`,
    jaw: -4,
  },
  malachi: {
    set: CITY, skin: "#5B3524", shade: "#432417", lip: "#8F4A43", brow: "#120A0C", iris: "#1A0E0A",
    body: `<path d="M318 720c6-132 94-184 212-208h220c118 24 206 76 212 208z" fill="#C6283A"/><path d="M556 508l84 110 84-110 24 212h-216z" fill="#14101C"/><path d="M532 510l76 210h-96l-46-150z" fill="#9C1B2B"/><path d="M748 510l-76 210h96l46-150z" fill="#9C1B2B"/>
      <path d="M548 520c20 46 164 46 184 0l6-46h-196z" fill="#1E1829"/><path d="M546 496c40 26 148 26 188 0" stroke="#342B45" stroke-width="6" fill="none"/>`,
    back: "",
    front: `<path d="M490 270c-12-104 46-164 150-164s162 60 150 164c-12-28-20-52-24-76-76-26-176-26-252 0-4 24-12 48-24 76z" fill="#120A0C"/>`,
    extra: "", jaw: 8, stubble: "#120A0C",
  },
};

/** pose: open 0..1, wide -1..1 (round to spread), blink 0..1, tilt deg, dx, dy, brow -1..1, look -1..1, smile 0..1 */
export function puppet(id, pose = {}) {
  const c = CAST[id];
  const p = { open: 0, wide: 0, blink: 0, tilt: 0, dx: 0, dy: 0, brow: 0, look: 0, smile: 0.4, breathe: 0, ...pose };
  const j = c.jaw + p.open * 12;
  const face = `M500 268C500 168 556 128 640 128s140 40 140 140v66c0 ${70 + j / 2} -58 ${146 + j} -140 ${146 + j}s-140 -${76 + j / 2} -140 -${146 + j}z`;
  const eye = (x) => {
    const lid = lerp(0, 30, p.blink);
    return `<g><ellipse cx="${x}" cy="312" rx="27" ry="19" fill="#FFFDF7"/><circle cx="${x + p.look * 8}" cy="313" r="13.500" fill="${c.iris}"/><circle cx="${x + p.look * 8 + 4}" cy="308" r="4" fill="#fff"/>
      <path d="M${x - 30} 312a30 22 0 0 1 60 0c0 ${lid * 0.72 - 13} -60 ${lid * 0.72 - 13} -60 0z" fill="${c.skin}"/>
      ${p.blink > 0.75 ? `<ellipse cx="${x}" cy="312" rx="29" ry="21" fill="${c.skin}"/>` : ""}
      <path d="M${x - 29} ${lerp(309, 318, p.blink)}q29 ${lerp(-25, 9, p.blink)} 58 0" fill="none" stroke="#1C0F0C" stroke-width="6" stroke-linecap="round"/></g>`;
  };
  const by = 268 - p.brow * 11;
  const brow = (x, s) => `<path d="M${x - 34 * s} ${by + 7 - p.brow * 3}q${30 * s} -20 ${66 * s} ${-2 + p.brow * 4}" fill="none" stroke="${c.brow}" stroke-width="14" stroke-linecap="round"/>`;
  const w = 45 + p.wide * 12 - p.open * 4, h = p.open * 46, my = 418, up = p.smile * 15;
  const mouth =
    p.open < 0.06
      ? `<path d="M${640 - w} ${my - up}q${w} ${12 + up * 1.6} ${w * 2} 0" fill="none" stroke="${c.lip}" stroke-width="10" stroke-linecap="round"/>`
      : `<clipPath id="m"><path d="M${640 - w} ${my - up * 0.7}q${w} ${-7 - p.open * 9} ${w * 2} 0q${-w * 0.16} ${h + 10} ${-w} ${h + 10}t${-w} ${-h - 10}z"/></clipPath>
         <g clip-path="url(#m)"><rect x="560" y="380" width="160" height="110" fill="#3A0E14"/><ellipse cx="640" cy="${my + h + 9}" rx="${w * 0.62}" ry="${8 + h * 0.34}" fill="#D9606A"/><rect x="${640 - w}" y="${my - 24}" width="${w * 2}" height="${22 + Math.min(h, 20) * 0.35}" fill="#FFFBF1"/></g>
         <path d="M${640 - w} ${my - up * 0.7}q${w} ${-7 - p.open * 9} ${w * 2} 0q${-w * 0.16} ${h + 10} ${-w} ${h + 10}t${-w} ${-h - 10}z" fill="none" stroke="${c.lip}" stroke-width="8" stroke-linejoin="round"/>`;
  const beard = c.beard
    ? `<path d="M498 338c8 40 20 46 44 44 26-30 60-36 98-36s72 6 98 36c24 2 36-4 44-44 4 ${100 + j} -48 ${196 + j} -142 ${196 + j}s-146 -${96 + j / 2} -142 -${196 + j}z" fill="${c.beard}"/><path d="M572 392c16-26 44-30 68-16 24-14 52-10 68 16-22 8-46 6-68-2-22 8-46 10-68 2z" fill="#DDD7CC"/>`
    : c.stubble
      ? `<path d="M502 356c14 26 32 28 50 22 22-20 54-22 88-22s66 2 88 22c18 6 36 4 50-22 0 ${66 + j} -54 ${142 + j} -138 ${142 + j}s-138 -${76 + j / 2} -138 -${142 + j}z" fill="${c.stubble}" opacity=".55"/>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  ${c.set}
  <radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><ellipse cx="640" cy="400" rx="560" ry="460" fill="url(#glow)"/>
  <g transform="translate(${p.dx * 0.35} ${p.dy * 0.4 - p.breathe * 3})">${c.body}</g>
  <g transform="translate(${p.dx} ${p.dy}) rotate(${p.tilt} 640 520)">
    ${c.back}
    <path d="M578 430h124v78c0 46-124 46-124 0z" fill="${c.shade}"/>
    <ellipse cx="497" cy="326" rx="22" ry="36" fill="${c.shade}"/><ellipse cx="783" cy="326" rx="22" ry="36" fill="${c.skin}"/>
    <clipPath id="f"><path d="${face}"/></clipPath>
    <path d="${face}" fill="${c.skin}"/>
    <g clip-path="url(#f)"><path d="M480 100h78c-34 120-34 270 60 420H480z" fill="${c.shade}" opacity=".55"/><circle cx="726" cy="380" r="30" fill="${c.lip}" opacity=".2"/><circle cx="554" cy="380" r="30" fill="${c.lip}" opacity=".2"/></g>
    ${beard}
    <path d="M644 306c-4 26-20 46-20 56 0 12 26 14 36 6" fill="none" stroke="${c.shade}" stroke-width="8" stroke-linecap="round"/>
    ${mouth}${eye(566)}${eye(714)}${brow(566, 1)}${brow(714, -1)}
    ${c.front}
  </g>
  <g transform="translate(${id === "bex" ? p.dx : 0} ${id === "bex" ? p.dy : 0})">${c.extra}</g>
</svg>`;
}
export const IDS = Object.keys(CAST);
