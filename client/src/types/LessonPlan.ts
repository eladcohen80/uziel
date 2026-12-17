export type LessonPlan = {
  id: string
  subject: string
  class_name: string
  file_url: string
  file_name: string
  file_type: string
  can_delete: boolean
  uploaded_by: string
  uploaded_at: string
}

export type NewLessonPlan = {
  subject: string
  className: string
  fileUrl: string
  fileName: string
  fileType: string
  publicId: string
  cloudinaryVersion: number
  cloudinarySignature: string
}
