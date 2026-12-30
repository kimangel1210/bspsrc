if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::L <- ""; }
// [weapon, what, ticks]
::CASES <- [["deagle", "punch", 300], ["ak47", "drop", 420], ["ak47", "ladder", 260], ["awp", "hold", 520], ["ak47", "empty", 520], ["glock", "empty", 520], ["deagle", "dry", 300], ["awp", "zoompen", 260]];
::EV <- { function OnGameEvent_bullet_impact(d) { if (::S == 3 && ::CASES[::I][1] == "punch") { local e = ::P.EyePosition(), a = ::P.EyeAngles(); printl(format("I %d %d %.2f %.2f %.2f eye %.3f %.3f", ::I, ::T, d.x - e.x, d.y - e.y, d.z - e.z, a.x, a.y)); } } function OnGameEvent_weapon_fire(d) { if (::S == 3) printl("F " + ::I + " " + ::T); } function OnGameEvent_weapon_fire_on_empty(d) { if (::S == 3) printl("E " + ::I + " " + ::T); } };
__CollectGameEventCallbacks(::EV);
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1; if (!::P || !::P.IsValid()) ::P = PlayerInstanceFromIndex(1); local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I]; if (!("O" in getroottable())) ::O <- p.GetOrigin(); p.SetMoveType(2, 0); p.SetAbsOrigin(::O); if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + c[0]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; ::L = ""; NetProps.SetPropInt(p, "m_afButtonForced", 0); p.SnapEyeAngles(QAngle(0, 90, 0)); return -1; }
 local c = ::CASES[::I], w = A(p), k = c[1]; ::T++; local b = 0;
 if (w) {
  if (k == "punch") { b = (::T > 100 && ::T % 30 == 0) ? 1 : 0; NetProps.SetPropFloat(w, "m_fAccuracyPenalty", 0.0); NetProps.SetPropVector(p, "m_Local.m_vecPunchAngle", ::T > 200 ? Vector(-10, 5, 0) : Vector(0, 0, 0)); }
  if (k == "drop") { if (::T == 120) p.SetAbsOrigin(::O + Vector(0, 0, 60)); if (::T == 220) p.SetAbsOrigin(::O + Vector(0, 0, 260)); if (::T == 330) p.SetAbsOrigin(::O + Vector(0, 0, 20)); }
  if (k == "ladder") { if (::T == 120) p.SetMoveType(9, 0); if (::T > 120 && ::T < 170) p.SetAbsVelocity(Vector(0, 0, ::T > 150 ? 100 : 0)); if (::T == 170) p.SetMoveType(2, 0); }
  if (k == "hold") { if (::T == 100 || ::T == 130) b = 2048; if (::T > 200) b = 1; }
  if (k == "empty") { if (::T == 90) { w.SetClip1(2); for (local j = 0; j < 16; j++) NetProps.SetPropIntArray(p, "m_iAmmo", 90, j); } if (::T > 100 && ::T < 200) b = c[0] == "glock" ? ::T % 2 : 1; }
  if (k == "dry") { if (::T == 90) w.SetClip1(0); if (::T > 100) b = 1; if (::T > 200) b = ::T % 2; }
  if (k == "zoompen") { if (::T == 100) b = 2048; }
  local s = "seq " + NetProps.GetPropInt(NetProps.GetPropEntityArray(p, "m_hViewModel", 0), "m_nSequence") + " clip " + w.Clip1() + " mode " + NetProps.GetPropInt(w, "m_weaponMode") + " fov " + NetProps.GetPropInt(p, "m_iFOV") + " rate " + NetProps.GetPropFloat(p, "m_flFOVRate") + " rel " + NetProps.GetPropInt(w, "m_bInReload") + " next " + format("%.3f", NetProps.GetPropFloat(w, "m_flNextPrimaryAttack"));
  if (s != ::L && k != "punch" && ::T > 85) { printl("Z " + ::I + " " + ::T + " " + format("%.3f", Time()) + " " + s); ::L = s; }
  if ((k == "drop" || k == "ladder" || k == "zoompen") && ::T > 98) printl(format("J %d %d %.5f z %.1f v %.1f f %d m %d", ::I, ::T, NetProps.GetPropFloat(w, "m_fAccuracyPenalty"), p.GetOrigin().z, p.GetAbsVelocity().z, p.GetFlags() & 1, p.GetMoveType())); }
 NetProps.SetPropInt(p, "m_afButtonForced", b); if (::T >= c[2]) ::S = 0; return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
