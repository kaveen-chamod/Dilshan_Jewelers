import { useCallback, useEffect, useState } from 'react'
import { AuthContext } from './authState.js'
import { getSessionState } from './sessionState.js'
import { api } from '../services/api.js'

const requestCurrentUser = async () => {
  const { data } = await api.get('/auth/me')
  return data.user
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true

    getSessionState(requestCurrentUser)
      .then(({ user: sessionUser, authError: sessionError }) => {
        if (active) {
          setUser(sessionUser)
          setAuthError(sessionError)
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password })
    setUser(data.user)
    setAuthError('')
    return data.user
  }, [])

  const logout = useCallback(async () => {
    await api.post('/auth/logout')
    setUser(null)
    setAuthError('')
  }, [])

  const retrySessionCheck = useCallback(async () => {
    setIsLoading(true)
    setAuthError('')

    try {
      const { user: sessionUser, authError: sessionError } =
        await getSessionState(requestCurrentUser)
      setUser(sessionUser)
      setAuthError(sessionError)
    } finally {
      setIsLoading(false)
    }
  }, [])

  return (
    <AuthContext.Provider
      value={{ user, isLoading, authError, login, logout, retrySessionCheck }}
    >
      {children}
    </AuthContext.Provider>
  )
}
