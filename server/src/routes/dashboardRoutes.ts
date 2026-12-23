import { Router } from 'express'
import { getWeeklyActivity, listDashboardUsers } from '../controllers/dashboardController'
import { authMiddleware } from '../middleware/authMiddleware'

const router = Router()
router.use(authMiddleware)
router.get('/users', listDashboardUsers)
router.get('/activity', getWeeklyActivity)
export default router
