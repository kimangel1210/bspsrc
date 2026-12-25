// The games this viewer knows, in one table: everything that differs from game to game starts here. Two questions, not one (CONTEXT.md):
// - the map's game (맵의 게임): what it was made for, so where its pictures, models and sounds come from: gamesOfBsp in hosted.js, by `spawns`;
// - the game it is played as (여는 게임): how one walks, what is in hand, what teams are called: map.game, app.js playing(). Mostly the
//   same, but a surf map made for one can be played as another.
// A new game: one more entry here, its files in the bucket (HOSTED_GAMES), its movement (movement.js RULES), and what `hands`, `cross` and
// `push` should be when none of the kinds there are fits. The page, the workers and the export page read this; no DOM here.
import { L } from './i18n.js';
import { CLASSES, CS_CLASSES, CSGO_CLASSES } from './movement.js';

export const GAMES = {
  tf: {
    id: 'tf', title: 'Team Fortress 2', label: L('팀 포트리스 2', 'Team Fortress 2'),
    // played as
    classes: CLASSES, firstClass: 1, teams: { RED: 'RED', BLU: 'BLU' },
    hands: 'weapons',  // weapons.js: every class's own, switched and swung
    cross: 'weapon',   // the crosshair follows the weapon in hand (crosshair.js drawTf)
    push: false,       // players and loose props push each other (propphysics.js): nothing in TF2's public code does
    welcome: true,     // seen from the map's welcome camera until a class is chosen
    // the map's files
    spawns: /info_player_teamspawn"/i,
    bucket: { dir: '', ns: '' }, // hosted.js: where in the bucket, and what keeps its files apart in the browser's store
    dir: 'tf', paks: ['tf2_misc', 'tf2_textures', 'tf2_sound_misc'], need: 'tf2_textures', // the linked folder: the game's own folder and VPKs
  },
  css: {
    id: 'css', title: 'Counter-Strike: Source', label: L('카운터 스트라이크: 소스', 'Counter-Strike: Source'),
    classes: CS_CLASSES, firstClass: 0, teams: { RED: 'T', BLU: 'CT' }, // the same two team slots inside
    hands: 'knife', cross: 'lines', push: true, welcome: false,
    spawns: /info_player_(counter)?terrorist"/i,
    bucket: { dir: 'css/', ns: 'css/', more: 'more/' }, // more: a second list, of the game's files that no official map reads but a community map may
    dir: 'cstrike', paks: ['cstrike_pak'], need: 'cstrike_pak',
  },
  csgo: { // being made: its own movement, knife, crosshair and sounds are still to come (HANDOFF.md)
    id: 'csgo', title: 'Counter-Strike: Global Offensive', label: L('카운터 스트라이크: 글로벌 오펜시브', 'Counter-Strike: Global Offensive'),
    classes: CSGO_CLASSES, firstClass: 0, teams: { RED: 'T', BLU: 'CT' },
    hands: 'none', cross: 'lines', push: true, welcome: false,
    exposure: true, // the eye gets used to the light (exposure.js)
    spawns: /info_player_(counter)?terrorist"/i, bsp: 21, // bsp: the map file version that tells it from Counter-Strike: Source
    bucket: { dir: 'csgo/', ns: 'csgo/' },
    dir: 'csgo', paks: ['pak01'], need: 'pak01',
  },
};
/** the games a map can be for: by its spawns (entity text) and the version of its file */
export const gamesOf = (text, version) => GAME_LIST.filter((g) => g.spawns.test(text) && (g.bsp ? g.bsp === version : !GAME_LIST.some((o) => o.bsp === version && o.spawns.test(text)))).map((g) => g.id);
/** what a map counts as when nothing in it says otherwise (only TF2 packs its entity lists, so that they cannot be read ahead) */
export const DEFAULT_GAME = 'tf';
export const GAME_LIST = Object.values(GAMES);
