#!/bin/bash
# Synthetic stand-ins for photographed cards: text card on a coloured table, rotated and tilted.
names=("Ana Rivera|Studio Lumen|ana@lumen.test|+1 555 0142" "Ben Okafor|Okafor Legal|ben@okafor.test|+44 20 7946 0958" "Chloe Dubois|Atelier Nord|chloe@nord.test|+33 1 23 45 67 89" "Dev Patel|Patel Bakery|dev@patel.test|+91 98765 43210" "Elena Rossi|Rossi Design|elena@rossi.test|+39 06 1234 5678" "Frank Lee|Lee Plumbing|frank@lee.test|+1 555 0199")
bgs=("#8b5a2b" "#2f4f4f" "#d3d3d3" "#1b1b1b" "#7a8b6f" "#a0522d")
tl=("300,300 350,260" "280,320 330,300" "320,280 300,330" "260,260 310,280" "340,300 290,340" "300,250 360,300")
for i in 0 1 2 3 4 5; do
  IFS="|" read n co em ph <<< "${names[$i]}"
  convert -size 1050x600 xc:"#f4f1ea" -fill "#222" -font DejaVu-Sans-Bold -pointsize 64 -annotate +60+170 "$n" -font DejaVu-Sans -pointsize 40 -annotate +60+250 "$co" -pointsize 36 -annotate +60+420 "$em" -annotate +60+480 "$ph" -fill "#c0392b" -draw "rectangle 0,0 1050,24" card$i.png
  read a b <<< "${tl[$i]}"; ax=${a%,*}; ay=${a#*,}; bx=${b%,*}; by=${b#*,}
  convert -size 1600x1200 xc:"${bgs[$i]}" \( card$i.png -background none -virtual-pixel transparent +distort Perspective "0,0 $ax,$ay 1050,0 $((ax+1000-bx/10)),$((ay+bx/5)) 1050,600 $((ax+1050-by/6)),$((ay+640)) 0,600 $((ax+by/12)),$((ay+560))" \) -gravity center -composite -blur 0x0.8 photo$i.jpg
  echo "$n|$co|$em|$ph" > truth$i.txt
done
ls
