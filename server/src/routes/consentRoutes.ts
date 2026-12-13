import { Router } from 'express'
import { authMiddleware } from '../middleware/authMiddleware'
import { createSchoolReferral, getConsent, getPupilConsents } from '../controllers/consentController'

const router = Router()
router.use(authMiddleware)
router.post('/school-referral', createSchoolReferral)
router.get('/pupil/:pupilId', getPupilConsents)
router.get('/:id', getConsent)
export default router
