import { Router } from 'express'
import { authMiddleware } from '../middleware/authMiddleware'
import { createFormLink, getPupilFormLinks, revokeFormLink } from '../controllers/formLinkController'

const router = Router()
router.use(authMiddleware)
router.post('/', createFormLink)
router.get('/pupil/:pupilId', getPupilFormLinks)
router.delete('/:id', revokeFormLink)
export default router
