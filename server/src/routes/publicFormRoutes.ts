import { Router } from 'express'
import { openPublicForm, submitPublicForm } from '../controllers/formLinkController'

const router = Router()
router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    next()
})
router.post('/open', openPublicForm)
router.post('/submit', submitPublicForm)
export default router
