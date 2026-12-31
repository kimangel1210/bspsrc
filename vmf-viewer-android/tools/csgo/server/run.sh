#!/bin/bash
# run.sh <name> <port> "<cases>"
cd "${SRV:?the folder with srcds_linux}"; export LD_LIBRARY_PATH=$PWD:$PWD/bin PROBE="$3" PROBE_OUT=$1.txt
timeout ${T:-55} env LD_PRELOAD=$SRV/../probe.so ./srcds_linux -game csgo -console -insecure -norestart -nohltv -nobreakpad -ip 127.0.0.1 -port $2 +sv_lan 1 -maxplayers_override 8 +sv_cheats 1 +game_type 0 +game_mode 0 +sv_hibernate_when_empty 0 +map ar_monastery +exec probe > $1.log 2>&1 </dev/null
