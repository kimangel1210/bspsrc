// recoil and timing of any guns, a third of them on each port. usage: tools/css/README.md
if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::L <- ""; }
::ALL <- [["galil", 1], ["famas", 1], ["sg552", 1], ["aug", 1], ["m249", 1], ["mac10", 1], ["tmp", 1], ["mp5navy", 1], ["ump45", 1], ["p90", 1], ["g3sg1", 1], ["sg550", 1], ["scout", 0], ["m3", 1], ["xm1014", 1], ["p228", 0], ["fiveseven", 0], ["elite", 0]];
::PORT <- Convars.GetInt("hostport") % 10; ::CASES <- [];
foreach (i, g in ::ALL) if (i % 3 == ::PORT - 1) { foreach (s in ["stand", "stand", "duck", "move", "air"]) ::CASES.push([g[0], s, g[1]]); ::CASES.push([g[0], "times", g[1]]); }
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1; if (!::P || !::P.IsValid()) ::P = PlayerInstanceFromIndex(1); local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I]; if (!("O" in getroottable())) ::O <- p.GetOrigin(); p.SetAbsOrigin(::O); if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + c[0]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; ::L = ""; NetProps.SetPropInt(p, "m_afButtonForced", 0); p.SnapEyeAngles(QAngle(0, 90, 0)); return -1; }
 local c = ::CASES[::I], w = A(p), m = c[1]; ::T++; local b = 0; if (!w) { if (::T > 200) ::S = 0; return -1; }
 if (m != "times") {
  if (::T > 100 && ::T < 200) b = c[2] ? 1 : (::T % 2); if (m == "duck") b = b | 4; if (m == "move") p.SetAbsVelocity(Vector(::T % 40 < 20 ? 120 : -120, 0, 0)); if (m == "air") { p.SetAbsOrigin(::O + Vector(0, 0, 80)); p.SetAbsVelocity(Vector(0, 0, 6)); }
  if (::T == 1) printl("C " + ::I + " " + c[0] + " " + m); if (::T > 98) { local q = NetProps.GetPropVector(p, "m_Local.m_vecPunchAngle"); printl(format("T %d %d %.4f %.4f %d %d %.5f %d", ::I, ::T, q.x, q.y, NetProps.GetPropInt(p, "m_iShotsFired"), w.Clip1(), NetProps.GetPropFloat(w, "m_fAccuracyPenalty"), p.GetFlags() & 3)); }
  if (::T >= 230) ::S = 0;
 } else {
  if (::T == 1) for (local k = 0; k < 16; k++) NetProps.SetPropIntArray(p, "m_iAmmo", 200, k);
  if (::T == 130 || ::T == 170 || ::T == 210) b = 2048; if (::T == 250) b = 1; if (::T == 330) { w.SetClip1(w.Clip1() - 2); } if (::T >= 330 && ::T < 334) b = 8192; if (::T == 760) b = 2048; if (::T >= 800 && ::T < 960) b = c[2] ? 1 : (::T % 2);
  local vm = NetProps.GetPropEntityArray(p, "m_hViewModel", 0), s = "seq " + (vm ? NetProps.GetPropInt(vm, "m_nSequence") : -1) + " clip " + w.Clip1() + " mode " + NetProps.GetPropInt(w, "m_weaponMode") + " fov " + NetProps.GetPropInt(p, "m_iFOV") + " rate " + NetProps.GetPropFloat(p, "m_Local.m_flFOVRate") + " rel " + NetProps.GetPropInt(w, "m_bInReload") + " next " + format("%.3f %.3f %.3f", NetProps.GetPropFloat(w, "m_flNextPrimaryAttack"), NetProps.GetPropFloat(w, "m_flNextSecondaryAttack"), NetProps.GetPropFloat(p, "m_flNextAttack"));
  if (s != ::L) { printl("Z " + c[0] + " " + ::T + " " + format("%.3f", Time()) + " " + s); ::L = s; }
  if (::T >= 1000) ::S = 0;
 }
 NetProps.SetPropInt(p, "m_afButtonForced", b); return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
