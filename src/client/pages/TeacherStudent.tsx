import { useEffect, useState } from 'react'
import { FaceImg, useClassFaces } from '../components/FaceImg'
import { Link, useParams } from 'react-router'
import { api } from '../api'
import { STATUS_LABEL } from '../../shared/attendance'
import { characterById, charactersOfSeason, RARITY_LABEL } from '../../shared/characters'
import { eggItemById } from '../../shared/eggItems'
import { EXP_SOURCE_ICON, EXP_SOURCE_LABEL, type ExpSource } from '../../shared/points'
import type { StudentProfile } from '../../shared/studentProfile'
import { AvatarArt, CharacterArt, EggArt, ItemArt } from '../components/PixelArt'
import { STAGE_LABEL } from '../../shared/evolution'
import { Card, ErrorBox, Loading } from '../ui'
import TeacherLayout from './TeacherLayout'
import ParentSummary from '../components/ParentSummary'
import { useTeacherErrorHandler } from './useTeacherGuard'

const day = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })
const dayTime = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const dateOnly = (d: string) => day.format(Date.parse(`${d}T12:00:00+07:00`))

function Tile({ label, value, sub, testId }: { label: string; value: React.ReactNode; sub?: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-2xl bg-stone-50 p-3" data-testid={testId}>
      <div className="text-xs text-stone-500">{label}</div>
      <div className="text-xl font-extrabold">{value}</div>
      {sub && <div className="text-xs text-stone-500">{sub}</div>}
    </div>
  )
}

function ProfileFace({ classId, studentId, name }: { classId: string; studentId: string; name: string }) {
  const k = useClassFaces(classId).get(studentId)
  return k ? <FaceImg k={k} name={name} size={72} className="mb-1" /> : null
}

/** ครูดูนักเรียนรายคน: ตัวละคร สัตว์คู่ใจ ไข่ ของแถม EXP เกรด มาเรียน งาน สอบ */
export default function TeacherStudent() {
  const { id } = useParams()
  const handle = useTeacherErrorHandler()
  const [p, setP] = useState<StudentProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    api<StudentProfile>(`/api/teacher/students/${id}/profile`)
      .then((x) => live && setP(x))
      .catch((e) => live && setError(handle(e)))
    return () => {
      live = false
    }
  }, [id, handle])

  if (!p)
    return (
      <TeacherLayout>
        <ErrorBox message={error} />
        {!error && <Loading />}
      </TeacherLayout>
    )
  const opened = p.eggs.filter((e) => e.characterId)
  const unopened = p.eggs.filter((e) => !e.openedAt)
  const seasonSet = charactersOfSeason(p.term.season)
  const ownedInSeason = seasonSet.filter((c) => p.pets.includes(c.id)).length
  const a = p.attendance
  return (
    <TeacherLayout>
      <Link to={`/teacher/classes/${p.student.classId}`} className="text-sm text-stone-500">
        ← {p.student.className}
      </Link>
      <Card className="p-4 flex flex-wrap items-end gap-4">
        <div className="flex items-end gap-1 rounded-2xl bg-gradient-to-b from-board to-[#2c7a5c] px-4 pt-3 pb-2" data-testid="profile-avatar">
          <AvatarArt config={p.avatar} size={6} label={`ตัวละครของ ${p.student.name}`} />
          {p.pet && (
            <span data-testid="profile-pet" title={characterById(p.pet)?.name}>
              <CharacterArt id={p.pet} size={4} stage={p.petStage} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <ProfileFace classId={p.student.classId} studentId={p.student.id} name={p.student.name} />
          <h1 className="text-2xl font-extrabold">{p.student.name}</h1>
          {p.student.nickname && <p className="font-bold text-amber-700">“{p.student.nickname}”</p>}
          <p className="text-sm text-stone-500">
            {p.student.className} · รหัส {p.student.zipgradeId}
            {!p.student.active && ' · ปิดใช้งาน'}
          </p>
          <p className="text-xs text-stone-500">
            {p.student.lastSeenAt ? `เข้าแอปล่าสุด ${dayTime.format(p.student.lastSeenAt)}` : 'ยังไม่เคยเข้าแอป'} · เทอม {p.term.name}
          </p>
          {p.pet && (
            <p className="text-xs text-stone-500" data-testid="profile-bond">
              สัตว์คู่ใจ: {characterById(p.pet)?.name ?? p.pet} · {STAGE_LABEL[p.petStage]} · ความผูกพัน {p.petBond} · ล้มบอส {p.bossWins} ครั้ง
            </p>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="EXP เทอมนี้" value={`${p.exp} · LV ${p.level}`} sub={`อีก ${p.nextLevelAt - p.exp} EXP ขึ้นเลเวล`} testId="tile-exp" />
        <Tile label="คะแนนรวม · เกรด" value={p.grade ? `${p.grade.total}/${p.grade.maxTotal}` : '–'} sub={p.grade ? `เกรด ${p.grade.grade ?? '–'}${p.grade.rank ? ` · อันดับ ${p.grade.rank}` : ''}` : undefined} testId="tile-grade" />
        <Tile label="มาเรียน" value={a.pct === null ? '–' : `${a.pct}%`} sub={`มา ${a.present} · สาย ${a.late} · ขาด ${a.absent} · ลา/ป่วย ${a.leave + a.sick}`} testId="tile-attendance" />
        <Tile label="ส่งงาน" value={`${p.assignments.done}/${p.assignments.due}`} sub={`ค้าง ${p.assignments.missing.length} · ส่งสาย ${p.assignments.late}`} testId="tile-assignments" />
      </div>

      <ParentSummary p={p} />

      <Card className="p-4 flex flex-col gap-3" data-testid="profile-eggs">
        <h2 className="font-bold">🥚 ไข่ · สัตว์วิเศษ · ของแถม</h2>
        <p className="text-sm">
          ไข่ทั้งหมด <b>{p.eggs.length}</b> ใบ (เปิดแล้ว {opened.length} · ยังไม่เปิด {unopened.length})
          {p.eggsOwed > 0 && <span className="text-amber-800"> · รอรับอีก {p.eggsOwed} ใบ (ได้เมื่อนักเรียนเปิดแอป)</span>}
          {p.gifts > 0 && <span> · กล่องของขวัญรอเปิด {p.gifts}</span>}
        </p>
        <p className="text-xs text-stone-500">
          ได้ไข่ 1 ใบต่อ 1 เลเวล (ทุก 40 EXP) · สะสมสัตว์ซีซันนี้ {ownedInSeason}/{seasonSet.length} ตัว
        </p>
        {p.eggs.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {p.eggs.map((e, i) => {
              const c = e.characterId ? characterById(e.characterId) : null
              const item = e.bonusItem ? eggItemById(e.bonusItem) : null
              return (
                <li key={i} className="flex flex-col items-center rounded-xl bg-stone-50 p-2 text-center text-xs" data-testid="profile-egg">
                  <span className="font-bold text-stone-500">LV {e.level}</span>
                  {c ? <CharacterArt id={c.id} size={3} /> : <EggArt size={3} />}
                  <span className="font-semibold">{c ? c.name : 'ยังไม่เปิด'}</span>
                  {c && <span className="text-stone-500">{RARITY_LABEL[c.rarity]}</span>}
                  {item && (
                    <span className="mt-1 flex items-center gap-1 text-violet-700" title="ของแถม">
                      <ItemArt id={item.id} size={2} /> {item.name}
                    </span>
                  )}
                  {e.openedAt && <span className="text-[10px] text-stone-400">{day.format(e.openedAt)}</span>}
                  {e.termName && e.termName !== p.term.name && <span className="text-[10px] text-stone-400">{e.termName}</span>}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">ยังไม่มีไข่</p>
        )}
        {p.items.length > 0 && (
          <p className="text-sm">
            ของแถมที่มี: {p.items.map((x) => eggItemById(x)?.name ?? x).join(' · ')}
          </p>
        )}
      </Card>

      <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="p-4 flex flex-col gap-2" data-testid="profile-exp">
          <h2 className="font-bold">⭐ ที่มา EXP เทอมนี้</h2>
          {p.expBySource.length ? (
            <ul className="text-sm">
              {p.expBySource.map((x) => (
                <li key={x.source} className="flex justify-between border-b border-stone-100 py-1">
                  <span>
                    {EXP_SOURCE_ICON[x.source as ExpSource] ?? '•'} {EXP_SOURCE_LABEL[x.source as ExpSource] ?? x.source} <span className="text-xs text-stone-500">({x.n} ครั้ง)</span>
                  </span>
                  <b className="tabular-nums">{x.exp}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">ยังไม่มี EXP เทอมนี้</p>
          )}
          <p className="text-xs text-stone-500">
            คลิปที่ดู {p.videos.watched}/{p.videos.total} · เควส {p.quests} ครั้ง · เกมการ์ด ตอบ {p.cards.answered} ข้อ{p.cards.pct !== null ? ` ถูก ${p.cards.pct}%` : ''}
          </p>
        </Card>

        <Card className="p-4 flex flex-col gap-2" data-testid="profile-work">
          <h2 className="font-bold">📝 งานค้าง ({p.assignments.missing.length})</h2>
          {p.assignments.missing.length ? (
            <ul className="text-sm">
              {p.assignments.missing.map((m) => (
                <li key={m.id} className="border-b border-stone-100 py-1">
                  {m.title} {m.dueAt && <span className="text-xs text-red-700">· กำหนด {day.format(m.dueAt)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">ไม่มีงานค้าง 👍</p>
          )}
          {p.assignments.avgPct !== null && <p className="text-xs text-stone-500">คะแนนงานเฉลี่ย {p.assignments.avgPct}%</p>}
          <h2 className="mt-2 font-bold">📅 การมาเรียน</h2>
          <p className="text-sm">
            {(['present', 'late', 'sick', 'leave', 'absent'] as const).map((k) => `${STATUS_LABEL[k]} ${a[k]}`).join(' · ')} (เช็ก {a.records} ครั้ง)
          </p>
          {a.absentDates.length > 0 && <p className="text-xs text-red-700">วันที่ขาด: {a.absentDates.map(dateOnly).join(', ')}</p>}
        </Card>
      </div>

      <Card className="p-4 flex flex-col gap-2" data-testid="profile-exams">
        <h2 className="font-bold">
          📊 คะแนนสอบ {p.exams.avgPct !== null && <span className="text-sm font-normal text-stone-500">· เฉลี่ย {p.exams.avgPct}%</span>}
        </h2>
        {p.exams.list.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="py-1">รายการ</th>
                <th className="py-1 text-right">คะแนน</th>
                <th className="py-1 text-right">%</th>
                <th className="py-1 text-right">เฉลี่ยห้อง</th>
              </tr>
            </thead>
            <tbody>
              {p.exams.list.map((e) => (
                <tr key={e.id} className="border-t border-stone-100">
                  <td className="py-1">
                    <Link to={`/teacher/score-items/${e.id}`} className="hover:underline">
                      {e.title}
                    </Link>
                  </td>
                  <td className="py-1 text-right tabular-nums">{e.absent ? <span className="text-red-700">ขาดสอบ</span> : e.score === null ? '–' : `${e.score}/${e.maxScore}`}</td>
                  <td className="py-1 text-right tabular-nums">{e.pct ?? '–'}</td>
                  <td className="py-1 text-right tabular-nums text-stone-500">{e.classAvg ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-stone-500">ยังไม่มีรายการสอบเทอมนี้</p>
        )}
      </Card>
      {p.note && (
        <Card className="p-4 text-sm">
          <b>โน้ตครู:</b> {p.note}
        </Card>
      )}
    </TeacherLayout>
  )
}
