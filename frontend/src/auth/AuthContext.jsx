import { useCallback, useEffect, useState } from 'react'
import { AuthContext } from './authState.js'
import { api } from '../services/api.js'

const getConnectionError = () =>
  'Unable to verify your session. Check your connection and try again.'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true

    api
      .get('/auth/me')
      .then(({ data }) => {
        if (active) {
          setUser(data.user)
        }
      })
      .catch((error) => {
        if (active && error.response?.status !== 401) {
          setAuthError(getConnectionError())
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
      const { data } = await api.get('/auth/me')
      setUser(data.user)
    } catch (error) {
      setUser(null)
      if (error.response?.status !== 401) {
        setAuthError(getConnectionError())
      }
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
