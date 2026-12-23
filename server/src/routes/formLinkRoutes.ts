import { Router } from 'express'
import { authMiddleware } from '../middleware/authMiddleware'
import { createFormLink, createSecondSignatureLink, getPupilFormLinks, getUnreturnedFormLinks, revokeFormLink } from '../controllers/formLinkController'

const router = Router()
router.use(authMiddleware)
router.post('/', createFormLink)
router.post('/second-signature', createSecondSignatureLink)
router.get('/pending', getUnreturnedFormLinks)
router.get('/pupil/:pupilId', getPupilFormLinks)
router.delete('/:id', revokeFormLink)
export default router
