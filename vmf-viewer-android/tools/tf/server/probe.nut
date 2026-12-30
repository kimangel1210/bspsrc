if (!("PR" in getroottable())) { ::PR <- { i = -1, t = 0, bot = null, wait = 200, n = 0 }; }
IncludeScript("cases");
::W2 <- function(p, w) { p.Weapon_Switch(w); }
::Slot <- function(p, s) { for (local i = 0; i < 8; i++) { local w = NetProps.GetPropEntityArray(p, "m_hMyWeapons", i); if (w && w.GetSlot() == s) return w; } return null; }
::Give <- function(p, cls, def) {
  local old = Slot(p, 0); if (old) old.Destroy();
  local w = Entities.CreateByClassname(cls);
  NetProps.SetPropInt(w, "m_AttributeManager.m_Item.m_iItemDefinitionIndex", def); NetProps.SetPropBool(w, "m_AttributeManager.m_Item.m_bInitialized", true); NetProps.SetPropBool(w, "m_bValidatedAttachedEntity", true);
  w.SetTeam(p.GetTeam()); Entities.DispatchSpawn(w); p.Weapon_Equip(w); return w; }
::Think <- function() {
  local S = ::PR; S.n++; if (S.n % 100 == 1) printl("PROBE think " + S.n);
  if (!S.bot || !S.bot.IsValid()) { S.bot = null; for (local i = 1; i <= 8; i++) { local p = PlayerInstanceFromIndex(i); if (p && p.IsBotOfType(1337)) { S.bot = p; SendToServerConsole("nb_player_stop 1; tf_bot_reevaluate_class_in_spawnroom 0; nb_blind 1"); printl("PROBE bot " + p.GetPlayerClass() + " team " + p.GetTeam()); } } if (!S.bot && S.n % 200 == 60) SendToServerConsole("tf_bot_add 1 soldier red easy"); if (S.n > 6000) { printl("PROBE nobot"); SendToServerConsole("quit"); } return -1; }
  local p = S.bot; if (!p.IsAlive()) { if (S.n % 100 == 0) { printl("PROBE dead"); p.ForceRespawn(); } return -1; }
  if (S.wait > 0) { S.wait--; if (S.wait == 0) { S.i++; if (S.i >= CASES.len()) { printl("PROBE end"); SendToServerConsole("quit"); S.wait = 99999; return -1; }
      local c = CASES[S.i]; S.c <- c;
      if (("cls" in c) && p.GetPlayerClass() != c.cls) { p.SetPlayerClass(c.cls); NetProps.SetPropInt(p, "m_Shared.m_iDesiredPlayerClass", c.cls); p.ForceRespawn(); S.i--; S.wait = 60; return -1; }
      local r; while (r = Entities.FindByClassname(null, "tf_projectile_*")) r.Destroy();
      if ("give" in c) { S.w <- Give(p, c.give[0], c.give[1]); } else S.w <- Slot(p, ("slot" in c) ? c.slot : 0);
      p.Weapon_Switch(S.w); p.SetHealth(5000); p.SetAbsOrigin(Vector(c.pos[0], c.pos[1], c.pos[2])); p.SetAbsVelocity(Vector(0,0,0)); p.SnapEyeAngles(QAngle(c.pitch, c.yaw, 0)); NetProps.SetPropInt(p, "m_afButtonForced", 0); S.t = -70; }
    return -1; }
  local c = S.c; S.t++;
  if (S.t == -5) { S.w.SetClip1(S.w.GetMaxClip1()); p.SetHealth(5000); }
  if (S.t < 0) { return -1; }
  if (!S.w || !S.w.IsValid()) { S.w <- Slot(p, 0); printl("PROBE weapon again"); }
  local v = p.GetAbsVelocity(), o = p.GetOrigin(), f = p.GetFlags(), q = NetProps.GetPropVector(p, "m_Local.m_vecPunchAngle"), e = p.EyePosition();
  local s = format("P %d %d %.4f %.4f %.4f %.4f %.4f %.4f %d %.4f %.4f %d %d", S.i, S.t, o.x, o.y, o.z, v.x, v.y, v.z, f & 3, e.z - o.z, q.x, p.GetHealth(), S.w.Clip1());
  local r = null; while (r = Entities.FindByClassname(r, "tf_projectile_*")) { local a = r.GetOrigin(), rv = r.GetAbsVelocity(); s += format(" R %d %.4f %.4f %.4f %.3f %.3f %.3f", r.entindex(), a.x, a.y, a.z, rv.x, rv.y, rv.z); }
  printl(s);
  local b = 0; foreach (k in c.keys) if (S.t >= k[0] && S.t < k[1]) b = b | k[2];
  NetProps.SetPropInt(p, "m_afButtonForced", b);
  if (("vel" in c) && S.t == c.vel[0]) { local a = c.yaw * PI / 180; p.SetAbsVelocity(Vector(c.vel[1] * cos(a), c.vel[1] * sin(a), 0)); }
  if ("walk" in c) foreach (k in c.walk) if (S.t >= k[0] && S.t < k[1]) { local a = p.EyeAngles().y * PI / 180; p.GetLocomotionInterface().Approach(o + Vector(cos(a) * k[2] + sin(a) * k[3], sin(a) * k[2] - cos(a) * k[3], 0) * 500, 1); }
  if (("turn" in c) && S.t >= c.turn[0] && S.t <= c.turn[1]) p.SnapEyeAngles(QAngle(c.pitch, c.yaw + c.turn[2] * (S.t - c.turn[0]), 0));
  if ("snap" in c) foreach (k in c.snap) if (S.t == k[0]) p.SnapEyeAngles(QAngle(k[1], k[2], 0));
  if (S.t >= c.len) { NetProps.SetPropInt(p, "m_afButtonForced", 0); S.wait = 10; }
  return -1; }
::Boot <- function() { local e = Entities.FindByClassname(null, "tf_gamerules"); printl("PROBE ent " + e); AddThinkToEnt(e, "Think"); }

Boot(); printl("PROBE booted");
