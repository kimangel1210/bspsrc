if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::L <- ""; }
// [weapon, [[tick, button]...], length]; 1 fire, 2048 right, 8192 reload
::K <- function(a, b, k) { return [a, b, k]; }
::CASES <- [
 ["ak47", [K(100, 102, 1), K(140, 142, 8192), K(420, 440, 1)], 460], ["m4a1", [K(110, 112, 1), K(150, 152, 8192), K(450, 452, 2048), K(640, 642, 1), K(670, 672, 2048)], 860],
 ["awp", [K(130, 132, 2048), K(180, 182, 2048), K(230, 232, 1), K(420, 422, 2048), K(450, 452, 2048), K(480, 482, 2048), K(520, 522, 8192)], 820],
 ["deagle", [K(110, 112, 1), K(150, 152, 8192), K(400, 520, 1)], 540], ["glock", [K(110, 112, 2048), K(150, 160, 1), K(250, 252, 1), K(300, 302, 8192), K(520, 522, 2048), K(560, 562, 1)], 600],
 ["usp", [K(110, 112, 1), K(130, 132, 8192), K(370, 372, 2048), K(620, 622, 1), K(640, 642, 2048), K(860, 862, 1)], 880] ];
::EV <- { function OnGameEvent_weapon_fire(d) { if (::S == 3) printl("F " + ::I + " " + ::T); } };
__CollectGameEventCallbacks(::EV);
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1;
 if (!::P || !::P.IsValid()) ::P = PlayerInstanceFromIndex(1); local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I];
  if (!("O" in getroottable())) ::O <- p.GetOrigin(); for (local k = 0; k < 16; k++) NetProps.SetPropIntArray(p, "m_iAmmo", 0, k); p.SetAbsOrigin(::O); if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + c[0]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; ::L = ""; p.SnapEyeAngles(QAngle(-20, 90, 0)); return -1; }
 local c = ::CASES[::I], w = A(p); ::T++; local b = 0; foreach (k in c[1]) if (::T >= k[0] && ::T < k[1]) b = b | k[2]; NetProps.SetPropInt(p, "m_afButtonForced", b);
 if (::T == 90 || ::T == 145) for (local k = 0; k < 16; k++) NetProps.SetPropIntArray(p, "m_iAmmo", 90, k);
 if (w) { local vm = NetProps.GetPropEntityArray(p, "m_hViewModel", 0), am = ""; if (::T == 80) { for (local k = 1; k < 12; k++) am += NetProps.GetPropIntArray(p, "m_iAmmo", k) + ","; }
  local s = w.GetClassname() + " seq " + (vm ? NetProps.GetPropInt(vm, "m_nSequence") : -1) + " clip " + w.Clip1() + " mode " + NetProps.GetPropInt(w, "m_weaponMode") + " fov " + NetProps.GetPropInt(p, "m_iFOV") + " max " + NetProps.GetPropFloat(p, "m_flMaxspeed") + " rel " + NetProps.GetPropInt(w, "m_bInReload") + " next " + format("%.3f", NetProps.GetPropFloat(w, "m_flNextPrimaryAttack")) + " next2 " + format("%.3f", NetProps.GetPropFloat(w, "m_flNextSecondaryAttack")) + " pnext " + format("%.3f", NetProps.GetPropFloat(p, "m_flNextAttack")) + am;
  if (s != ::L) { printl("Z " + ::I + " " + ::T + " t " + format("%.3f", Time()) + " " + s); ::L = s; } }
 if (::T >= c[2]) { ::S = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); }
 return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
