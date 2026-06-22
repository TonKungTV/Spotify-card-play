/**
 * ⭐ ใส่ Client ID ของคุณตรงนี้
 *
 * วิธีขอ (ฟรี):
 *  1. ไปที่ https://developer.spotify.com/dashboard แล้วล็อกอิน
 *  2. กด "Create app" ตั้งชื่ออะไรก็ได้
 *  3. ใน "Redirect URIs" ใส่ให้ตรงกับที่เว็บรันเป๊ะ ๆ:
 *        http://127.0.0.1:5173/        (ตอน dev — ต้องเป็น 127.0.0.1 ไม่ใช่ localhost)
 *        https://your-site.vercel.app/ (ตอน deploy จริง)
 *  4. ใน "Which API/SDKs are you planning to use?" เลือก **Web Playback SDK** (และ Web API)
 *  5. Save แล้วก็อป "Client ID" มาวางด้านล่าง
 *
 * หมายเหตุ: PKCE ไม่ต้องใช้ Client Secret จึงปลอดภัยที่จะวางใน frontend
 */
export const CLIENT_ID: string = '209f5ae8fb624180b3cbe2f60c316dc3'

/** ต้องตรงกับ Redirect URI ที่ลงทะเบียนใน Dashboard เป๊ะ ๆ (รวมท้าย /) */
export const REDIRECT_URI = `${window.location.origin}/`

/** ชื่ออุปกรณ์ที่จะโผล่ใน Spotify Connect */
export const DEVICE_NAME = 'SARAN · Album Visualizer'

/** ค่าเริ่มต้นของช่องค้นหา */
export const DEFAULT_QUERY = 'Saran'

export const SCOPES = [
  'streaming', // จำเป็นสำหรับ Web Playback SDK (ต้อง Premium)
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state'
].join(' ')

export function isConfigured(): boolean {
  return !!CLIENT_ID && CLIENT_ID !== 'YOUR_SPOTIFY_CLIENT_ID'
}
