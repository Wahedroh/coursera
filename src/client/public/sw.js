// Service worker ของผู้ช่วยครู: รับการแจ้งเตือน (push ไม่มีข้อมูลในตัว → ดึงข้อความจากเซิร์ฟเวอร์ด้วยคุกกี้ของนักเรียน)
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

// เปิดแอปได้ตอนออฟไลน์ (เช่น เช็กชื่อในห้องที่ไม่มีเน็ต): หน้าเว็บใช้เน็ตก่อน หลุดค่อยใช้ฉบับที่จำไว้
// ไฟล์ /assets/ มีแฮชในชื่อ จำไว้ใช้ได้เลย · ไม่ยุ่งกับ /api/ (ข้อมูลจริงต้องมาจากเซิร์ฟเวอร์)
const SHELL = 'shell-v1'
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(SHELL).then((c) => c.put('/', copy))
          }
          return res
        })
        .catch(async () => (await caches.match('/')) || Response.error()),
    )
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(SHELL).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let items = []
      try {
        const opts = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }
        let res = await fetch('/api/student/push/take', opts)
        // เครื่องนี้ล็อกอินเป็นครู → ดึงแจ้งเตือนของครู
        if (res.status === 401) res = await fetch('/api/teacher/push/take', opts)
        if (res.ok) items = await res.json()
      } catch {}
      // ต้องแสดงอย่างน้อย 1 รายการเสมอ (เบราว์เซอร์บังคับ)
      if (!items.length) items = [{ id: 'generic', title: 'ผู้ช่วยครู', body: 'มีอัปเดตใหม่ในห้องเรียน', url: '/me' }]
      if (items.length > 2) {
        items = [{ id: 'many', title: `มีการแจ้งเตือนใหม่ ${items.length} รายการ`, body: items.map((x) => x.title).join(' · '), url: '/me' }]
      }
      await Promise.all(
        items.map((x) =>
          self.registration.showNotification(x.title, { body: x.body, tag: x.id, icon: '/icon-192.png', badge: '/favicon.png', data: { url: x.url || '/me' } }),
        ),
      )
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/me', self.location.origin).href
  event.waitUntil(
    (async () => {
      // ลิงก์ภายนอก (เช่น หน้ายืนยันการสอนของครู) เปิดหน้าต่างใหม่
      if (new URL(url).origin !== self.location.origin) return self.clients.openWindow(url)
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus()
          return w.navigate(url)
        }
      }
      return self.clients.openWindow(url)
    })(),
  )
})
