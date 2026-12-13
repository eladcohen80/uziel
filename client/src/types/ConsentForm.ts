import type { ReferralData } from '../utils/referralFields'
import type { SchoolReferralData } from '../utils/schoolReferralFields'

export type SignerNameInput = {
  field: 'motherName' | 'fatherName'
  value: string
  editable: boolean
  onChange: (value: string) => void
}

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
  form_type: 'psychological-intervention'
  data: ConsentData
} | {
  id: string
  pupil_id: string
  created_at: string
  form_type: 'therapy-referral'
  data: ReferralData
} | {
  id: string
  pupil_id: string
  created_at: string
  form_type: 'school-therapy-referral'
  data: SchoolReferralData
}

export type ConsentSummary = {
  id: string
  pupil_id: string
  created_at: string
  date: string
  form_type: ConsentForm['form_type']
  has_mother_signature: boolean
  has_father_signature: boolean
  requires_both: boolean | null
}
