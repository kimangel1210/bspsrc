if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; }
::CASES <- ["famas", "m3", "xm1014"];
::EV <- { function OnGameEvent_bullet_impact(d) { if (::S == 3 && ::I > 0) { local e = ::P.EyePosition(), v = Vector(d.x - e.x, d.y - e.y, d.z - e.z); printl(format("B %d %d %.4f %.4f", ::I, ::T, v.x / v.y, v.z / v.y)); } } };
__CollectGameEventCallbacks(::EV);
::Think <- function() { ::N++; if (::N < 500) return -1; if (!::P || !::P.IsValid()) { ::P = PlayerInstanceFromIndex(1); foreach (n in ["357sig", "57mm", "556mm_box", "buckshot", "45acp", "9mm"]) printl("V " + n + " " + Convars.GetStr("ammo_" + n + "_max")); } local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I > 2) { SendToServerConsole("quit"); ::S = 9; return -1; } if (!("X" in getroottable())) ::X <- SpawnEntityFromTable("player_weaponstrip", { targetname = "strip" }); EntFireByHandle(::X, "Strip", "", 0, p, p); local q = { targetname = "eq" + ::I, spawnflags = 1 }; q["weapon_" + ::CASES[::I]] <- "1"; local e = SpawnEntityFromTable("game_player_equip", q); EntFireByHandle(e, "Use", "", 0.1, p, p); ::S = 3; ::T = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); return -1; }
 local w = NetProps.GetPropEntity(p, "m_hActiveWeapon"); ::T++; if (!w) return -1; local b = 0; p.SnapEyeAngles(QAngle(0, 90, 0));
 if (::I == 0) { if (::T == 120) b = 2048; if (::T > 160 && ::T % 60 == 0) b = 1; if (::T > 160) { local q = NetProps.GetPropVector(p, "m_Local.m_vecPunchAngle"); printl(format("Q %d %.3f %.3f %d %d", ::T, q.x, q.y, w.Clip1(), NetProps.GetPropInt(p, "m_iShotsFired"))); } }
 else if (::T > 100) { NetProps.SetPropFloat(w, "m_fAccuracyPenalty", 0.15); NetProps.SetPropVector(p, "m_Local.m_vecPunchAngle", Vector(0, 0, 0)); w.SetClip1(6); if (::T % 70 == 0) { NetProps.SetPropFloat(w, "m_flNextPrimaryAttack", 0.0); b = 1; } }
 if (::T >= 700) ::S = 0; NetProps.SetPropInt(p, "m_afButtonForced", b); return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");