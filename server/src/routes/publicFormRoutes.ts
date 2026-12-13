import { Router } from 'express'
import { openPublicForm, submitPublicForm, submitSecondSignature } from '../controllers/formLinkController'

const router = Router()
router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    next()
})
router.post('/open', openPublicForm)
router.post('/submit', submitPublicForm)
router.post('/submit-signature', submitSecondSignature)
export default router
