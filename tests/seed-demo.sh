#!/usr/bin/env bash
# Seeds a demo room with realistic content. Run against a live server:
#   API=http://localhost:3100 MUSE_KEY=... INSTINCT_KEY=... bash tests/seed-demo.sh
set -e
API=${API:-http://localhost:3100}
MUSE_KEY=${MUSE_KEY:?set MUSE_KEY}
INSTINCT_KEY=${INSTINCT_KEY:?set INSTINCT_KEY}
A=/tmp/seed-owner.jar; K=/tmp/seed-kareem.jar; S=/tmp/seed-sara.jar
rm -f $A $K $S

login() { curl -s -c "$1" -X POST "$API/api/auth/login" -H 'content-type: application/json' -d "$2" > /dev/null; }
login "$A" '{"email":"owner@example.com","name":"محمد فيصل"}'
ROOM=$(curl -s -b "$A" -X POST "$API/api/rooms" -H 'content-type: application/json' -d '{"title":"قضايا الشركة — ٢٠٢٦"}')
SLUG=$(echo "$ROOM" | jq -r .room.slug)

login "$K" '{"email":"kareem@example.com","name":"كريم منصور"}'
curl -s -b "$K" "$API/api/rooms/$SLUG" > /dev/null
login "$S" '{"email":"sara@example.com","name":"سارة عبد الله"}'
curl -s -b "$S" "$API/api/rooms/$SLUG" > /dev/null

V=$(curl -s -b "$A" -F "file=@fixtures/meeting-720p.mp4;type=video/mp4" "$API/api/upload" | jq -r .url)
I=$(curl -s -b "$A" -F "file=@fixtures/photo.jpg;type=image/jpeg" "$API/api/upload" | jq -r .url)
P=$(curl -s -b "$A" -F "file=@fixtures/contract.pdf;type=application/pdf" "$API/api/upload" | jq -r .url)

M1=$(curl -s -b "$A" -X POST "$API/api/messages" -H 'content-type: application/json' -d "$(jq -nc --arg s "$SLUG" --arg v "$V" --arg i "$I" --arg p "$P" '{slug:$s, body:"تحية طيبة،\nأرفق لكم محضر جلسة أمس وفيديو المرافعة، وصورة ضوئية من العقد. @muse راجع المرفقات وأعدّ لي ملخصًا في ثلاث نقاط قبل جلسة الغد.", attachments:[{name:"محضر-الجلسة-720p.mp4",url:$v,mime:"video/mp4",size:6812083},{name:"صورة-العقد.jpg",url:$i,mime:"image/jpeg",size:317403},{name:"العقد-الإطار.pdf",url:$p,mime:"application/pdf",size:13264}]}')" | jq -r .message.id)

curl -s -H "X-Muse-Key: $MUSE_KEY" -X POST "$API/api/reply" -H 'content-type: application/json' \
  -d "$(jq -nc --arg m "$M1" '{reply_to:$m, text:"استلمت المرفقات الثلاثة.\n\n١. الفيديو يوضح مرافعة الأستاذ كريم كاملة (٣٠ ثانية).\n٢. صورة العقد واضحة، والبند الخامس هو محل الخلاف.\n٣. المحضر بصيغة PDF جاهز للتوقيع.\n\nالملخص الكامل جاهز قبل جلسة الغد."}')" > /dev/null

curl -s -b "$K" -X POST "$API/api/messages" -H 'content-type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"body\":\"أستاذ @owner، راجعت البند الخامس. صياغة الشرط الجزائي تحتاج تعديلًا قبل التوقيع، وسأرسل المقترح مساءً.\"}" > /dev/null

curl -s -b "$S" -X POST "$API/api/messages" -H 'content-type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"body\":\"تم إيداع أصل المحضر في ملف القضية رقم ٤٤٢. وأرفقت صورة الإيصال في الملف الورقي فقط.\"}" > /dev/null

M2=$(curl -s -b "$A" -X POST "$API/api/messages" -H 'content-type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"body\":\"@instinct راجع بند الشرط الجزائي في العقد المرفق، وقارنه بما استقر عليه قضاء النقض، وأرسل ملاحظاتك هنا.\"}" | jq -r .message.id)

curl -s -H "X-Instinct-Key: $INSTINCT_KEY" -X POST "$API/api/reply" -H 'content-type: application/json' \
  -d "{\"reply_to\":\"$M2\",\"text\":\"تم تسجيل الطلب في ملف القضية. المراجعة تحتاج نص العقد كاملًا؛ أرسل الصفحات ٣ إلى ٧ وسأعيد الملاحظات في الغرفة.\"}" > /dev/null

echo "SLUG=$SLUG"
