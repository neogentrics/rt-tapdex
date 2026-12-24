#!/usr/bin/env bash
# Installs the app in an iPhone simulator, checks that it stays running, hands it a made-up contact file and
# keeps pictures of the screen. Usage: simulator.sh App.app output-folder   (on a Mac with Xcode)
set -euo pipefail
app=$1; shots=$2; id=com.recontowers.tapdex
mkdir -p "$shots"
udid=$(xcrun simctl list devices available -j | node -e 'const d = JSON.parse(require("fs").readFileSync(0)).devices;
  const phones = Object.entries(d).filter(([k]) => k.includes("iOS")).sort().reverse().flatMap(([, v]) => v).filter((x) => x.name.startsWith("iPhone"));
  console.log(phones[0].udid)')
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
pid() { xcrun simctl launch "$udid" $id | awk '{print $2}'; }
alive() { kill -0 "$1" 2>/dev/null || { echo "the app stopped"; exit 1; }; }
first=$(pid); sleep 20; alive "$first"
xcrun simctl io "$udid" screenshot "$shots/1-start.png"
data=$(xcrun simctl get_app_container "$udid" $id data)
mkdir -p "$data/Documents/Inbox"
printf 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Maria Gonzalez\r\nORG:Lumen Print Studio\r\nEMAIL:maria@lumenprint.com\r\nEND:VCARD\r\n' > "$data/Documents/Inbox/maria.vcf"
xcrun simctl openurl "$udid" "file://$data/Documents/Inbox/maria.vcf" || echo "the simulator would not open the file"
sleep 8; alive "$first"
xcrun simctl io "$udid" screenshot "$shots/2-contact-file.png"
ls "$data/Documents/Inbox" "$data/Library" || true
echo "the app is still running"
