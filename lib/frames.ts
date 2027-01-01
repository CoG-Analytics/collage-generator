import { glyphs } from "./glyphs";

/** Paths share a 100 × 100 coordinate system and the even-odd fill rule.
 * A nonzero aspect supplies initial proportions until the user resizes the frame. */
export interface FrameMask {
  id: string;
  name: string;
  category: string;
  path: string | ((aspect: number) => string);
  aspect: number;
  keywords: string;
}

type Entry = [id: string, name: string, path: FrameMask["path"], aspect?: number, keywords?: string];
const collection = (category: string, items: Entry[]): FrameMask[] =>
  items.map(([id, name, path, aspect = 0, keywords = ""]) => ({ id, name, category, path, aspect, keywords }));

const square = "M0 0H100V100H0Z";
const circle = "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z";
const round = (n: number) => +n.toFixed(3);
const pair = (x: number, y: number) => round(x) + " " + round(y);

function rounded(radius: number) {
  return (aspect: number) => {
    const x = radius / Math.max(1, aspect), y = radius * Math.min(1, aspect);
    const corner = "A" + pair(x, y) + " 0 0 1 ";
    return "M" + pair(x, 0) + "H" + round(100 - x) + corner + pair(100, y) +
      "V" + round(100 - y) + corner + pair(100 - x, 100) + "H" + round(x) +
      corner + pair(0, 100 - y) + "V" + round(y) + corner + pair(x, 0) + "Z";
  };
}

// Fit the vertices to the bounding box, including odd-sided polygons.
function polygon(count: number, inner = 1, offset = 0) {
  const points = Array.from({ length: count }, (_, i) => {
    const angle = (i + offset) * 2 * Math.PI / count;
    const r = i % 2 ? inner : 1;
    return [Math.sin(angle) * r, -Math.cos(angle) * r];
  });
  const axes = [0, 1].map(axis => {
    const coords = points.map(p => p[axis]);
    const min = Math.min(...coords), max = Math.max(...coords);
    return (v: number) => 100 * (v - min) / (max - min);
  });
  return "M" + points.map(([x, y]) => pair(axes[0](x), axes[1](y))).join("L") + "Z";
}

// Cubic petals with independent controls at the tips and the valleys.
function petals(count: number, inner: number, width: number, base: number) {
  const step = Math.PI / count;
  const point = (i: number, radius: number, tangent = 0) => {
    const sin = Math.sin(i * step), cos = Math.cos(i * step);
    return pair(50 + radius * sin + tangent * cos, 50 - radius * cos + tangent * sin);
  };
  let path = "M" + point(0, 50);
  for (let i = 0; i < count * 2; i += 2) {
    path += "C" + point(i, 50, width) + " " + point(i + 1, inner, -base) + " " + point(i + 1, inner) +
      "C" + point(i + 1, inner, base) + " " + point(i + 2, 50, -width) + " " + point(i + 2, 50);
  }
  return path + "Z";
}

function postage(aspect: number) {
  const cols = Math.min(50, Math.max(10, Math.round(10 * aspect)));
  const rows = Math.min(50, Math.max(10, Math.round(10 / aspect)));
  const arc = "a" + pair(30 / cols, 30 / rows) + " 0 0 0 ";
  const edge = (n: number, dx: number, dy: number) =>
    Array.from({ length: n }, (_, i) => "L" + pair((dx < 0 || dy > 0 ? 100 : 0) + dx * (i + .2) * 100 / n,
      (dy < 0 || dx < 0 ? 100 : 0) + dy * (i + .2) * 100 / n) +
      arc + pair(dx * 60 / n, dy * 60 / n)).join("");
  return "M0 0" + edge(cols, 1, 0) + "H100" + edge(rows, 0, 1) + "V100" +
    edge(cols, -1, 0) + "H0" + edge(rows, 0, -1) + "Z";
}

function paperEdge(teeth: number, depth: number, smooth: boolean) {
  const side = 100 - depth * 2;
  const offset = side / teeth;
  const edge = (dx: number, dy: number) => {
    const move = pair(dx * offset / 2 + dy * depth, dy * offset / 2 - dx * depth);
    const back = pair(dx * offset / 2 - dy * depth, dy * offset / 2 + dx * depth);
    return (smooth ? "q" + pair(dx * offset / 2 + dy * depth * 2, dy * offset / 2 - dx * depth * 2) +
      " " + pair(dx * offset, dy * offset) : "l" + move + " " + back).repeat(teeth);
  };
  return "M" + pair(depth, depth) + edge(1, 0) + edge(0, 1) + edge(-1, 0) + edge(0, -1) + "Z";
}

function tornPaper() {
  // Deterministic deckled edges, so reopening a project never changes a cut.
  let seed = 17;
  const edge = (point: (along: number, inset: number) => string) =>
    Array.from({ length: 72 }, (_, i) => {
      seed = seed * 16807 % 2147483647;
      return "L" + point((i + .5) * 100 / 72, seed / 2147483647 * 2.5 + Math.sin(i * .47) + 1);
    }).join("");
  return "M0 0" + edge((x,y) => pair(x,y)) + "L100 0V100" +
    edge((x,y) => pair(100-x, 100-y)) + "L0 100Z";
}

function punch(x: number, y: number, radius: number) {
  const arc = "A" + pair(radius, radius) + " 0 1 1 ";
  return "M" + pair(x-radius, y) + arc + pair(x+radius, y) + arc + pair(x-radius, y) + "Z";
}

const film = square + Array.from({length: 8}, (_, i) =>
  "M" + (3 + i*12.5) + " 3h6.5v7h-6.5ZM" + (3 + i*12.5) + " 90h6.5v7h-6.5Z").join("");
const notebook = square + Array.from({length: 8}, (_, i) => punch(7, 6.25 + i * 12.5, 2.9)).join("");

export const frames: FrameMask[] = [
  ...collection("Basics", [
    ["circle", "Circle", circle, 1, "round disk"],
    ["rounded", "Rounded corners", rounded(12), 0, "rectangle soft"],
    ["square", "Square", square, 1, "box equal"],
    ["oval", "Oval", circle, 0, "ellipse round"],
    ["capsule", "Capsule", rounded(50), 0, "pill stadium oblong"],
    ["squircle", "Squircle", "M50 0C91 0 100 9 100 50S91 100 50 100S0 91 0 50S9 0 50 0Z", 1, "rounded square"],
    ["diagonal", "Opposite corners", "M0 0H54Q100 0 100 46V100H46Q0 100 0 54Z", 0, "diagonal rounded"],
    ["one-corner", "Curved corner", "M0 0H34Q100 0 100 66V100H0Z", 0, "rounded single"],
    ["clipped", "Cut corners", "M15 0H85L100 15V85L85 100H15L0 85V15Z", 0, "chamfer octagon"],
    ["half", "Semicircle", "M0 100A50 100 0 0 1 100 100Z", 2, "half circle dome"],
    ["quarter", "Quarter circle", "M0 0A100 100 0 0 1 100 100H0Z", 1, "fan sector"],
    ["slice", "Diagonal cut", "M0 0H100V76L0 100Z", 0, "slant angle"],
  ]),
  ...collection("Geometry", [
    ["triangle", "Triangle", polygon(3), 1.15],
    ["diamond", "Diamond", polygon(4), 1, "rhombus"],
    ["pentagon", "Pentagon", polygon(5), 1.05],
    ["hexagon", "Hexagon", polygon(6), .866, "honeycomb"],
    ["octagon", "Octagon", polygon(8, 1, .5), 1, "stop"],
    ["gem", "Gem", "M19 0H81L100 28L50 100L0 28Z", 1.2, "jewel diamond"],
    ["kite", "Kite", "M50 0L100 32L50 100L0 32Z", .8, "diamond"],
    ["trapezoid", "Trapezoid", "M20 0H80L100 100H0Z"],
    ["parallelogram", "Parallelogram", "M19 0H100L81 100H0Z", 0, "slant italic"],
    ["chevron", "Chevron", "M0 0H72L100 50L72 100H0L28 50Z", 0, "arrow"],
    ["plus", "Plus", "M30 0H70V30H100V70H70V100H30V70H0V30H30Z", 1, "cross"],
    ["ring", "Ring", circle + punch(50,50,24), 1, "donut circle hollow"],
  ]),
  ...collection("Arches & windows", [
    ["arch", "Arch", "M0 100V50A50 50 0 0 1 100 50V100Z", 0, "rounded doorway window"],
    ["low-arch", "Low arch", "M0 100V20Q50 -20 100 20V100Z", 0, "segmental"],
    ["pointed", "Pointed arch", "M0 100V53Q0 21 50 0Q100 21 100 53V100Z", 0, "gothic cathedral"],
    ["ogee", "Ogee arch", "M0 100V44C0 18 40 21 50 0C60 21 100 18 100 44V100Z", 0, "onion dome"],
    ["keyhole", "Keyhole arch", "M17 100V64C-16.3 42 2 0 50 0C98 0 116.3 42 83 64V100Z", .84, "horseshoe"],
    ["trefoil", "Trefoil arch", "M0 100V45Q0 26 22 23C22 -7.6 78 -7.6 78 23Q100 26 100 45V100Z", 0, "clover"],
    ["reverse-arch", "Inverted arch", "M0 0H100V50A50 50 0 0 1 0 50Z", 0, "reverse"],
    ["porthole", "Round window", "M0 48A50 50 0 0 1 48 0V48ZM52 0A50 50 0 0 1 100 48H52ZM52 100V52H100A50 50 0 0 1 52 100ZM0 52H48V100A50 50 0 0 1 0 52Z", 1, "circle porthole panes"],
    ["window", "Window panes", "M0 0H48V48H0ZM52 0H100V48H52ZM0 52H48V100H0ZM52 52H100V100H52Z", 0, "four grid split"],
    ["fanlight", "Arched window", "M0 38Q3 2 48 0V38ZM52 0Q97 2 100 38H52ZM0 42H48V100H0ZM52 42H100V100H52Z", 0, "fanlight panes split"],
    ["triptych", "Triptych", "M0 10H30V90H0ZM35 0H65V100H35ZM70 10H100V90H70Z", 0, "panels gallery split three"],
    ["blinds", "Shutters", "M0 0H100V22H0ZM0 26H100V48H0ZM0 52H100V74H0ZM0 78H100V100H0Z", 0, "slats horizontal strips split"],
  ]),
  ...collection("Paper", [
    ["stamp", "Postage stamp", postage, 0, "mail postcard perforated"],
    ["ticket", "Ticket stub", "M0 0H100V37C86 37 86 63 100 63V100H0V63C14 63 14 37 0 37Z", 0, "cinema admission"],
    ["tag", "Gift tag", "M19 0H100V100H19L0 75V25Z" + punch(13,50,4.8), 1.4, "label luggage"],
    ["torn", "Torn paper", tornPaper(), 0, "ripped deckled rough"],
    ["film", "Film strip", film, 0, "movie negative perforations"],
    ["notebook", "Notebook", notebook, .8, "journal punch holes"],
    ["label", "Vintage label", "M0 21C14 21 17 15 17 0H83C83 15 86 21 100 21V79C86 79 83 85 83 100H17C17 85 14 79 0 79Z", 0, "ornate corners ticket"],
    ["plaque", "Plaque", "M0 25Q13 25 13 12H33Q50 -12 67 12H87Q87 25 100 25V75Q87 75 87 88H67Q50 112 33 88H13Q13 75 0 75Z", 0, "vintage label"],
    ["bookmark", "Bookmark", "M0 0H100V100L50 78L0 100Z", .72, "flag banner pennant"],
    ["ribbon", "Ribbon", "M0 0H100L84 50L100 100H0L16 50Z", 1.65, "swallowtail banner"],
    ["flag", "Flag", "M0 10C40 -18.7 60 26 100 2V90C59 116 40 72 0 100Z", 1.32, "wave"],
    ["pennant", "Pennant", "M0 0L100 50L0 100Z", 1.6, "flag triangle"],
  ]),
  ...collection("Stars & badges", [
    ["star", "Star", polygon(10, .53), 1.05, "five point"],
    ["sparkle", "Sparkle", "M50 0C58 34 66 42 100 50C66 58 58 66 50 100C42 66 34 58 0 50C34 42 42 34 50 0Z", 1, "diamond four star"],
    ["north-star", "North star", polygon(16, .52), 1, "eight point compass"],
    ["six-star", "Six point star", polygon(12, .58), .866, "hexagram"],
    ["burst", "Starburst", polygon(28, .74), 1, "comic pop burst"],
    ["seal", "Seal", polygon(48, .9), 1, "postage zigzag circle"],
    ["sun", "Sun", petals(16, 38, 2, 3), 1, "sunshine rays"],
    ["rosette", "Rosette", petals(16, 45, 7, 0), 1, "scalloped circle seal"],
    ["shield", "Shield", "M0 0H100V45Q100 81 50 100Q0 81 0 45Z", .88, "crest"],
    ["crest", "Crest", "M0 13Q27 14 50 0Q73 14 100 13V58Q100 83 50 100Q0 83 0 58Z", .92, "shield"],
    ["crown", "Crown", "M0 14L28 39L50 0L72 39L100 14L90 100H10Z", 1.25, "royal"],
    ["medallion", "Medallion", "M50 0L64 8L81 8L87 22L100 32L96 50L100 68L87 78L81 92L64 92L50 100L36 92L19 92L13 78L0 68L4 50L0 32L13 22L19 8L36 8Z", 1, "emblem"],
  ]),
  ...collection("Botanical", [
    ["flower", "Flower", petals(8, 35, 12, 0), 1, "petals daisy bloom"],
    ["daisy", "Daisy", petals(12, 28, 9, 1.5), 1, "flower petals"],
    ["poppy", "Poppy", petals(4, 39, 25, 0), 1, "flower quatrefoil"],
    ["clover", "Clover", petals(4, 22, 27, 2), 1, "lucky four leaf"],
    ["blossom", "Blossom", petals(6, 34, 19, 1), 1, "flower cherry"],
    ["dahlia", "Dahlia", petals(12, 39, 1, 7), 1, "flower sunflower star"],
    ["tulip", "Tulip", "M0 9Q16 11 28 28Q34 12 50 0Q66 12 72 28Q84 11 100 9V52Q100 100 50 100T0 52Z", 1, "flower spring"],
    ["lotus", "Lotus", "M50 100Q4 98 0 41Q11 41 21 46Q13 32 15 15Q33 20 37 29Q38 16 50 0Q62 16 63 29Q67 20 85 15Q87 32 79 46Q89 41 100 41Q96 98 50 100Z", 1.2, "flower lily"],
    ["leaf", "Leaf", "M0 100C0 27 24 0 100 0C100 73 76 100 0 100Z", 1, "plant"],
    ["maple", "Maple leaf", "M50 0L60 19L70 13L65 46L82 29L86 39L100 36L94 57L100 60L74 79L77 89L53 86L54 100H46L47 86L23 89L26 79L0 60L6 57L0 36L14 39L18 29L35 46L30 13L40 19Z", 1, "autumn fall canada"],
    ["pine", "Evergreen", "M50 0L82 35H70L92 63H78L100 89H60V100H40V89H0L22 63H8L30 35H18Z", .82, "christmas pine tree forest"],
    ["apple", "Apple", "M49 24Q15 6 3 36C-8 63 17 108 36 98Q50 93 64 98C83 108 108 63 97 36Q85 6 51 24Q73 23 75 0Q55 0 49 24Z", .92, "fruit school"],
  ]),
  ...collection("Organic", [
    ["pebble", "Pebble", "M37 1C63 -4.7 98 15 100 47C100 74 82 96 53 100C17 100 -4 72 1 49C6 23 15 6 37 1Z", 0, "blob stone"],
    ["bean", "Bean", "M1 36C7 4 51 -10.8 80 9C112 32 100 57 78 60C58 62 68 92 43 99C13 106 -4 69 1 36Z", 1, "blob arch"],
    ["puddle", "Puddle", "M21 11C29 -1 55 -4.8 68 8C78 19 96 12 99 32C103 53 84 56 89 73C94 88 74 106 50 97C28 88 13 104 4 81C-5 63 12 51 6 38C-2 21 13 24 21 11Z", 0, "splash blob"],
    ["wave", "Waves", "M0 11C34 -21 66 31 100 11V89C66 121 34 69 0 89Z", 0, "ocean water"],
    ["ripple", "Ripple", "M0 0H100V91Q87.5 73 75 91T50 91T25 91T0 91Z", 0, "wave water"],
    ["brush", "Brush stroke", "M5 14L18 11L8 9L58 6L32 5L87 0L80 4L98 3L94 12L100 10L96 28L99 34L95 48L100 45L92 67L97 69L92 80L95 86L68 89L81 91L26 96L34 98L3 100L6 86L0 89L5 71L2 74L4 55L0 52L6 35L2 39L9 18L4 19Z", 0, "paint rough swipe"],
    ["ink", "Ink splash", "M42 10Q49 -11.3 57 13Q61 25 77 12Q93 3 84 26Q80 35 93 39Q108 47 90 55Q77 62 92 75Q99 89 78 84Q66 78 63 93Q55 108 47 90Q43 80 27 92Q10 104 18 79Q21 68 7 64Q-10 56 15 48Q23 43 8 28Q-2 10 20 19Q37 28 42 10Z" + punch(5,77,4) + punch(94,13,3) + punch(26,6,3), 1, "paint splatter blob"],
    ["drop", "Droplet", "M50 0C67 24 100 44 100 65A50 35 0 0 1 0 65C0 44 33 24 50 0Z", .76, "tear raindrop water"],
    ["cloud", "Cloud", "M23 100C-4.8 100 -8 50 17 44C15 26 27 19 38 23C48 -16 88 -1 85 39C108 47 103 100 80 100Z", 1.42, "sky"],
    ["moon", "Crescent moon", "M66 0C29 24 50 82 100 73C74 118 0 104 0 50Q0 4 66 0Z", .9, "night sky"],
    ["mountains", "Mountains", "M0 100L30 22L44 54L67 0L100 100Z", 1.42, "outdoors peaks hills"],
    ["rainbow", "Rainbow", "M0 100A50 100 0 0 1 100 100H73A23 46 0 0 0 27 100Z", 2, "arc arch"],
  ]),
  ...collection("Fun", [
    ["heart", "Heart", "M50 100C38 89 0 62 0 31C0 -2 32 -11.7 50 17C68 -11.7 100 -2 100 31C100 62 62 89 50 100Z", 1.08, "love valentine wedding"],
    ["heart-sketch", "Handmade heart", "M29 100C31 80 -12 31 4 13C13 2 29 10 41 25C57 -9.6 100 -7.6 100 27C100 58 50 72 29 100Z", 1, "love valentine sketch"],
    ["speech", "Speech bubble", "M50 0C116.66 0 116.66 83 50 83H42L10 100L17 73C-15.8 51 1 0 50 0Z", 1.1, "chat talk caption"],
    ["chat", "Chat box", "M13 0H87Q100 0 100 13V67Q100 80 87 80H78L83 100L54 80H13Q0 80 0 67V13Q0 0 13 0Z", 1.2, "speech bubble message"],
    ["bolt", "Lightning bolt", "M36 0H94L62 36H100L18 100L35 57H0Z", .74, "flash storm"],
    ["arrow", "Arrow", "M0 24H59V0L100 50L59 100V76H0Z", 1.44, "right"],
    ["home", "House", "M0 40L50 0L100 40V100H0Z", 1, "home roof"],
    ["camera", "Camera", "M0 27Q0 16 10 16H28L35 0H65L72 16H90Q100 16 100 27V89Q100 100 90 100H10Q0 100 0 89Z" + punch(85,31,4), 1.24, "photo"],
    ["balloon", "Balloon", "M50 0C122 0 109 77 55 90L61 100H39L45 90C-9 77 -22 0 50 0Z", .79, "party birthday"],
    ["ornament", "Ornament", "M37 0H63V14C117 28 111 100 50 100C-11 100 -17 28 37 14Z", .87, "holiday bauble christmas"],
    ["butterfly", "Butterfly", "M50 36C18 -16 -12 -8 5 38Q7 45 19 52C-17 78 22 126 50 81C78 126 117 78 81 52Q93 45 95 38C112 -8 82 -16 50 36Z", 1.18, "wings spring"],
    ["paw", "Paw print", "M50 40C29 40 27 56 13 70C-1 86 14 107 36 97Q50 91 64 97C86 107 101 86 87 70C73 56 71 40 50 40Z" +
      "M12 20C-8 20 0 56 16 56S25 20 12 20ZM34 0C16 0 21 35 36 35S51 0 34 0ZM88 20C108 20 100 56 84 56S75 20 88 20ZM66 0C84 0 79 35 64 35S49 0 66 0Z", 1, "pet dog cat"],
    ["cat", "Cat", "M5 43L.5 0L33 18Q50 14 67 18L99.5 0L95 43C117 119 -17 119 5 43Z", 1, "kitty kitten pet"],
    ["bear", "Bear", "M10 34C-13.5 11 15 -14.4 32 10Q50 4 68 10C85 -14.4 113.5 11 90 34C114 74 92 100 50 100C8 100 -14 74 10 34Z", 1, "teddy animal"],
    ["rabbit", "Bunny", "M17 48C-13 -17 29 -11 41 40H59C71 -11 113 -17 83 48C114 68 102 100 50 100C-2 100 -14 68 17 48Z", .83, "rabbit easter animal"],
    ["puzzle", "Puzzle piece", "M0 23H26C13 -7 62 -7 49 23H77V49C107 36 107 85 77 72V100H49C62 70 13 70 26 100H0V72C30 85 30 36 0 49Z", 1, "jigsaw"],
  ]),
  ...collection("Letters & numbers", glyphs.map(([symbol, path, aspect]) => [
    "type-" + symbol.toLowerCase(), (/[A-Z]/.test(symbol) ? "Letter " : "Number ") + symbol,
    path, aspect, "alphabet monogram digit type"
  ])),
];

const byId = new Map(frames.map(frame => [frame.id, frame]));
export const getFrameOption = (id: string) => byId.get(id);

// Keep existing prints and saved layouts pixel-identical without offering these masks again.
const legacyFrames = collection("Paper", [
  ["scallop", "Scalloped edge", paperEdge(8, 4, true)],
  ["zigzag", "Zigzag", paperEdge(16, 2, false)],
]);
export const getFrame = (id?: string) => id ? getFrameOption(id) ?? legacyFrames.find(frame => frame.id === id) : undefined;
export const framePath = (frame: FrameMask, aspect = frame.aspect || 4 / 3) =>
  typeof frame.path === "function" ? frame.path(aspect) : frame.path;
