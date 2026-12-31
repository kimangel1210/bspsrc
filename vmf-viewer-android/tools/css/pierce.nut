if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::K <- 0; ::SP <- []; srand(Convars.GetInt("hostport")); }
::CASES <- ["ak47", "m4a1", "awp", "deagle", "glock", "usp"];
::EV <- { function OnGameEvent_bullet_impact(d) { if (::S == 3) printl(format("I %d %d %.3f %.3f %.3f", ::I, ::K, d.x, d.y, d.z)); } function OnGameEvent_weapon_fire(d) { if (::S == 3) { ::K++; local e = ::P.EyePosition(), a = ::P.EyeAngles(); printl(format("F %d %d %.3f %.3f %.3f %.3f %.3f", ::I, ::K, e.x, e.y, e.z, a.x, a.y)); } } };
__CollectGameEventCallbacks(::EV);
::M <- 0x4600400B;
::Tr <- function(a, b) { local t = { start = a, end = b, mask = ::M, ignore = ::P }; TraceLineEx(t); foreach (k, v in { startsolid = false, surface_flags = 0, surface_props = -1, surface_name = "?" }) if (!(k in t)) t[k] <- v; return t; }
::Fwd <- function(x, y) { x = x * PI / 180; y = y * PI / 180; return Vector(cos(x) * cos(y), cos(x) * sin(y), -sin(x)); }
// the first wall along d and how thick it is: [thickness, entry, exit, surface in, surface out] or null
::Wall <- function(e, d) { local t = Tr(e, e + d * 3000); if (!t.hit || t.startsolid || (t.surface_flags & 4)) return null;
 for (local i = 1; i <= 5; i++) { local q = t.pos + d * (i * 24.0), u = Tr(q, q + d * 0.03); if (u.startsolid) continue; local b = Tr(q, t.pos); if (b.startsolid || !b.hit) return null; return [(b.pos - t.pos).Length(), t.pos, b.pos, t.surface_props, b.surface_props, t.surface_name]; } return null; }
::MODE <- Convars.GetInt("hostport") % 10;
::PW <- [39.0, 35.0, 45.0, 30.0, 21.0, 15.0];
::Good <- function(w, d) { local r = w[0] / ::PW[::I], a = w[3], b = w[4]; if (::MODE == 1) { if (a != 30 || b != 30 || r < 0.29 || r > 0.44) return false; } else if (::MODE == 2) { if (a == 30 || a == 54 || a == 0 || a == 14 || a == 13 || r > 3) return false; } else { if (!((a == 14 && b != 14) || (b == 14 && a != 14) || (a == 0 && b == 0) || (a == 14 && r > 1.8)) || r > 3.2) return false; }
 local n = Tr(w[2] + d * 1.0, w[2] + d * 400.0); return n.hit && !n.startsolid; }
::R <- function(a, b) { return a + (b - a) * rand() / RAND_MAX.tofloat(); }
::Think <- function() { ::N++; if (::N < 500) return -1; if (!::P || !::P.IsValid()) { ::P = PlayerInstanceFromIndex(1); foreach (c in ["info_player_terrorist", "info_player_counterterrorist", "prop_physics_multiplayer", "prop_physics", "func_buyzone", "func_bomb_target", "light_spot", "info_node"]) { local e = null; while (e = Entities.FindByClassname(e, c)) ::SP.push(e.GetOrigin()); } printl("PROBE spots " + ::SP.len()); }
 local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { SendToServerConsole("quit"); ::S = 9; return -1; }
  if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + ::CASES[::I]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); return -1; }
 local w = NetProps.GetPropEntity(p, "m_hActiveWeapon"); ::T++;
 if (w && ::T > 90) { w.SetClip1(7); NetProps.SetPropFloat(w, "m_flNextPrimaryAttack", 0.0); NetProps.SetPropFloat(w, "m_fAccuracyPenalty", 0.0); NetProps.SetPropVector(p, "m_Local.m_vecPunchAngle", Vector(0, 0, 0)); NetProps.SetPropInt(p, "m_afButtonForced", ::T % 2);
  if (::T % 2) { p.SetMoveType(8, 0); p.SetAbsVelocity(Vector(0, 0, 0)); local best = null, bo = null, ba = null;
   for (local k = 0; k < 40 && !best; k++) { local o = ::SP[rand() % ::SP.len()] + Vector(R(-250, 250), R(-250, 250), R(4, 60)), a = [R(-25, 25), R(-180, 180)], e = o + Vector(0, 0, 64), t0 = Tr(e, e + Vector(0, 0, 1)); if (t0.startsolid) continue; local w2 = Wall(e, Fwd(a[0], a[1])); if (w2 && Good(w2, Fwd(a[0], a[1]))) { best = w2; bo = o; ba = a; } }
   if (best) { p.SetAbsOrigin(bo); p.SnapEyeAngles(QAngle(ba[0], ba[1], 0)); printl(format("W %d %d %.3f %.2f %.2f %.2f %.2f %.2f %.2f %d %d %s", ::I, ::K + 1, best[0], best[1].x, best[1].y, best[1].z, best[2].x, best[2].y, best[2].z, best[3], best[4], best[5])); } else NetProps.SetPropInt(p, "m_afButtonForced", 0); } }
 if (::T >= 1500) ::S = 0; return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
