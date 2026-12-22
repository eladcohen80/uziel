export type LessonPlan = {
  id: string
  subject: string
  class_name: string
  files: LessonPlanFile[]
  can_delete: boolean
  uploaded_by: string
  uploaded_at: string
}

export type LessonPlanFile = {
  file_url: string
  file_name: string
  file_type: string
  public_id: string
}

export type LessonPlanUploadFile = {
  fileUrl: string
  fileName: string
  fileType: string
  publicId: string
  cloudinaryVersion: number
  cloudinarySignature: string
}

export type NewLessonPlan = {
  subject: string
  className: string
  files: LessonPlanUploadFile[]
}
