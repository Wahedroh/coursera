export type SearchResult = {
  students: { id: string; zipgradeId: string; name: string; className: string }[]
  classes: { id: string; name: string }[]
  assignments: { id: string; classId: string; title: string; className: string }[]
}
