# SARAN · Album Visualizer

เว็บแนวเดียวกับ [spotify-visualiser](https://github.com/J0SUKE/spotify-visualiser) แต่เป็น **อัลบั้มของศิลปินที่เราเลือกเอง (เช่น Saran)** และ **กดฟังเพลงได้จริง** จากไฟล์ที่โฮสต์เอง พร้อม visualizer 3 มิติที่ขยับตามเสียงเพลงจริง

เลือกอัลบั้ม → คลิกเพลง → ฟัง + ดูภาพ react ตามเสียง

## เทคโนโลยี

- **Vite + TypeScript** — โครงโปรเจกต์ (เหมือนเว็บต้นฉบับ)
- **Three.js** — กราฟิก 3D (ปกอัลบั้มลอย + แถบสเปกตรัมรอบวง + อนุภาค)
- **Web Audio API** — `AnalyserNode` อ่านคลื่นความถี่เสียงสด ๆ ไปขับภาพ
- ไม่มี backend, ไม่ต้องล็อกอิน, ไม่พึ่ง Spotify

## รันโปรเจกต์

```bash
npm install
npm run dev
```

เปิดเบราว์เซอร์ตามลิงก์ที่ขึ้น (ปกติ http://localhost:5173)

build สำหรับ deploy (เช่นขึ้น Vercel/Netlify):

```bash
npm run build      # ออกไฟล์ที่ dist/
npm run preview    # ลองดู build จริง
```

## เพิ่มเพลงจริง

ใส่ไฟล์ `.mp3` + `cover.jpg` ใน `public/music/<album-id>/` แล้วแก้รายการที่
[`src/data/albums.ts`](src/data/albums.ts) — รายละเอียดเต็มอยู่ใน
[`public/music/README.md`](public/music/README.md)

> ก่อนใส่ไฟล์ กดเพลงไหนก็จะเล่น **เสียงเดโม** ที่สังเคราะห์ในเบราว์เซอร์ ให้เห็น visualizer ทำงานได้ทันที (หรือกดปุ่ม “เล่นเสียงเดโม” มุมขวาบน)

## โครงสร้างโค้ด

```
src/
├── main.ts                  เชื่อมทุกส่วน + render loop
├── types.ts                 Album / Track
├── data/albums.ts           ⭐ แก้ที่นี่เพื่อเพิ่มศิลปิน/อัลบั้ม/เพลง
├── audio/AudioEngine.ts     Web Audio: เล่นไฟล์ + analyser + เสียงเดโม
├── visual/Visualizer.ts     Three.js scene ที่ react ตามเสียง
├── ui/UI.ts                 หน้าเลือกอัลบั้ม + รายชื่อเพลง + แถบ now-playing
└── style.css
```

## ปรับแต่งต่อได้

- เปลี่ยนสีธีมต่ออัลบั้มที่ฟิลด์ `accent` ใน `albums.ts`
- ปรับรูปทรง/เอฟเฟกต์ visualizer ใน `Visualizer.ts` (จำนวนแถบ, อนุภาค, การ map ความถี่)
- เพิ่มฟีเจอร์ เช่น shuffle, ค้นหา, เนื้อเพลง ได้ใน `UI.ts`

## ⚠️ ลิขสิทธิ์เพลง

โฮสต์เฉพาะเพลงที่คุณเป็นเจ้าของหรือได้รับอนุญาต ดู `public/music/README.md`
# Spotify-card-play
