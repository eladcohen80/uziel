import { Router } from 'express'
import { authMiddleware } from '../middleware/authMiddleware'
import { getConsent, getPupilConsents } from '../controllers/consentController'

const router = Router()
router.use(authMiddleware)
router.get('/pupil/:pupilId', getPupilConsents)
router.get('/:id', getConsent)
export default router
