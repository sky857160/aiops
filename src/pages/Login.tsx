import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { User, Lock, Shield, Cpu } from 'lucide-react'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const login = useAuthStore(s => s.login)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json()
      if (data.success) {
        login(data.token)
        navigate('/')
      } else {
        setError(data.message || '登录失败')
      }
    } catch {
      setError('网络错误，请检查服务是否运行')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#060b14] flex items-center justify-center relative overflow-hidden">
      {/* Grid background */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(#00d4ff 1px, transparent 1px), linear-gradient(90deg, #00d4ff 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />

      {/* Glow orbs */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 bg-[#00d4ff] rounded-full blur-[120px] opacity-[0.06]" />
      <div className="absolute bottom-1/4 -right-20 w-80 h-80 bg-[#00ff88] rounded-full blur-[120px] opacity-[0.06]" />

      {/* Card */}
      <div className="relative z-10 w-full max-w-md px-6">
        <div className="bg-[#0d1421]/80 border border-[#1e2d4a] rounded-2xl p-8 backdrop-blur-xl shadow-2xl shadow-[#00d4ff]/5">
          {/* Logo */}
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#00d4ff] to-[#00ff88] flex items-center justify-center mb-4 shadow-lg shadow-[#00d4ff]/20">
              <Cpu size={32} className="text-[#0a0f1a]" />
            </div>
            <h1 className="text-2xl font-bold text-[#e0e8f0] tracking-wider">AIOps</h1>
            <p className="text-xs text-[#4a6a8a] mt-1 tracking-widest">智能运维管理平台</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4a6a8a]" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="用户名"
                  className="w-full bg-[#0a0f1a] border border-[#1e2d4a] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#e0e8f0] placeholder-[#4a6a8a] focus:outline-none focus:border-[#00d4ff] transition-colors"
                />
              </div>
            </div>
            <div>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4a6a8a]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="密码"
                  className="w-full bg-[#0a0f1a] border border-[#1e2d4a] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#e0e8f0] placeholder-[#4a6a8a] focus:outline-none focus:border-[#00d4ff] transition-colors"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-xs text-red-400 bg-red-400/5 border border-red-400/20 rounded-lg px-3 py-2">
                <Shield size={14} />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#00d4ff] to-[#00ff88] text-[#0a0f1a] font-semibold text-sm hover:opacity-90 disabled:opacity-50 transition-all hover:shadow-lg hover:shadow-[#00d4ff]/20"
            >
              {loading ? '登录中...' : '登 录'}
            </button>
          </form>

          <p className="text-center text-[10px] text-[#4a6a8a] mt-6">
            AIOps智能运维管理平台
          </p>
        </div>
      </div>
    </div>
  )
}