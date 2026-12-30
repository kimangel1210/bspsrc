if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; }
::CASES <- [["awp", 0, 0], ["deagle", 0, 0], ["awp", 210, 0], ["awp", 150, 0], ["awp", 110, 0], ["awp", 72, 0], ["awp", 40, 0], ["awp", 0, 1], ["m4a1", 230, 0], ["m4a1", 115, 0], ["glock", 250, 0], ["deagle", 0, 1], ["awp", 0, 2]];
::EV <- { function OnGameEvent_bullet_impact(d) { if (::S == 3) { local e = ::P.EyePosition(); printl(format("I %d %d %.2f %.2f %.2f %.2f %.2f %.2f", ::I, ::T, d.x - e.x, d.y - e.y, d.z - e.z, ::P.GetAbsVelocity().Length2D(), 0, 0)); } } };
__CollectGameEventCallbacks(::EV);
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1;
 if (!::P || !::P.IsValid()) ::P = PlayerInstanceFromIndex(1); local p = ::P; p.SetHealth(100);
 if (::N == 501) foreach (n in ["ammo_762mm_max", "ammo_556mm_max", "ammo_338mag_max", "ammo_50AE_max", "ammo_9mm_max", "ammo_45acp_max"]) printl("PROBE " + n + " " + Convars.GetStr(n));
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I]; if (!("O" in getroottable())) ::O <- p.GetOrigin(); p.SetAbsOrigin(::O); if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + c[0]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; p.SnapEyeAngles(QAngle(0, 90, 0)); return -1; }
 local c = ::CASES[::I], w = A(p); ::T++; local b = 0;
 if (w && ::T > 90) { b = ::T % 2; w.SetClip1(7); NetProps.SetPropFloat(w, "m_flNextPrimaryAttack", 0.0); NetProps.SetPropFloat(w, "m_fAccuracyPenalty", 0.0); NetProps.SetPropVector(p, "m_Local.m_vecPunchAngle", Vector(0, 0, 0)); NetProps.SetPropInt(p, "m_iShotsFired", 0); if (c[2] != 2) NetProps.SetPropInt(w, "m_weaponMode", 0); }
 if (c[2] == 2) b = b | 4; if (c[1]) p.SetAbsVelocity(Vector((::T / 8).tointeger() % 2 ? c[1] : -c[1], 0, 0)); if (c[2] == 1) { p.SetAbsOrigin(::O + Vector(0, 0, 60)); p.SetAbsVelocity(Vector(0, 0, 6)); }
 NetProps.SetPropInt(p, "m_afButtonForced", b); if (::T >= 600) { ::S = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); }
 return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
