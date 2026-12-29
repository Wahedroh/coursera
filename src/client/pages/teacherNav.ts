import type { IconName } from '../components/Icon'

export type Item = { to: string; label: string; icon: IconName; end?: boolean; badge?: 'unread' | 'leaves' | 'makeups' }
/** เมนูครูแบ่งเป็นหมวด (ใช้ทั้งเมนูข้างจอใหญ่ และแผ่นเมนูบนมือถือ) */
export const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'ภาพรวม & รอครู',
    items: [
      { to: '/teacher', label: 'หน้าแรก', icon: 'home', end: true },
      { to: '/teacher/notifications', label: 'แจ้งเตือน', icon: 'bell', badge: 'unread' },
      { to: '/teacher/leaves', label: 'ใบลา', icon: 'doc', badge: 'leaves' },
      { to: '/teacher/makeup-exams', label: 'สอบย้อนหลัง', icon: 'exam', badge: 'makeups' },
    ],
  },
  {
    title: 'ตารางสอน & เดินทาง',
    items: [
      { to: '/teacher/timetable', label: 'ตารางสอน', icon: 'planner' },
      { to: '/teacher/lessons', label: 'แผนการสอน & สอนถึงไหน', icon: 'books' },
      { to: '/teacher/calendar/board', label: 'ปฏิทินใหญ่ทั้งเดือน', icon: 'planner' },
      { to: '/teacher/calendar', label: 'ปฏิทิน (เพิ่มสอบ/กิจกรรม)', icon: 'calendar', end: true },
      { to: '/teacher/calendar-feed', label: 'ลิงก์ปฏิทิน Mac/มือถือ', icon: 'laptop' },
      { to: '/teacher/route', label: 'เส้นทาง & ปิดโรงเรียน', icon: 'compass' },
      { to: '/teacher/makeups', label: 'สรุปสอนชดเชย', icon: 'undo' },
      { to: '/teacher/companions', label: 'ครูร่วมเดินทาง', icon: 'car' },
      { to: '/teacher/timer', label: 'นาฬิกาคาบบนจอ', icon: 'stopwatch' },
      { to: '/teacher/workload', label: 'ภาระสอน & เดินทาง', icon: 'chart' },
    ],
  },
  {
    title: 'งาน & ข้อสอบ',
    items: [
      { to: '/teacher/assignments/new', label: 'สร้างงาน', icon: 'task' },
      { to: '/teacher/scheduled', label: 'รอเผยแพร่', icon: 'alarm' },
      { to: '/teacher/practice', label: 'สนามลองทำ', icon: 'target' },
      { to: '/teacher/scan-lab', label: 'ทดลองสแกนกระดาษ', icon: 'camera' },
      { to: '/teacher/library', label: 'คลังของครู', icon: 'books' },
    ],
  },
  {
    title: 'เกม & กิจกรรม',
    items: [
      { to: '/teacher/battles', label: 'ศึกสอบ', icon: 'target' },
      { to: '/teacher/card-game', label: 'เกมการ์ด QR', icon: 'cards' },
    ],
  },
  {
    title: 'ติดตามผล',
    items: [
      { to: '/teacher/watchlist', label: 'ติดตามนักเรียน', icon: 'watch' },
      { to: '/teacher/insights', label: 'กราฟห้องเรียน', icon: 'trend' },
    ],
  },
  {
    title: 'ข้อมูล & ระบบ',
    items: [
      { to: '/teacher/import', label: 'นำเข้ารายชื่อ', icon: 'import' },
      { to: '/teacher/export', label: 'ส่งออกข้อมูล', icon: 'download' },
      { to: '/teacher/storage', label: 'พื้นที่ไฟล์', icon: 'folder' },
      { to: '/teacher/connectors', label: 'เชื่อมต่อ Claude', icon: 'laptop' },
    ],
  },
]
