import { useQuery } from "@tanstack/react-query"

type ReviewSubItemFromAPI = {
  id: string
  title: string
  status: string
}

type GMNoteFromAPI = {
  id: string
  title: string
  text: string
  trigger_type?: string | null
  note_type?: string | null
  trigger_date?: string | null
}

type ReviewItemFromAPI = {
  id: string
  type: "task" | "quest" | "quest_line"
  title: string
  text?: string
  status: string
  user_review_text?: string
  last_user_review: string
  gm_notes: GMNoteFromAPI[]
  tasks?: ReviewSubItemFromAPI[]
  quests?: ReviewSubItemFromAPI[]
}

type ReviewNextResponse = {
  item: ReviewItemFromAPI | null
  count: number
}

export type ReviewSubItem = {
  id: string
  title: string
  status: string
}

export type GMNote = {
  id: string
  title: string
  text: string
  triggerType?: string | null
  noteType?: string | null
  triggerDate?: string | null
}

export type ReviewItem = {
  id: string
  type: "task" | "quest" | "quest_line"
  title: string
  text?: string
  status: string
  userReviewText?: string
  lastUserReview: string
  gmNotes: GMNote[]
  tasks?: ReviewSubItem[]
  quests?: ReviewSubItem[]
}

export type ReviewNextData = {
  item: ReviewItem | null
  count: number
}

function toReviewSubItem(item: ReviewSubItemFromAPI): ReviewSubItem {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
  }
}

function toGMNote(note: GMNoteFromAPI): GMNote {
  return {
    id: note.id,
    title: note.title,
    text: note.text,
    triggerType: note.trigger_type,
    noteType: note.note_type,
    triggerDate: note.trigger_date,
  }
}

function toReviewItem(item: ReviewItemFromAPI): ReviewItem {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    text: item.text,
    status: item.status,
    userReviewText: item.user_review_text,
    lastUserReview: item.last_user_review,
    gmNotes: item.gm_notes.map(toGMNote),
    tasks: item.tasks?.map(toReviewSubItem),
    quests: item.quests?.map(toReviewSubItem),
  }
}

function toReviewNextData(response: ReviewNextResponse): ReviewNextData {
  return {
    item: response.item ? toReviewItem(response.item) : null,
    count: response.count,
  }
}

// --- Query -------------------------------------------------

export const reviewNextKey = ["review", "next"] as const

async function fetchReviewNext(): Promise<ReviewNextData> {
  const res = await fetch("/review/next")
  if (!res.ok) throw new Error("Failed to fetch review")
  const raw: ReviewNextResponse = await res.json()
  return toReviewNextData(raw)
}

export function useReviewNext() {
  return useQuery({
    queryKey: reviewNextKey,
    queryFn: fetchReviewNext,
  })
}
