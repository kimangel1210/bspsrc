if (!("N" in getroottable())) { ::N <- 0; ::T <- 0; ::P <- null; ::I <- -1; ::S <- 0; ::Q <- 0; }
::CASES <- [];
foreach (w in ["ak47", "m4a1", "awp", "deagle", "glock", "usp"]) foreach (st in (w == "ak47" ? ["stand", "stand", "stand", "duck", "move", "air"] : ["stand", "stand", "duck", "move", "air"])) ::CASES.push([w, st]);
::EV <- { function OnGameEvent_bullet_impact(d) { if (::S == 3) printl(format("I %d %d %.2f %.2f %.2f", ::I, ::T, d.x, d.y, d.z)); } };
__CollectGameEventCallbacks(::EV);
::A <- function(p) { return NetProps.GetPropEntity(p, "m_hActiveWeapon"); }
::Think <- function() { ::N++; if (::N < 500) return -1;
 if (!::P || !::P.IsValid()) { ::P = PlayerInstanceFromIndex(1); ::Q = 0; }
 local p = ::P; p.SetHealth(100);
 if (::S == 0) { ::I++; if (::I >= ::CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); ::S = 9; return -1; }
  local c = ::CASES[::I], w = null; while (w = Entities.FindByClassname(w, "weapon_*")) { if (w.GetOwner() == p || !w.GetOwner()) { } }
  local l = []; w = null; while (w = Entities.FindByClassname(w, "weapon_*")) if (w.GetClassname() != "weapon_knife" && (w.GetOwner() == p || w.GetOwner() == null)) l.push(w); foreach (x in l) x.Destroy();
  if (!("O" in getroottable())) ::O <- p.GetOrigin(); p.SetAbsOrigin(::O); p.SetAbsVelocity(Vector(0,0,0)); SpawnEntityFromTable("weapon_" + c[0], { origin = ::O + Vector(0,0,20) }); ::S = 1; ::T = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); return -1; }
 local c = ::CASES[::I], w = A(p); ::T++;
 if (::S == 1) { if (::T == 20) printl("C " + ::I + " " + c[0] + " " + c[1] + " active " + (w ? w.GetClassname() : "none")); if (::T == 20 && (!w || w.GetClassname() != "weapon_" + c[0])) { local x = null; while (x = Entities.FindByClassname(x, "weapon_" + c[0])) if (x.GetOwner() == p) { NetProps.SetPropEntity(p, "m_hActiveWeapon", x); } } if (::T >= 110) { ::S = 3; ::T = 0; p.SnapEyeAngles(QAngle(-20, 90, 0)); } return -1; }
 if (::S == 3) { local semi = !(c[0] == "ak47" || c[0] == "m4a1"), n = c[0] == "awp" ? 330 : 230, b = 0;
  if (c[1] == "duck") b = b | 4; if (::T > 30 && ::T < n - 60) b = b | (semi ? (::T % 2) : 1);
  if (c[1] == "move") p.SetAbsVelocity(Vector(::T % 40 < 20 ? 120 : -120, 0, 0)); if (c[1] == "air") { local o = p.GetOrigin(); p.SetAbsOrigin(::O + Vector(0,0,80)); p.SetAbsVelocity(Vector(0,0,6)); }
  NetProps.SetPropInt(p, "m_afButtonForced", b); local q = NetProps.GetPropVector(p, "m_Local.m_vecPunchAngle");
  printl(format("T %d %d %.4f %.4f %d %d %.5f %d", ::I, ::T, q.x, q.y, NetProps.GetPropInt(p, "m_iShotsFired"), w ? w.Clip1() : -1, w ? NetProps.GetPropFloat(w, "m_fAccuracyPenalty") : 0, p.GetFlags() & 3));
  if (::T >= n) { ::S = 0; NetProps.SetPropInt(p, "m_afButtonForced", 0); } }
 return -1; }
AddThinkToEnt(Entities.First(), "Think"); printl("PROBE booted");
