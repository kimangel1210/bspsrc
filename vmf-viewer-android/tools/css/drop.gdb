set pagination off
set confirm off
set breakpoint pending on
handle SIGUSR1 SIGPIPE SIG33 SIGPWR SIGXCPU nostop noprint pass
break _ZN14CBaseAnimating12SetBodygroupEii if $esi == 77
run
set $p = $rdi
set $w = ((void*(*)(void*))_ZNK20CBaseCombatCharacter15GetActiveWeaponEv)($p)
printf "PLAYER %p WEAPON %p\n", $p, $w
delete
call ((int(*)(void*,void*,int,int))_ZN9CCSPlayer12CSWeaponDropEP17CBaseCombatWeaponbb)($p,$w,1,1)
continue
quit
