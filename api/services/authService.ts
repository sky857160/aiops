import crypto from 'crypto'
import db from '../db.js'

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex')
}

interface UserRow {
  password_hash: string
}

interface UsernameRow {
  username: string
}

export function login(username: string, password: string): { success: boolean; token?: string; message?: string } {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined
  if (!user) {
    return { success: false, message: '用户名或密码错误' }
  }
  const hash = hashPassword(password)
  if (hash !== user.password_hash) {
    return { success: false, message: '用户名或密码错误' }
  }
  const token = crypto.randomUUID()
  return { success: true, token }
}

export function changePassword(username: string, oldPassword: string, newPassword: string): { success: boolean; message?: string } {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined
  if (!user) {
    return { success: false, message: '用户不存在' }
  }
  const oldHash = hashPassword(oldPassword)
  if (oldHash !== user.password_hash) {
    return { success: false, message: '原密码错误' }
  }
  if (!newPassword || newPassword.length < 6) {
    return { success: false, message: '新密码至少6位' }
  }
  const newHash = hashPassword(newPassword)
  db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(newHash, username)
  return { success: true }
}

export function getUsername(): string | null {
  const user = db.prepare('SELECT username FROM users LIMIT 1').get() as UsernameRow | undefined
  return user?.username || null
}