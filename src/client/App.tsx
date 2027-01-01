import { BrowserRouter, Route, Routes } from 'react-router'
import StudentHome from './pages/StudentHome'
import StudentCheckin from './pages/StudentCheckin'
import StudentCardGame from './pages/StudentCardGame'
import StudentLogin from './pages/StudentLogin'
import StudentProgress from './pages/StudentProgress'
import StudentScores from './pages/StudentScores'
import StudentPaper from './pages/StudentPaper'
import StudentVideos from './pages/StudentVideos'
import StudentLessons from './pages/StudentLessons'
import StudentMaterials from './pages/StudentMaterials'
import StudentStats from './pages/StudentStats'
import StudentVideo from './pages/StudentVideo'
import StudentFees from './pages/StudentFees'
import StudentLeave from './pages/StudentLeave'
import TeacherLeaves from './pages/TeacherLeaves'
import TeacherAtRisk from './pages/TeacherAtRisk'
import StudentRemedial from './pages/StudentRemedial'
import StudentAvatar from './pages/StudentAvatar'
import TeacherVideos from './pages/TeacherVideos'
import TeacherMaterials from './pages/TeacherMaterials'
import TeacherAnnouncements from './pages/TeacherAnnouncements'
import TeacherWatchlist from './pages/TeacherWatchlist'
import TeacherExport from './pages/TeacherExport'
import TeacherFees from './pages/TeacherFees'
import TeacherFeeItem from './pages/TeacherFeeItem'
import StudentSubmit from './pages/StudentSubmit'
import TeacherAssignmentForm from './pages/TeacherAssignmentForm'
import TeacherAttendance from './pages/TeacherAttendance'
import TeacherCheckinScreen from './pages/TeacherCheckinScreen'
import TeacherClass from './pages/TeacherClass'
import TeacherStudent from './pages/TeacherStudent'
import TeacherSeating from './pages/TeacherSeating'
import TeacherFaces from './pages/TeacherFaces'
import TeacherScoreEntry from './pages/TeacherScoreEntry'
import TeacherScores from './pages/TeacherScores'
import TeacherGrade from './pages/TeacherGrade'
import TeacherGradebook from './pages/TeacherGradebook'
import TeacherChat from './pages/TeacherChat'
import StudentChat from './pages/StudentChat'
import TeacherInsights from './pages/TeacherInsights'
import TeacherCalendarBoard from './pages/TeacherCalendarBoard'
import TeacherCalendar from './pages/TeacherCalendar'
import TeacherCardGame from './pages/TeacherCardGame'
import TeacherCardGameScreen from './pages/TeacherCardGameScreen'
import TeacherCardScan from './pages/TeacherCardScan'
import TeacherCards from './pages/TeacherCards'
import StudentCalendar from './pages/StudentCalendar'
import StudentReport from './pages/StudentReport'
import TeacherAnalysis from './pages/TeacherAnalysis'
import TeacherReportCards from './pages/TeacherReportCards'
import TeacherHome from './pages/TeacherHome'
import TeacherOverview from './pages/TeacherOverview'
import TeacherTimetable from './pages/TeacherTimetable'
import TeacherWorkload from './pages/TeacherWorkload'
import TeacherLessons from './pages/TeacherLessons'
import TeacherBrief from './pages/TeacherBrief'
import TeacherPaySheet from './pages/TeacherPaySheet'
import TeacherGroups from './pages/TeacherGroups'
import TeacherTimer from './pages/TeacherTimer'
import TeacherPoll from './pages/TeacherPoll'
import TeacherPractice from './pages/TeacherPractice'
import TeacherScanItem from './pages/TeacherScanItem'
import TeacherScanSheets from './pages/TeacherScanSheets'
import TeacherAnswerSheets from './pages/TeacherAnswerSheets'
import TeacherScanLab from './pages/TeacherScanLab'
import TeacherScanLabPrint from './pages/TeacherScanLabPrint'
import TeacherScanLabScan from './pages/TeacherScanLabScan'
import StudentPractice from './pages/StudentPractice'
import StudentPracticeRun from './pages/StudentPracticeRun'
import TeacherCompanions from './pages/TeacherCompanions'
import TeacherMakeups from './pages/TeacherMakeups'
import TeacherMakeupDetail from './pages/TeacherMakeupDetail'
import TeacherRoute from './pages/TeacherRoute'
import TeacherScheduled from './pages/TeacherScheduled'
import TeacherLibrary from './pages/TeacherLibrary'
import TeacherNotifications from './pages/TeacherNotifications'
import TeacherImport from './pages/TeacherImport'
import TeacherStorage from './pages/TeacherStorage'
import TeacherConnectors from './pages/TeacherConnectors'
import TeacherCalendarFeed from './pages/TeacherCalendarFeed'
import TeacherGrades from './pages/TeacherGrades'
import TeacherLogin from './pages/TeacherLogin'
import TeacherMakeupExams, { TeacherMakeupExamDetail } from './pages/TeacherMakeupExams'
import TeacherExamSets from './pages/TeacherExamSets'
import TeacherBattles from './pages/TeacherBattles'
import StudentMakeupExam from './pages/StudentMakeupExam'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<StudentLogin />} />
        <Route path="/me" element={<StudentHome />} />
        <Route path="/me/assignments/:id" element={<StudentSubmit />} />
        <Route path="/me/progress" element={<StudentProgress />} />
        <Route path="/me/scores" element={<StudentScores />} />
        <Route path="/me/scores/:id/paper" element={<StudentPaper />} />
        <Route path="/me/videos" element={<StudentVideos />} />
        <Route path="/me/materials" element={<StudentMaterials />} />
        <Route path="/me/lessons" element={<StudentLessons />} />
        <Route path="/me/stats" element={<StudentStats />} />
        <Route path="/me/calendar" element={<StudentCalendar />} />
        <Route path="/me/report" element={<StudentReport />} />
        <Route path="/me/videos/:id" element={<StudentVideo />} />
        <Route path="/me/card-game/:id" element={<StudentCardGame />} />
        <Route path="/me/fees" element={<StudentFees />} />
        <Route path="/me/leave" element={<StudentLeave />} />
        <Route path="/me/chat" element={<StudentChat />} />
        <Route path="/me/remedial/:id" element={<StudentRemedial />} />
        <Route path="/me/avatar" element={<StudentAvatar />} />
        <Route path="/me/practice" element={<StudentPractice />} />
        <Route path="/me/practice/:id" element={<StudentPracticeRun />} />
        <Route path="/me/makeup/:id" element={<StudentMakeupExam />} />
        <Route path="/checkin" element={<StudentCheckin />} />
        <Route path="/teacher/login" element={<TeacherLogin />} />
        <Route path="/teacher" element={<TeacherHome />} />
        <Route path="/teacher/import" element={<TeacherImport />} />
        <Route path="/teacher/menu/:kind" element={<TeacherOverview />} />
        <Route path="/teacher/timetable" element={<TeacherTimetable />} />
        <Route path="/teacher/workload" element={<TeacherWorkload />} />
        <Route path="/teacher/lessons" element={<TeacherLessons />} />
        <Route path="/teacher/workload/pay-sheet" element={<TeacherPaySheet />} />
        <Route path="/teacher/companions" element={<TeacherCompanions />} />
        <Route path="/teacher/makeups" element={<TeacherMakeups />} />
        <Route path="/teacher/makeups/:id" element={<TeacherMakeupDetail />} />
        <Route path="/teacher/route" element={<TeacherRoute />} />
        <Route path="/teacher/scheduled" element={<TeacherScheduled />} />
        <Route path="/teacher/leaves" element={<TeacherLeaves />} />
        <Route path="/teacher/makeup-exams" element={<TeacherMakeupExams />} />
        <Route path="/teacher/makeup-exams/:id" element={<TeacherMakeupExamDetail />} />
        <Route path="/teacher/exam-sets" element={<TeacherExamSets />} />
        <Route path="/teacher/battles" element={<TeacherBattles />} />
        <Route path="/teacher/library" element={<TeacherLibrary />} />
        <Route path="/teacher/notifications" element={<TeacherNotifications />} />
        <Route path="/teacher/classes/:id" element={<TeacherClass />} />
        <Route path="/teacher/students/:id" element={<TeacherStudent />} />
        <Route path="/teacher/classes/:id/gradebook" element={<TeacherGradebook />} />
        <Route path="/teacher/classes/:id/chat" element={<TeacherChat />} />
        <Route path="/teacher/classes/:id/attendance" element={<TeacherAttendance />} />
        <Route path="/teacher/classes/:id/seating" element={<TeacherSeating />} />
        <Route path="/teacher/classes/:id/faces" element={<TeacherFaces />} />
        <Route path="/teacher/classes/:id/scores" element={<TeacherScores />} />
        <Route path="/teacher/score-items/:id" element={<TeacherScoreEntry />} />
        <Route path="/teacher/score-items/:id/scan" element={<TeacherScanItem />} />
        <Route path="/teacher/score-items/:id/scan/camera" element={<TeacherScanSheets />} />
        <Route path="/teacher/classes/:id/videos" element={<TeacherVideos />} />
        <Route path="/teacher/classes/:id/materials" element={<TeacherMaterials />} />
        <Route path="/teacher/classes/:id/announcements" element={<TeacherAnnouncements />} />
        <Route path="/teacher/watchlist" element={<TeacherWatchlist />} />
        <Route path="/teacher/export" element={<TeacherExport />} />
        <Route path="/teacher/insights" element={<TeacherInsights />} />
        <Route path="/teacher/calendar" element={<TeacherCalendar />} />
        <Route path="/teacher/calendar/board" element={<TeacherCalendarBoard />} />
        <Route path="/teacher/practice" element={<TeacherPractice />} />
        <Route path="/teacher/scan-lab" element={<TeacherScanLab />} />
        <Route path="/teacher/scan-lab/print" element={<TeacherScanLabPrint />} />
        <Route path="/teacher/scan-lab/scan" element={<TeacherScanLabScan />} />
        <Route path="/teacher/card-game" element={<TeacherCardGame />} />
        <Route path="/teacher/card-games/:id" element={<TeacherCardGameScreen />} />
        <Route path="/teacher/card-games/:id/scan" element={<TeacherCardScan />} />
        <Route path="/teacher/classes/:id/cards" element={<TeacherCards />} />
        <Route path="/teacher/classes/:id/answer-sheets" element={<TeacherAnswerSheets />} />
        <Route path="/teacher/classes/:id/analysis" element={<TeacherAnalysis />} />
        <Route path="/teacher/classes/:id/report-cards" element={<TeacherReportCards />} />
        <Route path="/teacher/classes/:id/fees" element={<TeacherFees />} />
        <Route path="/teacher/fee-items/:id" element={<TeacherFeeItem />} />
        <Route path="/teacher/storage" element={<TeacherStorage />} />
        <Route path="/teacher/connectors" element={<TeacherConnectors />} />
        <Route path="/teacher/calendar-feed" element={<TeacherCalendarFeed />} />
        <Route path="/teacher/classes/:id/grades" element={<TeacherGrades />} />
        <Route path="/teacher/classes/:id/at-risk" element={<TeacherAtRisk />} />
        <Route path="/teacher/classes/:id/brief" element={<TeacherBrief />} />
        <Route path="/teacher/classes/:id/groups" element={<TeacherGroups />} />
        <Route path="/teacher/timer" element={<TeacherTimer />} />
        <Route path="/teacher/classes/:id/poll" element={<TeacherPoll />} />
        <Route path="/teacher/attendance/:dayId/qr" element={<TeacherCheckinScreen />} />
        <Route path="/teacher/assignments/new" element={<TeacherAssignmentForm />} />
        <Route path="/teacher/assignments/:id/edit" element={<TeacherAssignmentForm />} />
        <Route path="/teacher/submissions/:id" element={<TeacherGrade />} />
      </Routes>
    </BrowserRouter>
  )
}
