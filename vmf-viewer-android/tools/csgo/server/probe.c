// Makes a bot of CS:GO's own dedicated server fire a gun and writes down, tick by tick, what the server does to it: recoil, spread, clip, times.
// build: gcc -m32 -shared -fPIC -O1 -o probe.so probe.c -ldl -lpthread    run: LD_PRELOAD=./probe.so PROBE="weapon_ak47:stand,weapon_ak47:duck" ./srcds_linux ...
// A case is weapon:how[:alt]; how: stand duck move air tap (three or so shots, then a rest) reload mv (walking, crouching and jumping by the list in the code). Guns that are not automatic are pressed every second tick. The places in the tables are the public ones of SourceMod's gamedata (PlayerRunCmd 479, GiveNamedItem 459).
#define _GNU_SOURCE
#include <dlfcn.h>
#include <link.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <math.h>
#include "moves.h"
typedef uint32_t u32; typedef unsigned char u8;
static u32 lo, hi, rwlo, rwhi, lo_at; static FILE *out;
static int found(struct dl_phdr_info *i, size_t n, void *d) {
  if (!i->dlpi_name || !strstr(i->dlpi_name, "/csgo/bin/server.so")) return 0;
  lo_at = i->dlpi_addr; for (int k = 0; k < i->dlpi_phnum; k++) if (i->dlpi_phdr[k].p_type == PT_LOAD) { u32 a = i->dlpi_addr + i->dlpi_phdr[k].p_vaddr, b = a + i->dlpi_phdr[k].p_memsz; if (i->dlpi_phdr[k].p_flags & PF_W) { rwlo = a; rwhi = b; } else { lo = a; hi = b; } }
  return 1;
}
static u32 str(const char *s) { size_t n = strlen(s) + 1; for (u32 a = lo; a + n < hi; a++) if (!memcmp((void *)a, s, n)) return a; return 0; }
static u32 word(u32 v, u32 from) { for (u32 a = from & ~3u; a + 4 <= rwhi; a += 4) if (*(u32 *)a == v) return a; return 0; }
// SendTable { props, count, name }; SendProp: 0x54 long, name at 0x30, table at 0x48, offset at 0x4c
static int prop(u32 table, const char *name, int depth) {
  if (!table || depth > 6) return -1; u32 p = *(u32 *)table; int n = *(int *)(table + 4); if (n < 0 || n > 4000 || !p) return -1;
  for (int i = 0; i < n; i++, p += 0x54) { const char *v = *(const char **)(p + 0x30); u32 sub = *(u32 *)(p + 0x48); int o = *(int *)(p + 0x4c) & 0xfffff; if (v && !strcmp(v, name) && (!sub || !strcmp(name, "m_hMyWeapons"))) return o; /* that one is a list, a table of its own */ if (sub) { int r = prop(sub, name, depth + 1); if (r >= 0) return o + r; } }
  return -1;
}
static u32 table(const char *name) { u32 s = str(name); if (!s) return 0; for (u32 a = rwlo; (a = word(s, a)); a += 4) { u32 p = *(u32 *)(a - 8); int n = *(int *)(a - 4); if (p > lo && p < rwhi && n > 0 && n < 4000) return a - 8; } return 0; }
static struct { int weapon, ground, flags, punch, punchvel, view, shots, clip, penalty, index, mode, next, vel, origin, eye, zoom, tick, idle, mine, at, ang, duck, dspeed; } O;
static u32 ents, me; static void *(*run)(void *, void *, void *);
// an entry: { 0, name, entity, serial, before, after }
static u32 entity(u32 h) { if (h == 0xffffffff || !ents) return 0; u32 e = ents + (h & 0xffff) * 24; return e + 24 <= rwhi && *(u32 *)(e + 12) == h >> 16 ? *(u32 *)(e + 8) : 0; }
static void entlist(u32 p) { // where the list of entities is: the slot that holds this player, and from which its weapon's handle leads to a thing with a table of functions
  for (u32 a = rwlo; (a = word(p, a)); a += 4) for (int i = 1; i < 65; i++) { u32 b = a - 8 - i * 24; if (b < rwlo) break; u32 h = *(u32 *)(p + O.weapon); if (h == 0xffffffff) return; ents = b; u32 w = entity(h); if (w && *(u32 *)w > lo && *(u32 *)w < rwhi) { fprintf(out, "ENTS %x slot %d\n", b, i); return; } ents = 0; }
}
#define F(b, o) (*(float *)((b) + (o)))
#define I(b, o) (*(int *)((b) + (o)))
static char gun[64], how[16], *cases; static u32 given; static int alt, t, n = -1; static float yaw;
static int nextcase(void) { char *c = cases; if (!c || !*c) return 0; char *e = strchr(c, ','); cases = e ? e + 1 : c + strlen(c); char b[128]; int l = e ? e - c : (int)strlen(c); memcpy(b, c, l); b[l] = 0; alt = 0; *how = 0; char *p = strchr(b, ':'); if (p) { *p++ = 0; char *q = strchr(p, ':'); if (q) { *q++ = 0; alt = atoi(q); } strncpy(how, p, 15); } strncpy(gun, b, 63); n++; t = 0; return 1; }
static const char *name(void) { static char b[70]; snprintf(b, 70, " %s ", gun + 7); return b; } // of the case, between blanks
// a bot crouches by itself in every jump (it is asked IsBot): while it moves it is a player like any other. ask: the places in its table of functions that only say yes where a player's do not (510, IsBot)
static int ask[8], asks; static u32 yes[8]; static char no(void *p) { return 0; }
static void *hook(void *self, void *cmd, void *help) {
  u32 p = (u32)self, c = (u32)cmd; if (!ents && (!me || me == p) && I(p, O.weapon) != -1) { me = p; entlist(p); }
  F(c, 0x24) = F(c, 0x28) = F(c, 0x2c) = 0; F(c, 0x0c) = 0; F(c, 0x10) = yaw; F(c, 0x14) = 0; I(c, 0x30) = 0; *(u8 *)(c + 0x34) = 0; I(c, 0x38) = 0;
  static int early; if (p != me || early++ < 900) return run(self, cmd, help); // the round starts over once or twice at first
  if (n < 0 && !nextcase()) return run(self, cmd, help);
  u32 w; int b = 0, duck = !strcmp(how, "duck"), move = !strcmp(how, "move"), air = !strcmp(how, "air");
  t++; if (t == 5 && ents && O.mine > 0) for (int i = 0; i < 64; i++) { u32 x = entity(I(p, O.mine + i * 4)); if (x) ((void (*)(void *, void *))(*(u32 **)self)[298])(self, (void *)x); } // empty hands first
  if (t == 20) { given = (u32)((void *(*)(void *, const char *, int, void *, int, void *))(*(u32 **)self)[459])(self, gun, 0, 0, 0, 0); }
  if (t > 21 && t < 200 && given && ents && entity(I(p, O.weapon)) != given) for (int i = 1; i < 2048; i++) if (*(u32 *)(ents + i * 24 + 8) == given) { I(c, 0x38) = i; break; }
  if (duck) b |= 4; if (move) { F(c, 0x28) = (t / 64) & 1 ? 450 : -450; b |= (t / 64) & 1 ? 1024 : 512; } if (air && t > 300 && t % 100 == 0) b |= 2;
  if (!strcmp(how, "mv")) { // how one walks: alt picks a list of { from tick, buttons } (bits: 1 forward, 2 back, 4 duck, 8 jump, 16 walk), a line for every tick
    if (t == 380) { static float at[3], none[3]; sscanf(getenv("AT") ?: "-603.5 754.2 185 40", "%f %f %f %f", at, at + 1, at + 2, &yaw); ((void (*)(void *, float *, float *, float *))(*(u32 **)self)[atoi(getenv("TP") ?: "115")])(self, at, 0, none); } // a flat place with room (CBaseEntity::Teleport)
    int k = t - 420, on = 0, end = 0; if (k >= 0) for (int i = 0; MOVE[alt][i + 1] >= 0 && MOVE[alt][i] <= k; i += 2) on = MOVE[alt][i + 1]; for (int i = 0; i < 32; i += 2) if (MOVE[alt][i + 1] < 0) { end = MOVE[alt][i]; break; }
    F(c, 0x24) = on & 1 ? 450 : on & 2 ? -450 : 0; I(c, 0x30) = (on & 1 ? 8 : 0) | (on & 2 ? 16 : 0) | (on & 4 ? 4 : 0) | (on & 8 ? 2 : 0) | (on & 16 ? 131072 : 0); for (int i = 0; i < asks; i++) (*(u32 **)self)[ask[i]] = (u32)no; void *r = run(self, cmd, help); for (int i = 0; i < asks; i++) (*(u32 **)self)[ask[i]] = yes[i];
    if (k >= -2 && k < end) fprintf(out, "M %d %s %d k %d on %d pos %.4f %.4f %.4f vel %.4f %.4f %.4f duck %.5f dspeed %.4f eye %.4f fl %d\n", n, gun, alt, k, on, F(p, O.at), F(p, O.at + 4), F(p, O.at + 8), F(p, O.vel), F(p, O.vel + 4), F(p, O.vel + 8), F(p, O.duck), F(p, O.dspeed), F(p, O.eye), I(p, O.flags));
    if (k >= end) { fflush(out); if (!nextcase()) { fprintf(out, "DONE\n"); fflush(out); _exit(0); } } return r; }
  if (!strcmp(how, "drop") || !strcmp(how, "run")) { // thrown away as G does it (CCSPlayer::HandleDropWeapon's own call); alt: how far down one looks
    static u32 thrown; if (t < 3) thrown = 0; F(c, 0x0c) = alt; static float was[3]; if (how[0] == 'r' && t > 370 && t < 421) { F(c, 0x28) = -450; b |= 512; } if (t == 419) memcpy(was, (void *)(p + O.at), 12); I(c, 0x30) = b; void *r = run(self, cmd, help);
    if (t == 420 && given) { thrown = given; fprintf(out, "EYE %s %s %d at %.3f %.3f %.3f yaw %.2f moved %.3f %.3f %.3f\n", gun, how, alt, F(p, O.at), F(p, O.at + 4), F(p, O.at + 8), yaw, F(p, O.at) - was[0], F(p, O.at + 4) - was[1], F(p, O.at + 8) - was[2]); ((void (*)(void *, void *, int, int))(lo_at + 0xc328d0))(self, (void *)given, 1, 0); }
    if (thrown && t < 500) fprintf(out, "D %d %.3f %.3f %.3f ang %.2f %.2f %.2f\n", t - 420, F(thrown, O.at), F(thrown, O.at + 4), F(thrown, O.at + 8), F(thrown, O.ang), F(thrown, O.ang + 4), F(thrown, O.ang + 8));
    if (t > 505) { fflush(out); if (!nextcase()) { fprintf(out, "DONE\n"); fflush(out); _exit(0); } } return r; }
  if (alt && t == 200) b |= 2048; int semi = !strstr(" ak47 m4a1 m4a1_silencer galilar famas aug sg556 mac10 mp9 mp7 mp5sd ump45 p90 bizon xm1014 m249 negev cz75a revolver ", name()); int fire = t > 420 && t < 420 + (semi ? 1400 : 700); if (fire && (!semi || t & 1) && (strcmp(how, "tap") || (t - 420) % 52 < 22)) b |= 1; if (!strcmp(how, "reload") && t > 420) b = t < 440 ? b & 1 : t < 445 ? 8192 : 0;
  I(c, 0x30) = b; w = entity(I(p, O.weapon)); int clip0 = w ? I(w, O.clip) : -1; void *r = run(self, cmd, help); w = entity(I(p, O.weapon));
  if (w && t > 400 && (t < 425 || I(w, O.clip) != clip0 || t % 4 == 0)) fprintf(out, "T %d %s %s%d t %d clip %d shot %d punch %.5f %.5f pv %.4f %.4f view %.5f %.5f pen %.6f idx %.4f sf %d vel %.1f %.1f %.1f fl %d next %.4f tick %d\n", n, gun, how, alt, t, I(w, O.clip), I(w, O.clip) < clip0, F(p, O.punch), F(p, O.punch + 4), F(p, O.punchvel), F(p, O.punchvel + 4), F(p, O.view), F(p, O.view + 4), F(w, O.penalty), F(w, O.index), I(p, O.shots), F(p, O.vel), F(p, O.vel + 4), F(p, O.vel + 8), I(p, O.flags), F(w, O.next), I(p, O.tick));
  if (t > (semi ? 1840 : 1150)) { fprintf(out, "END %d\n", n); fflush(out); if (!nextcase()) { fprintf(out, "DONE\n"); fflush(out); _exit(0); } }
  return r;
}
static void *start(void *x) {
  while (!hi) { dl_iterate_phdr(found, 0); usleep(20000); } sleep(1);
  cases = getenv("PROBE"); if (cases) cases = strdup(cases); u32 T = 0; for (int i = 0; i < 100 && !T; i++) { T = table("DT_CSPlayer"); if (!T) usleep(100000); }
  u32 W = table("DT_WeaponCSBase"); O.weapon = prop(T, "m_hActiveWeapon", 0); O.flags = prop(T, "m_fFlags", 0); O.punch = prop(T, "m_aimPunchAngle", 0); O.punchvel = prop(T, "m_aimPunchAngleVel", 0); O.view = prop(T, "m_viewPunchAngle", 0); O.shots = prop(T, "m_iShotsFired", 0); O.vel = prop(T, "m_vecVelocity[0]", 0); O.clip = prop(W, "m_iClip1", 0); O.penalty = prop(W, "m_fAccuracyPenalty", 0); O.index = prop(W, "m_flRecoilIndex", 0); O.next = prop(W, "m_flNextPrimaryAttack", 0); O.tick = prop(T, "m_nTickBase", 0); O.duck = prop(T, "m_flDuckAmount", 0); O.dspeed = prop(T, "m_flDuckSpeed", 0); O.eye = prop(T, "m_vecViewOffset[2]", 0); O.mine = prop(T, "m_hMyWeapons", 0); { u32 B = table("DT_BaseEntity"); O.at = prop(B, "m_vecOrigin", 0); O.ang = prop(B, "m_angRotation", 0); }
  fprintf(out, "OFF table %x %x weapon %x flags %x punch %x vel %x view %x shots %x speed %x | clip %x pen %x idx %x next %x\n", T, W, O.weapon, O.flags, O.punch, O.punchvel, O.view, O.shots, O.vel, O.clip, O.penalty, O.index, O.next); fflush(out);
  u32 s = str("6CCSBot"), ti = 0, vt = 0; if (s) for (u32 a = rwlo; (a = word(s, a)); a += 4) { ti = a - 4; break; }
  if (!ti) for (u32 a = lo & ~3u; a < hi; a += 4) if (*(u32 *)a == s) { ti = a - 4; break; }
  for (int k = 0; k < 2 && !vt; k++) for (u32 a = (k ? rwlo : lo) & ~3u; a + 8 < (k ? rwhi : hi); a += 4) if (*(u32 *)a == ti && !*(u32 *)(a - 4) && *(u32 *)(a + 4) > lo && *(u32 *)(a + 4) < hi) { vt = a + 4; break; }
  if (vt) { u32 q = str("9CCSPlayer"), qi = 0, qt = 0; for (int k = 0; k < 2 && !qi; k++) for (u32 a = (k ? rwlo : lo) & ~3u; a + 4 < (k ? rwhi : hi); a += 4) if (*(u32 *)a == q) { qi = a - 4; break; } for (int k = 0; k < 2 && !qt; k++) for (u32 a = (k ? rwlo : lo) & ~3u; a + 8 < (k ? rwhi : hi); a += 4) if (*(u32 *)a == qi && !*(u32 *)(a - 4) && *(u32 *)(a + 4) > lo && *(u32 *)(a + 4) < hi) { qt = a + 4; break; }
    if (qt) for (int i = 0; i < 560 && asks < 8; i++) { u8 *a = *(u8 **)(qt + i * 4), *b = *(u8 **)(vt + i * 4); if ((u32)a < lo || (u32)b < lo || (u32)a > hi || (u32)b > hi || a == b) continue; int n0 = memcmp(a + 1, "\xb8\x01\0\0\0", 5), y1 = !memcmp(b, "\x55\xb8\x01\0\0\0", 6); if (n0 && y1) { mprotect((void *)((vt + i * 4) & ~0xfffu), 0x1000, PROT_READ | PROT_WRITE); yes[asks] = (u32)b; ask[asks++] = i; fprintf(out, "ASK %d\n", i); } } }
  fprintf(out, "BOT name %x type %x table %x\n", s, ti, vt); fflush(out); if (!vt) return 0;
  u32 slot = vt + 479 * 4; mprotect((void *)(slot & ~0xfffu), 0x2000, PROT_READ | PROT_WRITE | PROT_EXEC); run = *(void **)slot; *(void **)slot = hook; fprintf(out, "HOOKED %p\n", run); fflush(out); return 0;
}
__attribute__((constructor)) static void init(void) { char b[256] = {0}; FILE *f = fopen("/proc/self/cmdline", "r"); if (f) { fread(b, 1, 255, f); fclose(f); } if (!strstr(b, "srcds_linux")) return; const char *o = getenv("PROBE_OUT"); out = fopen(o ? o : "/tmp/probe.txt", "w"); pthread_t th; pthread_create(&th, 0, start, 0); }
