import { sql } from 'drizzle-orm'
import { index, primaryKey, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import type { WrittenQuestion } from '../../shared/makeupExam'
import type { SetName } from '../../shared/omr/layout'
import type { Ask, ScanKey, ShareLevel } from '../../shared/scanScore'

export const schools = sqliteTable('schools', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  /** ลิงก์แผนที่ที่ครูวาง (Google/Apple Maps) และพิกัดที่อ่านได้ — ใช้นำทาง */
  mapUrl: text('map_url'),
  lat: real('lat'),
  lng: real('lng'),
  /** นับคาบของโรงเรียนนี้ในภาระสอน / นับการเดินทางไปโรงเรียนนี้ */
  countPeriods: integer('count_periods', { mode: 'boolean' }).notNull().default(true),
  countTrips: integer('count_trips', { mode: 'boolean' }).notNull().default(true),
  /** แจ้งเตือนนำทางไปโรงเรียนนี้ก่อนเริ่มสอนกี่นาที (null = ไม่เตือน) */
  navLeadMinutes: integer('nav_lead_minutes').default(60),
  createdAt: integer('created_at').notNull(),
})

export const classes = sqliteTable('classes', {
  id: text('id').primaryKey(),
  schoolId: text('school_id')
    .notNull()
    .references(() => schools.id),
  grade: integer('grade'),
  name: text('name').notNull().unique(),
  joinCode: text('join_code').notNull().unique(),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  /** วันที่เก็บถาวร (YYYY-MM-DD) — ยอดคาบ/การเดินทางก่อนวันนี้ยังนับห้องนี้ */
  archivedOn: text('archived_on'),
  /** เป้าคาบสอนต่อสัปดาห์ (null = ยังไม่ตั้ง) */
  weeklyPeriods: integer('weekly_periods'),
  /** แผนการสอนที่ห้องนี้ใช้ (สอนถึงไหนแล้ว) */
  lessonPlanId: text('lesson_plan_id').references(() => lessonPlans.id),
  createdAt: integer('created_at').notNull(),
})

export const students = sqliteTable('students', {
  id: text('id').primaryKey(),
  zipgradeId: text('zipgrade_id').notNull().unique(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title'),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  sortOrder: integer('sort_order').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  pinHash: text('pin_hash'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: integer('locked_until'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [index('students_class_idx').on(t.classId)])

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['teacher', 'student'] }).notNull(),
  studentId: text('student_id').references(() => students.id),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  lastSeenAt: integer('last_seen_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  revokedAt: integer('revoked_at'),
  flaggedNewDevice: integer('flagged_new_device', { mode: 'boolean' }).notNull().default(false),
}, (t) => [index('sessions_student_idx').on(t.studentId)])

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  windowStart: integer('window_start').notNull(),
  count: integer('count').notNull(),
})

export const assignments = sqliteTable('assignments', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  instructions: text('instructions').notNull().default(''),
  attachmentKeys: text('attachment_keys', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  dueAt: integer('due_at'),
  maxScore: real('max_score').notNull(),
  expReward: integer('exp_reward').notNull().default(30),
  submitMode: text('submit_mode', { enum: ['text', 'image', 'both'] }).notNull(),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  /** ตั้งเวลาเผยแพร่: published = false จนถึงเวลานี้ แล้วระบบเปิดให้เอง (null = ไม่ได้ตั้งเวลา) */
  publishAt: integer('publish_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [index('assignments_class_idx').on(t.classId)])

export const submissions = sqliteTable(
  'submissions',
  {
    id: text('id').primaryKey(),
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => assignments.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    text: text('text').notNull().default(''),
    imageKeys: text('image_keys', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    annotatedKeys: text('annotated_keys', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    status: text('status', { enum: ['submitted', 'late', 'graded', 'returned'] }).notNull(),
    submittedAt: integer('submitted_at').notNull(),
    score: real('score'),
    comment: text('comment').notNull().default(''),
    gradedAt: integer('graded_at'),
    /** ครูลบรูปงาน (ที่ตรวจแล้ว) เพื่อประหยัดพื้นที่ — คะแนน/คอมเมนต์ยังอยู่ */
    imagesPurgedAt: integer('images_purged_at'),
    /** นักเรียนส่งเป็นกระดาษกับครู ครูบันทึกเอง (ไม่มีข้อความ/รูปในระบบ) */
    onPaper: integer('on_paper', { mode: 'boolean' }).notNull().default(false),
    /** ครูนับว่าส่งตรงเวลา: เวลาส่งจริง (submitted_at ถูกเลื่อนเป็นกำหนดส่ง) · null = ไม่ได้แก้ */
    excusedFrom: integer('excused_from'),
    clientRequestId: text('client_request_id'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('submissions_student_idx').on(t.studentId), uniqueIndex('submissions_assignment_student_unique').on(t.assignmentId, t.studentId), index('submissions_waiting_idx').on(t.assignmentId).where(sql`status IN ('submitted', 'late')`)],
)

export const pointEvents = sqliteTable(
  'point_events',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    source: text('source', { enum: ['manual', 'assignment', 'attendance', 'live', 'video', 'quest', 'streak', 'wheel', 'exam', 'practice'] }).notNull(),
    refId: text('ref_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('point_events_student_idx').on(t.studentId), uniqueIndex('point_events_source_ref_unique').on(t.source, t.refId)],
)

export const attendanceDays = sqliteTable(
  'attendance_days',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    date: text('date').notNull(),
    selfCheckinOpen: integer('self_checkin_open', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('attendance_days_class_date_unique').on(t.classId, t.date)],
)

export const attendanceRecords = sqliteTable(
  'attendance_records',
  {
    id: text('id').primaryKey(),
    dayId: text('day_id')
      .notNull()
      .references(() => attendanceDays.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    status: text('status', { enum: ['present', 'late', 'sick', 'leave', 'absent'] }).notNull(),
    source: text('source', { enum: ['teacher', 'self'] }).notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('attendance_records_student_idx').on(t.studentId), uniqueIndex('attendance_records_day_student_unique').on(t.dayId, t.studentId)],
)

export const seating = sqliteTable('seating', {
  classId: text('class_id')
    .primaryKey()
    .references(() => classes.id),
  layout: text('layout', { mode: 'json' }).$type<{ cols: number; seats: (string | null)[] }>().notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const eggs = sqliteTable(
  'eggs',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    /** ไข่ของเทอมไหน (เลเวลนับใหม่ทุกเทอม) — ตัวละครที่สุ่มได้มาจากซีซันของเทอมนั้น */
    termId: text('term_id').notNull().default('term-1'),
    level: integer('level').notNull(),
    characterId: text('character_id'),
    openedAt: integer('opened_at'),
    /** ของแถมที่ได้ (อุปกรณ์/ชุดพิเศษ/ตัวละครลึกลับ · null = ไม่ได้) */
    bonusItem: text('bonus_item'),
    /** เวลาที่สุ่มของแถมแล้ว · ไข่ที่เปิดแล้วแต่ยังเป็น null = กล่องของขวัญรอเปิด (ไข่ที่เปิดก่อนมีของแถม) */
    bonusAt: integer('bonus_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('eggs_student_term_level_unique').on(t.studentId, t.termId, t.level)],
)

/** ภาคเรียน — เทอมปัจจุบัน = แถวที่ started_at ล่าสุด · ข้อมูลของเทอม = สิ่งที่สร้างในช่วง [started_at, เทอมถัดไป) */
export const terms = sqliteTable('terms', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  startedAt: integer('started_at').notNull(),
  /** ชุดตัวละครที่ไข่ของเทอมนี้สุ่มออกมา */
  season: integer('season').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const scoreItems = sqliteTable('score_items', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  category: text('category', { enum: ['quiz', 'midterm', 'final', 'other'] }).notNull(),
  maxScore: real('max_score').notNull(),
  takenOn: text('taken_on').notNull(),
  published: integer('published', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  /** สอบย้อนหลังได้ภายในกี่วันหลังวันสอบ (หมดแล้วคนที่ขาดสอบได้ 0) · 0 = ไม่เปิดสอบย้อนหลัง */
  makeupDays: integer('makeup_days').notNull().default(14),
  /** ชุดข้อสอบที่ใช้สอบย้อนหลังของรายการนี้ (ครูเลือกตอนกรอกคะแนน · ตั้งเป็นค่าเริ่มต้นตอนอนุมัติ) */
  examSetId: text('exam_set_id'),
  /** โบนัสพัฒนาการ: คะแนนดีขึ้นจากสอบครั้งก่อน (หมวดเดียวกัน) ได้คะแนนเพิ่มตามสัดส่วน มีเพดาน */
  improvementBonus: integer('improvement_bonus', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [index('score_items_class_idx').on(t.classId)])

export const scores = sqliteTable(
  'scores',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id')
      .notNull()
      .references(() => scoreItems.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    /** คะแนนที่นับ (รวมโบนัสพัฒนาการแล้ว) · คะแนนสอบจริง = score − bonus */
    score: real('score'),
    absent: integer('absent', { mode: 'boolean' }).notNull().default(false),
    note: text('note').notNull().default(''),
    /** โบนัสพัฒนาการที่บวกไว้ใน score (0 = ไม่มี) */
    bonus: real('bonus').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('scores_student_idx').on(t.studentId), uniqueIndex('scores_item_student_unique').on(t.itemId, t.studentId), index('scores_absent_idx').on(t.itemId, t.studentId).where(sql`absent = 1`)],
)

/** เฉลยสำหรับสแกนกระดาษคำตอบของรายการคะแนน (รายการละ 1 ชุด) */
export const scanKeys = sqliteTable('scan_keys', {
  itemId: text('item_id')
    .primaryKey()
    .references(() => scoreItems.id),
  data: text('data', { mode: 'json' }).$type<ScanKey>().notNull(),
  /** นักเรียนดูผลรายข้อของตัวเองได้แค่ไหน */
  share: text('share').$type<ShareLevel>().notNull().default('off'),
  updatedAt: integer('updated_at').notNull(),
})

/** คำตอบที่อ่านได้จากกระดาษของนักเรียน 1 คน */
export const scanSheets = sqliteTable(
  'scan_sheets',
  {
    itemId: text('item_id')
      .notNull()
      .references(() => scoreItems.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    answers: text('answers', { mode: 'json' }).$type<string[]>().notNull(),
    /** ข้อที่ตัวอ่านไม่แน่ใจและครูยังไม่ได้ตัดสิน */
    asks: text('asks', { mode: 'json' }).$type<Ask[]>().notNull(),
    /** คะแนนล่าสุดที่การสแกนลงในสมุดคะแนน · ต่างจากสมุด = ครูแก้เอง ห้ามทับ */
    applied: real('applied'),
    /** ชุดข้อสอบของแผ่นนี้ */
    variant: text('variant').$type<SetName>().notNull().default('A'),
    /** รูปกระดาษใน R2 (ลบเองหลังสแกน 30 วัน) */
    photo: text('photo'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.studentId] }), index('scan_sheets_student_idx').on(t.studentId)],
)

export const videos = sqliteTable('videos', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  youtubeId: text('youtube_id').notNull(),
  /** คำถามท้ายคลิป (ต้องตอบถูกทุกข้อจึงได้ EXP) */
  questions: text('questions', { mode: 'json' }).$type<{ q: string; choices: string[]; answer: number }[]>().notNull().default(sql`'[]'`),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  /** ตั้งเวลาเผยแพร่: published = false จนถึงเวลานี้ แล้วระบบเปิดให้เอง (null = ไม่ได้ตั้งเวลา) */
  publishAt: integer('publish_at'),
  /** วันที่เรียนเรื่องนี้ (ใช้หาคนที่ไม่ได้มาเรียนจากการเช็กชื่อ) · ใครต้องดู · ควรดูภายในวันไหน */
  taughtOn: text('taught_on'),
  audience: text('audience', { enum: ['all', 'absent'] }).notNull().default('all'),
  dueOn: text('due_on'),
  /** หัวข้อในแผนการสอนที่คลิปนี้สอน (หัวข้อที่ถูกลบหรือห้องเปลี่ยนแผนแล้ว = ข้ามตอนอ่าน) */
  topicIds: text('topic_ids', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  createdAt: integer('created_at').notNull(),
}, (t) => [index('videos_class_idx').on(t.classId)])

export const materials = sqliteTable('materials', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  topic: text('topic').notNull().default(''),
  /** blank = เอกสารเปล่า · notes = เอกสารที่จดในห้อง (มีวันที่สอน) */
  kind: text('kind', { enum: ['blank', 'notes'] }).notNull().default('blank'),
  lessonDate: text('lesson_date').notNull().default(''),
  fileKey: text('file_key').notNull(),
  fileName: text('file_name').notNull(),
  size: integer('size').notNull(),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  /** ตั้งเวลาเผยแพร่: published = false จนถึงเวลานี้ แล้วระบบเปิดให้เอง (null = ไม่ได้ตั้งเวลา) */
  publishAt: integer('publish_at'),
  createdAt: integer('created_at').notNull(),
}, (t) => [index('materials_class_idx').on(t.classId)])

export const announcements = sqliteTable('announcements', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
  expiresOn: text('expires_on'),
  published: integer('published', { mode: 'boolean' }).notNull().default(true),
  /** ตั้งเวลาเผยแพร่ (ดู assignments.publishAt) */
  publishAt: integer('publish_at'),
  createdAt: integer('created_at').notNull(),
}, (t) => [index('announcements_class_idx').on(t.classId)])

export const announcementReads = sqliteTable(
  'announcement_reads',
  {
    announcementId: text('announcement_id')
      .notNull()
      .references(() => announcements.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    readAt: integer('read_at').notNull(),
  },
  (t) => [uniqueIndex('announcement_reads_unique').on(t.announcementId, t.studentId)],
)

export const feeItems = sqliteTable('fee_items', {
  id: text('id').primaryKey(),
  classId: text('class_id')
    .notNull()
    .references(() => classes.id),
  title: text('title').notNull(),
  amount: real('amount').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const feeCharges = sqliteTable(
  'fee_charges',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id')
      .notNull()
      .references(() => feeItems.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    amount: real('amount').notNull(),
    paid: real('paid').notNull().default(0),
    note: text('note').notNull().default(''),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('fee_charges_student_idx').on(t.studentId), uniqueIndex('fee_charges_item_student_unique').on(t.itemId, t.studentId)],
)

export const studentAvatars = sqliteTable('student_avatars', {
  studentId: text('student_id')
    .primaryKey()
    .references(() => students.id),
  nickname: text('nickname').notNull().default(''),
  config: text('config', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  updatedAt: integer('updated_at').notNull(),
})

/** ไฟล์ใน R2 ที่ระบบรู้ขนาด (ใช้คิดพื้นที่ต่องาน) */
export const storedFiles = sqliteTable('stored_files', {
  key: text('key').primaryKey(),
  size: integer('size').notNull(),
  createdAt: integer('created_at').notNull(),
})

/** ยอดรวมพื้นที่ (แถวเดียว id='main') — อัปเดตทุกครั้งที่อัปโหลด/ลบ ไม่ต้องรวมทั้งตารางทุกครั้ง */
export const storageStats = sqliteTable('storage_stats', {
  id: text('id').primaryKey(),
  bytes: integer('bytes').notNull().default(0),
  files: integer('files').notNull().default(0),
  syncedAt: integer('synced_at'),
})

/** อุปกรณ์ของนักเรียนที่เปิดรับการแจ้งเตือน (Web Push) */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    endpoint: text('endpoint').notNull().unique(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('push_subscriptions_student_idx').on(t.studentId)],
)

/** การแจ้งเตือนถึงนักเรียน — ส่ง push เปล่า (ไม่มีข้อมูลในตัว) แล้ว service worker มาดึงข้อความจากตารางนี้ */
export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    url: text('url').notNull().default('/me'),
    /** กันแจ้งซ้ำ เช่น due:<งาน>:<นักเรียน> */
    dedupeKey: text('dedupe_key').unique(),
    createdAt: integer('created_at').notNull(),
    pushedAt: integer('pushed_at'),
    shownAt: integer('shown_at'),
    /** นักเรียนเปิดดูในหน้าแอปแล้ว */
    readAt: integer('read_at'),
  },
  (t) => [index('notifications_student_idx').on(t.studentId), index('notifications_pushed_idx').on(t.pushedAt)],
)

/** ปฏิทิน: วันสอบ · กิจกรรม · วันหยุด ที่ครูเพิ่มเอง (กำหนดส่งงานดึงจากตารางงานโดยตรง) */
export const calendarEvents = sqliteTable(
  'calendar_events',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    kind: text('kind', { enum: ['exam', 'activity', 'holiday'] }).notNull(),
    title: text('title').notNull(),
    /** YYYY-MM-DD (เวลาไทย) */
    date: text('date').notNull(),
    period: text('period').notNull().default(''),
    detail: text('detail').notNull().default(''),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('calendar_events_class_date_idx').on(t.classId, t.date)],
)

/** ชุดคำถามของเกมการ์ด QR (ใช้ได้ทุกห้อง) */
export const cardQuizzes = sqliteTable('card_quizzes', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  questions: text('questions', { mode: 'json' }).$type<{ q: string; image?: string; choices: string[]; answer: number; seconds?: number; fill?: { answer: string; unit?: string; tol?: number; plain?: boolean } }[]>().notNull(),
  /** ข้อสอบเป็นไฟล์ (สนามลองทำเท่านั้น ไม่ขึ้นในเกมการ์ด) · null = คำถามพิมพ์ในระบบ */
  paper: text('paper', { mode: 'json' }).$type<{ pageKeys: string[]; letters: 'th' | 'en'; choiceCount: number; minutes?: number }>(),
  /** ป้ายในสนามลองทำ: ข้อสอบจำลอง / ข้อสอบจริง · null = ไม่ระบุ (ครูเห็นคนเดียว) */
  kind: text('kind', { enum: ['mock', 'real'] }),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

/** เกมการ์ด 1 รอบในห้องหนึ่ง */
export const cardGames = sqliteTable(
  'card_games',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => cardQuizzes.id),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    /** สำเนาคำถาม ณ ตอนเริ่มเกม (แก้ชุดคำถามทีหลังไม่กระทบผล) */
    questions: text('questions', { mode: 'json' }).$type<{ q: string; choices: string[]; answer: number; image?: string; seconds?: number }[]>().notNull(),
    current: integer('current').notNull().default(0),
    /** เวลาที่เริ่มข้อปัจจุบัน (ใช้นับถอยหลังเมื่อข้อนั้นตั้งเวลาไว้) · null = ห้องรอ (ครูยังไม่กดเริ่มเกม) */
    questionStartedAt: integer('question_started_at'),
    revealed: integer('revealed', { mode: 'boolean' }).notNull().default(false),
    endedAt: integer('ended_at'),
    /** รายการคะแนนเก็บที่สร้างตอนจบเกม (ลบเกม = ลบรายการนี้ด้วย) */
    scoreItemId: text('score_item_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('card_games_class_idx').on(t.classId)],
)

/** คำตอบที่สแกนได้ (สแกนซ้ำ = ทับคำตอบเดิม จนกว่าครูกดเฉลย) */
export const cardAnswers = sqliteTable(
  'card_answers',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => cardGames.id),
    qIndex: integer('q_index').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    answer: integer('answer').notNull(),
    scannedAt: integer('scanned_at').notNull(),
    /** ที่มาของคำตอบ: ครูสแกนการ์ด หรือ นักเรียนกดในเครื่องตัวเอง (คำตอบจากเครื่องไม่ถูกการสแกนทับ) */
    via: text('via').$type<'card' | 'device'>().notNull().default('card'),
  },
  (t) => [uniqueIndex('card_answers_unique').on(t.gameId, t.qIndex, t.studentId), index('card_answers_student_idx').on(t.studentId)],
)

/** นักเรียนที่ออกจากหน้าเกมระหว่างเล่น (สลับแอป/ปิดหน้า) — จบเกมของคนนั้น ตอบต่อไม่ได้ (กันออกไปหาคำตอบ) */
export const cardGameLeaves = sqliteTable(
  'card_game_leaves',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => cardGames.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    /** ข้อที่กำลังเล่นตอนออก */
    qIndex: integer('q_index').notNull(),
    leftAt: integer('left_at').notNull(),
    /** นักเรียนอุทธรณ์ว่าเผลอออก (ขอกลับเข้าเกม) · ครูอนุมัติ = ลบแถวนี้ (เล่นต่อได้) · ไม่อนุมัติ = appealRejected */
    appealAt: integer('appeal_at'),
    appealReason: text('appeal_reason').notNull().default(''),
    appealRejected: integer('appeal_rejected', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [uniqueIndex('card_game_leaves_unique').on(t.gameId, t.studentId), index('card_game_leaves_student_idx').on(t.studentId)],
)

/** นักเรียนที่เข้าห้องรอแล้ว: อ่านกฎในเครื่องตัวเอง (ต้องพร้อมแบบนี้ก่อนจึงตอบในเครื่องได้) หรือครูสแกนการ์ด QR · จอครูโชว์ตัวละครในห้องรอ */
export const cardGameReady = sqliteTable(
  'card_game_ready',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => cardGames.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    readyAt: integer('ready_at').notNull(),
    /** device = อ่านกฎในเครื่องตัวเอง · card = ครูสแกนการ์ด QR ในห้องรอ (ยังไม่ได้อ่านกฎในเครื่อง) */
    via: text('via').$type<'card' | 'device'>().notNull().default('device'),
  },
  (t) => [uniqueIndex('card_game_ready_unique').on(t.gameId, t.studentId), index('card_game_ready_student_idx').on(t.studentId)],
)

/** โน้ตของครูต่อนักเรียนรายเทอม (ใช้เป็น "ความเห็นครู" ในใบสรุปผล) */
export const studentNotes = sqliteTable(
  'student_notes',
  {
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    termId: text('term_id').notNull(),
    note: text('note').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [uniqueIndex('student_notes_unique').on(t.studentId, t.termId)],
)

/** ตารางสอนของครู: คาบประจำสัปดาห์ (เวลาไทย) */
export const timetableSlots = sqliteTable(
  'timetable_slots',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    /** 1 = จันทร์ … 7 = อาทิตย์ */
    weekday: integer('weekday').notNull(),
    /** HH:MM */
    start: text('start').notNull(),
    end: text('end').notNull(),
    /** จำนวนคาบในช่วงนี้ (null = คิดจากความยาว ช่วงละ 50 นาที) */
    periods: integer('periods'),
    /** ช่วงที่ใช้คาบนี้ (YYYY-MM-DD รวมทั้งสองวัน · null = ไม่จำกัด) — เปลี่ยนตารางกลางเทอมแล้วยอดย้อนหลังไม่เพี้ยน */
    validFrom: text('valid_from'),
    validTo: text('valid_to'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('timetable_class_idx').on(t.classId)],
)

/** เครื่องของครูที่เปิดรับแจ้งเตือน (ครูมีคนเดียว จึงไม่ผูกกับผู้ใช้) */
export const teacherPushSubscriptions = sqliteTable('teacher_push_subscriptions', {
  id: text('id').primaryKey(),
  endpoint: text('endpoint').notNull().unique(),
  createdAt: integer('created_at').notNull(),
})

/** แจ้งเตือนของครู (ลืมเช็กชื่อ · งานรอตรวจ · ส่งแก้ · ครบกำหนด · เผยแพร่ · ยืนยันการสอน) */
export const teacherNotifications = sqliteTable(
  'teacher_notifications',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    url: text('url').notNull().default('/teacher'),
    /** ส่งครั้งเดียวต่อเรื่อง */
    dedupeKey: text('dedupe_key').unique(),
    /** รวมหลายเหตุการณ์เป็นรายการเดียว (เช่น ส่งแก้แล้ว N คน) */
    count: integer('count').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    pushedAt: integer('pushed_at'),
    shownAt: integer('shown_at'),
    readAt: integer('read_at'),
  },
  (t) => [index('teacher_notifications_created_idx').on(t.createdAt)],
)

/** โรงเรียนปิด/งดสอน (schoolId = null คือปิดทุกโรงเรียน) — ไม่นับคาบ/การเดินทาง ไม่เตือน ไม่นำทาง */
export const schoolClosures = sqliteTable(
  'school_closures',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id').references(() => schools.id),
    fromDate: text('from_date').notNull(),
    toDate: text('to_date').notNull(),
    reason: text('reason').notNull(),
    note: text('note').notNull().default(''),
    /** ประกาศ "งดเรียน" ที่สร้างให้นักเรียน (ลบการปิด = ลบประกาศ) */
    announcementIds: text('announcement_ids', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    /** ต้องสอนชดเชยไหม (ทุกเหตุผลต้องชดโดยปริยาย · ครูตั้ง "ไม่ต้องชดเชย" ได้) */
    makeupNeeded: integer('makeup_needed', { mode: 'boolean' }).notNull().default(true),
    /** ลาเฉพาะห้อง (วันเดียว): ห้องนี้งดกี่คาบ (null = ทุกคาบของห้องนั้นวันนั้น) · ไม่มี classId = ปิดทั้งโรงเรียน */
    classId: text('class_id').references(() => classes.id),
    periods: integer('periods'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('school_closures_dates_idx').on(t.fromDate, t.toDate)],
)

/** นัด/สถานที่พิเศษรายวันของครู (นับการเดินทาง และนำทางได้) */
export const teacherAppointments = sqliteTable(
  'teacher_appointments',
  {
    id: text('id').primaryKey(),
    date: text('date').notNull(),
    start: text('start').notNull(),
    title: text('title').notNull(),
    mapUrl: text('map_url'),
    lat: real('lat'),
    lng: real('lng'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('teacher_appointments_date_idx').on(t.date)],
)

/** คาบสอนชดเชย (แทนคาบที่โรงเรียนปิด) — ที่โรงเรียน (นับการเดินทาง) หรือออนไลน์ Google Meet (ไม่นับการเดินทาง) */
export const makeupClasses = sqliteTable(
  'makeup_classes',
  {
    id: text('id').primaryKey(),
    closureId: text('closure_id').references(() => schoolClosures.id),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    date: text('date').notNull(),
    start: text('start').notNull(),
    end: text('end').notNull(),
    periods: integer('periods'),
    mode: text('mode').$type<'onsite' | 'online'>().notNull(),
    /** ออนไลน์: ลิงก์ Google Meet (หลายลิงก์ = บรรทัดละลิงก์) */
    meetUrl: text('meet_url'),
    /** ออนไซต์: คลิป YouTube ที่สอนวันนั้น (หลายคลิป = บรรทัดละลิงก์) */
    videoUrl: text('video_url'),
    /** แทนคาบของวันที่ (ไม่ผูกกับวันปิดโรงเรียนก็ได้) และหมายเหตุ */
    forDate: text('for_date'),
    note: text('note').notNull().default(''),
    announcementId: text('announcement_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('makeup_classes_date_idx').on(t.date), index('makeup_classes_closure_idx').on(t.closureId)],
)

/** รูปหลักฐานการสอนชดเชย (ช่องละรูป: หลังเริ่ม · ก่อนหมดคาบ · ลิงก์ที่ส่งนักเรียน) — ครูเห็นคนเดียว */
export const makeupEvidence = sqliteTable(
  'makeup_evidence',
  {
    makeupId: text('makeup_id')
      .notNull()
      .references(() => makeupClasses.id),
    kind: text('kind').$type<'start' | 'end' | 'chat'>().notNull(),
    key: text('key').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.makeupId, t.kind] })],
)

/** ความคืบหน้าการดูคลิปของนักเรียน (เปอร์เซ็นต์สูงสุดที่เคยดู) — ครูเห็นรายชื่อคนที่ดูแล้ว */
export const videoProgress = sqliteTable(
  'video_progress',
  {
    videoId: text('video_id')
      .notNull()
      .references(() => videos.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    percent: integer('percent').notNull(),
    watchedSeconds: integer('watched_seconds').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    /** ช่วงที่ดูแล้ว [เริ่ม, จบ) สะสมทุกครั้ง (null = บันทึกก่อนมีช่อง) · วินาทีที่ดูค้างไว้ */
    seen: text('seen', { mode: 'json' }).$type<[number, number][]>(),
    position: integer('position').notNull().default(0),
    /** คำถามท้ายคลิป: จำนวนครั้งที่ส่ง · ถูกมากสุด · ครั้งล่าสุด · คำตอบล่าสุด (ลำดับตัวเลือก) */
    quizAttempts: integer('quiz_attempts').notNull().default(0),
    quizBest: integer('quiz_best'),
    quizLast: integer('quiz_last'),
    quizAnswers: text('quiz_answers', { mode: 'json' }).$type<number[]>(),
    firstAt: integer('first_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [uniqueIndex('video_progress_unique').on(t.videoId, t.studentId), index('video_progress_student_idx').on(t.studentId)],
)

/** ครูบันทึกว่านักเรียน "ไม่ส่งงาน" ชิ้นนี้: ปิดรับ (ส่งไม่ได้อีก) · ไม่ได้ EXP · คะแนน 0 */
export const assignmentClosed = sqliteTable(
  'assignment_closed',
  {
    assignmentId: text('assignment_id')
      .notNull()
      .references(() => assignments.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('assignment_closed_unique').on(t.assignmentId, t.studentId), index('assignment_closed_student_idx').on(t.studentId)],
)

/** ใบลาของนักเรียน (ป่วย/กิจ) — ครูอนุมัติแล้ว ระบบใส่สถานะเช็กชื่อให้ (วันที่เช็กแล้วและวันที่จะเปิดเช็กภายหลัง) */
export const leaveRequests = sqliteTable(
  'leave_requests',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    kind: text('kind', { enum: ['sick', 'leave'] }).notNull(),
    fromDate: text('from_date').notNull(),
    toDate: text('to_date').notNull(),
    reason: text('reason').notNull().default(''),
    imageKey: text('image_key'),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    teacherNote: text('teacher_note').notNull().default(''),
    decidedAt: integer('decided_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('leave_requests_student_idx').on(t.studentId), index('leave_requests_class_idx').on(t.classId, t.status)],
)

/** งานซ่อมเฉพาะคน (ติด 0 / ร / มส) — ไม่อยู่ในสมุดคะแนนหลัก · ครูตรวจแล้วกด "ผ่าน" พร้อมผลหลังซ่อม */
export const remedials = sqliteTable(
  'remedials',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    reason: text('reason', { enum: ['zero', 'incomplete', 'attendance'] }).notNull(),
    title: text('title').notNull(),
    instructions: text('instructions').notNull().default(''),
    dueAt: integer('due_at'),
    status: text('status', { enum: ['assigned', 'submitted', 'returned', 'passed'] }).notNull().default('assigned'),
    text: text('text').notNull().default(''),
    imageKeys: text('image_keys', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    submittedAt: integer('submitted_at'),
    comment: text('comment').notNull().default(''),
    /** ผลหลังซ่อม เช่น "1" (0 → 1) หรือเกรดที่ได้หลังแก้ ร/มส */
    resultGrade: text('result_grade'),
    decidedAt: integer('decided_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('remedials_class_idx').on(t.classId), index('remedials_student_idx').on(t.studentId)],
)

/** ชุดข้อสอบปรนัย (สอบย้อนหลังออนไลน์): พิมพ์ในระบบ (สลับข้อได้) หรือรูปหน้าข้อสอบ + เฉลย */
export const examSets = sqliteTable('exam_sets', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['typed', 'pages'] }).notNull(),
  /** typed: [{ q, image?, choices, answer }] */
  questions: text('questions', { mode: 'json' }).$type<{ q: string; image?: string; choices: string[]; answer: number }[]>().notNull().default(sql`'[]'`),
  /** pages: รูปหน้าข้อสอบ (แปลงจาก PDF) · เฉลยต่อข้อ · จำนวนตัวเลือก */
  pageKeys: text('page_keys', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  answers: text('answers', { mode: 'json' }).$type<number[]>().notNull().default(sql`'[]'`),
  choiceCount: integer('choice_count').notNull().default(4),
  /** ข้ออัตนัยต่อท้ายปรนัย: คำตอบสุดท้าย และ/หรือ ถ่ายรูปวิธีทำ */
  written: text('written', { mode: 'json' }).$type<WrittenQuestion[]>().notNull().default(sql`'[]'`),
  choicePoints: real('choice_points').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

/** คำขอ/การสอบย้อนหลังของนักเรียน 1 คน 1 รายการสอบ */
export const makeupExams = sqliteTable(
  'makeup_exams',
  {
    id: text('id').primaryKey(),
    scoreItemId: text('score_item_id')
      .notNull()
      .references(() => scoreItems.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    reason: text('reason').notNull().default(''),
    imageKey: text('image_key'),
    status: text('status', { enum: ['pending', 'approved', 'rejected', 'in_progress', 'submitted', 'graded', 'expired'] }).notNull().default('pending'),
    mode: text('mode', { enum: ['online', 'paper'] }),
    opensAt: integer('opens_at'),
    closesAt: integer('closes_at'),
    durationMin: integer('duration_min'),
    /** เพดานคะแนน (% ของคะแนนเต็ม) */
    capPct: integer('cap_pct').notNull().default(100),
    examSetId: text('exam_set_id').references(() => examSets.id),
    /** รหัสเริ่มสอบ (ครูบอกนักเรียน · ไม่ส่งให้นักเรียนทางระบบ) */
    code: text('code'),
    /** สลับข้อ/ตัวเลือก (ข้อสอบที่พิมพ์ในระบบ) */
    seed: integer('seed'),
    deviceId: text('device_id'),
    startedAt: integer('started_at'),
    submittedAt: integer('submitted_at'),
    /** คำตอบตามลำดับข้อของชุดต้นฉบับ (-1 = ไม่ตอบ) */
    answers: text('answers', { mode: 'json' }).$type<number[]>().notNull().default(sql`'[]'`),
    leaves: integer('leaves').notNull().default(0),
    /** คุมสอบด้วยกล้อง: สแกนโต๊ะ (กล้องหลัง) ก่อนเริ่ม + ถ่ายหน้าสุ่ม (กล้องหน้า) ระหว่างสอบ */
    proctor: integer('proctor', { mode: 'boolean' }).notNull().default(false),
    /** เวลาที่นักเรียนกดยินยอมให้เก็บภาพตาม PDPA (หลักฐาน) */
    consentAt: integer('consent_at'),
    /** คำตอบสุดท้ายของข้ออัตนัย · คะแนนที่ครูให้รายข้อ · ข้อปรนัยที่ถูก (ครูกรอกจาก ZipGrade) */
    texts: text('texts', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    writtenPoints: text('written_points', { mode: 'json' }).$type<(number | null)[]>().notNull().default(sql`'[]'`),
    choiceCorrect: integer('choice_correct'),
    autoScore: real('auto_score'),
    finalScore: real('final_score'),
    teacherNote: text('teacher_note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('makeup_exams_student_idx').on(t.studentId), index('makeup_exams_item_idx').on(t.scoreItemId), index('makeup_exams_status_idx').on(t.status)],
)

/** บันทึกระหว่างสอบย้อนหลัง (เริ่ม · ออกจากหน้าจอ · เครื่องอื่น · ส่ง) */
export const makeupEvents = sqliteTable(
  'makeup_events',
  {
    id: text('id').primaryKey(),
    examId: text('exam_id')
      .notNull()
      .references(() => makeupExams.id),
    at: integer('at').notNull(),
    kind: text('kind', { enum: ['start', 'leave', 'return', 'device', 'camera-off', 'submit', 'auto-submit', 'timeout'] }).notNull(),
    /** ระยะที่ออกจากหน้าจอ (ms) */
    ms: integer('ms'),
  },
  (t) => [index('makeup_events_exam_idx').on(t.examId)],
)

/** ภาพคุมสอบ (เฉพาะครูดู) · ลบอัตโนมัติ 7 วันหลังสอบ */
export const makeupPhotos = sqliteTable(
  'makeup_photos',
  {
    id: text('id').primaryKey(),
    examId: text('exam_id')
      .notNull()
      .references(() => makeupExams.id),
    at: integer('at').notNull(),
    /** room = สแกนโต๊ะก่อนเริ่ม · face = กล้องหน้าระหว่างสอบ · recheck = สุ่มสแกนโต๊ะซ้ำ */
    kind: text('kind', { enum: ['room', 'face', 'recheck'] }).notNull(),
    key: text('key').notNull(),
  },
  (t) => [index('makeup_photos_exam_idx').on(t.examId)],
)

/** รูปวิธีทำของข้ออัตนัย (นักเรียนถ่ายในหน้าสอบ) — เก็บไว้กับการสอบ ไม่ลบอัตโนมัติ */
export const makeupWork = sqliteTable(
  'makeup_work',
  {
    id: text('id').primaryKey(),
    examId: text('exam_id')
      .notNull()
      .references(() => makeupExams.id),
    /** ข้ออัตนัยที่เท่าไร (0 = ข้อแรก) */
    q: integer('q').notNull(),
    key: text('key').notNull(),
    at: integer('at').notNull(),
  },
  (t) => [index('makeup_work_exam_idx').on(t.examId)],
)

/** สิ่งที่ครูต้องทำ (เช่น ปริ้นเอกสาร เตรียมข้อสอบ) — แสดงในปฏิทินรายสัปดาห์หน้าแรกครู */
export const teacherTodos = sqliteTable(
  'teacher_todos',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    /** วันที่ต้องทำ (YYYY-MM-DD) */
    date: text('date').notNull(),
    classId: text('class_id'),
    doneAt: integer('done_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('teacher_todos_date_idx').on(t.date)],
)

/** ช่วงเวลาที่สัตว์วิเศษแต่ละตัวเป็นคู่หู (character null = ไม่มีคู่หู) · ช่วงที่เปิดอยู่ to_at = null (คนละ 1 ช่วง)
 *  ความผูกพัน = EXP บวกที่ได้ในช่วงของตัวนั้น — คำนวณจาก point_events ตอนอ่าน ครูแก้คะแนนก็ตามทัน */
export const petSpans = sqliteTable(
  'pet_spans',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    characterId: text('character_id'),
    fromAt: integer('from_at').notNull(),
    toAt: integer('to_at'),
  },
  (t) => [index('pet_spans_student_idx').on(t.studentId), uniqueIndex('pet_spans_open_unique').on(t.studentId).where(sql`to_at IS NULL`)],
)

/** ร่างสูงสุดที่สัตว์แต่ละตัวเคยถึง (ร่างไม่ถอย) + ร่างที่นักเรียนเห็นฉลองแล้ว */
export const petStages = sqliteTable(
  'pet_stages',
  {
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    characterId: text('character_id').notNull(),
    maxStage: integer('max_stage').notNull().default(1),
    seenStage: integer('seen_stage').notNull().default(1),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [uniqueIndex('pet_stages_student_character_unique').on(t.studentId, t.characterId)],
)

/** (เลิกใช้แล้ว · เก็บไว้เพราะความผูกพันที่เคยได้ยังนับ) รับรางวัลล้มบอสประจำสัปดาห์ (คนละครั้งต่อสัปดาห์) · character = คู่หูตอนรับ (ได้ความผูกพันเพิ่ม) */
export const bossClaims = sqliteTable(
  'boss_claims',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    classId: text('class_id').notNull(),
    weekStart: integer('week_start').notNull(),
    characterId: text('character_id'),
    claimedAt: integer('claimed_at').notNull(),
  },
  (t) => [uniqueIndex('boss_claims_student_week_unique').on(t.studentId, t.weekStart)],
)

/** รูปหน้านักเรียน (ช่วยครูจำหน้า) — นักเรียนส่ง → รอครูอนุมัติ · เห็นได้เฉพาะครูและเจ้าของ */
export const studentFaces = sqliteTable('student_faces', {
  studentId: text('student_id')
    .primaryKey()
    .references(() => students.id),
  approvedKey: text('approved_key'),
  pendingKey: text('pending_key'),
  pendingAt: integer('pending_at'),
  approvedAt: integer('approved_at'),
  /** ครูไม่อนุมัติรูปล่าสุด (ล้างเมื่อส่งรูปใหม่) */
  rejectedAt: integer('rejected_at'),
  updatedAt: integer('updated_at').notNull(),
})

/** แชทห้อง: ข้อความ (student_id null = ครู) · ลบแล้วเก็บแถวไว้แสดง "ข้อความถูกลบ" · ลบถาวรเมื่อเกิน 30 วัน */
export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    studentId: text('student_id').references(() => students.id),
    body: text('body').notNull(),
    createdAt: integer('created_at').notNull(),
    /** เปลี่ยนเมื่อลบ/มีคนรายงาน (ใช้ดูว่าต้องโหลดใหม่ไหม) */
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    deletedBy: text('deleted_by', { enum: ['self', 'teacher'] }),
  },
  (t) => [index('chat_messages_class_idx').on(t.classId, t.createdAt), index('chat_messages_student_idx').on(t.studentId)],
)

export const chatSettings = sqliteTable('chat_settings', {
  classId: text('class_id')
    .primaryKey()
    .references(() => classes.id),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  openFrom: text('open_from').notNull().default('06:00'),
  openTo: text('open_to').notNull().default('21:00'),
  words: text('words', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  updatedAt: integer('updated_at').notNull(),
})

/** ห้ามส่งชั่วคราว (until null = จนกว่าครูปลด) */
export const chatMutes = sqliteTable('chat_mutes', {
  studentId: text('student_id')
    .primaryKey()
    .references(() => students.id),
  until: integer('until'),
  createdAt: integer('created_at').notNull(),
})

export const chatReports = sqliteTable(
  'chat_reports',
  {
    id: text('id').primaryKey(),
    messageId: text('message_id')
      .notNull()
      .references(() => chatMessages.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('chat_reports_unique').on(t.messageId, t.studentId)],
)

/** อ่านถึงเมื่อไร (นับข้อความใหม่) */
export const chatReads = sqliteTable('chat_reads', {
  studentId: text('student_id')
    .primaryKey()
    .references(() => students.id),
  readAt: integer('read_at').notNull(),
})

/** แผนการสอน: หัวข้อตามลำดับ · ใช้ร่วมหลายห้องได้ */
export const lessonPlans = sqliteTable('lesson_plans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const lessonTopics = sqliteTable(
  'lesson_topics',
  {
    id: text('id').primaryKey(),
    planId: text('plan_id')
      .notNull()
      .references(() => lessonPlans.id),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    /** เรื่องใหญ่ที่หัวข้อนี้อยู่ข้างใต้ (null = ไม่มีเรื่องใหญ่) */
    chapter: text('chapter'),
    /** เลิกใช้แล้ว (เดิม: จำนวนคาบที่ตั้งใจใช้) */
    periods: integer('periods').notNull().default(1),
  },
  (t) => [index('lesson_topics_plan_idx').on(t.planId)],
)

/** บันทึกหลังคาบ: วันนี้สอนหัวข้อไหน กี่คาบ จบหัวข้อหรือยัง */
export const lessonLogs = sqliteTable(
  'lesson_logs',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    date: text('date').notNull(),
    topicId: text('topic_id').references(() => lessonTopics.id),
    periods: integer('periods').notNull().default(1),
    finished: integer('finished', { mode: 'boolean' }).notNull().default(false),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('lesson_logs_class_idx').on(t.classId, t.date)],
)

/** ครูที่ร่วมเดินทางไปกับรถของครู · rate = บาทต่อสถานที่ต่อครั้ง */
export const companions = sqliteTable('companions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  rate: integer('rate').notNull(),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
})

/** ไปด้วยกัน 1 สถานที่ 1 ครั้ง · เก็บชื่อสถานที่และเงิน ณ วันที่บันทึก (แก้ตาราง/ราคาทีหลังไม่กระทบ) */
export const companionTrips = sqliteTable(
  'companion_trips',
  {
    companionId: text('companion_id')
      .notNull()
      .references(() => companions.id),
    date: text('date').notNull(),
    /** Stop.key ของสถานที่ + ไปครั้งที่เท่าไรของวันนั้น (A → B → A = A ครั้งที่ 1 และ 2) */
    placeKey: text('place_key').notNull(),
    visit: integer('visit').notNull().default(1),
    placeName: text('place_name').notNull(),
    amount: integer('amount').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.companionId, t.date, t.placeKey, t.visit] }), index('companion_trips_date_idx').on(t.date)],
)

/** โพลสด 1 ข้อ: ครูฉายคำถาม นักเรียนตอบในมือถือ เห็นกราฟสด · เปิดได้ครั้งละ 1 โพลต่อห้อง */
export const livePolls = sqliteTable(
  'live_polls',
  {
    id: text('id').primaryKey(),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    question: text('question').notNull(),
    choices: text('choices', { mode: 'json' }).$type<string[]>().notNull(),
    /** ข้อที่ถูก (ไม่บังคับ — โพลความเห็นไม่มีข้อถูก) */
    correct: integer('correct'),
    open: integer('open', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    closedAt: integer('closed_at'),
  },
  (t) => [index('live_polls_class_idx').on(t.classId, t.createdAt)],
)

export const pollAnswers = sqliteTable(
  'poll_answers',
  {
    id: text('id').primaryKey(),
    pollId: text('poll_id')
      .notNull()
      .references(() => livePolls.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    choice: integer('choice').notNull(),
    answeredAt: integer('answered_at').notNull(),
  },
  (t) => [uniqueIndex('poll_answers_once').on(t.pollId, t.studentId)],
)

/** สนามลองทำ: ชุดคำถามที่เปิดให้ห้องหนึ่งลองทำ (มีแถว = เปิด/ตั้งวันเปิดไว้ · ลบแถว = ปิด ผลที่ทำไปแล้วยังอยู่) */
export const practiceOpens = sqliteTable(
  'practice_opens',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => cardQuizzes.id, { onDelete: 'cascade' }),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id),
    opensAt: integer('opens_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('practice_opens_once').on(t.quizId, t.classId), index('practice_opens_class_idx').on(t.classId, t.opensAt)],
)

/** การลองทำ 1 ครั้งของนักเรียน 1 คน (ไม่เก็บคะแนน) */
export const practiceAttempts = sqliteTable(
  'practice_attempts',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => cardQuizzes.id),
    studentId: text('student_id')
      .notNull()
      .references(() => students.id),
    mode: text('mode', { enum: ['step', 'exam', 'redo'] }).notNull(),
    layout: text('layout', { mode: 'json' }).$type<{ i: number; k: string; c: number[] }[]>().notNull(),
    /** คำตอบต่อข้อ (ตำแหน่งที่นักเรียนเห็น) · null = ยังไม่ตอบ */
    answers: text('answers', { mode: 'json' }).$type<(number | string | null)[]>().notNull(),
    /** ถูก/ผิดต่อข้อ (บันทึกตอนส่ง) · null = ไม่ได้ตอบ */
    marks: text('marks', { mode: 'json' }).$type<(boolean | null)[]>(),
    correct: integer('correct').notNull().default(0),
    total: integer('total').notNull(),
    startedAt: integer('started_at').notNull(),
    /** หมดเวลา (แบบเหมือนสอบจริง) */
    endsAt: integer('ends_at'),
    finishedAt: integer('finished_at'),
  },
  (t) => [index('practice_attempts_quiz_idx').on(t.quizId, t.studentId), index('practice_attempts_student_idx').on(t.studentId)],
)
