if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::Y <- 0.0; ::D <- [0, 0]; }
::PORT <- Convars.GetInt("hostport") % 10; ::CASES <- []; foreach (i, w in ["galil", "famas", "sg552", "aug", "m249", "mac10", "tmp", "mp5navy", "ump45", "p90"]) if (i % 2 == ::PORT - 1) foreach (st in ["stand", "duck", "move", "air"]) ::CASES.push([w, st]);
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1; if (!::P || !::P.IsValid()) ::P = PlayerInstanceFromIndex(1); local p = ::P; p.SetHealth(100);
 if (::S == 0) { if (::I >= 0) printl("R " + ::CASES[::I][0] + " " + ::CASES[::I][1] + " shots " + ::D[0] + " flips " + ::D[1]); ::I++; ::D = [0, 0]; if (::I >= ::CASES.len()) { SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I]; if (!("O" in getroottable())) ::O <- p.GetOrigin(); p.SetAbsOrigin(::O); if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + c[0]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; ::L <- 0; ::G <- 0; ::U <- 0.0; return -1; }
 local c = ::CASES[::I], w = A(p); ::T++; local b = ::T > 90 ? 1 : 0; if (c[1] == "duck") b = b | 4; if (c[1] == "move") p.SetAbsVelocity(Vector(::T % 40 < 20 ? 120 : -120, 0, 0)); if (c[1] == "air") { p.SetAbsOrigin(::O + Vector(0,0,80)); p.SetAbsVelocity(Vector(0,0,6)); }
 if (w && ::T > 90) { local k = w.Clip1(), y = NetProps.GetPropVector(p, "m_Local.m_vecPunchAngle").y; if (k < ::L) { ::D[0]++; local g = y > 0 ? 1 : -1; if (::G && g != ::G) ::D[1]++; ::G = g; }
  w.SetClip1(30); ::L = 30; NetProps.SetPropVector(p, "m_Local.m_vecPunchAngle", Vector(0, 0, 0)); }
 NetProps.SetPropInt(p, "m_afButtonForced", b); if (::T >= 1900) ::S = 0; return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
