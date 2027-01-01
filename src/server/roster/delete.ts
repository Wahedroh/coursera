import { eq, inArray } from 'drizzle-orm'
import type { Db } from '../db/client'
import { announcementReads, attendanceRecords, eggs, feeCharges, pointEvents, scores, sessions, studentAvatars, students, submissions, notifications, pushSubscriptions, cardAnswers, cardGameLeaves, cardGameReady, studentNotes, videoProgress, assignmentClosed, leaveRequests, remedials, makeupExams, makeupEvents, makeupPhotos, makeupWork, petSpans, petStages, bossClaims, studentFaces, chatMessages, chatMutes, chatReads, chatReports, pollAnswers, practiceAttempts, scanSheets } from '../db/schema'
import { apiError } from '../http'
import { removeFiles } from '../storage/service'

/** ลบนักเรียนถาวร พร้อมข้อมูลทั้งหมดของคนนั้น (งานที่ส่ง+รูป คะแนน เช็กชื่อ แต้ม ค่าเอกสาร ตัวละคร การล็อกอิน) — กู้คืนไม่ได้ */
export async function deleteStudent(db: Db, bucket: R2Bucket, id: string): Promise<{ name: string }> {
  const [s] = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName }).from(students).where(eq(students.id, id))
  if (!s) throw apiError('student_not_found', 'ไม่พบนักเรียน', 404)
  const subs = await db.select({ imageKeys: submissions.imageKeys, annotatedKeys: submissions.annotatedKeys }).from(submissions).where(eq(submissions.studentId, id))
  const leaves = await db.select({ k: leaveRequests.imageKey }).from(leaveRequests).where(eq(leaveRequests.studentId, id))
  const rems = await db.select({ keys: remedials.imageKeys }).from(remedials).where(eq(remedials.studentId, id))
  const mks = await db.select({ id: makeupExams.id, k: makeupExams.imageKey }).from(makeupExams).where(eq(makeupExams.studentId, id))
  const photos = mks.length ? await db.select({ k: makeupPhotos.key }).from(makeupPhotos).where(inArray(makeupPhotos.examId, mks.map((m) => m.id))) : []
  const work = mks.length ? await db.select({ k: makeupWork.key }).from(makeupWork).where(inArray(makeupWork.examId, mks.map((m) => m.id))) : []
  const papers = await db.select({ k: scanSheets.photo }).from(scanSheets).where(eq(scanSheets.studentId, id))
  const [face] = await db.select({ a: studentFaces.approvedKey, p: studentFaces.pendingKey }).from(studentFaces).where(eq(studentFaces.studentId, id))
  const keys = [...(face ? [face.a, face.p].filter((k): k is string => !!k) : []), ...subs.flatMap((x) => [...x.imageKeys, ...x.annotatedKeys]), ...leaves.flatMap((x) => (x.k ? [x.k] : [])), ...rems.flatMap((x) => x.keys), ...mks.flatMap((x) => (x.k ? [x.k] : [])), ...photos.map((x) => x.k), ...work.map((x) => x.k), ...papers.flatMap((x) => (x.k ? [x.k] : []))]
  await db.batch([
    db.delete(sessions).where(eq(sessions.studentId, id)),
    db.delete(submissions).where(eq(submissions.studentId, id)),
    db.delete(pointEvents).where(eq(pointEvents.studentId, id)),
    db.delete(attendanceRecords).where(eq(attendanceRecords.studentId, id)),
    db.delete(eggs).where(eq(eggs.studentId, id)),
    db.delete(scanSheets).where(eq(scanSheets.studentId, id)),
    db.delete(scores).where(eq(scores.studentId, id)),
    db.delete(announcementReads).where(eq(announcementReads.studentId, id)),
    db.delete(feeCharges).where(eq(feeCharges.studentId, id)),
    db.delete(studentAvatars).where(eq(studentAvatars.studentId, id)),
    db.delete(notifications).where(eq(notifications.studentId, id)),
    db.delete(pushSubscriptions).where(eq(pushSubscriptions.studentId, id)),
    db.delete(cardAnswers).where(eq(cardAnswers.studentId, id)),
    db.delete(cardGameLeaves).where(eq(cardGameLeaves.studentId, id)),
    db.delete(cardGameReady).where(eq(cardGameReady.studentId, id)),
    db.delete(studentNotes).where(eq(studentNotes.studentId, id)),
    db.delete(videoProgress).where(eq(videoProgress.studentId, id)),
    db.delete(assignmentClosed).where(eq(assignmentClosed.studentId, id)),
    db.delete(leaveRequests).where(eq(leaveRequests.studentId, id)),
    db.delete(remedials).where(eq(remedials.studentId, id)),
    ...(mks.length ? [db.delete(makeupEvents).where(inArray(makeupEvents.examId, mks.map((m) => m.id))), db.delete(makeupPhotos).where(inArray(makeupPhotos.examId, mks.map((m) => m.id))), db.delete(makeupWork).where(inArray(makeupWork.examId, mks.map((m) => m.id)))] : []),
    db.delete(makeupExams).where(eq(makeupExams.studentId, id)),
    db.delete(petSpans).where(eq(petSpans.studentId, id)),
    db.delete(petStages).where(eq(petStages.studentId, id)),
    db.delete(bossClaims).where(eq(bossClaims.studentId, id)),
    db.delete(studentFaces).where(eq(studentFaces.studentId, id)),
    // แชท: รายงานที่คนนี้ส่ง + รายงานของข้อความคนนี้ · ข้อความ · ห้ามส่ง · อ่านถึง
    db.delete(chatReports).where(eq(chatReports.studentId, id)),
    db.delete(chatReports).where(inArray(chatReports.messageId, db.select({ id: chatMessages.id }).from(chatMessages).where(eq(chatMessages.studentId, id)))),
    db.delete(chatMessages).where(eq(chatMessages.studentId, id)),
    db.delete(chatMutes).where(eq(chatMutes.studentId, id)),
    db.delete(chatReads).where(eq(chatReads.studentId, id)),
    db.delete(pollAnswers).where(eq(pollAnswers.studentId, id)),
    db.delete(practiceAttempts).where(eq(practiceAttempts.studentId, id)),
    db.delete(students).where(eq(students.id, id)),
  ])
  // รูปงานที่ส่ง/รูปที่ครูเขียนทับ — ลบหลังลบข้อมูลแล้ว (ถ้าพลาด "ลบไฟล์ค้าง" จะเก็บให้ภายหลัง)
  await removeFiles(db, bucket, keys)
  return { name: `${s.firstName} ${s.lastName}`.trim() }
}
