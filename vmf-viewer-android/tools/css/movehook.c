// Makes a bot of Counter-Strike: Source's own dedicated server walk, crouch and jump, and writes down tick by tick where it is and how fast: its movement code is not public.
// build: gcc -shared -fPIC -O1 -w -o movehook.so movehook.c -ldl -lpthread    run: LD_PRELOAD=./movehook.so MOVE_OUT=move.txt LD_LIBRARY_PATH=.:bin/linux64 ./srcds_linux64 -game cstrike ... +map de_dust2
// It takes the place of CCSGameMovement::ProcessMovement in its table of functions and sets the keys in CMoveData (public igamemovement.h). AT: a flat place with room. PM and VT: where the two are in server_srv.so (nm: _ZN15CCSGameMovement15ProcessMovement..., _ZTV15CCSGameMovement).
#define _GNU_SOURCE
#include <link.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
typedef unsigned char u8; static u8 *base; static FILE *out; static void (*theirs)(void *, u8 *, u8 *);
static int found(struct dl_phdr_info *i, size_t n, void *d) { if (i->dlpi_name && strstr(i->dlpi_name, "cstrike/bin/linux64/server_srv.so")) { base = (u8 *)i->dlpi_addr; return 1; } return 0; }
#define F(b, o) (*(float *)((b) + (o)))
#define I(b, o) (*(int *)((b) + (o)))
// { from tick, keys }: 1 forward, 2 back, 4 duck, 8 jump, 16 walk
#include "../csgo/server/moves.h"
static int eye, calls, n, t; static u8 *me; static float yaw;
// a bot crouches by itself in every jump (CheckJumpButton asks IsBot): while it moves it is a player like any other. Place 450 in its table of functions
static char no(void *p) { return 0; }
static void real(void *self, u8 *p, u8 *mv) { void **v = *(void ***)p + 450, *was = *v; mprotect((void *)((uintptr_t)v & ~4095ul), 4096, PROT_READ | PROT_WRITE); *v = no; theirs(self, p, mv); *v = was; }
static void hook(void *self, u8 *p, u8 *mv) {
  if (!me || me == p) { me = p; calls++; } if (p != me) { real(self, p, mv); return; }
  if (calls < 700 || n >= MOVES) { I(mv, 0x24) = 0; F(mv, 0x2c) = F(mv, 0x34) = 0; real(self, p, mv); if (n >= MOVES) { fprintf(out, "DONE\n"); fflush(out); _exit(0); } return; }
  if (!eye) for (int o = 0x100; o < 0x1000; o += 4) if (F(p, o) == 64.0f && F(p, o - 4) == 0 && F(p, o - 8) == 0) { eye = o; fprintf(out, "EYE %x\n", o); break; }
  int k = t++ - 60, on = 0, end = 0; const int *l = MOVE[n]; if (k >= 0) for (int i = 0; l[i + 1] >= 0 && l[i] <= k; i += 2) on = l[i + 1]; for (int i = 0; ; i += 2) if (l[i + 1] < 0) { end = l[i]; break; }
  F(mv, 0x0c) = F(mv, 0x18) = 0; F(mv, 0x10) = F(mv, 0x1c) = yaw; F(mv, 0x2c) = on & 1 ? 450 : on & 2 ? -450 : 0; F(mv, 0x34) = 0; I(mv, 0x24) = (on & 1 ? 8 : 0) | (on & 2 ? 16 : 0) | (on & 4 ? 4 : 0) | (on & 8 ? 2 : 0) | (on & 16 ? 131072 : 0);
  static float at[3]; if (!at[2]) sscanf(getenv("AT") ?: "-2100 -500 432.03125", "%f %f %f", at, at + 1, at + 2); if (k < -50) { memcpy(mv + 0x9c, at, 12); F(mv, 0x44) = F(mv, 0x48) = F(mv, 0x4c) = 0; } // a flat place: every case from there
  float top = F(mv, 0x3c); real(self, p, mv);
  if (k >= -2 && k < end) { fprintf(out, "M %d k %d on %d pos %.4f %.4f %.4f vel %.4f %.4f %.4f eye %.4f fl %d ducked %d ducking %d top %.2f\n", n, k, on, F(mv, 0x9c), F(mv, 0xa0), F(mv, 0xa4), F(mv, 0x44), F(mv, 0x48), F(mv, 0x4c), eye ? F(p, eye) : 0, I(p, 0x214), p[0xa7c], p[0xa7d], top); }
  if (k >= end) { fflush(out); n++; t = 0; }
}
static void *start(void *x) {
  while (!base) { dl_iterate_phdr(found, 0); usleep(20000); } sleep(3); u8 *fn = base + strtoul(getenv("PM") ?: "829460", 0, 16); void **v = (void **)(base + strtoul(getenv("VT") ?: "c5b8e8", 0, 16));
  for (int i = 2; i < 12; i++) if (v[i] == fn) { mprotect((void *)((uintptr_t)(v + i) & ~4095ul), 8192, PROT_READ | PROT_WRITE); theirs = v[i]; v[i] = hook; fprintf(out, "HOOKED %d\n", i); fflush(out); return 0; } fprintf(out, "no such function\n"); fflush(out); return 0;
}
__attribute__((constructor)) static void init(void) { char b[256] = {0}; FILE *f = fopen("/proc/self/cmdline", "r"); if (f) { fread(b, 1, 255, f); fclose(f); } if (!strstr(b, "srcds_linux64")) return; out = fopen(getenv("MOVE_OUT") ?: "/tmp/move.txt", "w"); pthread_t th; pthread_create(&th, 0, start, 0); }
