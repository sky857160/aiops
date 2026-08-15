import { Router, type Request, type Response } from 'express'
import * as authService from '../services/authService.js'

const router = Router()

router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const { username, password } = req.body
  if (!username || !password) {
    res.status(400).json({ success: false, message: '请输入用户名和密码' })
    return
  }
  const result = authService.login(username, password)
  if (result.success) {
    res.json({ success: true, token: result.token })
  } else {
    res.status(401).json({ success: false, message: result.message })
  }
})

router.get('/user', (req: Request, res: Response): void => {
  const username = authService.getUsername()
  if (username) {
    res.json({ success: true, username })
  } else {
    res.status(404).json({ success: false, message: '未找到用户' })
  }
})

router.post('/change-password', (req: Request, res: Response): void => {
  const { username, oldPassword, newPassword } = req.body
  if (!username || !oldPassword || !newPassword) {
    res.status(400).json({ success: false, message: '请填写完整信息' })
    return
  }
  const result = authService.changePassword(username, oldPassword, newPassword)
  if (result.success) {
    res.json({ success: true, message: '密码修改成功' })
  } else {
    res.status(400).json({ success: false, message: result.message })
  }
})

export default router