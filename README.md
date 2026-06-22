# SARAN · Album Visualizer

เว็บแนวเดียวกับ [spotify-visualiser](https://github.com/J0SUKE/spotify-visualiser) — ล็อกอิน Spotify → ค้นหาศิลปิน (เริ่มที่ Saran) → เลือกอัลบั้มจริง → **กดฟังเพลงเต็ม** พร้อม visualizer 3 มิติ

> ดึงอัลบั้ม/เพลงจาก Spotify โดยตรง ไม่ต้องอัปโหลดไฟล์เอง

## เทคโนโลยี

- **Vite + TypeScript** — โครงโปรเจกต์
- **Spotify OAuth (PKCE)** — ล็อกอินฝั่ง browser ล้วน ไม่ต้องมี backend/secret
- **Spotify Web API** — ค้นหาศิลปิน, ดึงอัลบั้ม, ดึงรายชื่อเพลง, สั่งเล่น
- **Spotify Web Playback SDK** — เล่นเพลงเต็มในเบราว์เซอร์ (ต้อง Premium)
- **Three.js** — กราฟิก 3D (ปกอัลบั้มลอย + แถบสเปกตรัม + อนุภาค)

## ⚠️ ข้อจำกัดสำคัญของ visualizer

Spotify **ไม่เปิดให้อ่านข้อมูลเสียงดิบ** (เพลงเข้ารหัส DRM/EME) และ **ปิด Audio Analysis/Features API สำหรับ app ใหม่** ตั้งแต่ พ.ย. 2024 → visualizer จึง **ขยับแบบ generative + sync กับสถานะการเล่น** (เล่น/หยุด, ตำแหน่งเพลง, สีตามอัลบั้ม) ไม่ได้เด้งตามคลื่นเสียงจริงรายบีต
ถ้าต้องการให้เด้งตามเสียงจริง ต้องโฮสต์ไฟล์เพลงเองแล้วใช้ Web Audio API (เป็นอีกแนวทางหนึ่ง)

## ตั้งค่า 1 ครั้ง (จำเป็น)

1. ไปที่ [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) → **Create app** (ฟรี)
2. ใส่ **Redirect URI** ให้ตรงเป๊ะ:
   - dev: `http://127.0.0.1:5173/`  ← ต้องเป็น `127.0.0.1` ไม่ใช่ `localhost`
   - prod: `https://your-site.vercel.app/`
3. เลือกใช้ **Web Playback SDK** + **Web API** แล้ว Save
4. ก็อป **Client ID** มาวางใน [`src/config.ts`](src/config.ts) ที่ตัวแปร `CLIENT_ID`

> ยังไม่ใส่ Client ID ก็เปิดเว็บได้ — จะขึ้นหน้าแนะนำวิธีตั้งค่าให้

## รัน

```bash
npm install
npm run dev          # เปิด http://127.0.0.1:5173 อัตโนมัติ
```

build สำหรับ deploy:

```bash
npm run build        # ออกที่ dist/
npm run preview
```

> เวลา deploy จริง อย่าลืมเพิ่ม Redirect URI ของโดเมน production ใน Dashboard ด้วย

## โครงสร้างโค้ด

```
src/
├── main.ts                   เชื่อมทุกส่วน + render loop + จัดการ state
├── config.ts                 ⭐ ใส่ CLIENT_ID + ตั้งค่าต่าง ๆ
├── types.ts                  Artist / Album / Track / AudioBands
├── spotify/
│   ├── auth.ts               OAuth PKCE (login, callback, refresh, logout)
│   ├── api.ts                Web API (search artists, albums, tracks, play)
│   └── player.ts             Web Playback SDK wrapper
├── visual/
│   ├── Visualizer.ts         Three.js scene
│   └── GenerativeAudio.ts    สังเคราะห์ "สเปกตรัม" ขับ visualizer
├── ui/UI.ts                  ทุกหน้าจอ + แถบ now-playing
└── style.css
```

## หมายเหตุ

- ต้องเป็นบัญชี **Spotify Premium** เท่านั้นจึงเล่นเพลงเต็มผ่าน Web Playback SDK ได้
- เพลงต้องมีให้เล่นในประเทศของบัญชี (market) ไม่งั้นจะเล่นไม่ได้
- เปลี่ยนศิลปินเริ่มต้นได้ที่ `DEFAULT_QUERY` ใน `src/config.ts`
