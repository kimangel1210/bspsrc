mkdir -p rec2
A=(ak47 m4a1 m4a1_silencer awp deagle glock usp_silencer hkp2000 p250 cz75a tec9 fiveseven elite revolver galilar famas aug sg556 ssg08 g3sg1 scar20 mac10 mp9 mp7 mp5sd ump45 p90 bizon nova xm1014 mag7 sawedoff m249 negev)
c=(); for g in "${A[@]}"; do for h in stand duck move air; do c+=("weapon_$g:$h"); done; done
N=4; for k in 0 1 2 3; do s=""; for ((i=k;i<${#c[@]};i+=N)); do s+="${s:+,}${c[i]}"; done; T=420 ./run.sh rec2/m$k $((27081+k)) "$s" & done; wait; echo finished > rec2/done
