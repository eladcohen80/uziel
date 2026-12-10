export type ConsentData = {
  date: string
  pupilName: string
  identityNumber: string
  birthDate: string
  parentNames: string
  address: string
  className: string
  school: string
  educator: string
  psychologist: string
  familyStatus: string
  familyStatusOther: string
  motherName: string
  fatherName: string
  motherSignature: string
  fatherSignature: string
}

export type ConsentForm = {
  id: string
  pupil_id: string
  created_at: string
  data: ConsentData
}

export type ConsentSummary = {
  id: string
  pupil_id: string
  created_at: string
  date: string
}
